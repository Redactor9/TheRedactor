export type Country = 'US' | 'UK' | 'FR' | 'ES' | 'DE' | 'IT'
export type TargetCountry = Country | 'GLOBAL'
export type Lang = 'en' | 'fr' | 'es' | 'de' | 'it'
export type Category = 'people-search' | 'data-broker' | 'directory' | 'credit-agency' | 'search-engine' | 'register'

export interface Target {
  id: string
  name: string
  country: TargetCountry
  category: Category
  holds: string
  email: string | null
  optout: string | null
  selfcheck: string | null
  notes: string
  verified: boolean
  source?: string
}

export interface Identity {
  firstName: string
  lastName: string
  aliases: string
  emails: string
  phones: string
  address: string
  dob: string
  residence: Country
}

export type Exposure = 'unknown' | 'listed' | 'clear'

export interface TargetState {
  exposure: Exposure
  listingUrl?: string
  sentAt?: string
  closed?: boolean
}

export interface AgentJob {
  url: string
  site: string
  to: string
  sentAt: string
  deadline: string
  receipt?: string
}

export interface FileState {
  identity: Identity
  countries: Country[]
  attested: boolean
  targets: Record<string, TargetState>
  jobs: AgentJob[]
}

export const COUNTRY_NAMES: Record<TargetCountry, string> = {
  US: 'United States',
  UK: 'United Kingdom',
  FR: 'France',
  ES: 'Spain',
  DE: 'Germany',
  IT: 'Italy',
  GLOBAL: 'Search engines',
}

export const CATEGORY_LABEL: Record<Category, string> = {
  'people-search': 'people search',
  'data-broker': 'data broker',
  directory: 'directory',
  'credit-agency': 'credit agency',
  'search-engine': 'search engine',
  register: 'opt-out register',
}
