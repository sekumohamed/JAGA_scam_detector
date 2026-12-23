// REQ-ARC-03 for the browser runtime: the TypeScript analyser reproduces, exactly, what the
// Python runtime wrote for every golden case (rules/golden/expected.jsonl) and every drill line
// in every language (rules/drill/expected.json). Kotlin is held to the same files, so the three
// runtimes agree. Run: npm test
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { Analyzer, type RulesSpec } from '../src/analysis/analyzer'

const root = resolve(import.meta.dirname, '../..')
const read = (p: string) => readFileSync(resolve(root, p), 'utf-8')
const spec = JSON.parse(read('rules/spec/jaga-rules.json')) as RulesSpec
const an = new Analyzer(spec)
const lines = (p: string) => read(p).split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l))

describe('golden set', () => {
  const expected = new Map(lines('rules/golden/expected.jsonl').map((e) => [e.id, e]))
  const cases = lines('rules/golden/cases.jsonl')
  it('has the full set', () => expect(cases.length).toBeGreaterThanOrEqual(90))
  for (const c of cases) {
    it(c.id, () => {
      const { id: _id, ...e } = expected.get(c.id)
      expect(an.analyse(c.text)).toEqual(e)
    })
  }
})

describe('drill lines', () => {
  const drill = JSON.parse(read('rules/drill/scenarios.json'))
  const expected = JSON.parse(read('rules/drill/expected.json'))
  let n = 0
  for (const s of drill.scenarios) {
    for (const node of Object.values<any>(s.nodes)) {
      for (const line of node.lines ?? []) {
        for (const lang of drill.languages) {
          const key = `${line.id}|${lang}`
          n++
          it(key, () => {
            const e = expected[key]
            const a = an.analyse(line.text[lang])
            expect({ masked: a.masked, category: a.category, rules: a.rules, evidence: a.evidence, signals: a.signals, features: a.features })
              .toEqual({ masked: e.masked, category: e.category, rules: e.rules, evidence: e.evidence, signals: e.signals, features: e.features })
          })
        }
      }
    }
  }
  it('covers every expected line', () => expect(n).toBe(Object.keys(expected).length))
})
