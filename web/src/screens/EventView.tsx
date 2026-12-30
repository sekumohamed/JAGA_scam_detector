import { api, platform } from '../bridge'
import { SendToWebButton } from './PhoneLink'
import { ChallengeCard, FAMILY_PLAYBOOK } from './Challenge'
import { PLAYBOOK_STEP } from '../playbook'
import { useState } from 'react'
import { saveCaseReport } from '../evidence'
import { ThreadCard } from './ThreadCard'
import { MessageReceipt } from './ReceiptView'
import type { AiUse, AnalysisResult, Category, EventDetail, RuleInfo, Span } from '../types'
import { Card, CATEGORY_TITLE, CategoryChip, fmtTime, go, Header } from '../ui'
import { reasonOf, stepOf, t } from '../i18n'

/** ALR-04: category, range, plain reasons and next steps. */
export function AlertBody({ category, rules, masked, display, from, eventId, simulated, ai, nudge }: {
  category: Category | null
  rules: RuleInfo[]
  masked: string | null
  display?: string | null
  from?: string | null
  evidence: Span[]
  signals?: Span[]
  eventId?: number
  simulated?: boolean
  ai?: AiUse | null
  nudge?: boolean
}) {
  const strong = category === 'HIGH' || category === 'CRITICAL'
  const steps = Array.from(new Set(rules.map(r => stepOf(r.playbook, PLAYBOOK_STEP[r.playbook])).filter((s): s is string => !!s)))
  return (
    <>
      <section className={`alert-head cat-bg-${(category ?? 'none').toLowerCase()}`}>
        <CategoryChip category={category} />
        <h2>{t(category ? CATEGORY_TITLE[category] : 'Not checked')}</h2>
        {simulated && <p className="tag">{t('[ SIMULATION · RECORDED DEMO ]')}</p>}
        <p className="fine">{t(aiOn()
          ? "JAGA's result: the higher of its rules and, for English messages, its on-device AI model (beta). The AI can only add caution."
          : "JAGA's result from its rules. The on-device AI model is turned off in Settings.")}</p>
      </section>

      {masked !== null && (
        <Card>
          <h3>{t('Message')}</h3>
          {from && <p className="msg-from">{t('From')} <strong>{from}</strong> {t('(not a saved contact)')}</p>}
          <p className="msg-text">{display ?? masked}</p>
          {!simulated && <p className="fine">{display
            ? t('One-time codes, card and account numbers are hidden. Names were taken out.')
            : t('Saved before JAGA kept links and phone numbers, so those are hidden here too.')}</p>}
        </Card>
      )}

      <Card>
        <h3>{t('Why')}</h3>
        {rules.length === 0 && ai !== 'raised' && !nudge
          ? <p>{t('No rule matched. Rules alone cannot clear a message: if anything feels off, check with the sender another way.')}</p>
          : <ul className="bullets">
              {rules.map(r => <li key={r.id}>{reasonOf(r)}</li>)}
              {nudge && <li>{t("JAGA's on-device AI model (English beta) thinks this message could be High risk. Check with the sender on a number you already have before you act.")}</li>}
              {ai === 'raised' && category && <li>{t('JAGA\'s on-device AI model (English beta) rated this message at least {level}, higher than the rules alone, so JAGA shows {level}.', { level: t(LEVEL_NAME[category]) })}</li>}
            </ul>}
      </Card>

      {rules.some(r => r.playbook === FAMILY_PLAYBOOK) && <ChallengeCard />}


      <Card>
        <h3>{t('What to do now')}</h3>
        <ul className="bullets">
          {steps.map(s => <li key={s}>{s}</li>)}
          <li>{t('Pause before you reply, pay or share a code. Check with the bank or person using a number you already know.')}</li>
        </ul>
        {strong
          ? <button className="btn btn-primary" onClick={() => go('transfer')}>{t('Before you transfer →')}</button>
          : <button className="btn" onClick={() => go('transfer')}>{t('Before you transfer')}</button>}
        {eventId !== undefined && <button className="btn" onClick={() => go(`ask/${eventId}`)}>{t('Talk it through with Ask JAGA')}</button>}
        {eventId !== undefined && platform === 'android' && <SendToWebButton id={eventId} />}
        {eventId !== undefined && <CaseReportButton id={eventId} />}
      </Card>
    </>
  )
}

/** Evidence Pack: a masked case report for the bank or NSRC 997, made on this device. */
function CaseReportButton({ id }: { id: number }) {
  const [note, setNote] = useState<string | null>(null)
  return (
    <>
      <button className="btn" onClick={() => {
        try { const e = api.event(id); setNote(saveCaseReport(e)) } catch { setNote(t('Could not make the report.')) }
      }}>{t('Save a case report')}</button>
      <p className="fine">{note ?? t('For your bank or the National Scam Response Centre (997): the message with codes hidden, why JAGA flagged it, and the times. Made on this device; nothing is uploaded.')}</p>
    </>
  )
}

const aiOn = () => { try { return api.status().options?.secondOpinion !== false } catch { return true } }
const LEVEL_NAME: Record<Category, string> = { CRITICAL: 'Critical', HIGH: 'High', ELEVATED: 'Elevated', CAUTION: 'Caution', INSUFFICIENT: 'No signs' }
const threadOn = () => { try { return api.status().options?.threadBuffer === true } catch { return false } }

export function EventView({ id }: { id: number }) {
  let e: (EventDetail & { ok?: boolean }) | null = null
  try { e = api.event(id) } catch { e = null }
  if (!e || e.ok === false) return <><Header back title={t('Message')} /><p className="pad">{t('This message is no longer stored.')}</p></>
  return (
    <>
      <Header back title={t('Message')} />
      <p className="pad muted">{e.app} · {fmtTime(e.receiveTime)}{e.alerted ? ' · alert shown' : ''}{e.demo ? ' · demo log' : ''}</p>
      {/* One verdict (owner, 29 Dec 2026): the stored category is max(rules, lower end of the AI's range) */}
      <AlertBody category={e.category} rules={e.rules} masked={e.masked} display={e.display} from={e.from} evidence={e.evidence} signals={e.signals} eventId={e.id} ai={e.ai} nudge={e.aiNudge === true} />
      {threadOn() && <ThreadCard e={e} />}
      {e.masked !== null && <MessageReceipt id={e.id} masked={e.masked} ai={e.ai ?? null} voice={e.app === 'Voice note'} />}
      <DeleteMessage id={e.id} />
      {e.masked === null && <p className="pad muted">{t('JAGA did not check this message ({state}), so no copy was kept.', { state: e.state.toLowerCase().replace('_', ' ') })}</p>}
    </>
  )
}

/** REQ-DRL-07 recorded fallback: the same fictional SMS through the real analyser, clearly labelled. */
export function SampleView({ text }: { text: string }) {
  let a: AnalysisResult | null = null
  try { a = api.analyse(text) } catch { a = null }
  if (!a) return <Header back title={t('Recorded demo')} />
  return (
    <>
      <Header back title={t('Recorded demo')} />
      <p className="pad muted">{t('A fictional SMS, analysed now on this phone. Nothing is stored and no alert is posted.')}</p>
      <AlertBody category={a.category} rules={a.rules} masked={a.masked} evidence={a.evidence} signals={a.signals} simulated />
    </>
  )
}

/** Manual delete of one message (owner, 29 Dec 2026). Asks first. */
function DeleteMessage({ id }: { id: number }) {
  const [ask, setAsk] = useState(false)
  return (
    <div className="pad">
      {!ask
        ? <button className="btn btn-ghost btn-danger-text" onClick={() => setAsk(true)}>{t('Delete this message')}</button>
        : <>
            <p className="warn" role="alert">{t('This message and its privacy receipt will be deleted from this device. This cannot be undone. A case report you already saved as a file is not touched.')}</p>
            <div className="row">
              <button className="btn btn-danger" onClick={() => { api.deleteEvent(id); go('history') }}>{t('Yes, delete it')}</button>
              <button className="btn btn-ghost" onClick={() => setAsk(false)}>{t('Cancel')}</button>
            </div>
          </>}
    </div>
  )
}
