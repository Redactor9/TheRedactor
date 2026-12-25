/**
 * Holder gate. Reads the connected wallet's balance of the access token straight
 * from a Solana RPC in the browser. Nothing is signed and nothing is spent.
 *
 * Until VITE_TOKEN_MINT is set (pre-launch) the gate is open for everyone.
 */
export const TOKEN_MINT: string = (import.meta.env.VITE_TOKEN_MINT ?? '').trim()
export const TOKEN_TICKER: string = (import.meta.env.VITE_TOKEN_TICKER ?? 'REDACTOR').trim()
export const MIN_HOLD = 100_000
export const GATE_LIVE = TOKEN_MINT !== ''

const RPCS: string[] = [
  (import.meta.env.VITE_SOLANA_RPC ?? '').trim(),
  'https://solana-rpc.publicnode.com',
  'https://api.mainnet-beta.solana.com',
].filter(Boolean)

interface SolanaProvider {
  connect: (opts?: { onlyIfTrusted?: boolean }) => Promise<{ publicKey: { toString(): string } }>
  disconnect?: () => Promise<void>
  publicKey?: { toString(): string } | null
}

declare global {
  interface Window {
    phantom?: { solana?: SolanaProvider }
    solflare?: SolanaProvider
    backpack?: SolanaProvider
    solana?: SolanaProvider
  }
}

export function getProvider(): SolanaProvider | null {
  return window.phantom?.solana ?? window.solflare ?? window.backpack ?? window.solana ?? null
}

export async function connectWallet(silent = false): Promise<string> {
  const p = getProvider()
  if (!p) throw new Error('NO_WALLET')
  const res = await p.connect(silent ? { onlyIfTrusted: true } : undefined)
  const key = res?.publicKey ?? p.publicKey
  if (!key) throw new Error('NO_KEY')
  return key.toString()
}

export async function disconnectWallet(): Promise<void> {
  try {
    await getProvider()?.disconnect?.()
  } catch {
    /* the wallet may already be disconnected */
  }
}

interface ParsedTokenAccount {
  data?: { parsed?: { info?: { mint?: string; owner?: string; tokenAmount?: { uiAmount: number | null } } } }
}

async function rpcCall<T>(rpc: string, method: string, params: unknown[]): Promise<T> {
  const r = await fetch(rpc, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  })
  const json = (await r.json().catch(() => null)) as { error?: { message: string }; result?: T } | null
  if (!r.ok || !json || json.error || json.result === undefined) throw new Error(json?.error?.message ?? `RPC ${r.status}`)
  return json.result
}

const amountOf = (a: ParsedTokenAccount | null | undefined): number => a?.data?.parsed?.info?.tokenAmount?.uiAmount ?? 0

const ATA_PROGRAM = 'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL'
const TOKEN_PROGRAMS = ['TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA', 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb']

/** The wallet's associated token accounts for the mint, under both token programs. */
async function associatedAccounts(owner: string): Promise<string[]> {
  const { address, getAddressEncoder, getProgramDerivedAddress } = await import('@solana/addresses')
  const enc = getAddressEncoder()
  return Promise.all(
    TOKEN_PROGRAMS.map(async (program) => {
      const [pda] = await getProgramDerivedAddress({
        programAddress: address(ATA_PROGRAM),
        seeds: [enc.encode(address(owner)), enc.encode(address(program)), enc.encode(address(TOKEN_MINT))],
      })
      return pda as string
    }),
  )
}

/**
 * The wallet's balance of the access token, in whole tokens.
 * First asks for every token account of the owner (needs an indexed RPC); public
 * endpoints refuse that call, so it falls back to reading the associated accounts.
 */
export async function getTokenBalance(owner: string): Promise<number> {
  let lastError: unknown = new Error('NO_RPC')
  for (const rpc of RPCS) {
    try {
      const res = await rpcCall<{ value: { account: ParsedTokenAccount }[] }>(rpc, 'getTokenAccountsByOwner', [
        owner,
        { mint: TOKEN_MINT },
        { encoding: 'jsonParsed' },
      ])
      return res.value.reduce((sum, a) => sum + amountOf(a.account), 0)
    } catch (e) {
      lastError = e
    }
    try {
      const res = await rpcCall<{ value: (ParsedTokenAccount | null)[] }>(rpc, 'getMultipleAccounts', [
        await associatedAccounts(owner),
        { encoding: 'jsonParsed' },
      ])
      return res.value
        .filter((a) => a?.data?.parsed?.info?.mint === TOKEN_MINT && a.data.parsed.info.owner === owner)
        .reduce((sum, a) => sum + amountOf(a), 0)
    } catch (e) {
      lastError = e
    }
  }
  throw lastError
}

export function shortKey(k: string): string {
  return `${k.slice(0, 4)}…${k.slice(-4)}`
}

/** Signs a plain-text message with the connected wallet; returns the signature in base64. No transaction is involved. */
export async function signProof(message: string): Promise<string> {
  const p = getProvider() as (SolanaProvider & { signMessage?: (m: Uint8Array, enc?: string) => Promise<{ signature: Uint8Array } | Uint8Array> }) | null
  if (!p?.signMessage) throw new Error('NO_SIGN')
  const res = await p.signMessage(new TextEncoder().encode(message), 'utf8')
  const sig = res instanceof Uint8Array ? res : res.signature
  return btoa(String.fromCharCode(...sig))
}
