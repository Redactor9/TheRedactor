import type { Country } from '../types'

export interface Regulator {
  short: string
  /** How the authority is named inside a letter written in the country's own language. */
  native: string
  /** How it is named inside an English letter. */
  english: string
  complaintUrl: string
  law: string
  deadline: string
}

export const REGULATORS: Record<Country, Regulator> = {
  FR: {
    short: 'CNIL',
    native: 'CNIL',
    english: 'the CNIL (the French data protection authority)',
    complaintUrl: 'https://www.cnil.fr/fr/adresser-une-plainte',
    law: 'GDPR Art. 17 + 21',
    deadline: '1 month',
  },
  ES: {
    short: 'AEPD',
    native: 'Agencia Española de Protección de Datos (AEPD)',
    english: 'the AEPD (the Spanish data protection authority)',
    complaintUrl: 'https://sedeaepd.gob.es/sede-electronica/home',
    law: 'GDPR Art. 17 + 21 · LOPDGDD',
    deadline: '1 month',
  },
  UK: {
    short: 'ICO',
    native: "the Information Commissioner's Office (ICO)",
    english: "the Information Commissioner's Office (ICO)",
    complaintUrl: 'https://ico.org.uk/make-a-complaint/',
    law: 'UK GDPR Art. 17 + 21 · DPA 2018',
    deadline: '1 month',
  },
  DE: {
    short: 'State DPA',
    native: 'Landesdatenschutzbehörde',
    english: 'the competent German data protection authority',
    complaintUrl: 'https://www.bfdi.bund.de/DE/Service/Anschriften/Laender/Laender-node.html',
    law: 'GDPR (DSGVO) Art. 17 + 21',
    deadline: '1 month',
  },
  IT: {
    short: 'Garante',
    native: 'Garante per la protezione dei dati personali',
    english: 'the Garante (the Italian data protection authority)',
    complaintUrl: 'https://www.garanteprivacy.it/diritti/come-agire-per-tutelare-i-tuoi-dati-personali/reclamo',
    law: 'GDPR Art. 17 + 21',
    deadline: '1 month',
  },
  US: {
    short: 'CPPA / state AG',
    native: 'the California Privacy Protection Agency or my state Attorney General',
    english: 'the California Privacy Protection Agency or my state Attorney General',
    complaintUrl: 'https://cppa.ca.gov/webapplications/complaint',
    law: 'CCPA/CPRA § 1798.105 + state laws',
    deadline: '45 days',
  },
}
