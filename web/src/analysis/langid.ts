// Span-level language identification (REQ-ML-02) and the support badge (REQ-ML-15).
// Kept identical to analysis/jaga/langid.py and LangId.kt; rules/golden/expected_model.jsonl
// proves the three agree. Runs on the MASKED text only. It picks a label and a support tier;
// it never changes a category.
import type { Normalised } from './normalise'
import { isCjk, isWord } from './text'

export interface LangSpec { words: Record<string, string[]>; min_share: number; dominant_share: number }
export type LangSpan = [number, number, string]
type Counts = { en: number; ms: number; ta: number; zh: number; particle: number }

const isTamil = (cp: number) => cp >= 0x0b80 && cp <= 0x0bff

export class LangId {
  private lookup = new Map<string, string>()
  constructor(private spec: LangSpec) {
    for (const [lang, key] of [['en', 'en'], ['ms', 'ms'], ['particle', 'manglish_particles'], ['ta', 'ta_rom']] as const)
      for (const w of spec.words[key]) if (!this.lookup.has(w)) this.lookup.set(w, lang)
  }

  words(norm: Normalised): LangSpan[] {
    const cps = norm.cps, n = cps.length, out: LangSpan[] = []
    let i = 0
    while (i < n) {
      if (!isWord(cps[i])) { i++; continue }
      const s = i
      if (isCjk(cps[i])) { while (i < n && isCjk(cps[i])) i++; out.push([s, i, 'zh']); continue }
      while (i < n && isWord(cps[i]) && !isCjk(cps[i])) i++
      const word = cps.slice(s, i)
      out.push([s, i, word.some(isTamil) ? 'ta' : this.lookup.get(String.fromCodePoint(...word)) ?? 'unk'])
    }
    return out
  }

  identify(norm: Normalised): { cell: string; spans: LangSpan[] } {
    const words = this.words(norm)
    const counts: Counts = { en: 0, ms: 0, ta: 0, zh: 0, particle: 0 }
    for (const [, , l] of words) if (l in counts) counts[l as keyof Counts]++
    const spans: LangSpan[] = []
    for (const [s, e, l0] of words) {
      const lang = l0 === 'particle' ? 'manglish' : l0
      const ms = norm.starts[s], me = norm.ends[e - 1]
      const last = spans[spans.length - 1]
      if (last && (lang === 'unk' || last[2] === lang)) last[1] = me
      else if (last && last[2] === 'unk') { last[1] = me; last[2] = lang }
      else spans.push([ms, me, lang])
    }
    return { cell: this.cell(counts), spans }
  }

  cell(c: Counts): string {
    const known = c.en + c.ms + c.ta + c.zh + c.particle
    if (known === 0) return 'unk'
    const minS = this.spec.min_share * known
    if ([c.en + c.ms + c.particle, c.ta, c.zh].filter((g) => g >= minS).length >= 2) return 'mixed'
    if (c.particle > 0 && c.en + c.ms + c.ta + c.zh === 0) return 'manglish'
    if (c.particle > 0 && c.en + c.ms > 0) return 'manglish'
    if (c.en >= minS && c.ms >= minS) return 'manglish'
    const order = ['en', 'ms', 'ta', 'zh'] as const
    let best: (typeof order)[number] = 'en'
    for (const k of order) if (c[k] > c[best]) best = k
    return c[best] >= this.spec.dominant_share * known ? best : 'mixed'
  }
}
