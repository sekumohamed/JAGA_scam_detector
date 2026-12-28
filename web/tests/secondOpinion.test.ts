// TBD-20: the second opinion is wired end to end but locked off in the shipped build.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { Analyzer, type RulesSpec } from '../src/analysis/analyzer'
import { LangId, type LangSpec } from '../src/analysis/langid'
import { HashedClassifier, type Calibration, type ModelMeta } from '../src/analysis/model'
import { loadModel, MODEL_GATE, secondOpinion } from '../src/secondOpinion'
import { SecondOpinionCard, SecondOpinionSetting } from '../src/screens/SecondOpinion'

const root = resolve(import.meta.dirname, '../..')
const read = (p: string) => readFileSync(resolve(root, p), 'utf-8')
const spec = JSON.parse(read('rules/spec/jaga-rules.json')) as RulesSpec

describe('AI second opinion gate', () => {
  it('is closed in this build, so the model cannot be loaded', async () => {
    expect(MODEL_GATE.passed).toBe(false)
    await expect(loadModel('/')).rejects.toThrow(/gate closed/)
  })
  it('the setting renders as a locked switch', () => {
    const html = renderToStaticMarkup(createElement(SecondOpinionSetting))
    expect(html).toMatch(/disabled/)
    expect(html).toMatch(/cannot be turned on yet/)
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
