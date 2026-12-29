// TBD-20: the English beta second opinion, switched on by the owner on 29 Dec 2026 (English only, raise-only).
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { Analyzer, type RulesSpec } from '../src/analysis/analyzer'
import { LangId, type LangSpec } from '../src/analysis/langid'
import { HashedClassifier, type Calibration, type ModelMeta } from '../src/analysis/model'
import { loadModel, MODEL_GATE, secondOpinion } from '../src/secondOpinion'
import { SecondOpinionCard, SecondOpinionNotEnglish, SecondOpinionSetting } from '../src/screens/SecondOpinion'

const root = resolve(import.meta.dirname, '../..')
const read = (p: string) => readFileSync(resolve(root, p), 'utf-8')
const spec = JSON.parse(read('rules/spec/jaga-rules.json')) as RulesSpec

describe('AI second opinion (English beta)', () => {
  it('is switched on for English only, and the bundled model loads and passes its hash check', async () => {
    expect(MODEL_GATE.passed).toBe(true)
    expect(MODEL_GATE.languages).toEqual(['en'])
    const { clf } = await loadModel()
    expect(clf.probabilities([0x68, 0x69]).length).toBe(3)
  })
  it('the setting is a switch people can turn off', () => {
    const html = renderToStaticMarkup(createElement(SecondOpinionSetting, { on: true, onChange: () => undefined }))
    expect(html).not.toMatch(/disabled/)
    expect(html).toMatch(/English beta/)
  })
  it('a non-English message gets no range, only a plain note', () => {
    const html = renderToStaticMarkup(createElement(SecondOpinionNotEnglish, { cell: 'ms' }))
    expect(html).toMatch(/English only/)
    expect(html).not.toMatch(/Possible range/)
  })
  it('with the parity fixture: shows a range with no percentage and never lowers the rules', async () => {
    const clf = await HashedClassifier.load(JSON.parse(read('analysis/fixtures/model/fixture.json')) as ModelMeta,
      new Uint8Array(readFileSync(resolve(root, 'analysis/fixtures/model/fixture.bin'))))
    const cal = JSON.parse(read('analysis/fixtures/model/conformal.json')) as Calibration
    const lid = new LangId(JSON.parse(read('rules/spec/langid.json')) as LangSpec)
    const a = new Analyzer(spec).analyse('Your TAC is 482913. Do not share it with anyone, even the bank.')
    const o = secondOpinion(clf, cal, lid, a.masked, spec.detectors.sms_speak, 'CRITICAL')
    expect(o.final).toBe('CRITICAL')
    const html = renderToStaticMarkup(createElement(SecondOpinionCard, { o }))
    expect(html).not.toMatch(/%/)
    expect(html).toMatch(/Possible range|gives no range/)
  })
})
