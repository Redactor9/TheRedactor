import { Connection, Keypair, PublicKey, Transaction, TransactionInstruction } from '@solana/web3.js'
import bs58 from 'bs58'
import { createHash } from 'node:crypto'
import { env } from './core.js'

const MEMO = new PublicKey('MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr')
const rpcs = (): string[] => [env('SOLANA_RPC'), env('VITE_SOLANA_RPC'), 'https://api.mainnet-beta.solana.com', 'https://solana-rpc.publicnode.com'].filter(Boolean)

/** The project's own wallet, used only to pay the network fee of each receipt. */
function signer(): Keypair | null {
  const raw = env('RECEIPT_SECRET_KEY').trim()
  if (!raw) return null
  try {
    return Keypair.fromSecretKey(raw.startsWith('[') ? Uint8Array.from(JSON.parse(raw) as number[]) : bs58.decode(raw))
  } catch {
    return null
  }
}

export const receiptWallet = (): string | null => signer()?.publicKey.toBase58() ?? null

/** What goes on chain: a fingerprint of the letter and when it left. No name, no email, no link. */
export function receiptMemo(letterBody: string, sentAt: string, count = 1): string {
  const print = createHash('sha256').update(`${sentAt}\n${letterBody}`).digest('hex')
  return `REDACT|1|${sentAt}|${count}|${print}`
}

/**
 * Writes the receipt on Solana as a memo. Returns the transaction signature, or null when
 * receipts are off or the network refused: a failed receipt never blocks or undoes a sent request.
 */
export async function writeReceipt(memo: string): Promise<string | null> {
  const payer = signer()
  if (!payer) return null
  for (const url of rpcs()) {
    try {
      const conn = new Connection(url, 'confirmed')
      const tx = new Transaction().add(new TransactionInstruction({ programId: MEMO, keys: [{ pubkey: payer.publicKey, isSigner: true, isWritable: false }], data: Buffer.from(memo, 'utf8') }))
      tx.feePayer = payer.publicKey
      tx.recentBlockhash = (await conn.getLatestBlockhash('confirmed')).blockhash
      tx.sign(payer)
      return await conn.sendRawTransaction(tx.serialize(), { maxRetries: 3 })
    } catch {
      // try the next RPC
    }
  }
  return null
}

/**
 * What the project wallet has receipted (last 1000 transactions, enough for a public counter):
 * how many sends, and how many requests they carried. Only this project's own memos are counted,
 * so a transfer that funds the wallet is not.
 */
export async function receiptCount(): Promise<{ receipts: number; requests: number } | null> {
  const payer = signer()
  if (!payer) return null
  for (const url of rpcs()) {
    try {
      const sigs = await new Connection(url, 'confirmed').getSignaturesForAddress(payer.publicKey, { limit: 1000 })
      let receipts = 0
      let requests = 0
      for (const s of sigs) {
        const m = s.err === null && s.memo ? /REDACT\|1\|[^|]+\|(\d+)\|[0-9a-f]{64}/.exec(s.memo) : null
        if (!m) continue
        receipts += 1
        requests += Math.min(Number(m[1]) || 1, 200)
      }
      return { receipts, requests }
    } catch {
      // try the next RPC
    }
  }
  return null
}
