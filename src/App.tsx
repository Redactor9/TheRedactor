import { useCallback, useEffect, useMemo, useState } from 'react'
import Agent from './Agent'
import Ca from './Ca'
import Desk, { COUNTRIES, Win } from './Desk'
import type { Auth } from './api'
import { REGULATORS } from './data/regulators'
import { ROADMAP } from './data/roadmap'
import { TARGETS } from './data/targets'
import { loadFile, saveFile } from './storage'
import { CATEGORY_LABEL, COUNTRY_NAMES } from './types'
import type { Country, FileState } from './types'
import { GATE_LIVE, MIN_HOLD, TOKEN_TICKER, connectWallet, disconnectWallet, getProvider, getTokenBalance, shortKey } from './wallet'

const fmt = (n: number) => n.toLocaleString('en-US')
const host = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}

type WalletStatus = 'idle' | 'connecting' | 'checking' | 'ready' | 'error'

function Logo() {
  return (
    <a className="logo" href="#top" aria-label="REDACT, back to top">
      <span className="logo__mark" aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
      REDACT
    </a>
  )
}

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** Phosphor terminal that runs through the real sources of the selected country. */
function Crt({ country }: { country: Country }) {
  const lines = useMemo(() => TARGETS.filter((t) => t.country === country).slice(0, 7), [country])
  const [tick, setTick] = useState(0)

  useEffect(() => {
    if (reducedMotion()) {
      setTick(999)
      return
    }
    setTick(0)
    const id = window.setInterval(() => setTick((t) => (t > lines.length * 2 + 14 ? 0 : t + 1)), 380)
    return () => window.clearInterval(id)
  }, [country, lines.length])

  const reg = REGULATORS[country]
  const total = TARGETS.filter((t) => t.country === country).length

  return (
    <div className="crtbox" aria-hidden="true">
      <div className="crtbox__screen">
        <p className="crtbox__head">
          REDACT/OS · {COUNTRY_NAMES[country].toUpperCase()} · {reg.law.toUpperCase()}
        </p>
        <p>&gt; loading {total} sources</p>
        <ul>
          {lines.map((t, i) => {
            const shown = tick > i + 1
            const done = tick > lines.length + i + 3
            return (
              <li key={t.id} className={`${shown ? 'is-shown' : ''}${done ? ' is-done' : ''}`}>
                <span>{t.name.toUpperCase()}</span>
                <i />
                <b>{done ? 'REQUEST READY' : 'HOLDS YOUR DATA'}</b>
              </li>
            )
          })}
        </ul>
        <p className={tick > lines.length * 2 + 4 ? 'is-shown crtbox__end' : 'crtbox__end'}>
          &gt; {total} letters written · reply due in {reg.deadline}
          <span className="crtbox__cursor" />
        </p>
      </div>
      <div className="crtbox__chin">
        <span>REDACT</span>
        <i />
      </div>
    </div>
  )
}

export default function App() {
  const [file, setFile] = useState<FileState>(loadFile)
  useEffect(() => saveFile(file), [file])

  const [focus, setFocus] = useState<Country>(() => loadFile().countries[0] ?? 'US')
  const [tab, setTab] = useState<Country>('US')
  const [onPaper, setOnPaper] = useState(false)
  const [auth, setAuth] = useState<Auth | null>(null)
  const [autoReady, setAutoReady] = useState(false)
  const [agentUrl, setAgentUrl] = useState('')
  const [runSignal, setRunSignal] = useState(0)
  const [chain, setChain] = useState<{ wallet: string; requests: number } | null>(null)

  useEffect(() => {
    fetch('/api/stats')
      .then((r) => r.json())
      .then((x: { wallet?: string | null; requests?: number | null }) => {
        if (x.wallet && typeof x.requests === 'number') setChain({ wallet: x.wallet, requests: x.requests })
      })
      .catch(() => undefined)
  }, [])

  useEffect(() => {
    fetch('/api/status')
      .then((r) => r.json())
      .then((x: { autoSend?: boolean }) => setAutoReady(x.autoSend === true))
      .catch(() => setAutoReady(false))
  }, [])

  const [address, setAddress] = useState<string | null>(null)
  const [balance, setBalance] = useState<number | null>(null)
  const [status, setStatus] = useState<WalletStatus>('idle')
  const [error, setError] = useState('')

  useEffect(() => {
    const onScroll = () => {
      const hero = document.getElementById('top')
      setOnPaper(hero ? window.scrollY > hero.offsetHeight - 80 : true)
    }
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    return () => {
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
    }
  }, [])

  const check = useCallback(async (owner: string) => {
    if (!GATE_LIVE) {
      setStatus('ready')
      return
    }
    setStatus('checking')
    try {
      setBalance(await getTokenBalance(owner))
      setStatus('ready')
    } catch {
      setError('Could not read your balance from Solana. Try again in a moment.')
      setStatus('error')
    }
  }, [])

  const connect = useCallback(
    async (silent = false) => {
      setError('')
      if (!getProvider()) {
        if (!silent) {
          setError('No Solana wallet found. Install Phantom, Solflare or Backpack, then reload.')
          setStatus('error')
        }
        return
      }
      setStatus('connecting')
      try {
        const key = await connectWallet(silent)
        setAddress(key)
        await check(key)
      } catch {
        setStatus('idle')
        if (!silent) setError('Connection was cancelled in the wallet.')
      }
    },
    [check],
  )

  useEffect(() => {
    // Reconnect quietly if the wallet already trusts this site.
    const t = window.setTimeout(() => void connect(true), 300)
    return () => window.clearTimeout(t)
  }, [connect])

  const disconnect = async () => {
    await disconnectWallet()
    setAddress(null)
    setBalance(null)
    setStatus('idle')
  }

  const toggleCountry = (c: Country) => {
    setFocus(c)
    setFile((f) => ({ ...f, countries: f.countries.includes(c) ? f.countries.filter((x) => x !== c) : [...f.countries, c] }))
  }
  const setName = (k: 'firstName' | 'lastName') => (v: string) => setFile((f) => ({ ...f, identity: { ...f.identity, [k]: v } }))

  const isHolder = balance !== null && balance >= MIN_HOLD
  const gateOpen = !GATE_LIVE || isHolder
  const busy = status === 'connecting' || status === 'checking'

  const walletButton = address ? (
    <button type="button" className="btn btn--key" onClick={disconnect} title="Disconnect wallet">
      {shortKey(address)}
      {GATE_LIVE && balance !== null && <span className="btn__sub">{fmt(Math.floor(balance))}</span>}
    </button>
  ) : (
    <button type="button" className="btn btn--key" onClick={() => void connect()} disabled={busy}>
      {busy ? 'Connecting' : 'Connect wallet'}
    </button>
  )

  const sealed = (
    <div className="sealed">
      <p className="sealed__stamp">Holders only</p>
      <h3>
        Sending is sealed until this wallet holds {fmt(MIN_HOLD)} ${TOKEN_TICKER}.
      </h3>
      {address && balance !== null ? (
        <p>
          {shortKey(address)} holds {fmt(Math.floor(balance))} ${TOKEN_TICKER}. {fmt(Math.ceil(MIN_HOLD - balance))} more to unseal.
        </p>
      ) : (
        <p>Connect a Solana wallet. The balance is read from the chain; nothing is signed and nothing is spent.</p>
      )}
      <div className="sealed__actions">
        {walletButton}
        {address && (
          <button type="button" className="btn btn--line" onClick={() => void check(address)} disabled={busy}>
            {status === 'checking' ? 'Reading' : 'Check again'}
          </button>
        )}
      </div>
      {error && (
        <p className="sealed__error" role="alert">
          {error}
        </p>
      )}
    </div>
  )

  const total = TARGETS.length
  const selectedCount = TARGETS.filter((t) => t.country === 'GLOBAL' || file.countries.includes(t.country)).length
  const tabTargets = TARGETS.filter((t) => t.country === tab)
  const engines = TARGETS.filter((t) => t.country === 'GLOBAL')
  const ticker = TARGETS.map((t) => t.name)

  return (
    <>
      <a className="skip" href="#desk">
        Skip to the tool
      </a>

      <nav className={`nav${onPaper ? ' is-paper' : ''}`} aria-label="Main">
        <Logo />
        <div className="nav__links">
          <a href="#agent">The agent</a>
          <a href="#how">How it works</a>
          <a href="#desk">Country sweep</a>
          <a href="#coverage">Coverage</a>
          <a href="#access">Access</a>
          <a href="#roadmap">Roadmap</a>
          <a href="/whitepaper.pdf" target="_blank" rel="noopener noreferrer">
            White paper ↗
          </a>
          <a href="#faq">FAQ</a>
          <a href="https://x.com/Redactf4ryou" target="_blank" rel="noopener noreferrer">
            X ↗
          </a>
          <a href="https://github.com/Redactor9/TheRedactor" target="_blank" rel="noopener noreferrer">
            GitHub ↗
          </a>
        </div>
        {walletButton}
      </nav>

      <main>
        <header className="hero" id="top">
          <div className="hero__bars" aria-hidden="true">
            {[62, 88, 41, 95, 73, 30, 84, 57, 92, 66, 79, 48, 90, 36, 71, 85].map((w, i) => (
              <i key={i} style={{ width: `${w}%` }} />
            ))}
          </div>

          <div className="hero__inner">
            <div className="hero__copy">
              <p className="eyebrow">The first identity removal agent on Solana</p>
              <h1>
                Take your name <em>off</em> the internet.
              </h1>
              <p className="hero__sub">
                Paste the link where you found yourself. The REDACT agent reads the page, finds who runs it, writes the legal erasure
                request and emails it in your name. The law gives them 30 to 45 days.
              </p>
              <Ca compact />

              <form
                className="start"
                onSubmit={(e) => {
                  e.preventDefault()
                  const hasLink = agentUrl.trim().length > 7
                  document.getElementById(hasLink ? 'agent' : 'desk')?.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth' })
                  if (hasLink) setRunSignal((n) => n + 1)
                }}
              >
                <div className="start__names">
                  <label>
                    <span>First name</span>
                    <input type="text" autoComplete="given-name" value={file.identity.firstName} onChange={(e) => setName('firstName')(e.target.value)} />
                  </label>
                  <label>
                    <span>Last name</span>
                    <input type="text" autoComplete="family-name" value={file.identity.lastName} onChange={(e) => setName('lastName')(e.target.value)} />
                  </label>
                </div>
                <label className="start__link">
                  <span>Link where you found yourself</span>
                  <input type="text" inputMode="url" placeholder="https://..." value={agentUrl} onChange={(e) => setAgentUrl(e.target.value)} />
                </label>
                <p className="start__or">No link? Pick countries and the agent sweeps every broker there.</p>
                <div className="start__keys" role="group" aria-label="Countries to clean">
                  {COUNTRIES.map((c) => (
                    <button
                      key={c}
                      type="button"
                      className={`key${file.countries.includes(c) ? ' is-on' : ''}`}
                      aria-pressed={file.countries.includes(c)}
                      aria-label={COUNTRY_NAMES[c]}
                      title={COUNTRY_NAMES[c]}
                      onClick={() => toggleCountry(c)}
                    >
                      {c}
                    </button>
                  ))}
                </div>
                <div className="start__go">
                  <button type="submit" className="btn btn--key btn--lg">
                    Send the agent <span className="chev" aria-hidden="true">›</span>
                  </button>
                  <span className="start__count">
                    {file.countries.length === 0
                      ? 'Pick a country'
                      : `${selectedCount} brokers on file in ${file.countries.length} ${file.countries.length === 1 ? 'country' : 'countries'}`}
                  </span>
                </div>
              </form>
            </div>

            <Crt country={focus} />
          </div>
        </header>
        <div className="seam" aria-hidden="true" />

        <section className="steps3" aria-label="How it works in three steps">
          <div>
            <strong>1</strong>
            <h3>Paste the link</h3>
            <p>The page where your name, address or phone shows up. Add your name so the agent knows who to erase.</p>
          </div>
          <div>
            <strong>2</strong>
            <h3>The agent hunts</h3>
            <p>It reads the page, identifies who runs the site, finds their privacy desk and picks the law that binds them.</p>
          </div>
          <div>
            <strong>3</strong>
            <h3>It sends. They erase.</h3>
            <p>The request leaves in your name with the link inside. You are in copy, and the legal clock starts.</p>
          </div>
        </section>

        {ticker.length > 0 && (
          <div className="ticker" aria-hidden="true">
            <div className="ticker__track">
              {[...ticker, ...ticker].map((n, i) => (
                <span key={i}>{n}</span>
              ))}
            </div>
          </div>
        )}

        <section className="agentsec" id="agent">
          <div className="agentsec__head">
            <p className="eyebrow">The agent</p>
            <h2>Found yourself somewhere? Give it the link.</h2>
            <p className="lead">
              One link in, one legal request out. No forms to hunt down, no law to look up, no letter to write. For a whole country at
              once, use the sweep further down.
            </p>
          </div>
          <Agent
            identity={file.identity}
            setName={(k, v) => setName(k)(v)}
            auth={auth}
            onAuth={setAuth}
            wallet={address}
            url={agentUrl}
            setUrl={setAgentUrl}
            runSignal={runSignal}
            jobs={file.jobs}
            onJob={(j) => setFile((f) => ({ ...f, jobs: [j, ...f.jobs].slice(0, 50) }))}
            locked={!gateOpen}
          />
          {!gateOpen && sealed}
          {chain && (
            <p className="chainline">
              {chain.requests > 0 && (
                <>
                  <strong>{fmt(chain.requests)}</strong> erasure {chain.requests === 1 ? 'request' : 'requests'} sent, each one receipted on
                  Solana.{' '}
                </>
              )}
              Every request the agent sends leaves a dated fingerprint on chain, with no personal data in it.{' '}
              <a href={`https://solscan.io/account/${chain.wallet}`} target="_blank" rel="noopener noreferrer">
                See the receipts ↗
              </a>
            </p>
          )}
        </section>

        <section className="vision">
          <p className="crt">
            Your identity is a product. They sell it by the thousand. <span>Pull it off the shelf.</span>
          </p>
          <div className="stats">
            <div>
              <strong>{total}</strong>
              <span>brokers, directories and search engines hit in one run</span>
            </div>
            <div>
              <strong>6</strong>
              <span>countries, 5 languages</span>
            </div>
            <div>
              <strong>30</strong>
              <span>days the law gives them in Europe, 45 in the US</span>
            </div>
            <div>
              <strong>0</strong>
              <span>copies of your file kept on our side</span>
            </div>
          </div>
        </section>

        <section className="how" id="how">
          <div className="how__head">
            <p className="eyebrow">Procedure</p>
            <h2>You click once. The law does the rest.</h2>
          </div>
          <ol className="sheet">
            <li>
              <span>01</span>
              <b>Link or country</b>
              <p>
                Paste one link and the agent goes after that site. Or pick the US, the UK, France, Spain, Germany or Italy and it goes after
                every broker on file there.
              </p>
            </li>
            <li>
              <span>02</span>
              <b>Tell it who you are</b>
              <p>Name, former names, emails, phones, addresses. It is stored in your browser. There is no account and no database behind it.</p>
            </li>
            <li>
              <span>03</span>
              <b>The agent sends</b>
              <p>
                Verify your email with a code, tick the mandate, press once. Each site gets its request in its own language, signed with
                your name, with the link and you in copy.
              </p>
            </li>
            <li>
              <span>04</span>
              <b>They erase, or they answer for it</b>
              <p>
                REDACT counts the days on every request. When a deadline runs out it writes the follow-up and hands you the regulator's
                complaint form.
              </p>
            </li>
          </ol>
        </section>

        <section className="tool" id="desk">
          <div className="tool__head">
            <p className="eyebrow">Country sweep</p>
            <h2>No link? Hit them all.</h2>
            {!GATE_LIVE && (
              <p className="chip is-note">
                Pre-launch: open access. The {fmt(MIN_HOLD)} ${TOKEN_TICKER} holder gate switches on when the token goes live on Solana.
              </p>
            )}
          </div>
          <Desk file={file} setFile={setFile} gateOpen={gateOpen} sealed={sealed} wallet={address} auth={auth} onAuth={setAuth} autoReady={autoReady} />
        </section>

        <section className="coverage" id="coverage">
          <p className="eyebrow">Coverage</p>
          <h2>Six jurisdictions, each with its own lever.</h2>

          <div className="tabs" role="tablist" aria-label="Country">
            {COUNTRIES.map((c) => (
              <button key={c} type="button" role="tab" aria-selected={tab === c} className={`key key--paper${tab === c ? ' is-on' : ''}`} onClick={() => setTab(c)}>
                {c}
              </button>
            ))}
          </div>

          <Win title={`coverage/${tab.toLowerCase()}.txt`} tag={`${tabTargets.length} sources`}>
            <div className="cov">
              <div className="cov__facts">
                <h3>{COUNTRY_NAMES[tab]}</h3>
                <dl>
                  <div>
                    <dt>Legal basis</dt>
                    <dd>{REGULATORS[tab].law}</dd>
                  </div>
                  <div>
                    <dt>They must answer in</dt>
                    <dd>{REGULATORS[tab].deadline}</dd>
                  </div>
                  <div>
                    <dt>If they do not</dt>
                    <dd>
                      <a href={REGULATORS[tab].complaintUrl} target="_blank" rel="noopener noreferrer">
                        Complain to {REGULATORS[tab].short} ↗
                      </a>
                    </dd>
                  </div>
                </dl>
              </div>
              <ul className="cov__list">
                {tabTargets.map((t) => (
                  <li key={t.id}>
                    <strong>{t.name}</strong>
                    <span className="chip">{CATEGORY_LABEL[t.category]}</span>
                    <span className="cov__via">
                      {t.email ? (
                        t.email
                      ) : t.optout ? (
                        <a href={t.optout} target="_blank" rel="noopener noreferrer">
                          {host(t.optout)} ↗
                        </a>
                      ) : (
                        'by post'
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </Win>
          {engines.length > 0 && (
            <p className="cov__note">
              Every file also includes {engines.map((t) => t.name).join(', ')}: removing a broker listing does not clear the search result that
              points to it.
            </p>
          )}
        </section>

        <section className="access" id="access">
          <div>
            <p className="eyebrow">Access · Solana</p>
            <h2>
              Hold {fmt(MIN_HOLD)} ${TOKEN_TICKER}. Erase yourself for good.
            </h2>
            <p className="lead">
              Removal services bill you every month, forever. REDACT has no subscription and no checkout: access is a balance. A wallet
              holding {fmt(MIN_HOLD)} ${TOKEN_TICKER} on Solana unseals automatic sending in all six countries, and you can run it again
              every time the brokers re-list you.
            </p>
            <Ca />
            <ol className="sheet sheet--tight">
              <li>
                <span>A</span>
                <b>No transaction</b>
                <p>REDACT reads your balance and asks for one signed message to prove the wallet is yours. Nothing is ever moved.</p>
              </li>
              <li>
                <span>B</span>
                <b>Nothing spent</b>
                <p>Tokens stay in your wallet. Sell below the threshold and the agent stops sending.</p>
              </li>
              <li>
                <span>C</span>
                <b>Wallet and file stay apart</b>
                <p>Your identity file is not stored on our side, so it is never tied to your address in a database.</p>
              </li>
            </ol>
          </div>
          <Win title="gate.status" tag="solana">
            <div className="gate">
              <p className="gate__num">{fmt(MIN_HOLD)}</p>
              <p className="gate__unit">${TOKEN_TICKER} to unseal</p>
              <dl>
                <div>
                  <dt>Gate</dt>
                  <dd>{GATE_LIVE ? 'live' : 'pre-launch, open'}</dd>
                </div>
                <div>
                  <dt>Wallet</dt>
                  <dd>{address ? shortKey(address) : 'not connected'}</dd>
                </div>
                <div>
                  <dt>Balance</dt>
                  <dd>{GATE_LIVE ? (balance !== null ? fmt(Math.floor(balance)) : 'unknown') : 'not checked yet'}</dd>
                </div>
                <div>
                  <dt>Desk</dt>
                  <dd>{gateOpen ? 'unsealed' : 'sealed'}</dd>
                </div>
              </dl>
              {walletButton}
              {error && (
                <p className="sealed__error" role="alert">
                  {error}
                </p>
              )}
            </div>
          </Win>
        </section>

        <section className="road" id="roadmap">
          <p className="eyebrow">Roadmap</p>
          <h2>What is shipped, what comes next.</h2>
          <ol className="road__grid">
            {ROADMAP.map((ph) => (
              <li key={ph.label} className={`road__col road__col--${ph.state}`}>
                <p className="road__tag">{ph.label}</p>
                <h3>{ph.title}</h3>
                <ul>
                  {ph.items.map((it) => (
                    <li key={it.text} className={it.done ? 'is-done' : undefined}>
                      <span className="road__mark" aria-hidden="true" />
                      <span>
                        {it.text}
                        {it.done && <span className="sr-only"> (done)</span>}
                      </span>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ol>
        </section>

        <section className="faq" id="faq">
          <p className="eyebrow">Fine print</p>
          <h2>What it does, and what it does not.</h2>
          <div className="faq__list">
            <details>
              <summary>What does the agent actually do?</summary>
              <p>
                It opens the link you paste, works out who operates the site, looks for the mailbox that handles privacy requests (from
                REDACT's own list of brokers, or by reading the site's privacy and legal pages), picks the law that applies and writes the
                erasure request with your link in it. Once you have verified your email and ticked the mandate, it sends the request in
                your name, with you in copy. It is an automated program, not a person.
              </p>
            </details>
            <details>
              <summary>What if the agent finds no contact?</summary>
              <p>
                Some sites block robots or only take requests through a form. The agent then hands you the finished request and the right
                page, or you type the privacy address you can see on the site. For safety it only writes to a privacy, legal or contact
                mailbox on the site's own domain, never to an arbitrary address.
              </p>
            </details>
            <details>
              <summary>Where does my identity go?</summary>
              <p>
                Your file is kept in this browser. When you press send, it travels to REDACT's server, which writes the letters and hands
                them to its email provider for delivery to the brokers. REDACT keeps no copy of the file; the email provider keeps delivery
                logs, like any mail service. "Wipe this file" clears your browser.
              </p>
            </details>
            <details>
              <summary>Can I use it on somebody else?</summary>
              <p>
                Only with their written authority, for example a parent or a client. Requests go out with the verified email of the person
                who sends them in copy, and REDACT has no search of its own: it only removes.
              </p>
            </details>
            <details>
              <summary>Will everything disappear?</summary>
              <p>
                No tool can promise that. Brokers must act on a valid request, and most do within the deadline, but court records, press
                articles and posts on social networks follow other rules. Some brokers re-list from fresh sources, so run the scan again
                every few months.
              </p>
            </details>
            <details>
              <summary>I live outside California. Does the US letter still work?</summary>
              <p>
                The CCPA formally protects California residents, and a growing list of states have their own deletion rights. The letter
                invokes both. Most large US brokers honour removal requests from any US resident, some only for the states that force them
                to.
              </p>
            </details>
            <details>
              <summary>Is this legal advice?</summary>
              <p>No. REDACT is a writing and tracking tool built on public law. For a dispute, talk to a lawyer or your regulator.</p>
            </details>
          </div>
        </section>
      </main>

      <div className="seam seam--up" aria-hidden="true" />
      <footer className="foot">
        <h2>
          Be harder <em>to find</em>.
        </h2>
        <a className="btn btn--key btn--lg" href="#agent">
          Send the agent <span className="chev" aria-hidden="true">›</span>
        </a>
        <a className="foot__x" href="https://x.com/Redactf4ryou" target="_blank" rel="noopener noreferrer">
          Follow @Redactf4ryou on X ↗
        </a>
        <a className="foot__x" href="https://github.com/Redactor9/TheRedactor" target="_blank" rel="noopener noreferrer">
          Read the code on GitHub ↗
        </a>
            <a className="foot__x" href="/whitepaper.pdf" target="_blank" rel="noopener noreferrer">
              Read the white paper ↗
            </a>
        <Ca />
        <p className="foot__legal">
          <Logo /> · Removal requests for the United States, the United Kingdom, France, Spain, Germany and Italy · Not a law firm · No
          copy of your file is kept
        </p>
      </footer>
    </>
  )
}
