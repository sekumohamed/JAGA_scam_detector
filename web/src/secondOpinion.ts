import type { Category } from './analysis/analyzer'
import { applyConformal, finalCategory, HashedClassifier, verifyNudge, type Calibration, type ModelMeta, type Uncertainty } from './analysis/model'
import { LangId, type LangSpec } from './analysis/langid'
import { normalise } from './analysis/normalise'
import langSpec from '../../rules/spec/langid.json'

/**
 * AI second opinion and possible range (TBD-20). ENGLISH BETA, switched on by the owner on 29 Dec 2026:
 * a small model trained on public SMS datasets (UK, US and India; CC BY 4.0) plus fictional genuine
 * notices, calibrated and tested on held-back data (docs/EVAL_ENGLISH_BETA.md). It runs on English
 * messages only, can only RAISE the rules' result (never lower it), and is never called "Supported":
 * it has not been tested on human-written Malaysian messages (TBD-17). People can turn it off.
 */
export const MODEL_GATE = {
  passed: true,
  level: 'English beta',
  languages: ['en'] as readonly string[],
  why: 'Trained and tested on public English SMS from other countries, not yet on real Malaysian messages.',
} as const

export interface SecondOpinion { range: Uncertainty; final: Category; nudge: boolean; cell: string }

/** Pure: the range for a normalised message and the final category (the rules' result can only go up). */
export function secondOpinion(clf: HashedClassifier, cal: Calibration, lid: LangId, masked: string, smsSpeak: Record<string, string>,
  ruleFloor: Category, captureState = 'NEW'): SecondOpinion {
  const norm = normalise(masked, smsSpeak)
  const cell = lid.identify(norm).cell
  const range = applyConformal(cal, clf.probabilities(norm.cps), cell, captureState)
  const final = finalCategory(ruleFloor, range)
  return { range, final, nudge: verifyNudge(final, range), cell }
}

let loaded: Promise<{ clf: HashedClassifier; cal: Calibration; lid: LangId }> | null = null

/** Loads the bundled model once (no network: it is part of the app). */
export function loadModel(): Promise<{ clf: HashedClassifier; cal: Calibration; lid: LangId }> {
  if (!MODEL_GATE.passed) return Promise.reject(new Error('model gate closed'))
  loaded ??= import('./modelData').then(async (m) => ({
    clf: await HashedClassifier.load(m.meta as unknown as ModelMeta, m.weights()),
    cal: m.cal as unknown as Calibration,
    lid: new LangId(langSpec as LangSpec),
  }))
  return loaded
}
