import { REGULATORS } from '../src/data/regulators.js'
import { TARGETS } from '../src/data/targets.js'
import { buildErasure, fullName, langFor, regulatorCountry } from '../src/letters.js'
import type { Country, Identity } from '../src/types.js'
import { allow, autoSendReady, env, json, readJson, redis, sendBatch, sha, verify } from './_lib/core.js'
import type { Mail } from './_lib/core.js'
import { MIN_HOLD, balanceOf, signedBy, tokenMint } from './_lib/gate.js'
import { receiptMemo, writeReceipt } from './_lib/receipt.js'

const COUNTRIES: Country[] = ['FR', 'ES', 'UK', 'US', 'DE', 'IT']
const text = (v: unknown, max: number, multiline = false): string => {
  if (typeof v !== 'string') return ''
  const s = multiline ? v.replace(/[^\S\n]+/g, ' ').replace(/\n{2,}/g, '\n') : v.replace(/\s+/g, ' ')
  // eslint-disable-next-line no-control-regex
  return s.replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, '').trim().slice(0, max)
}

/**
 * Sends the erasure requests in the person's name.
 * Recipients come only from REDACT's own source list, never from the request. Every
 * message is copied to the person's verified address, which is also the reply address.
 */
export async function POST(request: Request): Promise<Response> {
  if (!autoSendReady()) return json({ error: 'not_configured' }, 503)
  const body = await readJson(request)
  const session = verify<{ t: string; e: string }>(body?.session)
  if (!body || !session || session.t !== 's') return json({ error: 'no_session' }, 401)
  const email = session.e
  if (body.mandate !== true) return json({ error: 'no_mandate' }, 400)

  // Holder gate, enforced here as well as in the browser once the token is live.
  if (tokenMint() !== '') {
    const w = (body.wallet ?? {}) as Record<string, unknown>
    const owner = text(w.address, 64)
    const message = text(w.message, 300)
    const stamp = Number(/at (\d{10,})$/.exec(message)?.[1] ?? 0)
    if (!owner || !message.includes(email) || Math.abs(Date.now() - stamp) > 600_000 || !signedBy(owner, message, text(w.signature, 200))) {
      return json({ error: 'wallet_proof' }, 403)
    }
    try {
      if ((await balanceOf(owner)) < MIN_HOLD) return json({ error: 'not_holder' }, 403)
    } catch {
      return json({ error: 'rpc' }, 502)
    }
  }

  const raw = (body.identity ?? {}) as Record<string, unknown>
  const residence = COUNTRIES.includes(raw.residence as Country) ? (raw.residence as Country) : null
  const identity: Identity = {
    firstName: text(raw.firstName, 80),
    lastName: text(raw.lastName, 80),
    aliases: text(raw.aliases, 200),
    emails: text(raw.emails, 300),
    phones: text(raw.phones, 200),
    address: text(raw.address, 500, true),
    dob: text(raw.dob, 40),
    residence: residence ?? 'FR',
  }
  if (!identity.firstName || !identity.lastName || !residence) return json({ error: 'bad_identity' }, 400)
  // The verified address always appears in the letter: it is how the broker matches and answers.
  if (!identity.emails.toLowerCase().includes(email)) identity.emails = identity.emails ? `${email}, ${identity.emails}` : email

  const countries = Array.isArray(body.countries) ? COUNTRIES.filter((c) => (body.countries as unknown[]).includes(c)) : []
  const only = new Set(Array.isArray(body.only) ? (body.only as unknown[]).filter((x): x is string => typeof x === 'string') : [])
  const listing = (body.listing && typeof body.listing === 'object' ? body.listing : {}) as Record<string, unknown>
  if (countries.length === 0) return json({ error: 'no_country' }, 400)

  if (!(await allow(`redact:send:${sha(email)}`, 3, 86_400))) return json({ error: 'too_many' }, 429)

  const targets = TARGETS.filter(
    (t) => t.email && t.category !== 'register' && t.country !== 'GLOBAL' && countries.includes(t.country) && only.has(t.id),
  )

  const results: { id: string; status: 'sent' | 'already' | 'failed' }[] = []
  const mails: Mail[] = []
  const queued: string[] = []
  const name = fullName(identity)

  for (const t of targets) {
    // One request per person and source every 30 days (when Redis is available).
    const fresh = await redis(['SET', `redact:sent:${sha(email)}:${t.id}`, '1', 'EX', 2_592_000, 'NX'])
    if (fresh === null) {
      results.push({ id: t.id, status: 'already' })
      continue
    }
    const reg = REGULATORS[regulatorCountry(t, identity)]
    const url = text(listing[t.id], 300)
    const letter = buildErasure(t, identity, langFor(t, identity) === 'en' ? reg.english : reg.native, /^https?:\/\//.test(url) ? url : undefined)
    mails.push({
      from: `${name.replace(/[<>"]/g, '')} via REDACT <${env('MAIL_FROM')}>`,
      to: [t.email!],
      cc: [email],
      reply_to: email,
      subject: letter.subject,
      text: `${letter.body}\n\n--\nSent through REDACT at the request and on behalf of ${name}, who is copied on this message. Please reply directly to ${email}.`,
    })
    queued.push(t.id)
  }

  if (mails.length > 0) {
    const sent = await sendBatch(mails)
    for (const id of queued) results.push({ id, status: sent.ok ? 'sent' : 'failed' })
    if (!sent.ok) await Promise.all(queued.map((id) => redis(['DEL', `redact:sent:${sha(email)}:${id}`])))
  }

  const sentAt = new Date().toISOString()
  const count = results.filter((r) => r.status === 'sent').length
  // One receipt for the whole batch: the fingerprint covers every letter that left.
  const receipt = count > 0 ? await writeReceipt(receiptMemo(mails.map((m) => m.text).join('\n'), sentAt, count)) : null
  return json({ sentAt, email, results, receipt })
}
