import { useState } from 'react'
import { api } from '../bridge'
import { advise, ASKS, DONE, hints, WHO, type Ask, type Done, type Who } from '../ask'
import { t, reasonOf } from '../i18n'
import type { Category, RuleInfo } from '../types'
import { Card, CategoryChip, go, Header } from '../ui'

const MAX = 2000

const WHO_LABEL: Record<Who, string> = {
  bank: 'A bank or e-wallet', official: 'Police, court or a government office', family: 'Family or a friend',
  company: 'A courier, shop, employer or prize', unknown: 'Someone I don\'t know / not sure',
}
const ASK_LABEL: Record<Ask, string> = {
  code: 'Share a code (OTP or TAC)', money: 'Pay, transfer or top up money', link: 'Open a link or install an app',
  details: 'Give my PIN, card number or login', secret: 'Keep it secret or act fast',
}
const DONE_LABEL: Record<Done, string> = {
  no: 'No, not yet', money: 'Yes, I sent money', code: 'Yes, I shared a code, PIN or login', app: 'Yes, I opened the link or installed an app',
}

interface Seen { masked: string | null; category: Category | null; rules: RuleInfo[] }

/**
 * Ask JAGA: a guided chat with fixed questions and fixed advice, all on this device. Starting from a
 * pasted message, the text is analysed here and not stored; starting from a checked message, JAGA uses
 * what it already kept (codes hidden). The rules only mark likely answers; the person answers and decides.
 */
export function AskJaga({ eventId }: { eventId?: number }) {
  const fromEvent = (): Seen | null => {
    if (eventId === undefined) return null
    try { const e = api.event(eventId); return e && e.ok !== false ? { masked: e.masked, category: e.category, rules: e.rules } : null } catch { return null }
  }
  const [seen, setSeen] = useState<Seen | null>(fromEvent)
  const [started, setStarted] = useState(eventId !== undefined)
  const [text, setText] = useState('')
  const [who, setWho] = useState<Who | null>(null)
  const [asks, setAsks] = useState<Set<Ask> | null>(null)
  const [picked, setPicked] = useState<Set<Ask>>(new Set())
  const [done, setDone] = useState<Done | null>(null)

  const h = hints(seen?.rules ?? [])
  const restart = () => { setSeen(null); setStarted(false); setText(''); setWho(null); setAsks(null); setPicked(new Set()); setDone(null) }

  const startWith = (msg: string | null) => {
    if (msg && msg.trim()) {
      try { const a = api.analyse(msg.slice(0, MAX)); setSeen({ masked: a.masked, category: a.category, rules: a.rules }) } catch { setSeen(null) }
    }
    setStarted(true)
  }

  const advice = done ? advise(who, asks ?? new Set(), done, seen?.category ?? null) : null

  return (
    <>
      <Header back title={t('Ask JAGA')} />
      <div className="chat" aria-live="polite">
        <Bot>{t('Hi, I\'m JAGA. I\'ll ask a few quick questions about a message or call, then tell you what to do. Everything stays on this device.')}</Bot>

        {!started && (
          <Card>
            <label htmlFor="ask-msg"><h3>{t('Paste the message (optional)')}</h3></label>
            <textarea id="ask-msg" className="paste" rows={5} maxLength={MAX} value={text} onChange={(e) => setText(e.target.value)}
              placeholder={t('Paste it here, or skip if it was a phone call.')} />
            <p className="fine">{t('Checked on this device and not saved.')}</p>
            <div className="row-gap">
              <button className="btn btn-primary" disabled={!text.trim()} onClick={() => startWith(text)}>{t('Check and continue')}</button>
              <button className="btn" onClick={() => startWith(null)}>{t('It was a call / no message')}</button>
            </div>
          </Card>
        )}

        {started && seen && (
          <Bot>
            <span className="chat-line">{t('JAGA\'s rules looked at it:')} <CategoryChip category={seen.category} small /></span>
            {seen.rules.length > 0
              ? <ul className="bullets">{seen.rules.slice(0, 3).map(r => <li key={r.id}>{reasonOf(r)}</li>)}</ul>
              : <span className="chat-line">{t('No rule matched. That does not prove it is safe, so let\'s check together.')}</span>}
          </Bot>
        )}

        {started && (
          <>
            <Bot>{t('1. Who does it say it is from?')}</Bot>
            {who === null
              ? <Choices>{WHO.map(w => <Choice key={w} label={t(WHO_LABEL[w])} noticed={h.who.has(w)} onClick={() => setWho(w)} />)}</Choices>
              : <Me>{t(WHO_LABEL[who])}</Me>}
          </>
        )}

        {who !== null && (
          <>
            <Bot>{t('2. What does it ask you to do? Pick all that apply.')}</Bot>
            {asks === null
              ? <Choices>
                {ASKS.map(a => <Choice key={a} label={t(ASK_LABEL[a])} noticed={h.asks.has(a)} on={picked.has(a)} toggle
                  onClick={() => setPicked(p => { const n = new Set(p); if (n.has(a)) n.delete(a); else n.add(a); return n })} />)}
                <button className="btn btn-primary" onClick={() => setAsks(new Set(picked))}>{picked.size ? t('Next') : t('None of these')}</button>
              </Choices>
              : <Me>{asks.size ? [...asks].map(a => t(ASK_LABEL[a])).join(' · ') : t('None of these')}</Me>}
          </>
        )}

        {asks !== null && (
          <>
            <Bot>{t('3. Have you already done any of it?')}</Bot>
            {done === null
              ? <Choices>{DONE.map(d => <Choice key={d} label={t(DONE_LABEL[d])} onClick={() => setDone(d)} />)}</Choices>
              : <Me>{t(DONE_LABEL[done])}</Me>}
          </>
        )}

        {advice && (
          <>
            <section className={`card ask-advice ask-${advice.tone}`}>
              <h3>{t(advice.title)}</h3>
              <ol className="bullets">{advice.steps.map(s => <li key={s}>{t(s)}</li>)}</ol>
            </section>
            {advice.call && (
              <section className="card ask-call">
                <p className="tag">[ {t('DEMONSTRATION ONLY')} ]</p>
                <h3>{t('Who to call')}</h3>
                <ul className="bullets">
                  <li>{t('Your bank: the number on the back of your card or in its official app.')}</li>
                  <li>{t('National Scam Response Centre: 997.')}</li>
                </ul>
                <p className="fine">{t('Demonstration only: this prototype does not call or contact anyone for you. Dial the number yourself.')}</p>
              </section>
            )}
            <Bot>{t('You decide. JAGA\'s rules and AI only help you check; they can be wrong.')}</Bot>
            <div className="row-gap pad">
              {advice.tone !== 'calm' && <button className="btn" onClick={() => go('transfer')}>{t('Before you transfer')}</button>}
              {who === 'family' && <button className="btn" onClick={() => go('challenge')}>{t('Family question')}</button>}
              <button className="btn btn-ghost" onClick={restart}>{t('Start again')}</button>
            </div>
          </>
        )}
      </div>
    </>
  )
}

const Bot = ({ children }: { children: React.ReactNode }) => <div className="bubble bubble-bot">{children}</div>
const Me = ({ children }: { children: React.ReactNode }) => <div className="bubble bubble-me">{children}</div>
const Choices = ({ children }: { children: React.ReactNode }) => <div className="choices">{children}</div>

function Choice({ label, noticed, on, toggle, onClick }: { label: string; noticed?: boolean; on?: boolean; toggle?: boolean; onClick: () => void }) {
  return (
    <button className={`btn choice ${on ? 'choice-on' : ''}`} aria-pressed={toggle ? !!on : undefined} onClick={onClick}>
      {toggle && <span aria-hidden="true">{on ? '☑ ' : '☐ '}</span>}{label}
      {noticed && <span className="chip chip-sm chip-tactic choice-hint">{t('JAGA noticed')}</span>}
    </button>
  )
}
