import { useState } from 'react'
import { api } from '../bridge'
import type { EventRow } from '../types'
import { Card, CategoryChip, fmtTime, go, Header, usePoll } from '../ui'
import { t } from '../i18n'
import { GetFromPhoneButton } from './PhoneLink'
import { platform } from '../bridge'
import { DeleteHistory } from './Options'

type Filter = 'all' | 'warnings' | 'quiet' | 'unchecked'

const STATE_NOTE: Record<string, string> = {
  AMBIGUOUS: 'Time unclear, not checked',
  SENSITIVE_HIDDEN: 'Hidden by the app (for example a code)',
  TRUNCATED: 'Only part of the message was visible',
  STALE_TIME: 'Arrived late',
  UNSUPPORTED_FORMAT: 'Format not supported',
}

function matches(e: EventRow, f: Filter) {
  if (f === 'warnings') return e.category !== null && e.category !== 'INSUFFICIENT'
  if (f === 'quiet') return e.category === 'INSUFFICIENT' || e.category === 'CAUTION'
  if (f === 'unchecked') return e.category === null
  return true
}

export function EventList({ rows, empty }: { rows: EventRow[]; empty: string }) {
  if (rows.length === 0) return <p className="muted pad">{empty}</p>
  return (
    <>
      {rows.map(e => (
        <Card key={e.id} className="event-card" onClick={() => go(`event/${e.id}`)}>
          <div className="row-between">
            <CategoryChip category={e.category} />
            <span className="muted">{fmtTime(e.receiveTime)}</span>
          </div>
          <p className="event-app">{e.app}{e.alerted ? ' · alert shown' : ''}{e.demo ? ' · demo' : ''}</p>
          <p className="fine">
            {STATE_NOTE[e.state] ? t(STATE_NOTE[e.state]) : (e.category ? t(e.rules.length === 1 ? '{n} rule matched' : '{n} rules matched', { n: e.rules.length }) : e.status.toLowerCase().replace('_', ' '))}
            {' · '}{e.length} characters
          </p>
        </Card>
      ))}
    </>
  )
}

/** On-phone history from the local store; works with no server or pairing (ALR-05, REQ-PRV-11). */
export function History() {
  const [filter, setFilter] = useState<Filter>('all')
  const [rows, refresh] = usePoll(() => api.events(200, false))
  const shown = (rows ?? []).filter(e => matches(e, filter))
  return (
    <>
      <Header title={t('History')} />
      <div className="seg seg-scroll" role="group" aria-label={t('Filter')}>
        {([['all', 'All'], ['warnings', 'Warnings'], ['quiet', 'Quiet log'], ['unchecked', 'Not checked']] as [Filter, string][]).map(([k, l]) => (
          <button key={k} className={filter === k ? 'on' : ''} aria-pressed={filter === k} onClick={() => setFilter(k)}>{t(l)}</button>
        ))}
      </div>
      {platform === 'web' && <GetFromPhoneButton />}
      <p className="fine pad">{platform === 'web' ? t('Stored on this device only. Each entry keeps the message with one-time codes, card and account numbers hidden.') : t('Stored on this phone only. Each entry keeps the message with one-time codes, card and account numbers hidden.')}</p>
      <EventList rows={shown} empty={t(rows ? 'Nothing here yet.' : 'Loading…')} />
      {(rows ?? []).length > 0 && <DeleteHistory compact done={refresh} />}
    </>
  )
}
