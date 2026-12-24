// The TypeScript language ID matches the Python runtime on every golden case
// (rules/golden/expected_model.jsonl: lang_cell and spans). Kotlin is held to the same file.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { Analyzer, type RulesSpec } from '../src/analysis/analyzer'
import { LangId, type LangSpec } from '../src/analysis/langid'
import { normalise } from '../src/analysis/normalise'

const root = resolve(import.meta.dirname, '../..')
const read = (p: string) => readFileSync(resolve(root, p), 'utf-8')
const spec = JSON.parse(read('rules/spec/jaga-rules.json')) as RulesSpec
const an = new Analyzer(spec)
const lid = new LangId(JSON.parse(read('rules/spec/langid.json')) as LangSpec)
const lines = (p: string) => read(p).split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l))

describe('language ID parity', () => {
  const expected = new Map(lines('rules/golden/expected_model.jsonl').map((e) => [e.id, e]))
  for (const c of lines('rules/golden/cases.jsonl')) {
    it(c.id, () => {
      const masked = an.analyse(c.text).masked
      const r = lid.identify(normalise(masked, spec.detectors.sms_speak))
      const e = expected.get(c.id)
      expect(r.cell).toBe(e.lang_cell)
      expect(r.spans).toEqual(e.spans)
    })
  }
})
