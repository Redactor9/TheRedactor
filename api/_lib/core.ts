import { createHash, createHmac, randomInt, timingSafeEqual } from 'node:crypto'

export const env = (k: string): string => (process.env[k] ?? '').trim()

/** Automatic sending needs a mail provider key, a sender address on a verified domain and a signing secret. */
export const autoSendReady = (): boolean => env('RESEND_API_KEY') !== '' && env('MAIL_FROM') !== '' && env('SESSION_SECRET').length >= 24

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  })
}

export async function readJson(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const text = await request.text()
    if (text.length > 40_000) return null
    const v: unknown = JSON.parse(text)
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null
  } catch {
    return null
  }
}

const b64 = (s: string) => Buffer.from(s, 'utf8').toString('base64url')
const mac = (s: string) => createHmac('sha256', env('SESSION_SECRET')).update(s).digest('base64url')

/** Stateless signed token: payload.signature, with an expiry inside the payload. */
export function sign(payload: Record<string, unknown>, ttlSeconds: number): string {
  const body = b64(JSON.stringify({ ...payload, x: Math.floor(Date.now() / 1000) + ttlSeconds }))
  return `${body}.${mac(body)}`
}

export function verify<T extends Record<string, unknown>>(token: unknown): T | null {
  if (typeof token !== 'string') return null
  const [body, sig] = token.split('.')
  if (!body || !sig) return null
  const a = Buffer.from(sig)
  const b = Buffer.from(mac(body))
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as T & { x?: number }
    if (typeof payload.x !== 'number' || payload.x < Date.now() / 1000) return null
    return payload
  } catch {
    return null
  }
}

export const sha = (s: string): string => createHash('sha256').update(s).digest('hex')

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
export function newCode(): string {
  let out = ''
  for (let i = 0; i < 6; i++) out += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]
  return out
}

export function cleanEmail(v: unknown): string | null {
  if (typeof v !== 'string') return null
  const e = v.trim().toLowerCase()
  return e.length <= 254 && /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(e) ? e : null
}

export interface Mail {
  from: string
  to: string[]
  cc?: string[]
  reply_to?: string
  subject: string
  text: string
}

async function resend(path: string, body: unknown): Promise<{ ok: boolean; status: number; data: unknown }> {
  const r = await fetch(`https://api.resend.com${path}`, {
    method: 'POST',
    headers: { authorization: `Bearer ${env('RESEND_API_KEY')}`, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  return { ok: r.ok, status: r.status, data: await r.json().catch(() => null) }
}

export const sendOne = (mail: Mail) => resend('/emails', mail)
export const sendBatch = (mails: Mail[]) => resend('/emails/batch', mails)

/**
 * Optional Upstash Redis (REST). Used for rate limits and to avoid sending the same
 * request twice. Without it the service still works, with weaker limits.
 */
export async function redis(command: (string | number)[]): Promise<unknown> {
  const url = env('UPSTASH_REDIS_REST_URL') || env('KV_REST_API_URL')
  const token = env('UPSTASH_REDIS_REST_TOKEN') || env('KV_REST_API_TOKEN')
  if (!url || !token) return undefined
  try {
    const r = await fetch(url, { method: 'POST', headers: { authorization: `Bearer ${token}` }, body: JSON.stringify(command) })
    const j = (await r.json()) as { result?: unknown }
    return j.result
  } catch {
    return undefined
  }
}

/** True if the action is allowed; false once `limit` is reached inside the window. Allows everything when Redis is absent. */
export async function allow(key: string, limit: number, windowSeconds: number): Promise<boolean> {
  const n = await redis(['INCR', key])
  if (typeof n !== 'number') return true
  if (n === 1) await redis(['EXPIRE', key, windowSeconds])
  return n <= limit
}
