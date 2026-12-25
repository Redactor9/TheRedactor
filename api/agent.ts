import { REGULATORS } from '../src/data/regulators.js'
import { buildErasure, fullName, langFor, regimeFor, regulatorCountry } from '../src/letters.js'
import type { Country, Identity, Target } from '../src/types.js'
import { acceptableContact, investigate } from './_lib/agent.js'
import { allow, autoSendReady, cleanEmail, env, json, readJson, redis, sendOne, sha, sign, verify } from './_lib/core.js'
import { MIN_HOLD, balanceOf, signedBy, tokenMint } from './_lib/gate.js'
import { receiptMemo, writeReceipt } from './_lib/receipt.js'

const COUNTRIES: Country[] = ['FR', 'ES', 'UK', 'US', 'DE', 'IT']
const text = (v: unknown, max: number, multiline = false): string => {
  if (typeof v !== 'string') return ''
  const s = multiline ? v.replace(/[^\S\n]+/g, ' ').replace(/\n{2,}/g, '\n') : v.replace(/\s+/g, ' ')
  // eslint-disable-next-line no-control-regex
  return s.replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, '').trim().slice(0, max)
}

function identityFrom(raw: Record<string, unknown>): Identity | null {
  const residence = COUNTRIES.includes(raw.residence as Country) ? (raw.residence as Country) : null
  const id: Identity = {
    firstName: text(raw.firstName, 80),
    lastName: text(raw.lastName, 80),
    aliases: text(raw.aliases, 200),
    emails: text(raw.emails, 300),
    phones: text(raw.phones, 200),
    address: text(raw.address, 500, true),
    dob: text(raw.dob, 40),
    residence: residence ?? 'FR',
  }
  return id.firstName && id.lastName && residence ? id : null
}

interface Job extends Record<string, unknown> {
  t: string
  u: string
  to: string
  n: string
  c: Country
}

const asTarget = (job: { n: string; c: Country; to: string | null }): Target => ({
  id: 'agent',
  name: job.n,
  country: job.c,
  category: 'directory',
  holds: '',
  email: job.to,
  optout: null,
  selfcheck: null,
  notes: '',
  verified: false,
})

function letterFor(target: Target, identity: Identity, url: string) {
  const reg = REGULATORS[regulatorCountry(target, identity)]
  return buildErasure(target, identity, langFor(target, identity) === 'en' ? reg.english : reg.native, url)
}

/**
 * The agent. "investigate" reads the link the person found themselves on and works out
 * who to write to; "send" sends the erasure request for that link in their name.
 * The recipient is fixed by a signed job from the first step and cannot be changed by the browser.
 */
export async function POST(request: Request): Promise<Response> {
  const body = await readJson(request)
  if (!body) return json({ error: 'bad_request' }, 400)
  const identity = identityFrom((body.identity ?? {}) as Record<string, unknown>)
  if (!identity) return json({ error: 'bad_identity' }, 400)

  if (body.action === 'investigate') {
    const ip = (request.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || 'anon'
    if (!(await allow(`redact:look:${sha(ip)}`, 20, 3600))) return json({ error: 'too_many' }, 429)
    const found = await investigate(text(body.url, 600), identity.lastName, identity.residence)
    if (!found) return json({ error: 'bad_url' }, 400)
    // The person may supply the site's privacy address when none is published where the agent can read it.
    const typed = cleanEmail(body.contact)
    if (typed) {
      if (!acceptableContact(typed, found.host)) return json({ error: 'bad_contact' }, 400)
      found.email = typed
      found.form = null
      found.steps.push(`Contact supplied by you: ${typed}`)
    }
    const target = asTarget({ n: found.site, c: found.country, to: found.email })
    const letter = letterFor(target, identity, found.url)
    const regime = regimeFor(target, identity)
    return json({
      ...found,
      law: regime === 'ccpa' ? 'CCPA § 1798.105' : regime === 'ukgdpr' ? 'UK GDPR Art. 17' : 'GDPR Art. 17',
      regulator: REGULATORS[regulatorCountry(target, identity)].short,
      deadline: REGULATORS[regulatorCountry(target, identity)].deadline,
      letter,
      canSend: autoSendReady() && found.email !== null,
      job: found.email && env('SESSION_SECRET').length >= 24 ? sign({ t: 'j', u: found.url, to: found.email, n: found.site, c: found.country }, 3600) : null,
    })
  }

  if (body.action === 'send') {
    if (!autoSendReady()) return json({ error: 'not_configured' }, 503)
    const session = verify<{ t: string; e: string }>(body.session)
    if (!session || session.t !== 's') return json({ error: 'no_session' }, 401)
    const job = verify<Job>(body.job)
    if (!job || job.t !== 'j') return json({ error: 'no_job' }, 400)
    if (body.mandate !== true) return json({ error: 'no_mandate' }, 400)
    const email = session.e

    if (tokenMint() !== '') {
      const w = (body.wallet ?? {}) as Record<string, unknown>
      const owner = text(w.address, 64)
      const message = text(w.message, 300)
      const stamp = Number(/at (\d{10,})$/.exec(message)?.[1] ?? 0)
      if (!owner || !message.includes(email) || Math.abs(Date.now() - stamp) > 600_000 || !signedBy(owner, message, text(w.signature, 200))) return json({ error: 'wallet_proof' }, 403)
      try {
        if ((await balanceOf(owner)) < MIN_HOLD) return json({ error: 'not_holder' }, 403)
      } catch {
        return json({ error: 'rpc' }, 502)
      }
    }

    if (!(await allow(`redact:agent:${sha(email)}`, 15, 86_400))) return json({ error: 'too_many' }, 429)
    const key = `redact:sent:${sha(email)}:${sha(job.u).slice(0, 24)}`
    if ((await redis(['SET', key, '1', 'EX', 2_592_000, 'NX'])) === null) return json({ status: 'already' })

    if (!identity.emails.toLowerCase().includes(email)) identity.emails = identity.emails ? `${email}, ${identity.emails}` : email
    const letter = letterFor(asTarget(job), identity, job.u)
    const name = fullName(identity)
    const mail = await sendOne({
      from: `${name.replace(/[<>"]/g, '')} via REDACT <${env('MAIL_FROM')}>`,
      to: [job.to],
      cc: [email],
      reply_to: email,
      subject: letter.subject,
      text: `${letter.body}\n\n--\nSent through REDACT at the request and on behalf of ${name}, who is copied on this message. Please reply directly to ${email}.`,
    })
    if (!mail.ok) {
      await redis(['DEL', key])
      return json({ error: 'mail_failed' }, 502)
    }
    const sentAt = new Date().toISOString()
    const receipt = await writeReceipt(receiptMemo(letter.body, sentAt))
    return json({ status: 'sent', to: job.to, sentAt, receipt })
  }

  return json({ error: 'bad_action' }, 400)
}
