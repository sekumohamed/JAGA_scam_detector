import { useEffect, useState } from 'react'
import type { Category } from '../analysis/analyzer'
import { loadModel, MODEL_GATE, secondOpinion, type SecondOpinion } from '../secondOpinion'
import type { ReactNode } from 'react'

// Kept free of ../ui (which needs the device bridge) so the card can be tested on its own.
const Card = ({ children }: { children: ReactNode }) => <section className="card">{children}</section>
const SHORT: Record<string, string> = { INSUFFICIENT: 'No signs', CAUTION: 'Caution', ELEVATED: 'Elevated', HIGH: 'High', CRITICAL: 'Critical' }
const Chip = ({ c }: { c: string | null }) => <span className={`chip chip-sm cat-${(c ?? 'none').toLowerCase()}`}>{c ? SHORT[c] ?? c : '-'}</span>

const ABSTAIN: Record<string, string> = {
  UNUSUAL_LANGUAGE: 'The second opinion does not know this language well enough, so it gives no range.',
  TRUNCATED_NOT_CALIBRATED: 'Only part of this message was seen, so the second opinion gives no range.',
  CELL_TOO_SMALL: 'Too few tested messages like this one, so the second opinion gives no range.',
}

/** The possible range: never a percentage (ANA-10), never lowers the rules' result (ANA-08). */
export function SecondOpinionCard({ o }: { o: SecondOpinion }) {
  const { range } = o
  return (
    <Card>
      <h3>Second opinion (on this device)</h3>
      {range.abstain
        ? <p className="muted">{ABSTAIN[range.abstain] ?? 'No range for this message.'}</p>
        : <p>Possible range: <Chip c={range.low} />{range.high !== range.low && <> to <Chip c={range.high} /></>}</p>}
      {o.nudge && <p>The range reaches High risk: check with the sender on a number you already have before you act.</p>}
      <p className="fine">A trained model's view, calibrated on tested messages. It can only add caution: it never lowers what the rules found.</p>
    </Card>
  )
}

/** Settings: the switch is shown so people know it exists, and is locked until the gate passes. */
export function SecondOpinionSetting() {
  return (
    <Card>
      <h3>AI second opinion</h3>
      <p className="muted">A small model on this device that would add a possible range to each result. {MODEL_GATE.why}</p>
      <label className="check">
        <input type="checkbox" checked={false} disabled aria-describedby="so-why" onChange={() => undefined} />
        <span id="so-why">AI second opinion (off; cannot be turned on yet)</span>
      </label>
    </Card>
  )
}

/** Shown on a result only when the gate has passed; until then it is never rendered (see EventView). */
export function LiveSecondOpinion({ masked, category, smsSpeak }: { masked: string; category: string; smsSpeak: Record<string, string> }) {
  const [o, setO] = useState<SecondOpinion | null>(null)
  useEffect(() => {
    let live = true
    loadModel().then(({ clf, cal, lid }) => { if (live) setO(secondOpinion(clf, cal, lid, masked, smsSpeak, category as Category)) }).catch(() => undefined)
    return () => { live = false }
  }, [masked, category, smsSpeak])
  return o ? <SecondOpinionCard o={o} /> : null
}
