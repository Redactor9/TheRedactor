import { createPublicKey, verify as edVerify } from 'node:crypto'
import { address, getAddressEncoder, getProgramDerivedAddress } from '@solana/addresses'
import { env } from './core.js'

export const MIN_HOLD = 100_000
export const tokenMint = (): string => env('VITE_TOKEN_MINT')

const ATA_PROGRAM = 'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL'
const TOKEN_PROGRAMS = ['TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA', 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb']

interface Parsed {
  data?: { parsed?: { info?: { mint?: string; owner?: string; tokenAmount?: { uiAmount: number | null } } } }
}

async function rpc<T>(url: string, method: string, params: unknown[]): Promise<T> {
  const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) })
  const j = (await r.json().catch(() => null)) as { error?: { message: string }; result?: T } | null
  if (!r.ok || !j || j.error || j.result === undefined) throw new Error(j?.error?.message ?? `RPC ${r.status}`)
  return j.result
}

export async function balanceOf(owner: string): Promise<number> {
  const mint = tokenMint()
  const rpcs = [env('SOLANA_RPC'), env('VITE_SOLANA_RPC'), 'https://api.mainnet-beta.solana.com', 'https://solana-rpc.publicnode.com'].filter(Boolean)
  const enc = getAddressEncoder()
  const atas = await Promise.all(
    TOKEN_PROGRAMS.map(async (p) => {
      const [pda] = await getProgramDerivedAddress({
        programAddress: address(ATA_PROGRAM),
        seeds: [enc.encode(address(owner)), enc.encode(address(p)), enc.encode(address(mint))],
      })
      return pda as string
    }),
  )
  let last: unknown = new Error('NO_RPC')
  for (const url of rpcs) {
    try {
      const res = await rpc<{ value: { account: Parsed }[] }>(url, 'getTokenAccountsByOwner', [owner, { mint }, { encoding: 'jsonParsed' }])
      return res.value.reduce((s, a) => s + (a.account.data?.parsed?.info?.tokenAmount?.uiAmount ?? 0), 0)
    } catch (e) {
      last = e
    }
    try {
      const res = await rpc<{ value: (Parsed | null)[] }>(url, 'getMultipleAccounts', [atas, { encoding: 'jsonParsed' }])
      return res.value
        .filter((a) => a?.data?.parsed?.info?.mint === mint && a.data.parsed.info.owner === owner)
        .reduce((s, a) => s + (a?.data?.parsed?.info?.tokenAmount?.uiAmount ?? 0), 0)
    } catch (e) {
      last = e
    }
  }
  throw last
}

/** Checks an ed25519 signature made by a Solana wallet over a plain-text message. */
export function signedBy(owner: string, message: string, signatureB64: string): boolean {
  try {
    const raw = Buffer.from(getAddressEncoder().encode(address(owner)))
    const key = createPublicKey({ key: Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), raw]), format: 'der', type: 'spki' })
    return edVerify(null, Buffer.from(message, 'utf8'), key, Buffer.from(signatureB64, 'base64'))
  } catch {
    return false
  }
}
