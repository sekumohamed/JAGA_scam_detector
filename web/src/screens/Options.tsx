import { useState } from 'react'
import { api } from '../bridge'
import type { Status } from '../types'
import { Card, LangToggle } from '../ui'
import { t } from '../i18n'

const LABEL: Record<number, string> = { 7: '7 days', 30: '30 days', 90: '90 days', 365: '1 year', 0: 'Until I delete it' }
const CHOICES = [7, 30, 90, 365, 0]
const DEFAULT_DAYS = 7

/** TBD-13: how long history is kept. A shorter period deletes older messages now, so it asks first. */
export function HistoryCard({ s, refresh, say }: { s: Status; refresh: () => void; say: (t: string) => void }) {
  const days = s.options?.historyDays ?? DEFAULT_DAYS
  const [ask, setAsk] = useState<number | null>(null)
  if (!s.options) return null
  const apply = (d: number) => {
    const r = api.setOption('historyDays', String(d))
    setAsk(null)
    if (r?.ok) say(r.deleted ? t(r.deleted === 1 ? '{n} older message deleted.' : '{n} older messages deleted.', { n: r.deleted }) : t('History is now kept for {age}.', { age: t(LABEL[d]).toLowerCase() }))
    refresh()
  }
  const pick = (d: number) => {
    if (d === days) return
    const shorter = d !== 0 && (days === 0 || d < days)
    if (shorter) setAsk(d); else apply(d)
  }
  return (
    <Card>
      <h3>{t('Keep history for')}</h3>
      <p className="muted">{t('Messages older than this are deleted automatically on this device. Drill sessions are kept.')}</p>
      <div className="row" role="radiogroup" aria-label={t('Keep history for')}>
        {CHOICES.map((d) => (
          <label key={d} className="check">
            <input type="radio" name="historyDays" checked={days === d} onChange={() => pick(d)} />
            <span>{t(LABEL[d])}{d === DEFAULT_DAYS ? ' ' + t('(default)') : ''}</span>
          </label>
        ))}
      </div>
      {ask !== null && (
        <>
          <p className="warn" role="alert">{t('Messages older than {age} will be deleted now. This cannot be undone.', { age: t(LABEL[ask]).toLowerCase() })}</p>
          <div className="row">
            <button className="btn btn-danger" onClick={() => apply(ask)}>{t('Delete older and keep {age}', { age: t(LABEL[ask]).toLowerCase() })}</button>
            <button className="btn btn-ghost" onClick={() => setAsk(null)}>{t('Cancel')}</button>
          </div>
        </>
      )}
    </Card>
  )
}

/** CAP-12: off by default. */
export function ThreadBufferCard({ s, refresh }: { s: Status; refresh: () => void }) {
  if (!s.options) return null
  return (
    <Card>
      <h3>{t('Read messages in a row')}</h3>
      <p className="muted">{t('Some scams arrive in several short messages. When this is on, a message from an unknown number is also read together with the messages it sent in the 30 minutes before, and the result shows anything they add. The grouping is approximate: numbers can be faked or change, and saved contacts are never grouped. Nothing new is kept.')}</p>
      <label className="check">
        <input type="checkbox" checked={s.options.threadBuffer} onChange={(e) => { api.setOption('threadBuffer', String(e.target.checked)); refresh() }} />
        <span>{t('Read messages in a row (off by default)')}</span>
      </label>
    </Card>
  )
}

/** TBD-11: screen language. Malay is a draft (TBD-12); the page reloads so every screen switches at once. */
export function ScreenLangCard({ s }: { s: Status }) {
  if (!s.options) return null
  const lang = s.options.screenLang === 'ms' ? 'ms' : 'en'
  return (
    <Card>
      <h3>{t('Screen language')}</h3>
      <p className="muted">{t('Menus, buttons, results and reasons. Malay is a draft not yet checked by fluent speakers; anything not translated yet stays in English.')}</p>
      <LangToggle lang={lang} onChange={(l) => { if (l !== lang) { api.setOption('screenLang', l); setTimeout(() => location.reload(), 400) /* let the browser finish saving first */ } }} />
    </Card>
  )
}

/** Manual delete of the whole history (owner, 29 Dec 2026). Asks first; settings, pairing and drills stay. */
export function DeleteHistory({ done, compact = false }: { done?: (n: number) => void; compact?: boolean }) {
  const [ask, setAsk] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  const body = (
    <>
      {!compact && <h3>{t('Delete history')}</h3>}
      {!ask && <button className="btn btn-danger" onClick={() => { setAsk(true); setNote(null) }}>{t('Delete all history')}</button>}
      {ask && (
        <>
          <p className="warn" role="alert">{t('Every message in history on this device will be deleted. This cannot be undone. Settings, pairing and drill sessions stay.')}</p>
          <div className="row">
            <button className="btn btn-danger" onClick={() => {
              const r = api.deleteHistory(); setAsk(false)
              const n = r?.deleted ?? 0
              setNote(t(n === 1 ? '{n} message deleted.' : '{n} messages deleted.', { n }))
              done?.(n)
            }}>{t('Yes, delete all history')}</button>
            <button className="btn btn-ghost" onClick={() => setAsk(false)}>{t('Cancel')}</button>
          </div>
        </>
      )}
      {note && <p className="ok" role="status">{note}</p>}
    </>
  )
  return compact ? <div className="pad">{body}</div> : <Card>{body}</Card>
}
