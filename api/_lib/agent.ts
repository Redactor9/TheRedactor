import { lookup } from 'node:dns/promises'
import { isIP } from 'node:net'
import { TARGETS } from '../../src/data/targets.js'
import type { Country, Target } from '../../src/types.js'

export interface Finding {
  url: string
  host: string
  site: string
  country: Country
  known: boolean
  email: string | null
  form: string | null
  policy: string | null
  nameOnPage: boolean | null
  steps: string[]
}

const UA = 'Mozilla/5.0 (compatible; REDACT-agent/0.3; privacy request preparation)'
const MAX_BYTES = 1_500_000

/** eTLD+1, good enough for the country domains REDACT covers. */
export function baseDomain(host: string): string {
  const p = host.toLowerCase().replace(/\.$/, '').split('.')
  if (p.length <= 2) return p.join('.')
  const second = ['co', 'com', 'org', 'gov', 'ac', 'net', 'gouv'].includes(p[p.length - 2]) && p[p.length - 1].length === 2
  return p.slice(second ? -3 : -2).join('.')
}

function privateAddress(ip: string): boolean {
  const v = ip.toLowerCase().replace(/^::ffff:/, '')
  if (isIP(v) === 4) {
    const [a, b] = v.split('.').map(Number)
    return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || a >= 224
  }
  return v === '::1' || v === '::' || v.startsWith('fc') || v.startsWith('fd') || v.startsWith('fe8') || v.startsWith('fe9') || v.startsWith('fea') || v.startsWith('feb')
}

/** Only public web addresses: the agent must never be steered at an internal host. */
async function publicUrl(raw: string): Promise<URL | null> {
  let u: URL
  try {
    u = new URL(raw)
  } catch {
    return null
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null
  if (u.username || u.password || (u.port && u.port !== '443' && u.port !== '80')) return null
  const host = u.hostname.toLowerCase()
  if (isIP(host.replace(/^\[|\]$/g, '')) || !host.includes('.') || /\.(local|internal|localhost|lan|home|corp)$/.test(host)) return null
  try {
    const addrs = await lookup(host, { all: true })
    if (addrs.length === 0 || addrs.some((a) => privateAddress(a.address))) return null
  } catch {
    return null
  }
  return u
}

async function fetchHtml(raw: string): Promise<{ url: URL; html: string } | null> {
  let next = raw
  for (let hop = 0; hop < 4; hop++) {
    const u = await publicUrl(next)
    if (!u) return null
    let r: Response
    try {
      r = await fetch(u, { redirect: 'manual', signal: AbortSignal.timeout(7000), headers: { 'user-agent': UA, accept: 'text/html,application/xhtml+xml' } })
    } catch {
      return null
    }
    if (r.status >= 300 && r.status < 400 && r.headers.get('location')) {
      next = new URL(r.headers.get('location')!, u).toString()
      continue
    }
    if (!r.ok || !/html|text\/plain/.test(r.headers.get('content-type') ?? '')) return null
    const reader = r.body?.getReader()
    if (!reader) return null
    const chunks: Uint8Array[] = []
    let size = 0
    while (size < MAX_BYTES) {
      const { done, value } = await reader.read()
      if (done) break
      chunks.push(value)
      size += value.length
    }
    void reader.cancel().catch(() => {})
    return { url: u, html: Buffer.concat(chunks).toString('utf8') }
  }
  return null
}

const decode = (s: string) =>
  s
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)))
    .replace(/&amp;/g, '&')
    .replace(/&nbsp;/g, ' ')
    .replace(/&commat;/g, '@')
    .replace(/&period;/g, '.')

const visibleText = (html: string) => decode(html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ')

function emailsIn(html: string): string[] {
  const text = decode(html).replace(/\s*(\[at\]|\(at\)|\{at\}| at )\s*/gi, (m) => (m.trim().length > 2 ? '@' : m)).replace(/\s*(\[dot\]|\(dot\))\s*/gi, '.')
  const found = text.match(/[a-z0-9][a-z0-9._%+-]{0,60}@[a-z0-9-]+(\.[a-z0-9-]+)+/gi) ?? []
  return [...new Set(found.map((e) => e.toLowerCase().replace(/\.$/, '')))].filter((e) => !/\.(png|jpe?g|gif|svg|webp|css|js)$/.test(e) && !/sentry|wixpress|example\.|domain\.|email\.com$/.test(e))
}

const STRONG = /^(dpo|dpd|privacy|privacidad|privacyoffice|datenschutz|dataprotection|data-protection|rgpd|gdpr|protectiondesdonnees|donneespersonnelles|vieprivee|cnil|optout|opt-out|removal|remove|suppression|exercicedesdroits|dsr|dsar|legal|juridique|abuse)/
const WEAK = /^(contact|support|info|hello|help|admin|webmaster|service|kontakt|contacto|contatti|customercare|customerservice|sav|serviceclient|team|office|mail)/

/**
 * Picks the address a privacy request should go to. Only role mailboxes are accepted,
 * and only on the site's own domain unless the mailbox is clearly a privacy desk:
 * the agent must not be usable to mail arbitrary people found on a page.
 */
export function pickEmail(emails: string[], host: string): string | null {
  const base = baseDomain(host)
  let best: { e: string; score: number } | null = null
  for (const e of emails) {
    const [local, domain] = e.split('@')
    const same = baseDomain(domain) === base
    const score = STRONG.test(local) ? (same ? 100 : 60) : WEAK.test(local) && same ? 30 : 0
    if (score > 0 && (!best || score > best.score)) best = { e, score }
  }
  return best?.e ?? null
}

function policyLinks(html: string, page: URL): string[] {
  const out: { href: string; score: number }[] = []
  const re = /<a\b[^>]*href\s*=\s*["']([^"'#]+)["'][^>]*>([\s\S]{0,200}?)<\/a>/gi
  let m: RegExpExecArray | null
  while ((m = re.exec(html)) && out.length < 400) {
    let href: URL
    try {
      href = new URL(decode(m[1]), page)
    } catch {
      continue
    }
    if (!/^https?:$/.test(href.protocol) || baseDomain(href.hostname) !== baseDomain(page.hostname)) continue
    const hay = `${href.pathname} ${m[2].replace(/<[^>]+>/g, ' ')}`.toLowerCase()
    const score =
      (/privacy|privacidad|datenschutz|confidentialit|vie-privee|vieprivee|rgpd|gdpr|donnees-personnelles|protection-des-donnees|riservatezza|dati-personali/.test(hay) ? 3 : 0) +
      (/opt-?out|removal|remove|suppression|do-not-sell|your-rights|vos-droits/.test(hay) ? 3 : 0) +
      (/legal|mentions|impressum|aviso-legal|note-legali|terms|cgu/.test(hay) ? 2 : 0) +
      (/contact|kontakt|contacto|contatti/.test(hay) ? 1 : 0)
    if (score > 0) out.push({ href: href.toString(), score })
  }
  const seen = new Set<string>()
  return out
    .sort((a, b) => b.score - a.score)
    .map((x) => x.href)
    .filter((h) => (seen.has(h) ? false : (seen.add(h), true)))
    .slice(0, 4)
}

const TLD_COUNTRY: Record<string, Country> = { fr: 'FR', es: 'ES', de: 'DE', it: 'IT', uk: 'UK' }

function countryOf(host: string, html: string, fallback: Country): Country {
  const tld = host.split('.').pop() ?? ''
  if (TLD_COUNTRY[tld]) return TLD_COUNTRY[tld]
  const lang = /<html[^>]*\blang\s*=\s*["']?([a-zA-Z-]+)/i.exec(html)?.[1]?.toLowerCase() ?? ''
  if (lang.startsWith('fr')) return 'FR'
  if (lang.startsWith('es')) return 'ES'
  if (lang.startsWith('de')) return 'DE'
  if (lang.startsWith('it')) return 'IT'
  if (lang === 'en-gb') return 'UK'
  if (lang.startsWith('en')) return 'US'
  return fallback
}

function knownTarget(host: string): Target | undefined {
  const base = baseDomain(host)
  const hostOf = (u: string | null | undefined) => {
    try {
      return u ? baseDomain(new URL(u).hostname) : ''
    } catch {
      return ''
    }
  }
  return (
    TARGETS.find((t) => t.category !== 'register' && (hostOf(t.selfcheck) === base || hostOf(t.optout) === base)) ??
    TARGETS.find((t) => t.category !== 'register' && t.email?.split('@')[1] && baseDomain(t.email.split('@')[1]) === base)
  )
}

/** Reads the page the person pasted and works out who must erase it, and how to reach them. */
/** A contact typed by the person is accepted only as a role mailbox on the site's own domain. */
export function acceptableContact(email: string, host: string): boolean {
  const [local, domain] = email.split('@')
  return !!domain && baseDomain(domain) === baseDomain(host) && (STRONG.test(local) || WEAK.test(local))
}

export async function investigate(rawUrl: string, lastName: string, fallback: Country): Promise<Finding | null> {
  const first = await publicUrl(rawUrl)
  if (!first) return null
  const steps: string[] = [`Opening ${first.hostname}`]
  const known = knownTarget(first.hostname)
  const page = await fetchHtml(first.toString())
  const url = page?.url ?? first
  const html = page?.html ?? ''
  const host = url.hostname.replace(/^www\./, '')

  let nameOnPage: boolean | null = null
  if (page) {
    steps.push(`Page read (${Math.round(html.length / 1024)} KB)`)
    if (lastName.length >= 2) {
      nameOnPage = visibleText(html).toLowerCase().includes(lastName.toLowerCase())
      steps.push(nameOnPage ? `"${lastName}" appears on the page` : `"${lastName}" not visible in the page source (it may load later or sit behind a search)`)
    }
  } else {
    steps.push('The site refused automated reading; working from its address')
  }

  if (known) {
    steps.push(`Recognised operator: ${known.name}`)
    steps.push(known.email ? `Privacy desk on file: ${known.email}` : 'This operator only accepts its own removal form')
    return { url: url.toString(), host, site: known.name, country: known.country === 'GLOBAL' ? fallback : known.country, known: true, email: known.email, form: known.optout, policy: known.source ?? null, nameOnPage, steps }
  }

  const title = decode(/<title[^>]*>([\s\S]{0,200}?)<\/title>/i.exec(html)?.[1] ?? '').replace(/\s+/g, ' ').trim()
  const site = (title.split(/\s[|·–—-]\s/).pop() || host).slice(0, 80) || host
  let emails = emailsIn(html)
  let policy: string | null = null
  // Pages the site links to itself, then the usual addresses of a privacy or legal notice.
  const usual = ['/privacy', '/privacy-policy', '/politique-de-confidentialite', '/mentions-legales', '/datenschutz', '/impressum', '/privacidad', '/aviso-legal', '/privacy-policy/', '/legal']
  const seen = new Set<string>()
  const own = page ? policyLinks(html, url) : []
  const candidates = [...own, ...usual.map((p) => `${url.origin}${p}`)]
    .filter((h) => {
      const k = h.replace(/\/$/, '')
      return seen.has(k) ? false : (seen.add(k), true)
    })
    .slice(0, 8)
  const subs = await Promise.all(candidates.map(async (link) => ({ link, sub: await fetchHtml(link) })))
  for (const { link, sub } of subs) {
    if (!sub) continue
    const got = emailsIn(sub.html)
    if (pickEmail(got, host)) {
      steps.push(`Read ${new URL(link).pathname.slice(0, 60)}`)
      policy ??= link
    }
    emails = [...new Set([...emails, ...got])]
  }
  policy ??= subs.find((x) => x.sub && own.includes(x.link))?.link ?? null
  const email = pickEmail(emails, host)
  steps.push(email ? `Privacy contact found: ${email}` : 'No privacy mailbox published; the request must go through their contact page')
  return { url: url.toString(), host, site, country: countryOf(host, html, fallback), known: false, email, form: email ? null : policy, policy, nameOnPage, steps }
}
