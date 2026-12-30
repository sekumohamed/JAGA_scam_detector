// Shapes returned by the bridge (android/.../ui/WebBridge.kt, or web/browserBridge.ts). All offsets are Unicode
// code points in the MASKED text.

export type Category = 'INSUFFICIENT' | 'CAUTION' | 'ELEVATED' | 'HIGH' | 'CRITICAL'
export type Lang = 'en' | 'ms'
export type Span = [number, number, string]

export interface AppChoice { pkg: string; label: string; installed: boolean; chosen: boolean }

export interface Status {
  platform?: 'android' | 'web'
  installed?: boolean
  offlineReady?: boolean
  enabled: boolean
  activationTime: number | null
  access: boolean
  connected: boolean
  canAlert: boolean
  clockChangedAt: number | null
  demoMode: boolean
  lockScreenText: string
  rulesVersion: string
  /** SEC-01: the signed rule pack's check (web; the phone app checks its own copy) */
  rulesPack?: { ok: boolean; version: string; expires: string; expired: boolean; error?: string }
  rulesStatus: string
  internetPermission: boolean
  apps: AppChoice[]
  lastConnect: number | null
  lastDisconnect: number | null
  lastEvent: number | null
  pending: number
  held: number
  states: Record<string, number>
  counters: Record<string, number>
  uiLang: Lang
  /** TBD-13 history expiry in days (0 = until deleted) and CAP-12 thread buffer; absent in older phone builds */
  options?: { threadBuffer: boolean; historyDays: number; screenLang?: 'en' | 'ms'; secondOpinion?: boolean }
}

export interface EventRow {
  id: number
  app: string
  receiveTime: number
  entryTime: number | null
  state: string
  status: string
  length: number
  category: Category | null
  rules: string[]
  alerted: boolean
  demo: boolean
}

export interface RuleInfo { id: string; category: Category; reason: string; playbook: string }

export interface EventDetail extends Omit<EventRow, 'rules'> {
  rules: RuleInfo[]
  evidence: Span[]
  signals?: Span[]
  masked: string | null
  features?: string[]
  /** the message as shown to the user: codes, card and account numbers hidden; null for older entries */
  display?: string | null
  /** an unknown sender's number; null for saved contacts, pasted messages and older entries */
  from?: string | null
  /** what the rules alone found, and what the AI did (category is the higher of the two) */
  ruleCategory?: Category | null
  ai?: AiUse | null
  aiCell?: string | null
  /** ANA-09: the AI's range reaches High; JAGA suggests checking first */
  aiNudge?: boolean
}

/** raised: the AI made the result higher; same: it agreed or was lower; other: not English, rules only;
 *  off: turned off in Settings; pending: the model had not loaded yet */
export type AiUse = 'raised' | 'same' | 'other' | 'off' | 'pending'

export interface NetCall { at: number; host: string; purpose: string; bytesOut: number; bytesIn: number; ok: boolean }

export interface Receipt {
  mode: 'LOCAL_ONLY'
  processedOn: 'phone' | 'browser'
  platform?: 'android' | 'web'
  rulesVersion: string
  internetPermission: boolean
  networkCalls: NetCall[]
  exports: unknown[]
  expiry: number | null
  /** how long messages are kept, in days; 0 = until the user deletes them */
  expiryDays?: number
  since?: number | null
  eventId?: number
  app?: string
  receiveTime?: number
  state?: string
  category?: Category | null
  demo?: boolean
  maskedKept?: boolean
  /** when the check ran on this device, and how many network requests were logged around it */
  checkedAt?: number
  checkCalls?: number
}

export interface AnalysisResult {
  masked: string
  category: Category
  rules: RuleInfo[]
  evidence: Span[]
  signals: Span[]
}

export interface NativeEvent { type: 'enabled' | 'paused' | 'wiped' | 'resume'; seen?: number }

export interface DrillRow { id: number; started: number; ended: number | null; scenario: string; lang: string; outcome: string | null }

// ---- authored drill file, rules/drill/scenarios.json ----

export type L10n = Record<Lang, string>

export interface DrillLine { id: string; tactics: string[]; text: L10n }
export interface DrillChoice { id: string; intent: string; next: string; checks?: string[]; label: L10n }
export interface DrillNode {
  stage?: string
  lines?: DrillLine[]
  choices?: DrillChoice[]
  end?: boolean
  outcome?: 'safe' | 'recovered' | 'loss'
  text?: L10n
}
export interface DrillScenario {
  id: string
  title: L10n
  summary: L10n
  sender: L10n
  checks: string[]
  start: string
  nodes: Record<string, DrillNode>
}
export interface DrillFile {
  version: string
  status: string
  languages: Lang[]
  tactics: Record<string, L10n>
  lexicon_tactics: Record<string, string[]>
  rule_tactics: Record<string, string[]>
  checks: Record<string, L10n>
  intent_words: Record<string, Record<Lang, string[]>>
  scenarios: DrillScenario[]
}

export interface TransferTemplate {
  version: string
  status: string
  title: L10n
  intro: L10n
  steps: { id: string; text: L10n }[]
  already_paid: { title: L10n; text: L10n }
  footer: L10n
}
