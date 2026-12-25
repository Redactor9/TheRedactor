import type { Country, Identity, Lang, Target } from './types'

export type Regime = 'gdpr' | 'ukgdpr' | 'ccpa'

const LANG_BY_COUNTRY: Record<Country, Lang> = { US: 'en', UK: 'en', FR: 'fr', ES: 'es', DE: 'de', IT: 'it' }

/**
 * Which law the letter relies on.
 * - EU and UK companies: GDPR / UK GDPR, whoever writes (it follows the controller).
 * - US companies and search engines: the law of the person's residence
 *   (CCPA-style for US residents, GDPR / UK GDPR for European residents).
 */
export function regimeFor(target: Target, id: Identity): Regime {
  const c = target.country === 'GLOBAL' || target.country === 'US' ? id.residence : target.country
  if (c === 'US') return 'ccpa'
  if (c === 'UK') return 'ukgdpr'
  return 'gdpr'
}

export function langFor(target: Target, id: Identity): Lang {
  if (target.country === 'US') return 'en'
  return LANG_BY_COUNTRY[target.country === 'GLOBAL' ? id.residence : target.country]
}

/** The authority named in the letter: the company's own in Europe, otherwise the person's. */
export function regulatorCountry(target: Target, id: Identity): Country {
  return target.country === 'GLOBAL' || target.country === 'US' ? id.residence : target.country
}

export function deadlineDays(regime: Regime): number {
  return regime === 'ccpa' ? 45 : 30
}

export function dueDate(sentAt: string, regime: Regime): Date {
  const d = new Date(sentAt)
  if (regime === 'ccpa') d.setDate(d.getDate() + 45)
  else d.setMonth(d.getMonth() + 1)
  return d
}

export function fullName(id: Identity): string {
  return `${id.firstName} ${id.lastName}`.trim()
}

type Labels = { name: string; aliases: string; emails: string; phones: string; address: string; dob: string; listing: string }

const LABELS: Record<Lang, Labels> = {
  en: { name: 'Full name', aliases: 'Other names used', emails: 'Email address(es)', phones: 'Phone number(s)', address: 'Postal address', dob: 'Date of birth', listing: 'Listing URL' },
  fr: { name: 'Nom complet', aliases: 'Autres noms utilisés', emails: 'Adresse(s) e-mail', phones: 'Téléphone(s)', address: 'Adresse postale', dob: 'Date de naissance', listing: 'URL de la fiche' },
  es: { name: 'Nombre completo', aliases: 'Otros nombres utilizados', emails: 'Correo(s) electrónico(s)', phones: 'Teléfono(s)', address: 'Dirección postal', dob: 'Fecha de nacimiento', listing: 'URL de la ficha' },
  de: { name: 'Vollständiger Name', aliases: 'Weitere verwendete Namen', emails: 'E-Mail-Adresse(n)', phones: 'Telefonnummer(n)', address: 'Postanschrift', dob: 'Geburtsdatum', listing: 'URL des Eintrags' },
  it: { name: 'Nome completo', aliases: 'Altri nomi utilizzati', emails: 'Indirizzo/i e-mail', phones: 'Telefono/i', address: 'Indirizzo postale', dob: 'Data di nascita', listing: 'URL della scheda' },
}

function identifiers(id: Identity, lang: Lang, listingUrl?: string): string {
  const l = LABELS[lang]
  const rows: [string, string][] = [
    [l.name, fullName(id)],
    [l.aliases, id.aliases],
    [l.emails, id.emails],
    [l.phones, id.phones],
    [l.address, id.address],
    [l.dob, id.dob],
    [l.listing, listingUrl ?? ''],
  ]
  return rows
    .filter(([, v]) => v.trim() !== '')
    .map(([k, v]) => `- ${k}: ${v.trim().replace(/\s*\n\s*/g, ', ')}`)
    .join('\n')
}

const DATE_LOCALE: Record<Lang, string> = { en: 'en-GB', fr: 'fr-FR', es: 'es-ES', de: 'de-DE', it: 'it-IT' }
export function fmtDate(d: Date | string, lang: Lang = 'en'): string {
  return new Date(d).toLocaleDateString(DATE_LOCALE[lang], { day: 'numeric', month: 'long', year: 'numeric' })
}

export interface Letter {
  subject: string
  body: string
}

export function buildErasure(target: Target, id: Identity, regulator: string, listingUrl?: string): Letter {
  const regime = regimeFor(target, id)
  const lang = langFor(target, id)
  const name = fullName(id)
  const ids = identifiers(id, lang, listingUrl)

  if (regime === 'ccpa') {
    return {
      subject: `Request to delete and opt out (CCPA) - ${name}`,
      body: `To the Privacy Team, ${target.name}

I am a consumer making a verifiable request under the California Consumer Privacy Act, as amended by the CPRA, and under any other state privacy law that applies to me.

1. Delete. Please delete all personal information you have collected about me and direct your service providers and contractors to do the same (Cal. Civ. Code § 1798.105).
2. Opt out. Do not sell or share my personal information, now or in the future (§ 1798.120).
3. Suppress. Keep only the minimum needed to make sure my record is not re-created or re-listed.
4. Confirm. Please confirm in writing once this is done. The statutory period is 45 days from receipt (§ 1798.130(a)(2)).

Details to locate my records:
${ids}

These details are given only so that you can find and delete my records. Do not use them for any other purpose. If you need more to verify my identity, tell me what is strictly necessary.

If I receive no response within 45 days, I will file a complaint with ${regulator}.

${name}`,
    }
  }

  const uk = regime === 'ukgdpr'

  if (lang === 'fr') {
    return {
      subject: `Demande d'effacement de mes données personnelles (article 17 du RGPD) - ${name}`,
      body: `À l'attention du délégué à la protection des données, ${target.name}

Madame, Monsieur,

En application du Règlement (UE) 2016/679 (RGPD), je vous demande :

1. Effacement (article 17). D'effacer dans les meilleurs délais l'ensemble des données à caractère personnel me concernant, y compris toute fiche publiée ou revendue.
2. Opposition (article 21). De cesser tout traitement de mes données à des fins de prospection, profilage inclus.
3. Notification (article 19). D'informer de cet effacement chaque destinataire auquel mes données ont été communiquées.
4. Confirmation. De me confirmer par écrit la suite donnée dans un délai d'un mois (article 12.3).

Éléments permettant de retrouver mes données :
${ids}

Ces éléments sont fournis uniquement pour localiser et effacer mes données ; ils ne doivent servir à aucune autre fin. Si une vérification d'identité est nécessaire, merci de m'indiquer le strict nécessaire (article 12.6).

Sans réponse dans un délai d'un mois, je saisirai la ${regulator}.

Je vous prie d'agréer, Madame, Monsieur, mes salutations distinguées.

${name}`,
    }
  }

  if (lang === 'es') {
    return {
      subject: `Solicitud de supresión de mis datos personales (artículo 17 del RGPD) - ${name}`,
      body: `A la atención del delegado de protección de datos, ${target.name}

Estimados señores:

En virtud del Reglamento (UE) 2016/679 (RGPD) y de la Ley Orgánica 3/2018, solicito:

1. Supresión (artículo 17). Que supriman sin dilación indebida todos los datos personales que me conciernen, incluida cualquier ficha publicada o cedida a terceros.
2. Oposición (artículo 21). Que cesen todo tratamiento de mis datos con fines de mercadotecnia directa, incluida la elaboración de perfiles.
3. Notificación (artículo 19). Que comuniquen esta supresión a cada destinatario al que se hayan comunicado mis datos.
4. Confirmación. Que me confirmen por escrito las medidas adoptadas en el plazo de un mes (artículo 12.3).

Datos para localizar mis registros:
${ids}

Estos datos se facilitan únicamente para localizar y suprimir mis registros y no deben utilizarse con ningún otro fin. Si necesitan verificar mi identidad, indíquenme lo estrictamente necesario (artículo 12.6).

De no recibir respuesta en el plazo de un mes, presentaré una reclamación ante la ${regulator}.

Atentamente,

${name}`,
    }
  }

  if (lang === 'de') {
    return {
      subject: `Antrag auf Löschung meiner personenbezogenen Daten (Art. 17 DSGVO) - ${name}`,
      body: `An den Datenschutzbeauftragten, ${target.name}

Sehr geehrte Damen und Herren,

gemäß der Verordnung (EU) 2016/679 (DSGVO) fordere ich Sie auf:

1. Löschung (Art. 17). Löschen Sie unverzüglich alle mich betreffenden personenbezogenen Daten, einschließlich veröffentlichter oder weitergegebener Einträge.
2. Widerspruch (Art. 21). Ich widerspreche jeder Verarbeitung meiner Daten zu Zwecken der Direktwerbung einschließlich Profiling.
3. Mitteilung (Art. 19). Unterrichten Sie alle Empfänger, denen meine Daten offengelegt wurden, über diese Löschung.
4. Bestätigung. Bestätigen Sie mir die getroffenen Maßnahmen schriftlich innerhalb eines Monats (Art. 12 Abs. 3).

Angaben zum Auffinden meiner Daten:
${ids}

Diese Angaben dienen ausschließlich dem Auffinden und Löschen meiner Daten und dürfen zu keinem anderen Zweck verwendet werden. Sollte eine Identitätsprüfung nötig sein, teilen Sie mir bitte nur das unbedingt Erforderliche mit (Art. 12 Abs. 6).

Erhalte ich innerhalb eines Monats keine Antwort, werde ich Beschwerde bei der zuständigen Aufsichtsbehörde einlegen (${regulator}).

Mit freundlichen Grüßen

${name}`,
    }
  }

  if (lang === 'it') {
    return {
      subject: `Richiesta di cancellazione dei miei dati personali (art. 17 GDPR) - ${name}`,
      body: `All'attenzione del responsabile della protezione dei dati, ${target.name}

Gentili Signori,

ai sensi del Regolamento (UE) 2016/679 (GDPR) chiedo:

1. Cancellazione (art. 17). Di cancellare senza ingiustificato ritardo tutti i dati personali che mi riguardano, comprese le schede pubblicate o cedute a terzi.
2. Opposizione (art. 21). Di cessare ogni trattamento dei miei dati per finalità di marketing diretto, profilazione inclusa.
3. Notifica (art. 19). Di comunicare la cancellazione a ciascun destinatario cui i miei dati sono stati trasmessi.
4. Conferma. Di confermarmi per iscritto le misure adottate entro un mese (art. 12, par. 3).

Elementi per individuare i miei dati:
${ids}

Questi elementi sono forniti esclusivamente per individuare e cancellare i miei dati e non devono essere usati per altre finalità. Se è necessaria una verifica dell'identità, indicatemi lo stretto necessario (art. 12, par. 6).

In assenza di riscontro entro un mese, presenterò reclamo al ${regulator}.

Distinti saluti,

${name}`,
    }
  }

  const law = uk ? 'the UK GDPR and the Data Protection Act 2018' : 'Regulation (EU) 2016/679 (GDPR)'
  return {
    subject: `Erasure request under Article 17 ${uk ? 'UK GDPR' : 'GDPR'} - ${name}`,
    body: `To the Data Protection Officer, ${target.name}

I am writing to exercise my rights under ${law}.

1. Erasure (Article 17). Please erase all personal data you hold about me without undue delay, including any published or resold listing.
2. Objection (Article 21). Stop processing my data for direct marketing, including profiling.
3. Notification (Article 19). Tell every recipient my data was disclosed to that it has been erased.
4. Confirmation. Confirm in writing what you have done within one month (Article 12(3)).

Details to locate my records:
${ids}

These details are given only so that you can find and erase my records. Do not use them for any other purpose. If you need to verify my identity, tell me what is strictly necessary (Article 12(6)).

If I receive no response within one month, I will complain to ${regulator}.

Yours faithfully,

${name}`,
  }
}

export function buildFollowUp(target: Target, id: Identity, regulator: string, sentAt: string): Letter {
  const regime = regimeFor(target, id)
  const lang = langFor(target, id)
  const name = fullName(id)
  const when = fmtDate(sentAt, lang)

  if (regime === 'ccpa') {
    return {
      subject: `Second notice: request to delete (CCPA) - ${name}`,
      body: `To the Privacy Team, ${target.name}

On ${when} I sent you a request to delete my personal information and to opt out of its sale or sharing under the California Consumer Privacy Act. The 45-day period in Cal. Civ. Code § 1798.130(a)(2) has run and I have had no substantive response.

Please complete the deletion and confirm in writing within 10 days. Failing that, I will file a complaint with ${regulator}.

${name}`,
    }
  }
  if (lang === 'fr') {
    return {
      subject: `Relance : demande d'effacement restée sans réponse - ${name}`,
      body: `À l'attention du délégué à la protection des données, ${target.name}

Madame, Monsieur,

Le ${when}, je vous ai adressé une demande d'effacement de mes données personnelles (articles 17 et 21 du RGPD). Le délai d'un mois prévu à l'article 12.3 est écoulé sans réponse de votre part.

Je vous demande d'y donner suite et de me le confirmer par écrit sous 10 jours. À défaut, je saisirai la ${regulator}.

${name}`,
    }
  }
  if (lang === 'es') {
    return {
      subject: `Reiteración: solicitud de supresión sin respuesta - ${name}`,
      body: `A la atención del delegado de protección de datos, ${target.name}

Estimados señores:

El ${when} les remití una solicitud de supresión de mis datos personales (artículos 17 y 21 del RGPD). El plazo de un mes del artículo 12.3 ha transcurrido sin respuesta.

Les solicito que la atiendan y me lo confirmen por escrito en un plazo de 10 días. En caso contrario, presentaré una reclamación ante la ${regulator}.

${name}`,
    }
  }
  if (lang === 'de') {
    return {
      subject: `Erinnerung: unbeantworteter Löschungsantrag - ${name}`,
      body: `An den Datenschutzbeauftragten, ${target.name}

Sehr geehrte Damen und Herren,

am ${when} habe ich Sie zur Löschung meiner personenbezogenen Daten aufgefordert (Art. 17 und 21 DSGVO). Die Monatsfrist nach Art. 12 Abs. 3 ist ohne Antwort verstrichen.

Bitte kommen Sie dem Antrag nach und bestätigen Sie dies schriftlich binnen 10 Tagen. Andernfalls lege ich Beschwerde bei der zuständigen Aufsichtsbehörde ein (${regulator}).

${name}`,
    }
  }
  if (lang === 'it') {
    return {
      subject: `Sollecito: richiesta di cancellazione senza riscontro - ${name}`,
      body: `All'attenzione del responsabile della protezione dei dati, ${target.name}

Gentili Signori,

il ${when} vi ho inviato una richiesta di cancellazione dei miei dati personali (artt. 17 e 21 GDPR). Il termine di un mese previsto dall'art. 12, par. 3 è trascorso senza riscontro.

Vi chiedo di darvi seguito e di confermarlo per iscritto entro 10 giorni. In caso contrario presenterò reclamo al ${regulator}.

${name}`,
    }
  }
  return {
    subject: `Second notice: unanswered erasure request - ${name}`,
    body: `To the Data Protection Officer, ${target.name}

On ${when} I sent you a request to erase my personal data (Articles 17 and 21 ${regime === 'ukgdpr' ? 'UK GDPR' : 'GDPR'}). The one-month period in Article 12(3) has passed without a response.

Please act on it and confirm in writing within 10 days. Failing that, I will complain to ${regulator}.

${name}`,
  }
}

export function mailto(email: string, letter: Letter): string {
  return `mailto:${email}?subject=${encodeURIComponent(letter.subject)}&body=${encodeURIComponent(letter.body)}`
}
