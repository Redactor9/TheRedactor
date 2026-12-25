import { allow, autoSendReady, cleanEmail, env, json, newCode, readJson, sendOne, sha, sign, verify } from './_lib/core.js'

/**
 * Proves the person controls the email address their requests will be sent from.
 * start: mails a 6-character code. check: trades the code for a 2-hour sending session.
 */
export async function POST(request: Request): Promise<Response> {
  if (!autoSendReady()) return json({ error: 'not_configured' }, 503)
  const body = await readJson(request)
  const email = cleanEmail(body?.email)
  if (!body || !email) return json({ error: 'bad_email' }, 400)

  if (body.action === 'start') {
    if (!(await allow(`redact:code:${sha(email)}`, 3, 900))) return json({ error: 'too_many' }, 429)
    const code = newCode()
    const mail = await sendOne({
      from: `REDACT <${env('MAIL_FROM')}>`,
      to: [email],
      subject: `${code} is your REDACT code`,
      text: `Your REDACT verification code is ${code}\n\nIt expires in 15 minutes. Enter it on the site to let REDACT send removal requests in your name, with replies coming to this address.\n\nIf you did not ask for this, ignore this message: nothing is sent without the code.`,
    })
    if (!mail.ok) return json({ error: 'mail_failed' }, 502)
    return json({ token: sign({ t: 'c', e: email, h: sha(`${code}|${email}|${env('SESSION_SECRET')}`) }, 900) })
  }

  if (body.action === 'check') {
    if (!(await allow(`redact:try:${sha(email)}`, 8, 900))) return json({ error: 'too_many' }, 429)
    const t = verify<{ t: string; e: string; h: string }>(body.token)
    const code = typeof body.code === 'string' ? body.code.trim().toUpperCase() : ''
    if (!t || t.t !== 'c' || t.e !== email || t.h !== sha(`${code}|${email}|${env('SESSION_SECRET')}`)) return json({ error: 'bad_code' }, 400)
    return json({ session: sign({ t: 's', e: email }, 7200) })
  }

  return json({ error: 'bad_action' }, 400)
}
