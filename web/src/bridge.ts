// The one door to the device. Two implementations of the same interface:
//   * Android app: MainActivity adds window.JagaNative (WebBridge.kt), backed by the phone's store
//     and its notification listener.
//   * Browser (web-first, TBD-16): web/browserBridge.ts, backed by IndexedDB and the TypeScript
//     analyser. Screens never touch the device directly, so they run unchanged in both.

import type { AnalysisResult, DrillRow, EventDetail, EventRow, NativeEvent, Receipt, Status } from './types'

export interface Native {
  status(): string
  setApps(json: string): string
  enable(): string
  pause(): string
  wipe(): string
  setDemoMode(on: boolean): string
  setLanguage(lang: string): string
  open(target: string): string
  requestAlerts(): string
  events(limit: number, demo: boolean): string
  event(id: number): string
  receipt(id: number): string
  receiptOverall(): string
  analyse(text: string): string
  drillCanStart(): string
  drillSave(json: string): string
  drillSessions(limit: number): string
  /** Analyse a pasted or shared message and keep the masked result in history (browser only). */
  check?(text: string, source: string): string
  /** Phone app -> web app hand-off (TBD-22). Web: pair, import. Android: pair status, send. */
  handoffStatus?(): string
  handoffPair?(): string
  handoffUnpair?(): string
  handoffImport?(text: string): string
  handoffSend?(what: string): string
  handoffAuto?(on: boolean): string
  handoffLost?(why: string): string
  handoffAppSeen?(): string
  /** Evidence Pack. Android: hand the report to the share sheet. Web: note that a report was saved. */
  shareReport?(name: string, text: string): string
  recordExport?(eventId: number, kind: string): string
  /** Manual delete: one message, or every message in history (settings, pairing and drills stay). */
  deleteEvent?(id: number): string
  deleteHistory?(): string
  /** historyDays: '0' | '7' | '30' | '90' | '365'; threadBuffer, secondOpinion: 'true' | 'false'; screenLang: 'en' | 'ms' */
  setOption?(key: string, value: string): string
}

declare global {
  interface Window {
    JagaNative?: Native
    jagaNative?: (json: string) => void
  }
}

let native: Native | null = window.JagaNative ?? null
export const platform: 'android' | 'web' = native ? 'android' : 'web'

if (!native) {
  const { browserBridge } = await import('./web/browserBridge')
  native = await browserBridge()
}

export const hasNative = () => native !== null
export const canCheck = () => typeof native?.check === 'function'

function call<T>(f: (n: Native) => string): T {
  if (!native) throw new Error('JAGA bridge not available')
  return JSON.parse(f(native)) as T
}

export interface Result { ok: boolean; error?: string }

export interface HandoffStatus {
  paired: boolean
  pending?: boolean
  pairedAt: number | null
  code: string | null
  keyId: string | null
  /** web: messages received from the phone; android: messages not sent yet */
  received?: number
  unsent?: number
  webAppInstalled?: boolean
  /** android: send automatically whenever JAGA is opened */
  auto?: boolean
  webAppUrl?: string
  /** web: when the link to the phone app was ended because the app was gone or reinstalled */
  lostAt?: number | null
  lostWhy?: 'missing' | 'unpaired' | null
  /** web: the browser has confirmed JAGA Protect is installed at least once (getInstalledRelatedApps) */
  appSeen?: boolean
}

export const api = {
  status: () => call<Status>(n => n.status()),
  shareReport: (name: string, text: string) => native?.shareReport ? call<Result>(n => n.shareReport!(name, text)) : null,
  recordExport: (eventId: number, kind: string) => native?.recordExport ? call<Result>(n => n.recordExport!(eventId, kind)) : null,
  setOption: (key: 'historyDays' | 'threadBuffer' | 'screenLang' | 'secondOpinion', value: string) =>
    native?.setOption ? call<Result & { deleted?: number }>(n => n.setOption!(key, value)) : null,
  deleteEvent: (id: number) => native?.deleteEvent ? call<Result & { deleted?: number }>(n => n.deleteEvent!(id)) : null,
  deleteHistory: () => native?.deleteHistory ? call<Result & { deleted?: number }>(n => n.deleteHistory!()) : null,
  setApps: (pkgs: string[]) => call<Result>(n => n.setApps(JSON.stringify(pkgs))),
  enable: () => call<Result>(n => n.enable()),
  pause: () => call<Result>(n => n.pause()),
  wipe: () => call<Result>(n => n.wipe()),
  setDemoMode: (on: boolean) => call<Result>(n => n.setDemoMode(on)),
  setLanguage: (lang: string) => call<Result>(n => n.setLanguage(lang)),
  open: (target: 'access' | 'appinfo' | 'battery' | 'alerts' | 'basic' | 'webapp') => call<Result>(n => n.open(target)),
  requestAlerts: () => call<Result>(n => n.requestAlerts()),
  events: (limit: number, demo = false) => call<EventRow[]>(n => n.events(limit, demo)),
  event: (id: number) => call<EventDetail & Partial<Result>>(n => n.event(id)),
  receipt: (id: number) => call<Receipt & Partial<Result>>(n => n.receipt(id)),
  receiptOverall: () => call<Receipt>(n => n.receiptOverall()),
  analyse: (text: string) => call<AnalysisResult>(n => n.analyse(text)),
  drillCanStart: () => call<{ ok: boolean; startedLastHour: number; limit: number }>(n => n.drillCanStart()),
  drillSave: (session: object) => call<Result>(n => n.drillSave(JSON.stringify(session))),
  drillSessions: (limit: number) => call<DrillRow[]>(n => n.drillSessions(limit)),
  check: (text: string, source: 'paste' | 'share' | 'demo' | 'voice') => call<Result & { id?: number }>(n => n.check!(text, source)),
  handoffStatus: () => native?.handoffStatus ? call<HandoffStatus>(n => n.handoffStatus!()) : null,
  handoffPair: () => call<Result & { code?: string; link?: string }>(n => n.handoffPair!()),
  handoffUnpair: () => call<Result>(n => n.handoffUnpair!()),
  handoffImport: (text: string) => call<Result & { added?: number; skipped?: number; differ?: number; id?: number | null }>(n => n.handoffImport!(text)),
  /** Android: 'new' sends every message not sent yet; a number sends that one message. */
  handoffSend: (what: 'new' | number) => call<Result & { sent?: number; via?: string }>(n => n.handoffSend!(String(what))),
  handoffLost: (why: 'missing' | 'unpaired') => native?.handoffLost ? call<Result & { cleared?: boolean }>(n => n.handoffLost!(why)) : null,
  handoffAppSeen: () => native?.handoffAppSeen ? call<Result>(n => n.handoffAppSeen!()) : null,
  handoffAuto: (on: boolean) => call<Result & { sent?: number; shortcut?: boolean }>(n => n.handoffAuto!(on)),
}

// ---- events from the phone (enable result, pause, wipe, app resumed) ----

type Listener = (e: NativeEvent) => void
const listeners = new Set<Listener>()
window.jagaNative = (json: string) => {
  const e = JSON.parse(json) as NativeEvent
  listeners.forEach(l => l(e))
}
export function onNative(l: Listener): () => void {
  listeners.add(l)
  return () => { listeners.delete(l) }
}
