import { receiptCount, receiptWallet } from './_lib/receipt.js'

/** Public counter: receipts written on Solana by the project wallet. */
export async function GET(): Promise<Response> {
  const wallet = receiptWallet()
  const count = wallet ? await receiptCount() : null
  return new Response(JSON.stringify({ wallet, receipts: count?.receipts ?? null, requests: count?.requests ?? null }), { headers: { 'content-type': 'application/json', 'cache-control': 'public, s-maxage=60, stale-while-revalidate=300' } })
}
