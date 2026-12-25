import { useState } from 'react'
import EmailGate from './EmailGate'
import { errorText, post } from './api'
import type { Auth } from './api'
import { fullName } from './letters'
import type { Country, Identity, Target, TargetState } from './types'
import { GATE_LIVE, signProof } from './wallet'

interface Result {
  id: string
  status: 'sent' | 'already' | 'failed'
}

export async function walletProof(wallet: string | null, email: string): Promise<{ address: string; message: string; signature: string } | undefined> {
  if (!GATE_LIVE) return undefined
  if (!wallet) throw new Error('Connect your wallet first.')
  const message = `REDACT: send removal requests for ${email} at ${Date.now()}`
  try {
    return { address: wallet, message, signature: await signProof(message) }
  } catch {
    throw new Error('The wallet did not sign the proof message.')
  }
}

/** Country sweep: one click sends the request to every source of the selected countries that takes email. */
export default function AutoSend({
  ready,
  auth,
  onAuth,
  identity,
  countries,
  queue,
  stateOf,
  wallet,
  onSent,
}: {
  ready: boolean
  auth: Auth | null
  onAuth: (a: Auth | null) => void
  identity: Identity
  countries: Country[]
  queue: Target[]
  stateOf: (id: string) => TargetState
  wallet: string | null
  onSent: (ids: string[], sentAt: string) => void
}) {
  const [mandate, setMandate] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [results, setResults] = useState<Result[] | null>(null)
  const [receipt, setReceipt] = useState('')

  const byEmail = queue.filter((t) => t.email && t.category !== 'register' && !stateOf(t.id).sentAt)
  const byHand = queue.filter((t) => (!t.email || t.category === 'register') && !stateOf(t.id).sentAt)

  const send = async () => {
    if (!auth) return
    setBusy(true)
    setError('')
    let proof
    try {
      proof = await walletProof(wallet, auth.email)
    } catch (e) {
      setBusy(false)
      return setError((e as Error).message)
    }
    const listing: Record<string, string> = {}
    for (const t of byEmail) {
      const url = stateOf(t.id).listingUrl
      if (url) listing[t.id] = url
    }
    // Sources cleared in the scan or already sent are left out.
    const r = await post('/api/send', { session: auth.session, mandate: true, identity, countries, wallet: proof, listing, only: byEmail.map((t) => t.id) })
    setBusy(false)
    if (!r.ok) return setError(errorText(r.data))
    const res = (r.data.results as Result[]) ?? []
    setResults(res)
    setReceipt(typeof r.data.receipt === 'string' ? r.data.receipt : '')
    onSent(
      res.filter((x) => x.status === 'sent').map((x) => x.id),
      String(r.data.sentAt),
    )
  }

  const count = (s: Result['status']) => results?.filter((r) => r.status === s).length ?? 0

  return (
    <div className="auto">
      <div className="auto__head">
        <p className="auto__num">{byEmail.length}</p>
        <div>
          <h3>The agent sweeps the whole country.</h3>
          <p>
            {byEmail.length} requests go out in the name of {fullName(identity)}, each to the broker's privacy desk, each with you in copy.
            Replies land in your inbox.
          </p>
        </div>
      </div>

      {!ready ? (
        <p className="auto__off">Automatic sending is being switched on. Until then, every letter below is ready to send by hand in one click.</p>
      ) : results ? (
        <div className="auto__done" role="status">
          <p>
            <strong>{count('sent')} sent.</strong> {count('already') > 0 && `${count('already')} were already sent in the last 30 days. `}
            {count('failed') > 0 && `${count('failed')} failed and can be sent by hand below. `}The clock is running on each one.
            {receipt && (
              <>
                {' '}
                <a href={`https://solscan.io/tx/${receipt}`} target="_blank" rel="noopener noreferrer">
                  Receipt on Solana ↗
                </a>
              </>
            )}
          </p>
        </div>
      ) : (
        <div className="auto__steps">
          <EmailGate idPrefix="sweep" defaultEmail={identity.emails.split(/[,;\s]+/).find((e) => e.includes('@')) ?? ''} auth={auth} onAuth={onAuth} />
          {auth && (
            <>
              <label className="attest auto__mandate">
                <input type="checkbox" checked={mandate} onChange={(e) => setMandate(e.target.checked)} />
                <span>
                  I authorise REDACT to send these erasure requests in my name to the {byEmail.length} sources listed below, and to pass them
                  the identifiers in my file for that purpose only.
                </span>
              </label>
              <button type="button" className="btn btn--key btn--lg" disabled={busy || !mandate || byEmail.length === 0} onClick={() => void send()}>
                {busy ? 'Sending' : `Send ${byEmail.length} requests in my name`}
              </button>
            </>
          )}
        </div>
      )}

      {error && (
        <p className="sealed__error" role="alert">
          {error}
        </p>
      )}
      {byHand.length > 0 && (
        <p className="auto__hand">
          {byHand.length} sources only accept their own web form or register. Those stay with you: open each one below, it takes a minute.
        </p>
      )}
    </div>
  )
}
