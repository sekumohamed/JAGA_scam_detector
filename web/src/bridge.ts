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

export const api = {
  status: () => call<Status>(n => n.status()),
  setApps: (pkgs: string[]) => call<Result>(n => n.setApps(JSON.stringify(pkgs))),
  enable: () => call<Result>(n => n.enable()),
  pause: () => call<Result>(n => n.pause()),
  wipe: () => call<Result>(n => n.wipe()),
  setDemoMode: (on: boolean) => call<Result>(n => n.setDemoMode(on)),
  setLanguage: (lang: string) => call<Result>(n => n.setLanguage(lang)),
  open: (target: 'access' | 'appinfo' | 'battery' | 'alerts' | 'basic') => call<Result>(n => n.open(target)),
  requestAlerts: () => call<Result>(n => n.requestAlerts()),
  events: (limit: number, demo = false) => call<EventRow[]>(n => n.events(limit, demo)),
  event: (id: number) => call<EventDetail & Partial<Result>>(n => n.event(id)),
  receipt: (id: number) => call<Receipt & Partial<Result>>(n => n.receipt(id)),
  receiptOverall: () => call<Receipt>(n => n.receiptOverall()),
  analyse: (text: string) => call<AnalysisResult>(n => n.analyse(text)),
  drillCanStart: () => call<{ ok: boolean; startedLastHour: number; limit: number }>(n => n.drillCanStart()),
  drillSave: (session: object) => call<Result>(n => n.drillSave(JSON.stringify(session))),
  drillSessions: (limit: number) => call<DrillRow[]>(n => n.drillSessions(limit)),
  check: (text: string, source: 'paste' | 'share' | 'demo') => call<Result & { id?: number }>(n => n.check!(text, source)),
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
