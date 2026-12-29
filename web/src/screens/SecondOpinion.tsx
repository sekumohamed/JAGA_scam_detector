import { useEffect, useState } from 'react'
import type { Category } from '../analysis/analyzer'
import { loadModel, MODEL_GATE, secondOpinion, type SecondOpinion } from '../secondOpinion'
import type { ReactNode } from 'react'
import { t } from '../i18n'

// Kept free of ../ui (which needs the device bridge) so the cards can be tested on their own.
const Card = ({ children }: { children: ReactNode }) => <section className="card">{children}</section>
const SHORT: Record<string, string> = { INSUFFICIENT: 'No signs', CAUTION: 'Caution', ELEVATED: 'Elevated', HIGH: 'High', CRITICAL: 'Critical' }
const Chip = ({ c }: { c: string | null }) => <span className={`chip chip-sm cat-${(c ?? 'none').toLowerCase()}`}>{c ? t(SHORT[c] ?? c) : '-'}</span>
const LANG_NAME: Record<string, string> = { ms: 'Malay', manglish: 'Manglish', zh: 'Chinese', ta: 'Tamil', mixed: 'mixed languages', unk: 'a language JAGA could not tell' }
const ORDER = ['INSUFFICIENT', 'CAUTION', 'ELEVATED', 'HIGH', 'CRITICAL']

const ABSTAIN: Record<string, string> = {
  UNUSUAL_LANGUAGE: 'The second opinion does not know this language well enough, so it gives no range.',
  TRUNCATED_NOT_CALIBRATED: 'Only part of this message was seen, so the second opinion gives no range.',
  CELL_TOO_SMALL: 'Too few tested messages like this one, so the second opinion gives no range.',
}

/** The possible range: never a percentage (ANA-10), never lowers the rules' result (ANA-08). */
export function SecondOpinionCard({ o, rules }: { o: SecondOpinion; rules?: string }) {
  const { range } = o
  const raised = rules !== undefined && ORDER.indexOf(o.final) > ORDER.indexOf(rules)
  return (
    <Card>
      <h3>{t('AI second opinion')} <span className="tier tier-experimental">{t('English beta')}</span></h3>
      {range.abstain
        ? <p className="muted">{t(ABSTAIN[range.abstain] ?? 'No range for this message.')}</p>
        : <p>{t('Possible range:')} <Chip c={range.low} />{range.high !== range.low && <> {t('to')} <Chip c={range.high} /></>}</p>}
      {raised && <p><strong>{t('The AI adds caution: treat this message as')} <Chip c={o.final} />.</strong> {t('The rules alone found less. Check with the sender on a number you already have.')}</p>}
      {o.nudge && <p>{t('The range reaches High risk: check with the sender on a number you already have before you act.')}</p>}
      <p className="fine">{t('A small model on this device, trained on public English SMS from other countries and tested on held-back messages; not yet tested on real Malaysian messages. It can only add caution: it never lowers what the rules found. You decide what to do.')}</p>
    </Card>
  )
}

/** Shown instead of the range when the message is not English. */
export function SecondOpinionNotEnglish({ cell }: { cell: string }) {
  return (
    <Card>
      <h3 className="muted">{t('AI second opinion')} <span className="tier tier-unsupported">{t('English only')}</span></h3>
      <p className="muted">{t('This message looks like {lang}. The AI second opinion is an English beta, so only the rules checked this message.', { lang: t(LANG_NAME[cell] ?? cell) })}</p>
    </Card>
  )
}

/** Settings: on by default; the person can turn it off. */
export function SecondOpinionSetting({ on, onChange }: { on: boolean; onChange?: (on: boolean) => void }) {
  return (
    <Card>
      <h3>{t('On-device AI model')} <span className="tier tier-experimental">{t('English beta')}</span></h3>
      <p className="muted">{t('For English messages, JAGA shows the higher of its rules and a small AI model on this device, so the AI can raise the result but never lower it. Malay, Chinese and Tamil messages are checked by the rules only. Applies to messages checked from now on.')} {t(MODEL_GATE.why)}</p>
      <label className="check">
        <input type="checkbox" checked={on} disabled={!onChange} onChange={(e) => onChange?.(e.target.checked)} />
        <span>{t('Use the AI model for English messages (beta)')}</span>
      </label>
    </Card>
  )
}

/** Shown on a result when the setting is on. Nothing leaves the device. */
export function LiveSecondOpinion({ masked, category, smsSpeak }: { masked: string; category: string; smsSpeak: Record<string, string> }) {
  const [o, setO] = useState<SecondOpinion | null>(null)
  useEffect(() => {
    let live = true
    loadModel().then(({ clf, cal, lid }) => { if (live) setO(secondOpinion(clf, cal, lid, masked, smsSpeak, category as Category)) }).catch(() => undefined)
    return () => { live = false }
  }, [masked, category, smsSpeak])
  if (!o) return null
  return MODEL_GATE.languages.includes(o.cell) ? <SecondOpinionCard o={o} rules={category} /> : <SecondOpinionNotEnglish cell={o.cell} />
}
