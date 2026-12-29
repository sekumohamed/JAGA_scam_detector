import { Fragment, useEffect, useState } from 'react'
import { AndroidWebAppCard, WebPhoneCard } from './PhoneLink'
import { api, onNative } from '../bridge'
import { Card, fmtTime, Header, Toast, usePoll } from '../ui'
import { protectionState } from './Home'
import { DeleteHistory, HistoryCard, ScreenLangCard, ThreadBufferCard } from './Options'
import { SecondOpinionSetting } from './SecondOpinion'
import { NetworkActivity } from './ReceiptView'
import { t } from '../i18n'

const ERRORS: Record<string, string> = {
  no_apps: 'Choose at least one app first.',
  no_access: 'Allow notification access first (step 2).',
  connecting: "JAGA's listener is still connecting. Try again in a few seconds.",
  pause_first: 'Pause protection before changing apps.',
}

export function Setup() {
  const [s, refresh] = usePoll(api.status)
  const [toast, setToast] = useState<string | null>(null)
  const [confirmWipe, setConfirmWipe] = useState(false)
  const say = (msg: string) => { setToast(msg); setTimeout(() => setToast(null), 3500) }

  useEffect(() => onNative(e => {
    if (e.type === 'enabled') say(t('Protection on. {n} existing messages marked as already seen.', { n: e.seen ?? 0 }))
    if (e.type === 'paused') say(t('Protection paused.'))
    if (e.type === 'wiped') say(t('All JAGA data deleted.'))
    refresh()
  }), []) // eslint-disable-line react-hooks/exhaustive-deps

  if (!s) return <Header title={t('Setup')} />
  const p = protectionState(s)
  const toggleApp = (pkg: string) => {
    const chosen = s.apps.filter(a => a.chosen).map(a => a.pkg)
    const next = chosen.includes(pkg) ? chosen.filter(x => x !== pkg) : [...chosen, pkg]
    const r = api.setApps(next)
    if (!r.ok) say(t(ERRORS[r.error ?? ''] ?? 'Could not save.'))
    refresh()
  }
  const toggle = () => {
    const r = s.enabled ? api.pause() : api.enable()
    if (!r.ok) say(t(ERRORS[r.error ?? ''] ?? 'Something went wrong.'))
    refresh()
  }

  const wipeCard = (what: string) => (
    <Card>
      <h3>{t('Delete all JAGA data')}</h3>
      {!confirmWipe
        ? <button className="btn btn-danger" onClick={() => setConfirmWipe(true)}>{t('Delete all JAGA data…')}</button>
        : <>
            <p className="warn" role="alert">{what} It cannot be undone.</p>
            <div className="row">
              <button className="btn btn-danger" onClick={() => { api.wipe(); setConfirmWipe(false) }}>{t('Delete')}</button>
              <button className="btn btn-ghost" onClick={() => setConfirmWipe(false)}>{t('Cancel')}</button>
            </div>
          </>}
    </Card>
  )

  if (s.platform === 'web') return (
    <>
      <Header back title={t('Settings and data')} />
      <Card>
        <h3>{t('How JAGA works in a browser')}</h3>
        <ul className="bullets">
          <li>{t('It checks only messages you paste or share to it. A web page cannot read your notifications or your inbox.')}</li>
          <li>{t('The check runs here, in this browser, with the same rules as the Android app. The page is blocked from opening any network connection, so the text cannot be sent anywhere.')}</li>
          <li>{t('JAGA keeps the message and the result in this browser\'s storage, with one-time codes, card and account numbers hidden first.')}</li>
        </ul>
      </Card>
      <Card>
        <h3>{t('Install and offline use')}</h3>
        <p className={s.offlineReady ? 'ok' : 'muted'}>{t(s.offlineReady ? 'Ready to work offline.' : 'Not cached yet. Reload once while online to make JAGA work offline.')}</p>
        <p className="muted">{t(s.installed ? 'Installed as an app.' : 'To install: open the browser menu and choose Install app or Add to Home screen. On Android this also adds JAGA to the Share menu.')}</p>
      </Card>
      <WebPhoneCard />
      <Card>
        <h3>{t('Demo mode')}</h3>
        <p className="muted">{t('For a live demo: messages you check go to the demo log, out of your history and counts.')}</p>
        <label className="check">
          <input type="checkbox" checked={s.demoMode} onChange={e => { api.setDemoMode(e.target.checked); refresh() }} />
          <span>{t('Demo mode')}</span>
        </label>
      </Card>
      <ScreenLangCard s={s} />
      <HistoryCard s={s} refresh={refresh} say={say} />
      <DeleteHistory />
      <ThreadBufferCard s={s} refresh={refresh} />
      {s.options && <SecondOpinionSetting on={s.options.secondOpinion !== false} onChange={(on) => { api.setOption('secondOpinion', String(on)); refresh() }} />}
      <NetworkActivity />
      {wipeCard(t('This deletes your history, drill sessions, settings and the request log stored by JAGA in this browser.'))}
      <Toast text={toast} />
    </>
  )

  return (
    <>
      <Header title={t('Setup')} />
      <Card className={`tone-${p.tone}`}>
        <p className="status-title">{p.title}</p>
        <p className="status-detail">{p.detail}</p>
      </Card>

      <Card>
        <h3>{t('What JAGA reads')}</h3>
        <ul className="bullets">
          <li>{t('Only new message notifications from the apps you tick below, from the moment you tap Enable.')}</li>
          <li>{t('Not your inbox, not old messages, not other apps. JAGA has no SMS permission.')}</li>
          <li>{t('Message text stays on this phone. One-time codes, card and account numbers are hidden and other people\'s names taken out before anything is saved. For an unknown number JAGA keeps the number; for a saved contact it keeps no name.')}</li>
          <li>{t('If an app hides a message (for example a one-time code), JAGA shows it as unavailable and never guesses.')}</li>
        </ul>
      </Card>

      <Card>
        <h3><span className="step">1</span> {t('Choose apps')}</h3>
        {s.apps.filter(a => a.installed).map(a => (
          <label key={a.pkg} className="check">
            <input type="checkbox" checked={a.chosen} disabled={s.enabled} onChange={() => toggleApp(a.pkg)} />
            <span>{a.label}</span>
          </label>
        ))}
        {s.apps.every(a => !a.installed) && <p className="warn">{t('None of the supported apps is installed.')}</p>}
        {s.enabled && <p className="fine">{t('Pause protection to change apps.')}</p>}
      </Card>

      <Card>
        <h3><span className="step">2</span> {t('Allow notification access')}</h3>
        <p className={s.access ? 'ok' : 'warn'}>{s.access ? 'Access: allowed' : 'Access: not allowed'}</p>
        <button className="btn" onClick={() => api.open('access')}>{t('Open Notification Access settings')}</button>
        <button className="btn btn-ghost" onClick={() => api.open('appinfo')}>{t('Restricted setting? Open JAGA app info')}</button>
      </Card>

      <Card>
        <h3><span className="step">3</span> {t('Keep JAGA running')}</h3>
        <p className="muted">{t('Some phones stop background apps. In JAGA\'s app info, allow background activity and set battery to unrestricted.')}</p>
        <button className="btn" onClick={() => api.open('appinfo')}>{t('Open JAGA app info')}</button>
        <button className="btn btn-ghost" onClick={() => api.open('battery')}>{t('Open battery optimisation list')}</button>
      </Card>

      <Card>
        <h3><span className="step">4</span> {t('Allow JAGA alerts')}</h3>
        <p className={s.canAlert ? 'ok' : 'warn'}>{s.canAlert ? 'Alerts: allowed' : 'Alerts: not allowed. JAGA can still log, but cannot warn you.'}</p>
        <p className="fine">{t('On the lock screen an alert only says: "{text}"', { text: s.lockScreenText })}</p>
        <button className="btn" onClick={() => { api.requestAlerts(); setTimeout(refresh, 1500) }}>{t('Allow alerts')}</button>
      </Card>

      <Card>
        <h3><span className="step">5</span> {s.enabled ? 'Protection is on' : 'Turn protection on'}</h3>
        <button className={`btn ${s.enabled ? '' : 'btn-primary'}`} onClick={toggle}>{s.enabled ? 'Pause protection' : 'Enable protection'}</button>
      </Card>

      <Card>
        <h3>{t('Demo mode')}</h3>
        <p className="muted">{t('For a live demo with a second phone (D5). While it is on, new messages are still checked and alerted normally, but they are kept in the demo log, out of your history and counts.')}</p>
        <label className="check">
          <input type="checkbox" checked={s.demoMode} onChange={e => { api.setDemoMode(e.target.checked); refresh() }} />
          <span>{t('Demo mode')}</span>
        </label>
      </Card>

      <Card>
        <h3>{t('Status details')}</h3>
        <dl className="kv">
          <dt>{t('Listener')}</dt><dd>{s.connected ? 'connected' : 'not connected'}</dd>
          <dt>{t('Last connect')}</dt><dd>{fmtTime(s.lastConnect)}</dd>
          <dt>{t('Last drop')}</dt><dd>{fmtTime(s.lastDisconnect)}</dd>
          <dt>{t('Last message')}</dt><dd>{fmtTime(s.lastEvent)}</dd>
          <dt>{t('Pending / held')}</dt><dd>{s.pending} / {s.held}</dd>
          {Object.entries(s.states).filter(([, n]) => n > 0).map(([k, n]) => <Fragment key={k}><dt>{k}</dt><dd>{n}</dd></Fragment>)}
        </dl>
        <details>
          <summary>{t('Counters')}</summary>
          <dl className="kv">{Object.entries(s.counters).map(([k, n]) => <Fragment key={k}><dt>{k}</dt><dd>{n}</dd></Fragment>)}</dl>
        </details>
        <button className="btn btn-ghost" onClick={() => api.open('basic')}>{t('Open the basic status screen')}</button>
      </Card>

      <AndroidWebAppCard toast={say} />

      <ScreenLangCard s={s} />
      <HistoryCard s={s} refresh={refresh} say={say} />
      <DeleteHistory />
      <ThreadBufferCard s={s} refresh={refresh} />
      {s.options && <SecondOpinionSetting on={s.options.secondOpinion !== false} onChange={(on) => { api.setOption('secondOpinion', String(on)); refresh() }} />}

      <NetworkActivity />
      {wipeCard(t("This turns protection off and deletes the app list, history, drill sessions, counters and this phone's JAGA key."))}
      <Toast text={toast} />
    </>
  )
}
