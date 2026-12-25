import { useEffect, useRef, useState } from 'react'
import { walletProof } from './AutoSend'
import EmailGate from './EmailGate'
import { errorText, post } from './api'
import type { Auth } from './api'
import { fmtDate, mailto } from './letters'
import type { AgentJob, Identity } from './types'

interface Finding {
  url: string
  host: string
  site: string
  known: boolean
  email: string | null
  form: string | null
  policy: string | null
  nameOnPage: boolean | null
  steps: string[]
  law: string
  regulator: string
  deadline: string
  letter: { subject: string; body: string }
  canSend: boolean
  job: string | null
}

const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** The agent: paste the link where you found yourself, it works out who to write to and sends the request. */
export default function Agent({
  identity,
  setName,
  auth,
  onAuth,
  wallet,
  url,
  setUrl,
  runSignal,
  jobs,
  onJob,
  locked,
}: {
  identity: Identity
  setName: (k: 'firstName' | 'lastName', v: string) => void
  auth: Auth | null
  onAuth: (a: Auth | null) => void
  wallet: string | null
  url: string
  setUrl: (v: string) => void
  runSignal: number
  jobs: AgentJob[]
  onJob: (j: AgentJob) => void
  locked: boolean
}) {
  const [busy, setBusy] = useState(false)
  const [found, setFound] = useState<Finding | null>(null)
  const [shown, setShown] = useState(0)
  const [error, setError] = useState('')
  const [contact, setContact] = useState('')
  const [mandate, setMandate] = useState(false)
  const [sending, setSending] = useState(false)
  const [sent, setSent] = useState<AgentJob | null>(null)
  const [copied, setCopied] = useState(false)
  const timer = useRef<number | undefined>(undefined)

  const named = identity.firstName.trim() !== '' && identity.lastName.trim() !== ''

  const run = async (typedContact?: string) => {
    if (!named || !url.trim() || busy) return
    window.clearInterval(timer.current)
    setBusy(true)
    setError('')
    setSent(null)
    setMandate(false)
    if (!typedContact) setFound(null)
    const r = await post('/api/agent', { action: 'investigate', url: url.trim(), identity, contact: typedContact })
    setBusy(false)
    if (!r.ok) return setError(errorText(r.data))
    const f = r.data as unknown as Finding
    setFound(f)
    if (reduced() || typedContact) return setShown(f.steps.length)
    setShown(0)
    timer.current = window.setInterval(() => setShown((n) => (n >= f.steps.length ? (window.clearInterval(timer.current), n) : n + 1)), 420)
  }

  useEffect(() => {
    if (runSignal > 0) void run()
    return () => window.clearInterval(timer.current)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runSignal])

  const send = async () => {
    if (!found?.job || !auth) return
    setSending(true)
    setError('')
    let proof
    try {
      proof = await walletProof(wallet, auth.email)
    } catch (e) {
      setSending(false)
      return setError((e as Error).message)
    }
    const r = await post('/api/agent', { action: 'send', session: auth.session, job: found.job, mandate: true, identity, wallet: proof })
    setSending(false)
    if (!r.ok) return setError(errorText(r.data))
    const sentAt = String(r.data.sentAt ?? new Date().toISOString())
    const due = new Date(sentAt)
    if (found.deadline.includes('45')) due.setDate(due.getDate() + 45)
    else due.setMonth(due.getMonth() + 1)
    const receipt = typeof r.data.receipt === 'string' ? r.data.receipt : undefined
    const job: AgentJob = { url: found.url, site: found.site, to: found.email ?? '', sentAt, deadline: due.toISOString(), receipt }
    setSent(job)
    if (r.data.status === 'sent') onJob(job)
  }

  const done = found !== null && shown >= found.steps.length

  return (
    <div className="agent">
      <form
        className="agent__ask"
        onSubmit={(e) => {
          e.preventDefault()
          void run()
        }}
      >
        <div className="agent__names">
          <label>
            <span>First name</span>
            <input type="text" autoComplete="given-name" value={identity.firstName} onChange={(e) => setName('firstName', e.target.value)} />
          </label>
          <label>
            <span>Last name</span>
            <input type="text" autoComplete="family-name" value={identity.lastName} onChange={(e) => setName('lastName', e.target.value)} />
          </label>
        </div>
        <label className="agent__url">
          <span>The link where you found yourself</span>
          <input type="text" inputMode="url" placeholder="https://www.pagesjaunes.fr/pagesblanches/..." value={url} onChange={(e) => setUrl(e.target.value)} />
        </label>
        <button type="submit" className="btn btn--key btn--lg" disabled={busy || !named || url.trim().length < 8}>
          {busy ? 'Agent working' : 'Send the agent'} <span className="chev" aria-hidden="true">›</span>
        </button>
      </form>

      {(busy || found) && (
        <div className="agent__log" role="status" aria-live="polite">
          <p className="agent__logh">REDACT AGENT · JOB {found ? found.host.toUpperCase() : 'STARTING'}</p>
          {found?.steps.slice(0, shown).map((s, i) => (
            <p key={i}>
              <span>&gt;</span> {s}
            </p>
          ))}
          {(busy || !done) && (
            <p>
              <span>&gt;</span> working<i className="crtbox__cursor" />
            </p>
          )}
          {done && found && (
            <p className="agent__verdict">
              <span>&gt;</span> {found.email ? `TARGET LOCKED: ${found.email}` : 'NO MAILBOX PUBLISHED: LETTER READY FOR THEIR FORM'}
            </p>
          )}
        </div>
      )}

      {error && (
        <p className="sealed__error" role="alert">
          {error}
        </p>
      )}

      {done && found && (
        <div className="agent__result">
          <dl className="agent__facts">
            <div>
              <dt>Who must erase it</dt>
              <dd>{found.site}</dd>
            </div>
            <div>
              <dt>Where it goes</dt>
              <dd>{found.email ?? 'their own form'}</dd>
            </div>
            <div>
              <dt>Law used</dt>
              <dd>{found.law}</dd>
            </div>
            <div>
              <dt>They must answer in</dt>
              <dd>{found.deadline}</dd>
            </div>
          </dl>

          <details className="agent__letter">
            <summary>Read the request the agent wrote</summary>
            <p className="req__to">
              <span>Subject</span> {found.letter.subject}
            </p>
            <pre className="letter" tabIndex={0}>
              {found.letter.body}
            </pre>
          </details>

          {sent ? (
            <p className="agent__sent" role="status">
              <strong>Sent to {sent.to}.</strong> You are in copy. They have until {fmtDate(sent.deadline)} to erase you; if they do not, complain to{' '}
              {found.regulator}.
              {sent.receipt && (
                <>
                  {' '}
                  <a href={`https://solscan.io/tx/${sent.receipt}`} target="_blank" rel="noopener noreferrer">
                    Receipt on Solana ↗
                  </a>
                </>
              )}
            </p>
          ) : locked ? null : found.email && found.canSend ? (
            <div className="auto__steps">
              <EmailGate idPrefix="agent" defaultEmail={identity.emails.split(/[,;\s]+/).find((e) => e.includes('@')) ?? ''} auth={auth} onAuth={onAuth} />
              {auth && (
                <>
                  <label className="attest auto__mandate">
                    <input type="checkbox" checked={mandate} onChange={(e) => setMandate(e.target.checked)} />
                    <span>
                      I am {identity.firstName} {identity.lastName}, or I act with their written authority, and I authorise REDACT to send this
                      erasure request in that name to {found.site}.
                    </span>
                  </label>
                  <button type="button" className="btn btn--key btn--lg" disabled={sending || !mandate} onClick={() => void send()}>
                    {sending ? 'Sending' : 'Send it in my name'}
                  </button>
                </>
              )}
            </div>
          ) : (
            <div className="auto__steps">
              {found.email ? (
                <p className="auto__off">Automatic sending is being switched on. The request is written: send it from your own mailbox in one click.</p>
              ) : (
                <>
                  <p className="auto__off">
                    This site hides its privacy address from robots. If you can see it on their privacy page, type it here and the agent takes it
                    from there.
                  </p>
                  <div className="auto__row">
                    <label htmlFor="agent-contact">Their privacy or contact email (on {found.host})</label>
                    <div className="auto__line">
                      <input id="agent-contact" type="text" inputMode="email" value={contact} onChange={(e) => setContact(e.target.value)} placeholder={`privacy@${found.host}`} />
                      <button type="button" className="btn btn--ink" disabled={busy || !contact.includes('@')} onClick={() => void run(contact)}>
                        Use it
                      </button>
                    </div>
                  </div>
                </>
              )}
              <div className="req__actions">
                {found.email && (
                  <a className="btn btn--key" href={mailto(found.email, found.letter)}>
                    Open in mail app
                  </a>
                )}
                {(found.form ?? found.policy) && (
                  <a className="btn btn--line" href={(found.form ?? found.policy)!} target="_blank" rel="noopener noreferrer">
                    Open their page ↗
                  </a>
                )}
                <button
                  type="button"
                  className="btn btn--line"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(`${found.letter.subject}\n\n${found.letter.body}`)
                      setCopied(true)
                      window.setTimeout(() => setCopied(false), 1800)
                    } catch {
                      setCopied(false)
                    }
                  }}
                >
                  {copied ? 'Copied' : 'Copy the request'}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {jobs.length > 0 && (
        <div className="agent__jobs">
          <p className="reqs__title">Sent by the agent</p>
          <ul>
            {jobs.map((j) => {
              const days = Math.ceil((new Date(j.deadline).getTime() - Date.now()) / 86_400_000)
              return (
                <li key={j.url + j.sentAt}>
                  <strong>{j.site}</strong>
                  <span className={`chip ${days < 0 ? 'is-late' : 'is-sent'}`}>{days < 0 ? `overdue ${-days} d` : `${days} d left`}</span>
                  <small>
                    {j.to} · sent {fmtDate(j.sentAt)} · {j.url}
                    {j.receipt && (
                      <>
                        {' · '}
                        <a href={`https://solscan.io/tx/${j.receipt}`} target="_blank" rel="noopener noreferrer">
                          receipt ↗
                        </a>
                      </>
                    )}
                  </small>
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </div>
  )
}
