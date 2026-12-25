import { useMemo, useState } from 'react'
import type { Dispatch, ReactNode, SetStateAction } from 'react'
import AutoSend from './AutoSend'
import type { Auth } from './api'
import { REGULATORS } from './data/regulators'
import { TARGETS } from './data/targets'
import {
  buildErasure,
  buildFollowUp,
  dueDate,
  fmtDate,
  fullName,
  langFor,
  mailto,
  regimeFor,
  regulatorCountry,
} from './letters'
import type { Letter } from './letters'
import { EMPTY, wipeFile } from './storage'
import { CATEGORY_LABEL, COUNTRY_NAMES } from './types'
import type { Country, Exposure, FileState, Identity, Target, TargetCountry, TargetState } from './types'

export const COUNTRIES: Country[] = ['US', 'UK', 'FR', 'ES', 'DE', 'IT']
const ORDER: TargetCountry[] = ['GLOBAL', 'US', 'UK', 'FR', 'ES', 'DE', 'IT']
const DAY = 86_400_000

export function Win({ title, tag, children, id }: { title: string; tag?: string; children: ReactNode; id?: string }) {
  return (
    <section className="win" id={id}>
      <header className="win__bar">
        <b aria-hidden="true" />
        <span>{title}</span>
        <i aria-hidden="true" />
        {tag && <span className="win__tag">{tag}</span>}
      </header>
      <div className="win__body">{children}</div>
    </section>
  )
}

function regulatorName(target: Target, id: Identity): string {
  const reg = REGULATORS[regulatorCountry(target, id)]
  const lang = langFor(target, id)
  return lang === 'en' ? reg.english : reg.native
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    const ta = document.createElement('textarea')
    ta.value = text
    ta.style.position = 'fixed'
    ta.style.opacity = '0'
    document.body.appendChild(ta)
    ta.select()
    const ok = document.execCommand('copy')
    ta.remove()
    return ok
  }
}

function Field({
  label,
  hint,
  value,
  onChange,
  area,
  required,
  autoComplete,
  placeholder,
}: {
  label: string
  hint?: string
  value: string
  onChange: (v: string) => void
  area?: boolean
  required?: boolean
  autoComplete?: string
  placeholder?: string
}) {
  const id = `f-${label.toLowerCase().replace(/[^a-z]+/g, '-')}`
  return (
    <div className={`field${area ? ' field--wide' : ''}`}>
      <label htmlFor={id}>
        {label}
        {required && <em> required</em>}
      </label>
      {area ? (
        <textarea id={id} rows={2} value={value} placeholder={placeholder} autoComplete={autoComplete} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <input id={id} type="text" value={value} placeholder={placeholder} autoComplete={autoComplete} required={required} onChange={(e) => onChange(e.target.value)} />
      )}
      {hint && <small>{hint}</small>}
    </div>
  )
}

function RequestRow({
  target,
  identity,
  state,
  update,
}: {
  target: Target
  identity: Identity
  state: TargetState
  update: (patch: Partial<TargetState>) => void
}) {
  const [copied, setCopied] = useState(false)
  const [showFollowUp, setShowFollowUp] = useState(false)
  const regime = regimeFor(target, identity)
  const reg = REGULATORS[regulatorCountry(target, identity)]
  const regName = regulatorName(target, identity)

  const isRegister = target.category === 'register'
  const letter: Letter =
    showFollowUp && state.sentAt
      ? buildFollowUp(target, identity, regName, state.sentAt)
      : buildErasure(target, identity, regName, state.listingUrl)

  const due = state.sentAt ? dueDate(state.sentAt, regime) : null
  const daysLeft = due ? Math.ceil((due.getTime() - Date.now()) / DAY) : null
  const overdue = daysLeft !== null && daysLeft < 0 && !state.closed

  let status: ReactNode = <span className="chip">draft</span>
  if (state.closed) status = <span className="chip is-live">closed</span>
  else if (overdue) status = <span className="chip is-late">overdue {Math.abs(daysLeft!)} d</span>
  else if (due) status = <span className="chip is-sent">sent · {daysLeft} d left</span>

  return (
    <details className="req">
      <summary>
        <span className="req__name">{target.name}</span>
        <span className="req__meta">
          <span className="chip">{isRegister ? 'register' : target.email ? 'email' : 'web form'}</span>
          {!target.verified && <span className="chip is-note">contact unverified</span>}
          {state.exposure === 'listed' && <span className="chip is-late">listed</span>}
          {status}
        </span>
      </summary>

      <div className="req__body">
        {target.notes && <p className="req__note">{target.notes}</p>}
        {isRegister ? (
          <p className="req__reg">
            This is an official opt-out register, not a broker: there is no letter to send. Sign up on its own page and it blocks listing
            or marketing use at the source.
          </p>
        ) : (
          <>
            {target.email && (
              <p className="req__to">
                <span>To</span> {target.email}
              </p>
            )}
            <p className="req__to">
              <span>Subject</span> {letter.subject}
            </p>
            <pre className="letter" tabIndex={0}>
              {letter.body}
            </pre>
          </>
        )}

        <div className="req__actions">
          {target.email && !isRegister && (
            <a className="btn btn--key" href={mailto(target.email, letter)}>
              Open in mail app
            </a>
          )}
          {target.optout && (
            <a className="btn btn--line" href={target.optout} target="_blank" rel="noopener noreferrer">
              {isRegister ? 'Open the register ↗' : 'Open removal form ↗'}
            </a>
          )}
{!isRegister && (
                    <button
            type="button"
            className="btn btn--line"
            onClick={async () => {
              setCopied(await copyText(`${letter.subject}\n\n${letter.body}`))
              window.setTimeout(() => setCopied(false), 1800)
            }}
          >
            {copied ? 'Copied' : 'Copy letter'}
          </button>
          )}
          {!state.sentAt ? (
            <button type="button" className="btn btn--ink" onClick={() => update({ sentAt: new Date().toISOString() })}>
              Mark as sent
            </button>
          ) : (
            <button type="button" className="btn btn--line" onClick={() => update({ sentAt: undefined, closed: false })}>
              Undo sent
            </button>
          )}
        </div>

        {state.sentAt && due && (
          <div className="req__track">
            <p>
              Sent {fmtDate(state.sentAt)}. Reply due by <strong>{fmtDate(due)}</strong> ({reg.deadline}, {reg.law}).
            </p>
            <div className="req__actions">
              <button type="button" className="btn btn--line" onClick={() => setShowFollowUp((v) => !v)}>
                {showFollowUp ? 'Show first request' : 'Write follow-up'}
              </button>
              <a className="btn btn--line" href={reg.complaintUrl} target="_blank" rel="noopener noreferrer">
                Complain to {reg.short} ↗
              </a>
              <button type="button" className="btn btn--line" onClick={() => update({ closed: !state.closed })}>
                {state.closed ? 'Reopen' : 'They removed me'}
              </button>
            </div>
          </div>
        )}
      </div>
    </details>
  )
}

export default function Desk({
  file,
  setFile,
  gateOpen,
  sealed,
  wallet,
  auth,
  onAuth,
  autoReady,
}: {
  file: FileState
  setFile: Dispatch<SetStateAction<FileState>>
  gateOpen: boolean
  sealed: ReactNode
  wallet: string | null
  auth: Auth | null
  onAuth: (a: Auth | null) => void
  autoReady: boolean
}) {
  const [confirmWipe, setConfirmWipe] = useState(false)

  const setId = (k: keyof Identity) => (v: string) => setFile((f) => ({ ...f, identity: { ...f.identity, [k]: v } }))
  const stateOf = (id: string): TargetState => file.targets[id] ?? { exposure: 'unknown' }
  const updateTarget = (id: string, patch: Partial<TargetState>) =>
    setFile((f) => ({ ...f, targets: { ...f.targets, [id]: { ...(f.targets[id] ?? { exposure: 'unknown' as Exposure }), ...patch } } }))

  const toggleCountry = (c: Country) =>
    setFile((f) => ({ ...f, countries: f.countries.includes(c) ? f.countries.filter((x) => x !== c) : [...f.countries, c] }))

  const scoped = useMemo(
    () => TARGETS.filter((t) => t.country === 'GLOBAL' || file.countries.includes(t.country)),
    [file.countries],
  )
  const groups = ORDER.map((c) => ({ country: c, items: scoped.filter((t) => t.country === c) })).filter((g) => g.items.length > 0)

  const ready = file.identity.firstName.trim() !== '' && file.identity.lastName.trim() !== '' && file.attested
  const queue = scoped.filter((t) => stateOf(t.id).exposure !== 'clear')
  const sent = queue.filter((t) => stateOf(t.id).sentAt).length
  const closed = queue.filter((t) => stateOf(t.id).closed).length
  const listed = scoped.filter((t) => stateOf(t.id).exposure === 'listed').length

  const downloadAll = () => {
    const text = queue
      .filter((t) => t.category !== 'register')
      .map((t) => {
        const l = buildErasure(t, file.identity, regulatorName(t, file.identity), stateOf(t.id).listingUrl)
        return `=== ${t.name} ===\nTo: ${t.email ?? t.optout ?? ''}\nSubject: ${l.subject}\n\n${l.body}\n`
      })
      .join('\n\n')
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }))
    const a = document.createElement('a')
    a.href = url
    a.download = 'redact-requests.txt'
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="desk">
      <Win title="01 · jurisdiction.select" tag={`${file.countries.length} of 6 selected`} id="file">
        <p className="win__lead">
          Pick every country where you have lived, worked or held a phone line. Each one has its own brokers, its own law and its own
          regulator; REDACT loads the right ones.
        </p>
        <div className="juris">
          {COUNTRIES.map((c) => {
            const on = file.countries.includes(c)
            return (
              <button key={c} type="button" className={`juris__card${on ? ' is-on' : ''}`} aria-pressed={on} onClick={() => toggleCountry(c)}>
                <span className="juris__code">{c}</span>
                <span className="juris__name">{COUNTRY_NAMES[c]}</span>
                <span className="juris__law">{REGULATORS[c].law}</span>
                <span className="juris__meta">
                  {TARGETS.filter((t) => t.country === c).length} sources · {REGULATORS[c].deadline} · {REGULATORS[c].short}
                </span>
              </button>
            )
          })}
        </div>
        <div className="field juris__res">
          <label htmlFor="f-residence">Where do you live now?</label>
          <select id="f-residence" value={file.identity.residence} onChange={(e) => setId('residence')(e.target.value)}>
            {COUNTRIES.map((c) => (
              <option key={c} value={c}>
                {COUNTRY_NAMES[c]}
              </option>
            ))}
          </select>
          <small>Decides which law your letters to US brokers and search engines rely on</small>
        </div>
      </Win>

      <Win title="02 · identity.form" tag="stays on this device">
        <p className="win__lead">
          Give what a broker would already have on you. The more identifiers, the fewer "we could not find you" replies. The file lives
          in this browser; it only passes through REDACT at the moment your requests are sent, and no copy is kept.
        </p>
        <div className="fields">
          <Field label="First name" required value={file.identity.firstName} onChange={setId('firstName')} autoComplete="given-name" />
          <Field label="Last name" required value={file.identity.lastName} onChange={setId('lastName')} autoComplete="family-name" />
          <Field label="Other names" hint="Maiden name, former name, spellings" value={file.identity.aliases} onChange={setId('aliases')} />
          <Field label="Date of birth" hint="Optional. Helps brokers tell you from a namesake" value={file.identity.dob} onChange={setId('dob')} placeholder="14 March 1990" />
          <Field label="Email addresses" hint="Comma separated, current and old" value={file.identity.emails} onChange={setId('emails')} autoComplete="email" />
          <Field label="Phone numbers" hint="Comma separated, with country code" value={file.identity.phones} onChange={setId('phones')} autoComplete="tel" />
          <Field label="Postal address" hint="Current, plus past addresses on new lines" area value={file.identity.address} onChange={setId('address')} autoComplete="street-address" />
        </div>

        <label className="attest">
          <input type="checkbox" checked={file.attested} onChange={(e) => setFile((f) => ({ ...f, attested: e.target.checked }))} />
          <span>I am this person, or I act with their written authority. Requests made for someone else without it are refused and can be unlawful.</span>
        </label>
      </Win>

      {!gateOpen ? (
        sealed
      ) : file.countries.length === 0 ? (
        <div className="hold">
          <p>
            <span className="blk">No country selected.</span> Pick at least one in step 01 to load its sources.
          </p>
        </div>
      ) : !ready ? (
        <div className="hold">
          <p>
            <span className="blk">Steps 03 and 04</span> open once the file has a first name, a last name and the declaration above.
          </p>
        </div>
      ) : (
        <>
          <Win title="03 · exposure.scan" tag={`${listed} listed · ${scoped.length} sources`}>
            <p className="win__lead">
              Optional. By default REDACT writes to every source in your countries, found or not: a broker that holds nothing simply says
              so. To narrow it down, look yourself up on a source and mark it "not found" to drop it from the queue.
            </p>
            {groups.map((g) => (
              <div className="scan" key={g.country}>
                <h4>
                  {COUNTRY_NAMES[g.country]} <span>{g.items.length}</span>
                </h4>
                <ul>
                  {g.items.map((t) => {
                    const st = stateOf(t.id)
                    return (
                      <li key={t.id}>
                        <div className="scan__who">
                          <strong>{t.name}</strong>
                          <span className="chip">{CATEGORY_LABEL[t.category]}</span>
                          <p>{t.holds}</p>
                        </div>
                        <div className="scan__do">
                          {t.selfcheck && (
                            <a className="btn btn--line" href={t.selfcheck} target="_blank" rel="noopener noreferrer">
                              Look yourself up ↗
                            </a>
                          )}
                          <div className="seg" role="group" aria-label={`Result for ${t.name}`}>
                            <button type="button" aria-pressed={st.exposure === 'listed'} onClick={() => updateTarget(t.id, { exposure: st.exposure === 'listed' ? 'unknown' : 'listed' })}>
                              Listed
                            </button>
                            <button type="button" aria-pressed={st.exposure === 'clear'} onClick={() => updateTarget(t.id, { exposure: st.exposure === 'clear' ? 'unknown' : 'clear' })}>
                              Not found
                            </button>
                          </div>
                        </div>
                        {st.exposure === 'listed' && (
                          <input
                            className="scan__url"
                            type="url"
                            aria-label={`Listing URL on ${t.name}`}
                            placeholder="Paste the URL of your listing (goes into the letter)"
                            value={st.listingUrl ?? ''}
                            onChange={(e) => updateTarget(t.id, { listingUrl: e.target.value })}
                          />
                        )}
                      </li>
                    )
                  })}
                </ul>
              </div>
            ))}
          </Win>

          <Win title="04 · requests.out" tag={`${sent}/${queue.length} sent · ${closed} closed`}>
            <p className="win__lead">
              One letter per source for {fullName(file.identity)}, in its language and under its law. REDACT sends them all in one go, or
              you can open any of them and send it yourself.
            </p>
            <AutoSend
              ready={autoReady}
              auth={auth}
              onAuth={onAuth}
              identity={file.identity}
              countries={file.countries}
              queue={queue}
              stateOf={stateOf}
              wallet={wallet}
              onSent={(ids, sentAt) =>
                setFile((f) => {
                  const targets = { ...f.targets }
                  for (const id of ids) targets[id] = { ...(targets[id] ?? { exposure: 'unknown' as Exposure }), sentAt }
                  return { ...f, targets }
                })
              }
            />
            <p className="reqs__title">Every request, one by one</p>
            <div className="reqs">
              {queue.map((t) => (
                <RequestRow key={t.id} target={t} identity={file.identity} state={stateOf(t.id)} update={(p) => updateTarget(t.id, p)} />
              ))}
            </div>
            <div className="desk__foot">
              <button type="button" className="btn btn--line" onClick={downloadAll}>
                Download all letters (.txt)
              </button>
            </div>
          </Win>
        </>
      )}

      <div className="desk__wipe">
        {confirmWipe ? (
          <>
            <span>Erase the file and all tracking from this browser?</span>
            <button
              type="button"
              className="btn btn--ink"
              onClick={() => {
                wipeFile()
                setFile(EMPTY)
                setConfirmWipe(false)
              }}
            >
              Yes, wipe it
            </button>
            <button type="button" className="btn btn--line" onClick={() => setConfirmWipe(false)}>
              Keep it
            </button>
          </>
        ) : (
          <button type="button" className="btn btn--line" onClick={() => setConfirmWipe(true)}>
            Wipe this file from the browser
          </button>
        )}
      </div>
    </div>
  )
}
