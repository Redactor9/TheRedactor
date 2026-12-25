import { autoSendReady, json } from './_lib/core.js'
import { MIN_HOLD, tokenMint } from './_lib/gate.js'

export function GET(): Response {
  return json({ autoSend: autoSendReady(), gate: tokenMint() !== '', minHold: MIN_HOLD })
}
