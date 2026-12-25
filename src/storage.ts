import type { FileState } from './types'

const KEY = 'redact.file.v1'

export const EMPTY: FileState = {
  identity: { firstName: '', lastName: '', aliases: '', emails: '', phones: '', address: '', dob: '', residence: 'US' },
  countries: ['US'],
  attested: false,
  targets: {},
  jobs: [],
}

export function loadFile(): FileState {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return EMPTY
    const parsed = JSON.parse(raw) as Partial<FileState>
    return { ...EMPTY, ...parsed, identity: { ...EMPTY.identity, ...parsed.identity }, jobs: Array.isArray(parsed.jobs) ? parsed.jobs : [] }
  } catch {
    return EMPTY
  }
}

export function saveFile(state: FileState): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(state))
  } catch {
    /* private mode or full storage: the file simply lives for this tab */
  }
}

export function wipeFile(): void {
  try {
    localStorage.removeItem(KEY)
  } catch {
    /* nothing stored */
  }
}
