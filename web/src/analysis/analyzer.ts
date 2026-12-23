// Rules-only analysis (steps 2-5). Kept identical to analysis/jaga/pipeline.py and Analyzer.kt.
// Reads the same rules/spec/jaga-rules.json; rules/golden/expected.jsonl proves the three agree.
import { Detector, featureHits, type DetectorSpec, type Extracted } from './features'
import { normalise, type Normalised } from './normalise'
import { cpLength, codePoints, isCjk, isWord } from './text'

export const CATEGORIES = ['INSUFFICIENT', 'CAUTION', 'ELEVATED', 'HIGH', 'CRITICAL'] as const
export type Category = (typeof CATEGORIES)[number]
const TERMINATORS = new Set([...'.!?\n\u3002\uff01\uff1f'].map((c) => c.codePointAt(0)!))

type Hit = [number, number]
type Cond = { lex?: string; feature?: string; any?: Cond[] }
interface Rule {
  id: string
  category: Category
  all: Cond[]
  window?: number
  none_near?: { lex: string; before?: number; after?: number }[]
}
export interface RulesSpec {
  version: string
  detectors: DetectorSpec & { sms_speak: Record<string, string> }
  lexicons: Record<string, string[]>
  rules: Rule[]
  signal_lexicons?: string[]
}

export interface Analysis {
  masked: string
  features: string[]
  category: Category
  rules: string[]
  evidence: [number, number, string][] // [start, end, rule_id] in masked code points
  signals: [number, number, string][]  // [start, end, lexicon]; never change the category
}

const cmpHit = (a: Hit, b: Hit) => a[0] - b[0] || a[1] - b[1]
const cmpStr = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)
const cmpTriple = (a: [number, number, string], b: [number, number, string]) => a[0] - b[0] || a[1] - b[1] || cmpStr(a[2], b[2])

function uniqHits(hs: Hit[]): Hit[] {
  const seen = new Set<string>()
  const out: Hit[] = []
  for (const h of hs) {
    const k = h[0] + ',' + h[1]
    if (!seen.has(k)) { seen.add(k); out.push(h) }
  }
  return out.sort(cmpHit)
}

export class Analyzer {
  readonly spec: RulesSpec
  readonly detector: Detector
  readonly sms: Record<string, string>
  private lexicons = new Map<string, { body: number[]; prefix: boolean }[]>()

  constructor(spec: RulesSpec) {
    this.spec = spec
    this.detector = new Detector(spec.detectors)
    this.sms = spec.detectors.sms_speak
    for (const [name, phrases] of Object.entries(spec.lexicons)) {
      const seen: { body: number[]; prefix: boolean }[] = []
      for (const p of phrases) {
        const prefix = p.endsWith('*')
        const body = normalise(prefix ? p.slice(0, -1) : p, this.sms).cps
        if (body.length && !seen.some((s) => s.prefix === prefix && s.body.length === body.length && s.body.every((c, i) => c === body[i])))
          seen.push({ body, prefix })
      }
      this.lexicons.set(name, seen)
    }
  }

  analyse(raw: string): Analysis {
    return this.evaluate(this.detector.extract(raw))
  }

  evaluate(ex: Extracted): Analysis {
    const norm = normalise(ex.masked, this.sms)
    const cache = new Map<string, Hit[]>()
    const lexHits = (name: string) => {
      if (!cache.has(name)) cache.set(name, this.find(name, norm))
      return cache.get(name)!
    }
    const hits = (c: Cond): Hit[] => {
      if (c.lex !== undefined) return lexHits(c.lex)
      if (c.feature !== undefined) return uniqHits(featureHits(ex, c.feature))
      return uniqHits(c.any!.flatMap(hits))
    }
    const masked = codePoints(ex.masked)
    const fired: string[] = []
    const evidence: [number, number, string][] = []
    let best = 0
    for (const rule of this.spec.rules) {
      const chosen = this.match(rule, hits, lexHits, masked)
      if (!chosen) continue
      fired.push(rule.id)
      best = Math.max(best, CATEGORIES.indexOf(rule.category))
      for (const [s, e] of uniqHits(chosen)) evidence.push([s, e, rule.id])
    }
    evidence.sort(cmpTriple)
    const signals: [number, number, string][] = []
    for (const name of this.spec.signal_lexicons ?? []) for (const [s, e] of lexHits(name)) signals.push([s, e, name])
    signals.sort(cmpTriple)
    return { masked: ex.masked, features: ex.features, category: CATEGORIES[best], rules: fired, evidence, signals }
  }

  private find(name: string, norm: Normalised): Hit[] {
    const cps = norm.cps
    const n = cps.length
    const found: Hit[] = []
    for (const { body, prefix } of this.lexicons.get(name)!) {
      const m = body.length
      const first = body[0]
      const last = body[m - 1]
      const checkStart = isWord(first) && !isCjk(first)
      const checkEnd = !prefix && isWord(last) && !isCjk(last)
      outer: for (let i = 0; i <= n - m; i++) {
        if (cps[i] !== first) continue
        for (let t = 1; t < m; t++) if (cps[i + t] !== body[t]) continue outer
        if (checkStart && i > 0 && isWord(cps[i - 1])) continue
        if (checkEnd && i + m < n && isWord(cps[i + m])) continue
        found.push([norm.starts[i], norm.ends[i + m - 1]])
      }
    }
    return uniqHits(found)
  }

  private match(rule: Rule, hits: (c: Cond) => Hit[], lexHits: (n: string) => Hit[], masked: number[]): Hit[] | null {
    const lists = rule.all.map(hits)
    if (lists.some((h) => !h.length)) return null
    const window = rule.window
    for (const anchor of lists[0]) {
      const chosen: Hit[] = [anchor]
      let ok = true
      for (const other of lists.slice(1)) {
        let best: [number, Hit] | null = null
        for (const h of other) {
          const d = Math.abs(h[0] - anchor[0])
          if (window !== undefined && window !== null && d > window) continue
          if (best === null || d < best[0] || (d === best[0] && h[0] < best[1][0])) best = [d, h]
        }
        if (best === null) { ok = false; break }
        chosen.push(best[1])
      }
      if (!ok) continue
      if (this.blocked(rule, chosen, lexHits, masked)) continue
      return chosen
    }
    return null
  }

  private blocked(rule: Rule, chosen: Hit[], lexHits: (n: string) => Hit[], masked: number[]): boolean {
    const start = Math.min(...chosen.map((h) => h[0]))
    const end = Math.max(...chosen.map((h) => h[1]))
    const sameSentence = (a: number, b: number) => {
      for (let i = Math.max(0, a); i < Math.min(b, masked.length); i++) if (TERMINATORS.has(masked[i])) return false
      return true
    }
    for (const near of rule.none_near ?? []) {
      for (const h of lexHits(near.lex)) {
        if (near.before !== undefined && start - near.before <= h[0] && h[0] < end && sameSentence(h[1], start)) return true
        if (near.after !== undefined && start <= h[0] && h[0] < end + near.after && sameSentence(end, h[0])) return true
      }
    }
    return false
  }
}

export { cpLength }
