import { useState } from 'react'
import { TOKEN_MINT, TOKEN_TICKER } from './wallet'

/** The token's contract address with a copy button. Renders nothing before launch. */
export default function Ca({ compact = false }: { compact?: boolean }) {
  const [copied, setCopied] = useState(false)
  if (!TOKEN_MINT) return null
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(TOKEN_MINT)
      setCopied(true)
      setTimeout(() => setCopied(false), 1800)
    } catch {
      setCopied(false)
    }
  }
  return (
    <div className={compact ? 'ca ca--compact' : 'ca'}>
      <span className="ca__tag">${TOKEN_TICKER} · CA</span>
      <code className="ca__addr">{TOKEN_MINT}</code>
      <button type="button" className="ca__copy" onClick={copy} aria-label={`Copy the ${TOKEN_TICKER} contract address`}>
        {copied ? 'Copied' : 'Copy'}
      </button>
      <a className="ca__link" href={`https://solscan.io/token/${TOKEN_MINT}`} target="_blank" rel="noopener noreferrer">
        Solscan ↗
      </a>
      <span className="sr-only" aria-live="polite">
        {copied ? 'Contract address copied' : ''}
      </span>
    </div>
  )
}
