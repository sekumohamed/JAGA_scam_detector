import rules from '../../../rules/spec/jaga-rules.json'
import langSpec from '../../../rules/spec/langid.json'
import matrix from '../../../rules/support/language_matrix.json'
import { LangId, type LangSpec } from './langid'
import { normalise } from './normalise'

/**
 * Language label and support tier for one checked message (REQ-ML-15, TBD-25). Runs the shared
 * language ID on the MASKED copy, here in the page, in the browser and in the phone app alike.
 * The tier comes from rules/support/language_matrix.json, which only human-written test data can
 * raise; today every language is Unsupported, and the screen says so plainly.
 */
const lid = new LangId(langSpec as LangSpec)
const sms = (rules as { detectors: { sms_speak: Record<string, string> } }).detectors.sms_speak
const NAMES: Record<string, string> = { en: 'English', ms: 'Malay', manglish: 'Manglish', zh: 'Chinese', ta: 'Tamil', mixed: 'Mixed languages', unk: 'Not recognised' }

export function languageOf(masked: string): { cell: string; name: string; tier: string } {
  const { cell } = lid.identify(normalise(masked, sms))
  const row = (matrix as { languages: { lang: string; tier: string }[] }).languages.find(l => l.lang === cell)
  return { cell, name: NAMES[cell] ?? cell, tier: row?.tier ?? 'Unsupported' }
}

