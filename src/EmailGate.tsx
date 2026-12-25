import { useState } from 'react'
import { errorText, post } from './api'
import type { Auth } from './api'

/** Proves the email address belongs to the person: a code is mailed, they type it back. */
export default function EmailGate({ defaultEmail, auth, onAuth, idPrefix }: { defaultEmail: string; auth: Auth | null; onAuth: (a: Auth | null) => void; idPrefix: string }) {
  const [email, setEmail] = useState(auth?.email ?? defaultEmail)
  const [code, setCode] = useState('')
  const [token, setToken] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const start = async () => {
    setBusy(true)
    setError('')
    const r = await post('/api/verify', { action: 'start', email })
    setBusy(false)
    if (!r.ok) return setError(errorText(r.data))
    setToken(String(r.data.token))
  }
  const check = async () => {
    setBusy(true)
    setError('')
    const r = await post('/api/verify', { action: 'check', email, code, token })
    setBusy(false)
    if (!r.ok) return setError(errorText(r.data))
    onAuth({ email: email.trim().toLowerCase(), session: String(r.data.session) })
  }
  const reset = () => {
    setToken('')
    setCode('')
    onAuth(null)
  }

  if (auth) {
    return (
      <p className="gatem__ok">
        <span className="chip is-live">verified</span> {auth.email}{' '}
        <button type="button" className="linkbtn" onClick={reset}>
          change
        </button>
      </p>
    )
  }

  return (
    <div className="gatem">
      <div className="auto__row">
        <label htmlFor={`${idPrefix}-email`}>Your email (they answer here, you get a copy)</label>
        <div className="auto__line">
          <input id={`${idPrefix}-email`} type="text" inputMode="email" autoComplete="email" value={email} disabled={token !== ''} onChange={(e) => setEmail(e.target.value)} />
          {token === '' ? (
            <button type="button" className="btn btn--ink" disabled={busy || !email.includes('@')} onClick={() => void start()}>
              {busy ? 'Sending' : 'Email me a code'}
            </button>
          ) : (
            <button type="button" className="btn btn--line" onClick={reset}>
              Change
            </button>
          )}
        </div>
      </div>
      {token !== '' && (
        <div className="auto__row">
          <label htmlFor={`${idPrefix}-code`}>6-character code from that email</label>
          <div className="auto__line">
            <input id={`${idPrefix}-code`} className="codein" type="text" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} />
            <button type="button" className="btn btn--ink" disabled={busy || code.length < 6} onClick={() => void check()}>
              {busy ? 'Checking' : 'Verify'}
            </button>
          </div>
        </div>
      )}
      {error && (
        <p className="sealed__error" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}
