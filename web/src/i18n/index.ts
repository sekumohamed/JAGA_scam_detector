// Screen language (TBD-11). English is the source; Malay is a DRAFT written for the prototype and not
// yet reviewed by fluent speakers (TBD-12). Strings are looked up by their English text, so anything
// not translated yet simply stays in English. Rule reasons are looked up by rule id, so the rules file
// and the Python and Kotlin analysers do not change.
import ms from './ms.json'

export type ScreenLang = 'en' | 'ms'
let current: ScreenLang = 'en'

export const screenLang = () => current
export function setScreenLang(l: unknown) { current = l === 'ms' ? 'ms' : 'en' }

const UI = ms.ui as Record<string, string>
const REASONS = ms.reasons as Record<string, string>

/** Translate a fixed English string. `{name}` placeholders are filled from vars. */
export function t(en: string, vars: Record<string, string | number> = {}): string {
  const s = current === 'ms' ? UI[en] ?? en : en
  return s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m))
}

/** A rule's reason in the screen language (by rule id); falls back to the English reason. */
export const reasonOf = (r: { id: string; reason: string }) => (current === 'ms' ? REASONS[r.id] ?? r.reason : r.reason)

export const MS_STATUS = ms._status
export const missingReasons = (ids: string[]) => ids.filter((id) => !REASONS[id])

const STEPS = ms.steps as Record<string, string>
/** A playbook's next step in the screen language; falls back to English. */
export const stepOf = (playbook: string, en: string | undefined) => (en && current === 'ms' ? STEPS[playbook] ?? en : en)
