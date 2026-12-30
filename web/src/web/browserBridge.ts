// The browser side of the bridge (web-first, TBD-16). Same interface as the Android app's
// WebBridge.kt, so every screen works unchanged. Everything runs in this browser:
//   * analysis: the TypeScript port of the shared rules (parity-tested against Python and Kotlin)
//   * storage: IndexedDB, holding only MASKED text, categories, rule ids, spans, lengths, times
//   * nothing is sent anywhere: the page's content policy blocks all connections (connect-src 'none')
// The raw text of a checked message lives only in memory for the moment it is analysed.
import spec from '../../../rules/spec/jaga-rules.json'
import { Analyzer, type Analysis, type RulesSpec } from '../analysis/analyzer'
import type { Native } from '../bridge'
import { clearAll, kvGetAll, kvPut, netAdd, netAll, openDb, type NetEntry } from './db'
import { b64url, fromB64url, keyId, openEnvelope, pairCode, pairLink } from './handoff'
import { loadModel, MODEL_GATE, secondOpinion } from '../secondOpinion'
import type { Category } from '../types'
import { checkPack } from '../rulesPack'

const MAX_TEXT = 2000
const DRILLS_PER_HOUR = 12
const MAX_EVENTS = 500

interface WebEvent {
  id: number
  app: string
  receiveTime: number
  entryTime: number
  /** when this browser ran the check (a phone message is checked again when it arrives here) */
  checkedAt?: number
  state: 'NEW' | 'TRUNCATED'
  status: 'DONE'
  length: number
  category: string
  rules: string[]
  alerted: false
  demo: boolean
  masked: string
  evidence: [number, number, string][]
  signals: [number, number, string][]
  features: string[]
  /** set when the phone app handed this message over (TBD-22) */
  phoneId?: number
  phoneCategory?: string | null
  /** shown to the user: codes, card and account numbers hidden, links and numbers kept (owner, 26 Dec 2026) */
  display?: string
  /** an unknown sender's number (phone messages only; never a contact's name) */
  from?: string
  /** One verdict per message (owner, 29 Dec 2026): category = max(rules, lower end of the AI's range),
   *  REQ-INT-02. ruleCategory is what the rules alone found; ai says what the AI did. */
  ruleCategory?: string
  ai?: 'raised' | 'same' | 'other' | 'off' | 'pending'
  aiCell?: string
  /** ANA-09: the AI's range reaches High while the verdict is lower: suggest checking first (never an alarm) */
  aiNudge?: boolean
}
interface DrillSession { id: number; started: number; ended: number | null; scenario: string; lang: string; outcome: string | null; log: unknown }

const SOURCES: Record<string, string> = { paste: 'Pasted', share: 'Shared to JAGA', demo: 'Demo sample', voice: 'Voice note' }
const DAY = 86_400_000
export const HISTORY_CHOICES = [0, 7, 30, 90, 365]
export const DEFAULT_HISTORY_DAYS = 7
const PAIR_WINDOW = 10 * 60_000 // a pairing must be confirmed on the phone within 10 minutes

export async function browserBridge(): Promise<Native> {
  const analyzer = new Analyzer(spec as unknown as RulesSpec)
  // SEC-01: the signed rule pack is checked before any message is analysed; a failed check stops analysis
  const pack = await checkPack()
  const rulesById = new Map((spec as unknown as RulesSpec).rules.map((r) => [r.id, r as unknown as { id: string; category: string; reason: string; playbook: string }]))
  const db = await openDb().catch(() => null)
  const kv = db ? await kvGetAll(db).catch(() => new Map<string, unknown>()) : new Map<string, unknown>()
  let events = (kv.get('events') as WebEvent[] | undefined) ?? []
  let drills = (kv.get('drills') as DrillSession[] | undefined) ?? []
  let settings = (kv.get('settings') as Record<string, unknown> | undefined) ?? {}
  let netlog: NetEntry[] = db ? await netAll(db).catch(() => []) : []
  const firstUse = (settings.firstUse as number | undefined) ?? Date.now()
  if (!settings.firstUse) settings = { ...settings, firstUse }

  const save = (key: string, value: unknown) => { if (db) kvPut(db, key, value).catch(() => undefined) }
  // ---- the AI part of the verdict: final = max(rules, lower end of the calibrated range) ----
  let model: Awaited<ReturnType<typeof loadModel>> | null = null
  const smsSpeak = (spec as unknown as { detectors: { sms_speak: Record<string, string> } }).detectors.sms_speak
  /** Applies the AI to a message once; true if the message changed. Never lowers the rules' result. */
  const applyAi = (e: WebEvent): boolean => {
    if (e.ai && e.ai !== 'pending' && (e.aiNudge !== undefined || e.ai === 'off' || e.ai === 'other')) return false
    if (settings.secondOpinion === false) { e.ai = 'off'; return true }
    if (!model || !e.masked) { const was = e.ai; e.ai = 'pending'; return was !== 'pending' }
    const rc = (e.ruleCategory ?? e.category) as Category
    const o = secondOpinion(model.clf, model.cal, model.lid, e.masked, smsSpeak, rc, e.state)
    e.ruleCategory = rc
    e.aiCell = o.cell
    if (!MODEL_GATE.languages.includes(o.cell)) { e.ai = 'other'; return true }
    e.category = o.final
    e.ai = o.final !== rc ? 'raised' : 'same'
    e.aiNudge = o.nudge
    return true
  }
  loadModel().then((m) => {
    model = m
    let changed = false
    for (const e of events) changed = applyAi(e) || changed
    if (changed) { save('events', events); emit({ type: 'events' }) }
  }).catch(() => undefined)
  const refreshNet = () => { if (db) netAll(db).then((n) => { netlog = n }).catch(() => undefined) }
  save('settings', settings)
  // TBD-13: messages are kept for 7 days (owner, 29 Dec 2026; was 90) unless the user picks 30, 90, 365 or "until I delete" (0)
  const historyDays = () => (HISTORY_CHOICES.includes(settings.historyDays as number) ? settings.historyDays as number : DEFAULT_HISTORY_DAYS)
  const expireOld = () => {
    const days = historyDays()
    if (days <= 0) return 0
    const cutoff = Date.now() - days * DAY
    const before = events.length
    events = events.filter((e) => e.receiveTime >= cutoff)
    if (events.length !== before) save('events', events)
    return before - events.length
  }
  expireOld()
  watchPageRequests(db, refreshNet)
  navigator.serviceWorker?.addEventListener('message', (e) => { if (e.data?.type === 'netlog') refreshNet() })

  const ok = (extra: object = {}) => JSON.stringify({ ok: true, ...extra })
  const err = (error: string) => JSON.stringify({ ok: false, error })
  const ruleJson = (id: string) => {
    const r = rulesById.get(id)
    return r ? { id, category: r.category, reason: r.reason, playbook: r.playbook } : { id, category: 'CAUTION', reason: id, playbook: '' }
  }
  const analysisJson = (a: Analysis) => ({ masked: a.masked, category: a.category, rules: a.rules.map(ruleJson), evidence: a.evidence, signals: a.signals })
  const row = (e: WebEvent) => ({ id: e.id, app: e.app, receiveTime: e.receiveTime, entryTime: e.entryTime, state: e.state, status: e.status,
    length: e.length, category: e.category, rules: e.rules, alerted: false, demo: e.demo })
  const emit = (o: object) => setTimeout(() => window.jagaNative?.(JSON.stringify(o)), 0)
  const receiptJson = (since: number) => ({
    mode: 'LOCAL_ONLY', processedOn: 'browser', platform: 'web', rulesVersion: analyzer.spec.version, internetPermission: true,
    networkCalls: netlog.filter((n) => n.at >= since).map((n) => ({ at: n.at, host: n.host, purpose: `${n.purpose} (${n.path}, by the ${n.by})`, bytesOut: n.bytesOut, bytesIn: n.bytesIn, ok: n.ok })),
    exports: Array.isArray(settings.exports) ? settings.exports : [], expiry: null, expiryDays: historyDays(),
  })

  const pairedKey = (): Uint8Array | null => {
    const k = settings.handoffKey
    return typeof k === 'string' && settings.handoffConfirmed ? fromB64url(k) : null
  }
  const pendingKey = (): Uint8Array | null => {
    const k = settings.handoffKey
    return typeof k === 'string' && !settings.handoffConfirmed && Date.now() - Number(settings.handoffAt ?? 0) < PAIR_WINDOW ? fromB64url(k) : null
  }

  return {
    status: () => {
      const counters: Record<string, number> = {}
      for (const e of events) counters[`checked_${e.category.toLowerCase()}`] = (counters[`checked_${e.category.toLowerCase()}`] ?? 0) + 1
      return JSON.stringify({
        platform: 'web', enabled: true, activationTime: firstUse, access: false, connected: false, canAlert: false,
        clockChangedAt: null, demoMode: !!settings.demoMode, lockScreenText: '', rulesVersion: analyzer.spec.version, rulesPack: pack,
        rulesStatus: (spec as { status?: string }).status ?? '', internetPermission: true, apps: [],
        lastConnect: null, lastDisconnect: null, lastEvent: events[0]?.receiveTime ?? null, pending: 0, held: 0,
        states: {}, counters, uiLang: settings.uiLang === 'ms' ? 'ms' : 'en',
        options: { threadBuffer: settings.threadBuffer === true, historyDays: historyDays(), screenLang: settings.screenLang === 'ms' ? 'ms' : 'en', secondOpinion: settings.secondOpinion !== false },
        installed: matchMedia('(display-mode: standalone)').matches, offlineReady: !!navigator.serviceWorker?.controller,
      })
    },
    setApps: () => err('not_on_web'),
    enable: () => ok(),
    pause: () => ok(),
    wipe: () => {
      events = []; drills = []; netlog = []; settings = { firstUse: Date.now() }
      if (db) clearAll(db).then(() => save('settings', settings)).catch(() => undefined)
      emit({ type: 'wiped' })
      return ok()
    },
    // manual delete (owner, 29 Dec 2026): one message or the whole history; the record of case
    // reports saved from those messages goes too (a saved file stays wherever the person put it)
    deleteEvent: (id: number) => {
      const before = events.length
      events = events.filter((e) => e.id !== id)
      const ex = Array.isArray(settings.exports) ? settings.exports as { eventId?: number }[] : []
      settings = { ...settings, exports: ex.filter((x) => x.eventId !== id) }
      save('events', events); save('settings', settings)
      return ok({ deleted: before - events.length })
    },
    deleteHistory: () => {
      const n = events.length
      events = []
      settings = { ...settings, exports: [] }
      save('events', events); save('settings', settings)
      return ok({ deleted: n })
    },
    setOption: (key: string, value: string) => {
      if (key === 'historyDays') {
        const d = Number(value)
        if (!HISTORY_CHOICES.includes(d)) return err('bad_value')
        settings = { ...settings, historyDays: d }; save('settings', settings)
        return ok({ deleted: expireOld() })
      }
      if (key === 'screenLang') { settings = { ...settings, screenLang: value === 'ms' ? 'ms' : 'en' }; save('settings', settings); return ok() }
      if (key === 'threadBuffer') { settings = { ...settings, threadBuffer: value === 'true' }; save('settings', settings); return ok() }
      if (key === 'secondOpinion') { settings = { ...settings, secondOpinion: value !== 'false' }; save('settings', settings); return ok() }
      return err('unknown_option')
    },
    setDemoMode: (on: boolean) => { settings = { ...settings, demoMode: on }; save('settings', settings); return ok() },
    setLanguage: (lang: string) => {
      if (lang !== 'en' && lang !== 'ms') return err('unsupported')
      settings = { ...settings, uiLang: lang }; save('settings', settings); return ok()
    },
    open: () => err('not_on_web'),
    requestAlerts: () => err('not_on_web'),
    events: (limit: number, demo: boolean) => (expireOld(), JSON.stringify(events.filter((e) => e.demo === demo).slice(0, Math.max(1, Math.min(limit, 500))).map(row))),
    event: (id: number) => {
      const e = events.find((x) => x.id === id)
      if (!e) return err('not_found')
      return JSON.stringify({ ...row(e), rules: e.rules.map(ruleJson), evidence: e.evidence, signals: e.signals, masked: e.masked, features: e.features, display: e.display ?? null, from: e.from ?? null,
        ruleCategory: e.ruleCategory ?? e.category, ai: e.ai ?? null, aiCell: e.aiCell ?? null, aiNudge: e.aiNudge === true })
    },
    receipt: (id: number) => {
      const e = events.find((x) => x.id === id)
      if (!e) return err('not_found')
      const ex = (Array.isArray(settings.exports) ? settings.exports as { eventId: number }[] : []).filter((x) => x.eventId === id)
      const days = historyDays()
      // the requests logged around the check itself: from 1 s before to 5 s after it ran here
      const at = e.checkedAt ?? e.entryTime
      const checkCalls = netlog.filter((n) => n.at >= at - 1000 && n.at <= at + 5000).length
      return JSON.stringify({ ...receiptJson(e.receiveTime), checkedAt: at, checkCalls, exports: ex, expiry: days > 0 ? e.receiveTime + days * DAY : null, eventId: e.id, app: e.app, receiveTime: e.receiveTime, state: e.state,
        category: e.category, demo: e.demo, maskedKept: true })
    },
    receiptOverall: () => { refreshNet(); return JSON.stringify({ ...receiptJson(0), since: firstUse }) },
    analyse: (text: string) => !pack.ok ? err('rules_unverified') : text.length > MAX_TEXT ? err('too_long') : JSON.stringify(analysisJson(analyzer.analyse(text))),
    check: (text: string, source: string) => {
      if (!pack.ok) return err('rules_unverified')
      if (!text.trim()) return err('empty')
      const truncated = text.length > MAX_TEXT
      const kept = truncated ? text.slice(0, MAX_TEXT) : text
      const a = analyzer.analyse(kept)
      const display = analyzer.detector.extract(kept).display
      const now = Date.now()
      const e: WebEvent = {
        id: (events[0]?.id ?? 0) + 1, app: SOURCES[source] ?? 'Pasted', receiveTime: now, entryTime: now, checkedAt: now,
        state: truncated ? 'TRUNCATED' : 'NEW', status: 'DONE', length: [...text].length, category: a.category, rules: a.rules,
        alerted: false, demo: !!settings.demoMode, masked: a.masked, evidence: a.evidence, signals: a.signals, features: a.features,
        display, ruleCategory: a.category,
      }
      applyAi(e)
      events = [e, ...events].slice(0, MAX_EVENTS)
      save('events', events)
      return ok({ id: e.id })
    },
    // ---------------- phone app hand-off (TBD-22) ----------------
    handoffStatus: () => {
      const k = pairedKey() ?? pendingKey()
      return JSON.stringify({
        paired: !!pairedKey(), pending: !pairedKey() && !!pendingKey(), pairedAt: settings.handoffConfirmed ?? null,
        code: k ? pairCode(k) : null, keyId: k ? keyId(k) : null,
        received: events.filter((e) => e.phoneId !== undefined).length,
        lostAt: settings.handoffLostAt ?? null, lostWhy: settings.handoffLostWhy ?? null, appSeen: !!settings.relatedSeen,
      })
    },
    handoffPair: () => {
      const key = crypto.getRandomValues(new Uint8Array(32))
      const { handoffLostAt: _l, handoffLostWhy: _w, ...keep } = settings
      settings = { ...keep, handoffKey: b64url(key), handoffAt: Date.now(), handoffConfirmed: null }
      save('settings', settings)
      return ok({ code: pairCode(key), link: pairLink(key) })
    },
    handoffUnpair: () => {
      const { handoffKey: _k, handoffAt: _a, handoffConfirmed: _c, ...rest } = settings
      settings = rest
      save('settings', settings)
      return ok()
    },
    // The phone app is gone (or was reinstalled, which wipes its key): the stored key can never be
    // used again, so end the link and remember why, to say so on screen. Received messages stay.
    handoffLost: (why: string) => {
      if (why !== 'missing' && why !== 'unpaired') return err('bad_reason')
      if (typeof settings.handoffKey !== 'string') return ok({ cleared: false })
      const { handoffKey: _k, handoffAt: _a, handoffConfirmed: _c, ...rest } = settings
      settings = { ...rest, handoffLostAt: Date.now(), handoffLostWhy: why }
      save('settings', settings)
      return ok({ cleared: true })
    },
    recordExport: (eventId: number, kind: string) => {
      const list = Array.isArray(settings.exports) ? settings.exports as { at: number; eventId: number; kind: string }[] : []
      settings = { ...settings, exports: [...list, { at: Date.now(), eventId, kind: String(kind).slice(0, 20) }].slice(-200) }
      save('settings', settings)
      return ok()
    },
    handoffAppSeen: () => {
      if (!settings.relatedSeen) { settings = { ...settings, relatedSeen: true }; save('settings', settings) }
      return ok()
    },
    handoffImport: (text: string) => {
      if (!pack.ok) return err('rules_unverified')
      // the first envelope signed with a just-made key completes the pairing
      const key = pairedKey() ?? pendingKey()
      const r = openEnvelope(text, key)
      if (!r.ok) return err(r.error)
      if (!settings.handoffConfirmed) { settings = { ...settings, handoffConfirmed: Date.now() }; save('settings', settings) }
      let added = 0, skipped = 0, differ = 0, firstId: number | null = null
      for (const h of [...r.events].sort((a, b) => a.at - b.at)) {
        // Same message only if the phone's number AND its arrival time match: a reinstalled phone app
        // numbers its messages from 1 again, so the number alone would skip new messages (28 Dec 2026).
        if (events.some((e) => e.phoneId === h.id && e.receiveTime === h.at)) { skipped++; continue }
        const a = analyzer.evaluate({ masked: h.masked, features: h.features, spans: h.spans })
        if (h.phoneCategory && h.phoneCategory !== a.category) differ++
        const e: WebEvent = {
          id: (events[0]?.id ?? 0) + 1, app: `${h.app} · from phone`, receiveTime: h.at, entryTime: h.at, checkedAt: Date.now(),
          state: 'NEW', status: 'DONE', length: [...h.masked].length, category: a.category, rules: a.rules,
          alerted: false, demo: h.app === 'Demo', masked: a.masked, evidence: a.evidence, signals: a.signals, features: a.features,
          phoneId: h.id, phoneCategory: h.phoneCategory, display: h.display, from: h.from, ruleCategory: a.category,
        }
        applyAi(e)
        events = [e, ...events].slice(0, MAX_EVENTS)
        firstId = e.id
        added++
      }
      if (added) save('events', events)
      return ok({ added, skipped, differ, id: added === 1 ? firstId : null })
    },
    drillCanStart: () => {
      const n = drills.filter((d) => d.started > Date.now() - 3_600_000).length
      return JSON.stringify({ ok: n < DRILLS_PER_HOUR, startedLastHour: n, limit: DRILLS_PER_HOUR })
    },
    drillSave: (json: string) => {
      const o = JSON.parse(json)
      for (const s of o.steps ?? []) if (typeof s.reply === 'string') s.reply = analyzer.detector.extract(s.reply.slice(0, 500)).masked
      const d: DrillSession = { id: (drills[0]?.id ?? 0) + 1, started: Number(o.started), ended: o.ended ? Number(o.ended) : null,
        scenario: String(o.scenario).slice(0, 64), lang: String(o.lang).slice(0, 8), outcome: o.outcome ? String(o.outcome).slice(0, 16) : null, log: o }
      drills = [d, ...drills].slice(0, 200)
      save('drills', drills)
      return ok({ id: d.id })
    },
    drillSessions: (limit: number) => JSON.stringify(drills.slice(0, Math.max(1, Math.min(limit, 100)))
      .map(({ id, started, ended, scenario, lang, outcome }) => ({ id, started, ended, scenario, lang, outcome }))),
  }
}

/**
 * Logs every request this page made itself (Resource Timing). When the service worker controls
 * the page, the page's requests go through it and the worker logs any that reach the network,
 * so the page logs only while no worker is in control (the first visit). Requests the browser
 * makes on its own (service worker update checks, the manifest and its icons) are listed on the
 * receipt as a fixed note, because a page cannot observe them.
 */
function watchPageRequests(db: IDBDatabase | null, done: () => void) {
  if (!db || typeof PerformanceObserver === 'undefined') return
  const seen = new Set<string>()
  const log = (list: PerformanceEntryList) => {
    if (navigator.serviceWorker?.controller) return
    for (const en of list as PerformanceResourceTiming[]) {
      const key = en.name + en.startTime
      if (seen.has(key)) continue
      seen.add(key)
      let u: URL
      try { u = new URL(en.name) } catch { continue }
      if (u.protocol !== 'http:' && u.protocol !== 'https:') continue
      netAdd(db, {
        at: Math.round(performance.timeOrigin + en.startTime), host: u.host, path: u.pathname, by: 'page',
        purpose: en.entryType === 'navigation' ? 'load the app page' : 'load an app file',
        bytesOut: 0, bytesIn: en.transferSize ?? 0, ok: (en.responseStatus ?? 200) < 400,
      }).then(done).catch(() => undefined)
    }
  }
  for (const type of ['navigation', 'resource']) {
    try { new PerformanceObserver((l) => log(l.getEntries())).observe({ type, buffered: true }) } catch { /* unsupported */ }
  }
}
