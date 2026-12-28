import type { Category } from './analysis/analyzer'
import { applyConformal, finalCategory, HashedClassifier, verifyNudge, type Calibration, type ModelMeta, type Uncertainty } from './analysis/model'
import { LangId, type LangSpec } from './analysis/langid'
import { normalise } from './analysis/normalise'

/**
 * AI second opinion and possible range (TBD-20). The code path is complete and matches Python and
 * Kotlin, but it stays OFF: this gate is a constant in the shipped code, not a setting, so nobody can
 * turn it on in this build. It may be set to true only when a model trained on human-written
 * messages passes the TBD-17 test data (about 700 per language, two reviewers) with its calibration,
 * and that model and calibration are shipped in public/model/. No such model exists today.
 */
export const MODEL_GATE = { passed: false, why: 'Not tested yet on real, human-written messages (TBD-17). Off in this version.' } as const

export interface SecondOpinion { range: Uncertainty; final: Category; nudge: boolean }

/** Pure: the range for a normalised message and the final category (the rules' result can only go up). */
export function secondOpinion(clf: HashedClassifier, cal: Calibration, lid: LangId, masked: string, smsSpeak: Record<string, string>,
  ruleFloor: Category, captureState = 'NEW'): SecondOpinion {
  const norm = normalise(masked, smsSpeak)
  const range = applyConformal(cal, clf.probabilities(norm.cps), lid.identify(norm).cell, captureState)
  const final = finalCategory(ruleFloor, range)
  return { range, final, nudge: verifyNudge(final, range) }
}

/** Loads the shipped model, only ever called once the gate has passed. */
export async function loadModel(base = import.meta.env.BASE_URL): Promise<{ clf: HashedClassifier; cal: Calibration; lid: LangId }> {
  if (!MODEL_GATE.passed) throw new Error('model gate closed')
  const get = (p: string) => fetch(base + 'model/' + p)
  const meta = (await (await get('model.json')).json()) as ModelMeta
  const clf = await HashedClassifier.load(meta, new Uint8Array(await (await get('model.bin')).arrayBuffer()))
  const cal = (await (await get('conformal.json')).json()) as Calibration
  const lid = new LangId((await (await get('langid.json')).json()) as LangSpec)
  return { clf, cal, lid }
}
