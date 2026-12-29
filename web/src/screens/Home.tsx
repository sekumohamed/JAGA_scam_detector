import { api } from '../bridge'
import { GetFromPhoneButton } from './PhoneLink'
import type { Status } from '../types'
import { Card, CategoryChip, fmtTime, go, Header, usePoll } from '../ui'
import { t } from '../i18n'

export function protectionState(s: Status): { tone: 'ok' | 'warn' | 'bad' | 'off'; title: string; detail: string } {
  if (s.platform === 'web') return { tone: 'ok', title: t('Ready to check messages'), detail: t('Paste or share a message to check it here, in this browser. A web page cannot read your notifications, so it checks only what you give it.') }
  // REQ-INP-19: never "on" when access is revoked or the listener is disconnected.
  if (!s.enabled) return { tone: 'off', title: t('Protection off'), detail: t('Nothing is being read. Finish setup to turn it on.') }
  if (!s.access) return { tone: 'bad', title: t('Protection degraded'), detail: t('Notification access was turned off. Turn it back on in Setup.') }
  if (!s.connected) return { tone: 'bad', title: t('Protection degraded'), detail: t("JAGA's listener is not connected. Android is being asked to reconnect it.") }
  if (s.clockChangedAt) return { tone: 'warn', title: t('Protection on, check the clock'), detail: t('The phone clock was changed, so some new SMS may not be checked. Set automatic time, then Pause and Enable again.') }
  const apps = s.apps.filter(a => a.chosen).map(a => a.label).join(', ')
  return { tone: 'ok', title: t('Protection on'), detail: t('Since {time}. Checking new messages from {apps}.', { time: fmtTime(s.activationTime), apps }) }
}

export function Home() {
  const [status] = usePoll(api.status)
  const [events] = usePoll(() => api.events(30, false))
  if (!status) return <Header />
  const p = protectionState(status)
  const flagged = (events ?? []).filter(e => e.category && e.category !== 'INSUFFICIENT').slice(0, 3)
  const analysed = (events ?? []).filter(e => e.category).length
  const web = status.platform === 'web'
  const requests = web ? api.receiptOverall().networkCalls.length : 0

  return (
    <>
      <Header />
      {web && <GetFromPhoneButton />}
      <section className={`hero tone-${p.tone}`}>
        <p className="tag">[ {t(status.demoMode ? 'DEMO MODE' : 'SCAM CHECK')} ]</p>
        <h2 className="hero-title">{t('Pause.')}<br /><span>{t('Check.')}</span> {t('Stay safe.')}</h2>
        <div className="status-row">
          <span className={`dot dot-${p.tone}`} aria-hidden="true" />
          <div>
            <p className="status-title">{p.title}</p>
            <p className="status-detail">{p.detail}</p>
          </div>
        </div>
        {web && <button className="btn btn-primary" onClick={() => go('check')}>{t('Check a message →')}</button>}
        {!web && !status.enabled && <button className="btn btn-primary" onClick={() => go('setup')}>{t('Set up protection →')}</button>}
        {status.demoMode && <p className="note warn">{t('Demo mode is on: new messages go to the demo log, not your history.')}</p>}
      </section>

      <Card className="receipt-card" onClick={() => go('setup')}>
        <div className="row-between">
          <h3>{t('Privacy')}</h3><span className="chip chip-ok">{t('Local-only')}</span>
        </div>
        {web ? <>
          <p className="big-num">0 <small>{t('requests carrying messages')}</small></p>
          <p className="muted">{t("Messages are checked in this browser and never sent. The page is blocked from opening any connection. Requests that loaded the app's own files: {n}. Settings lists each one, and every message has its own privacy receipt.", { n: requests })}</p>
        </> : <>
          <p className="big-num">{status.internetPermission ? '?' : '0'} <small>{t('network calls')}</small></p>
          <p className="muted">{status.internetPermission
            ? t('This build can use the internet. Setup lists every call.')
            : t('This build of JAGA has no internet permission, so Android blocks every network call. Messages are checked on this phone.')}</p>
        </>}
      </Card>

      <div className="section-head"><h3>{t('Recent warnings')}</h3><a href="#/history">{t('All history ›')}</a></div>
      {flagged.length === 0
        ? <p className="muted pad">{analysed ? t('No warnings yet · messages checked: {n}.', { n: analysed }) : t('No warnings yet.')}</p>
        : flagged.map(e => (
          <Card key={e.id} className="event-card" onClick={() => go(`event/${e.id}`)}>
            <div className="row-between"><CategoryChip category={e.category} /><span className="muted">{fmtTime(e.receiveTime)}</span></div>
            <p className="event-app">{e.app}{e.alerted ? t(' · alert shown') : ''}</p>
          </Card>
        ))}

      <div className="grid2">
        <Card className="action" onClick={() => go('drill')}>
          <span className="action-icon">▶</span>
          <h3>{t('Scam Drill')}</h3>
          <p className="muted">{t('Practise spotting tactics in a safe simulation.')}</p>
        </Card>
        <Card className="action" onClick={() => go('transfer')}>
          <span className="action-icon">✓</span>
          <h3>{t('Before you transfer')}</h3>
          <p className="muted">{t('A short checklist before you move money.')}</p>
        </Card>
      </div>

      <Card className="action" onClick={() => go('ask')}>
        <h3>{t('Ask JAGA')}</h3>
        <p className="muted">{t('Not sure about a message or call? Answer 3 quick questions and get plain advice.')}</p>
      </Card>

      <Card className="action" onClick={() => go('challenge')}>
        <h3>{t('Family question')}</h3>
        <p className="muted">{t('A question only your family knows stops "new number, send money" scams.')}</p>
      </Card>

      {web && <p className="pad"><a href="#/setup">{t('Settings and your data ›')}</a></p>}
      <p className="fine pad">{t('Prototype. JAGA helps you pause and verify messages it can see; some messages may not be visible to it. Rules {v}: word lists not yet reviewed by fluent speakers, so every language is experimental.', { v: status.rulesVersion })}</p>
    </>
  )
}
