import { api, platform } from '../bridge'
import { SendToWebButton } from './PhoneLink'
import { LanguageCard } from './LanguageCard'
import { PLAYBOOK_STEP } from '../playbook'
import type { AnalysisResult, Category, EventDetail, RuleInfo, Span } from '../types'
import { Card, CATEGORY_TITLE, CategoryChip, fmtTime, go, Header } from '../ui'

/** ALR-04: category, range, plain reasons and next steps. */
export function AlertBody({ category, rules, masked, display, from, eventId, simulated }: {
  category: Category | null
  rules: RuleInfo[]
  masked: string | null
  display?: string | null
  from?: string | null
  evidence: Span[]
  signals?: Span[]
  eventId?: number
  simulated?: boolean
}) {
  const strong = category === 'HIGH' || category === 'CRITICAL'
  const steps = Array.from(new Set(rules.map(r => PLAYBOOK_STEP[r.playbook]).filter((s): s is string => !!s)))
  return (
    <>
      <section className={`alert-head cat-bg-${(category ?? 'none').toLowerCase()}`}>
        <CategoryChip category={category} />
        <h2>{category ? CATEGORY_TITLE[category] : 'Not checked'}</h2>
        {simulated && <p className="tag">[ SIMULATION · RECORDED DEMO ]</p>}
        <p className="fine">Rules-only result. No uncertainty range yet: that needs the AI second opinion, which is off until it is tested on real messages.</p>
      </section>

      {masked !== null && (
        <Card>
          <h3>Message</h3>
          {from && <p className="msg-from">From <strong>{from}</strong> (not a saved contact)</p>}
          <p className="msg-text">{display ?? masked}</p>
          {!simulated && <p className="fine">{display
            ? 'One-time codes, card and account numbers are hidden. Names were taken out.'
            : 'Saved before JAGA kept links and phone numbers, so those are hidden here too.'}</p>}
        </Card>
      )}

      <Card>
        <h3>Why</h3>
        {rules.length === 0
          ? <p>No rule matched. Rules alone cannot clear a message: if anything feels off, check with the sender another way.</p>
          : <ul className="bullets">{rules.map(r => <li key={r.id}>{r.reason}</li>)}</ul>}
      </Card>

      {masked !== null && <LanguageCard masked={masked} />}

      <Card>
        <h3>What to do now</h3>
        <ul className="bullets">
          {steps.map(s => <li key={s}>{s}</li>)}
          <li>Pause before you reply, pay or share a code. Check with the bank or person using a number you already know.</li>
        </ul>
        {strong
          ? <button className="btn btn-primary" onClick={() => go('transfer')}>Before you transfer →</button>
          : <button className="btn" onClick={() => go('transfer')}>Before you transfer</button>}
        {eventId !== undefined && platform === 'android' && <SendToWebButton id={eventId} />}
        {eventId !== undefined && <button className="btn btn-ghost" onClick={() => go(`receipt/${eventId}`)}>Privacy Receipt for this message</button>}
      </Card>
    </>
  )
}

export function EventView({ id }: { id: number }) {
  let e: (EventDetail & { ok?: boolean }) | null = null
  try { e = api.event(id) } catch { e = null }
  if (!e || e.ok === false) return <><Header back title="Message" /><p className="pad">This message is no longer stored.</p></>
  return (
    <>
      <Header back title="Message" />
      <p className="pad muted">{e.app} · {fmtTime(e.receiveTime)}{e.alerted ? ' · alert shown' : ''}{e.demo ? ' · demo log' : ''}</p>
      <AlertBody category={e.category} rules={e.rules} masked={e.masked} display={e.display} from={e.from} evidence={e.evidence} signals={e.signals} eventId={e.id} />
      {e.masked === null && <p className="pad muted">JAGA did not check this message ({e.state.toLowerCase().replace('_', ' ')}), so no copy was kept.</p>}
    </>
  )
}

/** REQ-DRL-07 recorded fallback: the same fictional SMS through the real analyser, clearly labelled. */
export function SampleView({ text }: { text: string }) {
  let a: AnalysisResult | null = null
  try { a = api.analyse(text) } catch { a = null }
  if (!a) return <Header back title="Recorded demo" />
  return (
    <>
      <Header back title="Recorded demo" />
      <p className="pad muted">A fictional SMS, analysed now on this phone. Nothing is stored and no alert is posted.</p>
      <AlertBody category={a.category} rules={a.rules} masked={a.masked} evidence={a.evidence} signals={a.signals} simulated />
    </>
  )
}
