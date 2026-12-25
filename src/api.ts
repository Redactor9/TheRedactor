export interface Auth {
  email: string
  session: string
}

export const ERRORS: Record<string, string> = {
  not_configured: 'Automatic sending is not switched on yet. Send by hand for now.',
  bad_email: 'That email address does not look right.',
  too_many: 'Too many attempts. Wait a few minutes and try again.',
  mail_failed: 'The email could not be sent. Try again in a moment.',
  bad_code: 'Wrong or expired code.',
  no_session: 'Your verification expired. Ask for a new code.',
  no_job: 'This request expired. Run the agent on the link again.',
  wallet_proof: 'The wallet signature was not accepted. Reconnect your wallet and try again.',
  not_holder: 'This wallet holds less than the required balance.',
  rpc: 'Solana could not be reached to read your balance. Try again in a moment.',
  bad_identity: 'The agent needs your first name and last name first.',
  no_country: 'Pick at least one country.',
  bad_url: 'That does not look like a public web link. Paste the full address of the page, starting with https://',
  bad_contact: "For safety the agent only writes to a privacy, legal or contact mailbox on the site's own domain.",
  network: 'The agent could not be reached. Check your connection and try again.',
}

export const errorText = (data: Record<string, unknown>): string => ERRORS[String(data.error)] ?? 'Something went wrong. Try again.'

export async function post(path: string, body: unknown): Promise<{ ok: boolean; data: Record<string, unknown> }> {
  try {
    const r = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
    const data = ((await r.json().catch(() => ({}))) ?? {}) as Record<string, unknown>
    return { ok: r.ok, data }
  } catch {
    return { ok: false, data: { error: 'network' } }
  }
}
