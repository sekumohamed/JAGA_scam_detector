// The TypeScript model layer matches Python (and so Kotlin) on every golden case, for the parity
// fixture and the shipped English beta model: probabilities within 1e-9, range, final category and nudge exactly. The fixture is
// trained on synthetic dev messages and says nothing about accuracy; it is never shipped.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { Analyzer, type Category, type RulesSpec } from '../src/analysis/analyzer'
import { LangId, type LangSpec } from '../src/analysis/langid'
import { applyConformal, finalCategory, HashedClassifier, verifyNudge, type Calibration, type ModelMeta } from '../src/analysis/model'
import { normalise } from '../src/analysis/normalise'

const root = resolve(import.meta.dirname, '../..')
const read = (p: string) => readFileSync(resolve(root, p), 'utf-8')
const spec = JSON.parse(read('rules/spec/jaga-rules.json')) as RulesSpec
const an = new Analyzer(spec)
const lid = new LangId(JSON.parse(read('rules/spec/langid.json')) as LangSpec)
const lines = (p: string) => read(p).split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l))
const cases = lines('rules/golden/cases.jsonl')

// The parity fixture (never shipped) and the shipped English beta model (rules/model, 29 Dec 2026).
const MODELS = [
  { name: 'fixture', dir: 'analysis/fixtures/model', meta: 'fixture.json', expected: 'rules/golden/expected_model.jsonl' },
  { name: 'English beta (shipped)', dir: 'rules/model', meta: 'jaga-clf.json', expected: 'rules/golden/expected_beta.jsonl' },
]

for (const m of MODELS) {
  const meta = JSON.parse(read(`${m.dir}/${m.meta}`)) as ModelMeta
  const bin = new Uint8Array(readFileSync(resolve(root, m.dir, meta.weights ?? '')))
  const cal = JSON.parse(read(`${m.dir}/conformal.json`)) as Calibration
  const clf = await HashedClassifier.load(meta, bin)

  describe(`model layer parity (${m.name})`, () => {
    it('refuses weights that do not match their hash', async () => {
      const bad = bin.slice(); bad[100] ^= 1
      await expect(HashedClassifier.load(meta, bad)).rejects.toThrow(/hash/)
    })
    const expected = new Map(lines(m.expected).map((e) => [e.id, e]))
    for (const c of cases) {
      it(c.id, () => {
        const a = an.analyse(c.text)
        const norm = normalise(a.masked, spec.detectors.sms_speak)
        const e = expected.get(c.id)
        const probs = clf.probabilities(norm.cps)
        probs.forEach((p, i) => expect(Math.abs(p - e.probs[i])).toBeLessThan(1e-9))
        for (const state of ['NEW', 'TRUNCATED']) {
          const u = applyConformal(cal, probs, lid.identify(norm).cell, state)
          const final = finalCategory(a.category as Category, u)
          expect({ set: u.set, low: u.low, high: u.high, abstain: u.abstain, cell: u.cell, final, nudge: verifyNudge(final, u) }).toEqual(e[state])
          expect(['INSUFFICIENT', 'CAUTION', 'ELEVATED', 'HIGH', 'CRITICAL'].indexOf(final))
            .toBeGreaterThanOrEqual(['INSUFFICIENT', 'CAUTION', 'ELEVATED', 'HIGH', 'CRITICAL'].indexOf(a.category))
        }
      })
    }
  })
}
