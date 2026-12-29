import { useMemo, useRef, useState } from 'react'
import { api } from '../bridge'
import { DRILL, SAMPLE_SMS } from '../data'
import type { AnalysisResult, DrillChoice, DrillLine, DrillScenario, Lang } from '../types'
import { Card, CategoryChip, fmtTime, go, Header, Highlighted, LangToggle, usePoll } from '../ui'
import { EventList } from './History'
import { TransferChecklist } from './Transfer'
import { t } from '../i18n'

// ---------------- coach: only what the real analyser returned (REQ-DRL-03) ----------------

interface Coach {
  a: AnalysisResult
  byRule: string[]     // tactics a fired rule stands for
  byWords: string[]    // tactics shown only by warning-sign words
  gaps: { tactic: string; kind: 'language' | 'rule' }[]
}

const cache = new Map<string, AnalysisResult>()
function analyse(text: string): AnalysisResult {
  let a = cache.get(text)
  if (!a) { a = api.analyse(text); cache.set(text, a) }
  return a
}

function covered(a: AnalysisResult) {
  const byRule = new Set(a.rules.flatMap(r => DRILL.rule_tactics[r.id] ?? []))
  const byWords = new Set(a.signals.flatMap(([, , lex]) => DRILL.lexicon_tactics[lex] ?? []))
  return { byRule, byWords, all: new Set([...byRule, ...byWords]) }
}

function coachFor(line: DrillLine, lang: Lang): Coach {
  const a = analyse(line.text[lang])
  const c = covered(a)
  const gaps = line.tactics.filter(t => !c.all.has(t)).map(t => {
    // Language Gap: the same line in another language is caught, this one is not (DRL-14).
    const elsewhere = DRILL.languages.some(o => o !== lang && covered(analyse(line.text[o])).all.has(t))
    return { tactic: t, kind: (elsewhere ? 'language' : 'rule') as 'language' | 'rule' }
  })
  return { a, byRule: [...c.byRule], byWords: [...c.byWords].filter(t => !c.byRule.has(t)), gaps }
}

const tacticLabel = (t: string, lang: Lang) => DRILL.tactics[t]?.[lang] ?? t

function CoachPanel({ coach, lang }: { coach: Coach; lang: Lang }) {
  const { a } = coach
  return (
    <div className="coach">
      <div className="row-between"><span className="coach-k">{t('JAGA coach')}</span><CategoryChip small category={a.category} /></div>
      <Highlighted text={a.masked} evidence={a.evidence} signals={a.signals} />
      {a.rules.map(r => <p key={r.id} className="coach-rule">• {r.reason}</p>)}
      <div className="chips">
        {coach.byRule.map(t => <span key={t} className="chip chip-tactic">{tacticLabel(t, lang)}</span>)}
        {coach.byWords.map(t => <span key={t} className="chip chip-word">{tacticLabel(t, lang)} · words only</span>)}
      </div>
      {coach.gaps.map(g => (
        <p key={g.tactic} className={`gap gap-${g.kind}`}>
          {t(g.kind === 'language' ? 'Language Gap' : 'Not caught by the rules yet')}: {tacticLabel(g.tactic, lang)}
          {g.kind === 'language' ? ' ' + t('is caught in the other language but not in this one.') : '. ' + t('JAGA misses this tactic on this line.')}
        </p>
      ))}
    </div>
  )
}

// ---------------- spot the tactic ----------------

function wordRange(text: string, start: number) {
  const cps = Array.from(text)
  let e = start
  while (e < cps.length && !/\s/u.test(cps[e])) e++
  return [start, e] as const
}

function SpotLine({ coach, lang, onDone }: { coach: Coach; lang: Lang; onDone: () => void }) {
  const [picked, setPicked] = useState<Set<number>>(new Set())
  const [checked, setChecked] = useState(false)
  const { a } = coach
  const flagged = [...a.evidence, ...a.signals]
  const hit = (s: number) => { const [ws, we] = wordRange(a.masked, s); return flagged.some(([fs, fe]) => fs < we && ws < fe) }
  if (checked) {
    const mine = [...picked]
    const both = mine.filter(hit).length
    const cps = Array.from(a.masked)
    let jagaWords = 0
    for (let i = 0; i < cps.length; i++) if (!/\s/u.test(cps[i]) && (i === 0 || /\s/u.test(cps[i - 1])) && hit(i)) jagaWords++
    return (
      <>
        <p className="spot-result">{t('You and JAGA both picked {both} word(s). JAGA marked {jaga}; you picked {mine}.', { both, jaga: jagaWords, mine: mine.length })}
          {mine.length - both > 0 && ' ' + t('{n} of your picks are not in JAGA\'s rules — your instinct may still be right.', { n: mine.length - both })}</p>
        <CoachPanel coach={coach} lang={lang} />
      </>
    )
  }
  return (
    <div className="coach">
      <p className="coach-k">{t('Tap the words that feel like a tactic, then check.')}</p>
      <Highlighted text={a.masked} evidence={[]} picked={picked} onPick={s => { const n = new Set(picked); if (n.has(s)) n.delete(s); else n.add(s); setPicked(n) }} />
      <button className="btn btn-small" onClick={() => { setChecked(true); onDone() }}>{t('Check with JAGA')}</button>
    </div>
  )
}

// ---------------- free reply (DRL-02, DRL-10) ----------------

const INTENT_ORDER = ['stop', 'verify', 'ask', 'comply']
function intentOf(text: string): string | null {
  const low = text.toLowerCase()
  for (const intent of INTENT_ORDER) {
    const words = DRILL.languages.flatMap(l => DRILL.intent_words[intent]?.[l] ?? [])
    if (words.some(w => new RegExp(`(?<![\\p{L}\\p{N}])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'u').test(low))) return intent
  }
  return null
}

// ---------------- play ----------------

interface Step { node: string; choice?: string; intent?: string; reply?: string; t: number }

export function DrillPlay({ scenarioId, initialLang, gentle, spot }: { scenarioId: string; initialLang: Lang; gentle: boolean; spot: boolean }) {
  const sc = DRILL.scenarios.find(s => s.id === scenarioId) as DrillScenario
  const [lang, setLang] = useState<Lang>(initialLang)
  const [node, setNode] = useState(sc.start)
  const [steps, setSteps] = useState<Step[]>([{ node: sc.start, t: Date.now() }])
  const [checks, setChecks] = useState<Set<string>>(new Set())
  const [spotted, setSpotted] = useState<Set<string>>(new Set())
  const [reply, setReply] = useState('')
  const [replyNote, setReplyNote] = useState<string | null>(null)
  const [stopped, setStopped] = useState(false)
  const started = useRef(Date.now())
  const saved = useRef(false)
  const n = sc.nodes[node]
  const ended = !!n.end || stopped

  const save = (outcome: string, finalSteps: Step[], finalChecks: Set<string> = checks) => {
    if (saved.current) return
    saved.current = true
    try {
      api.drillSave({ scenario: sc.id, lang, started: started.current, ended: Date.now(), outcome, gentle, spot, steps: finalSteps, checks: [...finalChecks] })
    } catch { /* not on a phone */ }
  }

  const choose = (c: DrillChoice, masked?: string) => {
    const next = [...steps]
    next[next.length - 1] = { ...next[next.length - 1], choice: c.id, intent: c.intent, ...(masked ? { reply: masked } : {}) }
    next.push({ node: c.next, t: Date.now() })
    const ck = new Set(checks); (c.checks ?? []).forEach(x => ck.add(x))
    setChecks(ck); setSteps(next); setNode(c.next); setReply(''); setReplyNote(null)
    const target = sc.nodes[c.next]
    if (target.end) save(target.outcome ?? 'end', next, ck)
    window.scrollTo(0, 0)
  }

  const sendReply = () => {
    if (!reply.trim() || !n.choices) return
    const masked = analyse(reply.trim()).masked // DRL-10: masked on the phone before anything is kept
    const intent = intentOf(reply)
    const c = intent ? n.choices.find(x => x.intent === intent) : undefined
    if (!c) { setReplyNote('JAGA could not tell what you meant. Pick one of the options, or try other words.'); return }
    choose(c, masked)
  }

  const stop = () => { setStopped(true); save('stopped', steps) }

  return (
    <>
      <header className="top drill-top">
        <span className="brand-sm">{sc.title[lang]}</span>
        <button className="btn btn-stop" onClick={stop} disabled={ended}>{t('Stop')}</button>
      </header>
      <p className="sim-label">{t('SIMULATION · fictional names, numbers and links · practice only')}</p>
      <div className="pad"><LangToggle lang={lang} onChange={setLang} /></div>

      {stopped ? <Stopped lang={lang} /> : ended ? (
        <Debrief sc={sc} lang={lang} steps={steps} checks={checks} outcomeText={n.text?.[lang] ?? ''} outcome={n.outcome ?? 'safe'} />
      ) : (
        <>
          <div className="chat">
            <p className="chat-sender">{sc.sender[lang]}</p>
            {(n.lines ?? []).map(line => {
              const coach = coachFor(line, lang)
              return (
                <div key={line.id + lang} className="turn">
                  <div className={`bubble ${gentle ? 'bubble-gentle' : ''}`}>{line.text[lang]}</div>
                  {spot && !spotted.has(line.id)
                    ? <SpotLine key={line.id + lang + 's'} coach={coach} lang={lang} onDone={() => setSpotted(new Set([...spotted, line.id]))} />
                    : <CoachPanel coach={coach} lang={lang} />}
                </div>
              )
            })}
          </div>
          {gentle && <p className="gentle-note">{t('Take your time. Nothing here is real, and you can stop whenever you like.')}</p>}
          <div className="choices">
            <p className="coach-k">{t('What do you do?')}</p>
            {(n.choices ?? []).map(c => (
              <button key={c.id} className="btn choice" onClick={() => choose(c)}>
                {gentle && c.intent === 'verify' && <span className="safe-hint" title={t('Safe move')}>🛡 </span>}{c.label[lang]}
              </button>
            ))}
            <details className="free">
              <summary>{t('Or type your own reply')}</summary>
              <p className="fine">{t('Do not type real names, numbers or codes. JAGA masks anything that looks real before saving.')}</p>
              <textarea value={reply} maxLength={300} onChange={e => setReply(e.target.value)} rows={2} />
              <button className="btn btn-small" onClick={sendReply}>{t('Send reply')}</button>
              {replyNote && <p className="warn">{replyNote}</p>}
            </details>
          </div>
        </>
      )}
    </>
  )
}

function Stopped({ lang }: { lang: Lang }) {
  return (
    <Card>
      <h3>{lang === 'ms' ? 'Tidak mengapa untuk berhenti.' : "It's fine to stop."}</h3>
      <p>{lang === 'ms'
        ? 'Taktik penipuan dibina untuk menimbulkan tekanan. Jika ini mengingatkan anda kepada sesuatu yang pernah berlaku, berbual dengan orang yang anda percaya boleh membantu.'
        : 'Scam scripts are built to feel stressful. If this reminded you of something that happened, talking to someone you trust can help.'}</p>
      <button className="btn" onClick={() => go('drill')}>{t('Back to drills')}</button>
    </Card>
  )
}

// ---------------- debrief (DRL-06): tactics timeline, checks, transfer checklist ----------------

function Debrief({ sc, lang, steps, checks, outcomeText, outcome }: {
  sc: DrillScenario; lang: Lang; steps: Step[]; checks: Set<string>; outcomeText: string; outcome: string
}) {
  const visited = steps.map(s => sc.nodes[s.node]).filter(x => !x.end)
  const lines = visited.flatMap(v => v.lines ?? [])
  const taken = sc.checks.filter(c => checks.has(c))
  const missed = sc.checks.filter(c => !checks.has(c))
  const other: Lang = lang === 'en' ? 'ms' : 'en'
  return (
    <>
      <section className={`debrief-head out-${outcome}`}>
        <p className="tag">{t('[ DEBRIEF ]')}</p>
        <p>{outcomeText}</p>
      </section>

      <Card>
        <h3>{t('Tactics, in order')}</h3>
        <ol className="timeline">
          {lines.map(l => {
            const c = coachFor(l, lang)
            return (
              <li key={l.id}>
                <p className="fine">{c.a.masked}</p>
                <div className="chips">
                  {c.byRule.map(t => <span key={t} className="chip chip-tactic">{tacticLabel(t, lang)}</span>)}
                  {c.byWords.map(t => <span key={t} className="chip chip-word">{tacticLabel(t, lang)}</span>)}
                  {c.gaps.map(g => <span key={g.tactic} className={`chip chip-gap`}>{g.kind === 'language' ? 'Language Gap: ' : 'Missed: '}{tacticLabel(g.tactic, lang)}</span>)}
                </div>
              </li>
            )
          })}
        </ol>
        <p className="fine">{t('Solid and dashed tags come from JAGA\'s analyser on that line. "Missed" and "Language Gap" mark tactics the script used that the rules did not catch.')}</p>
      </Card>

      <Card>
        <h3>{t('Checks you made')}</h3>
        <ul className="checks">
          {taken.map(c => <li key={c} className="ck-yes">✓ {DRILL.checks[c][lang]}</li>)}
          {missed.map(c => <li key={c} className="ck-no">○ {DRILL.checks[c][lang]}</li>)}
        </ul>
        <p className="fine">{taken.length > 0
          ? t('What you did well is listed with a tick. The circles are habits worth practising next time — not marks against you.')
          : t('Finishing a drill is practice that counts. The circles are habits worth trying next time.')}</p>
      </Card>

      <Card><h3>{t('Before you transfer')}</h3><TransferChecklist lang={lang} compact /></Card>

      <div className="pad col">
        <button className="btn btn-primary" onClick={() => { location.hash = `#/drill/play/${sc.id}/${other}/${Date.now()}` }}>Play again in {other === 'ms' ? 'Bahasa Melayu' : 'English'}</button>
        <button className="btn" onClick={() => { location.hash = `#/drill/play/${sc.id}/${lang}/${Date.now()}` }}>{t('Try different choices')}</button>
        <button className="btn btn-ghost" onClick={() => go('drill')}>{t('Back to drills')}</button>
      </div>
    </>
  )
}

// ---------------- drill home ----------------

export function DrillHome({ lang, setLang, gentle, setGentle, spot, setSpot }: {
  lang: Lang; setLang: (l: Lang) => void; gentle: boolean; setGentle: (b: boolean) => void; spot: boolean; setSpot: (b: boolean) => void
}) {
  const [status, refresh] = usePoll(api.status, 4000)
  const [demoEvents] = usePoll(() => api.events(20, true), 3000)
  const [sessions] = usePoll(() => api.drillSessions(10), 5000)
  const [limitNote, setLimitNote] = useState<string | null>(null)
  const titles = useMemo(() => Object.fromEntries(DRILL.scenarios.map(s => [s.id, s.title])), [])
  const start = (id: string) => {
    try {
      const r = api.drillCanStart()
      if (!r.ok) { setLimitNote(`You have started ${r.startedLastHour} drills this hour. Take a break and try again later.`); return }
    } catch { /* not on a phone */ }
    location.hash = `#/drill/play/${id}/${lang}/${Date.now()}`
  }
  return (
    <>
      <Header title={t('Scam Drill')} />
      <section className="hero hero-drill">
        <p className="tag">{t('[ PRACTICE · SIMULATION ]')}</p>
        <h2 className="hero-title">{t('Practise')} <span>{t('spotting')}</span> {t('the tactics.')}</h2>
        <p className="muted">{t('The drill helps you practise recognising common tactics. Every message is fictional, and the coach shows what JAGA\'s analyser finds on each line, including what it misses.')}</p>
      </section>
      <div className="pad"><LangToggle lang={lang} onChange={l => { setLang(l); try { api.setLanguage(l) } catch { /* dev */ } }} /></div>
      <div className="pad toggles">
        <label className="check"><input type="checkbox" checked={gentle} onChange={e => setGentle(e.target.checked)} /><span>{t('Gentle mode: softer look, safe moves marked, reminders that you can stop')}</span></label>
        <label className="check"><input type="checkbox" checked={spot} onChange={e => setSpot(e.target.checked)} /><span>{t('Spot-the-tactic: tap suspicious words before the coach shows its answer')}</span></label>
      </div>
      {limitNote && <p className="pad warn">{limitNote}</p>}
      {DRILL.scenarios.map(s => (
        <Card key={s.id} className="scenario" onClick={() => start(s.id)}>
          <h3>{s.title[lang]}</h3>
          <p className="muted">{s.summary[lang]}</p>
          <span className="link">{t('Start ›')}</span>
        </Card>
      ))}
      <p className="fine pad">{t('Drill text: draft, not yet reviewed by fluent speakers or a fraud adviser. Every name, bank, number and link in it is made up.')}</p>

      <div className="section-head"><h3>{t('Live SMS demo')}</h3></div>
      <Card>
        <p className="muted">{t('For a presenter: switch Demo mode on, then send a fictional SMS from a second phone. It goes through the real notification path and alert, and is kept here, out of your history.')}</p>
        <label className="check">
          <input type="checkbox" checked={!!status?.demoMode} onChange={e => { api.setDemoMode(e.target.checked); refresh() }} />
          <span>{t('Demo mode')} {t(status?.demoMode ? 'on' : 'off')}</span>
        </label>
        <button className="btn btn-ghost" onClick={() => go('sample')}>{t('Recorded fallback: replay the demo SMS')}</button>
        <p className="fine">{t('Fallback message: "{text}"', { text: SAMPLE_SMS })}</p>
      </Card>
      <EventList rows={demoEvents ?? []} empty={t('No demo messages yet.')} />

      {sessions && sessions.length > 0 && (
        <>
          <div className="section-head"><h3>{t('Your past drills')}</h3></div>
          <Card>
            <ul className="plain">
              {sessions.map(s => <li key={s.id}>{fmtTime(s.started)} · {titles[s.scenario]?.[s.lang as Lang] ?? s.scenario} · {s.outcome ?? 'unfinished'}</li>)}
            </ul>
            <p className="fine">{t('Kept on this phone in a separate drill store, apart from your message history.')}</p>
          </Card>
        </>
      )}
    </>
  )
}
