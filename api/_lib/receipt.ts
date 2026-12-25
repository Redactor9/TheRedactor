import { Connection, Keypair, PublicKey, Transaction, TransactionInstruction } from '@solana/web3.js'
import bs58 from 'bs58'
import { createHash } from 'node:crypto'
import { env } from './core.js'

const MEMO = new PublicKey('MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr')
const rpc = () => env('SOLANA_RPC') || env('VITE_SOLANA_RPC') || 'https://solana-rpc.publicnode.com'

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
  try {
    const conn = new Connection(rpc(), 'confirmed')
    const tx = new Transaction().add(new TransactionInstruction({ programId: MEMO, keys: [{ pubkey: payer.publicKey, isSigner: true, isWritable: false }], data: Buffer.from(memo, 'utf8') }))
    tx.feePayer = payer.publicKey
    tx.recentBlockhash = (await conn.getLatestBlockhash('confirmed')).blockhash
    tx.sign(payer)
    return await conn.sendRawTransaction(tx.serialize(), { maxRetries: 3 })
  } catch {
    return null
  }
}

/** How many receipts the project wallet has written (up to 1000, enough for a public counter). */
export async function receiptCount(): Promise<number | null> {
  const payer = signer()
  if (!payer) return null
  try {
    const sigs = await new Connection(rpc(), 'confirmed').getSignaturesForAddress(payer.publicKey, { limit: 1000 })
    return sigs.filter((s) => s.err === null).length
  } catch {
    return null
  }
}
