/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_TOKEN_MINT?: string
  readonly VITE_TOKEN_TICKER?: string
  readonly VITE_SOLANA_RPC?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
