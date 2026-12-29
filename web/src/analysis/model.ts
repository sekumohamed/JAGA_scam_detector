// The model layer in TypeScript (TBD-20, TBD-25): the compact hashed classifier (REQ-INT-01 Tier 1)
// and the conformal range (REQ-INT-03/04), kept identical to analysis/jaga/classifier.py and
// conformal.py and to HashedClassifier.kt / Conformal.kt. tests/model.test.ts holds it to
// rules/golden/expected_model.jsonl with the parity fixture, which says nothing about accuracy.
// No real model exists yet: the screens can show this only once a model trained and tested on
// human-written messages (TBD-17) passes, see secondOpinion.ts.
import { CATEGORIES, type Category } from './analyzer'
import { isWord } from './text'

export interface ModelMeta { classes: string[]; ngrams: number[]; buckets: number; sha256: string; weights?: string }

const FNV_OFFSET = 0x811c9dc5
const FNV_PRIME = 0x01000193

export function fnv1a(values: number[], from: number, to: number, tag: number): number {
  let h = FNV_OFFSET
  const mix = (v: number) => {
    for (const shift of [0, 8, 16, 24]) h = Math.imul((h ^ ((v >>> shift) & 0xff)) >>> 0, FNV_PRIME) >>> 0
  }
  mix(tag)
  for (let i = from; i < to; i++) mix(values[i])
  return h
}

/** Sorted [bucket, weight] pairs, L2-normalised counts. */
export function features(cps: number[], ngrams: number[], buckets: number): [number, number][] {
  const seq = [0x20]
  for (const c0 of cps) {
    const c = isWord(c0) || c0 === 0x5b || c0 === 0x5d ? c0 : 0x20
    if (!(c === 0x20 && seq[seq.length - 1] === 0x20)) seq.push(c)
  }
  if (seq[seq.length - 1] !== 0x20) seq.push(0x20)
  const counts = new Map<number, number>()
  const add = (b: number) => counts.set(b, (counts.get(b) ?? 0) + 1)
  for (const n of ngrams) for (let i = 0; i <= seq.length - n; i++) add(fnv1a(seq, i, i + n, n) % buckets)
  let i = 0
  while (i < seq.length) {
    if (seq[i] === 0x20) { i++; continue }
    const s = i
    while (i < seq.length && seq[i] !== 0x20) i++
    add(fnv1a(seq, s, i, 0x57) % buckets)
  }
  let sq = 0
  for (const v of counts.values()) sq += v * v
  const norm = sq === 0 ? 1 : Math.sqrt(sq)
  return [...counts.keys()].sort((a, b) => a - b).map((b) => [b, counts.get(b)! / norm])
}

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes.slice()))
  return [...d].map((x) => x.toString(16).padStart(2, '0')).join('')
}

export class HashedClassifier {
  private constructor(readonly meta: ModelMeta, private bias: Float64Array, private w: Float32Array) {}

  /** Refuses weights that do not match the hash in their metadata. */
  static async load(meta: ModelMeta, weightBytes: Uint8Array): Promise<HashedClassifier> {
    if ((await sha256Hex(weightBytes)) !== meta.sha256) throw new Error('weights do not match their hash')
    const dv = new DataView(weightBytes.buffer, weightBytes.byteOffset, weightBytes.byteLength)
    const all = new Float32Array(weightBytes.byteLength / 4)
    for (let i = 0; i < all.length; i++) all[i] = dv.getFloat32(i * 4, true)
    const k = meta.classes.length
    return new HashedClassifier(meta, Float64Array.from(all.subarray(0, k)), all.slice(k))
  }

  probabilities(cps: number[]): number[] {
    const k = this.meta.classes.length
    const logits = Array.from(this.bias)
    for (const [bucket, v] of features(cps, this.meta.ngrams, this.meta.buckets)) {
      const base = bucket * k
      for (let c = 0; c < k; c++) logits[c] += this.w[base + c] * v
    }
    const top = Math.max(...logits)
    const exps = logits.map((l) => Math.exp(l - top))
    let total = 0
    for (const e of exps) total += e
    return exps.map((e) => e / total)
  }
}

/** The possible range (REQ-INT-03/04). Never shown as a percentage (INT-25). */
export interface Uncertainty { set: string[]; low: string | null; high: string | null; abstain: string | null; cell: string | null; n: number }
export interface Calibration { model: string; alpha: number; alpha_high: number; classes: string[]; cells: Record<string, { n: number; qhat: number | null; lambda_high: number }> }

const LANG_GROUP: Record<string, string> = { en: 'latin', ms: 'latin', manglish: 'latin', zh: 'zh', ta: 'ta', mixed: 'other', unk: 'other' }
const stateGroup = (state: string) => (state === 'TRUNCATED' ? 'truncated' : 'full')
export const cellKeys = (lang: string, state: string) => {
  const sg = stateGroup(state)
  return [`${lang}|${sg}`, `${LANG_GROUP[lang] ?? 'other'}|${sg}`, `*|${sg}`]
}

export function applyConformal(cal: Calibration, probs: number[], langCell: string, captureState: string): Uncertainty {
  const abstain = (reason: string): Uncertainty => ({ set: cal.classes, low: null, high: null, abstain: reason, cell: null, n: 0 })
  if (langCell === 'unk') return abstain('UNUSUAL_LANGUAGE')
  for (const key of cellKeys(langCell, captureState)) {
    const c = cal.cells[key]
    if (!c) continue
    const qhat = c.qhat ?? Infinity
    const hi = cal.classes.indexOf('HIGH')
    const inSet = probs.map((_, i) => i).filter((i) => 1 - probs[i] <= qhat)
    if (probs[hi] >= c.lambda_high && !inSet.includes(hi)) inSet.push(hi)
    inSet.sort((a, b) => a - b)
    if (inSet.length === 0) inSet.push(...cal.classes.map((_, i) => i))
    return { set: inSet.map((i) => cal.classes[i]), low: cal.classes[inSet[0]], high: cal.classes[inSet[inSet.length - 1]], abstain: null, cell: key, n: c.n }
  }
  return abstain(stateGroup(captureState) === 'truncated' ? 'TRUNCATED_NOT_CALIBRATED' : 'CELL_TOO_SMALL')
}

const ord = (c: string) => CATEGORIES.indexOf(c as Category)

/** INT-02 safety floor: the final category is max(rule floor, low end). A model can only raise it. */
export function finalCategory(ruleFloor: Category, u: Uncertainty): Category {
  if (!u.low) return ruleFloor
  return ord(u.low) > ord(ruleFloor) ? (u.low as Category) : ruleFloor
}

/** INT-08: the upper end may suggest checking first, never an alarm. */
export const verifyNudge = (final: Category, u: Uncertainty) => u.high === 'HIGH' && ord(final) < ord('HIGH')
