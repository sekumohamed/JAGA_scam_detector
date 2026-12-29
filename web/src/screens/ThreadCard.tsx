import { api } from '../bridge'
import { higher, newRules, THREAD_WINDOW, threadOf, type ThreadItem } from '../thread'
import type { EventDetail } from '../types'
import { CategoryChip, Card } from '../ui'
import { t } from '../i18n'

/** CAP-12: shown only when the thread buffer is turned on in Settings. */
export function ThreadCard({ e }: { e: EventDetail }) {
  if (!e.from) return null
  let group: ThreadItem[] = []
  try {
    const near = api.events(200, e.demo).filter((r) => r.app === e.app && r.id !== e.id &&
      r.receiveTime <= e.receiveTime && e.receiveTime - r.receiveTime <= THREAD_WINDOW)
    const items = near.map((r) => api.event(r.id)).filter((d) => d && d.ok !== false)
      .map((d) => ({ id: d.id, app: d.app, receiveTime: d.receiveTime, from: d.from, text: d.display ?? d.masked }))
    group = threadOf({ id: e.id, app: e.app, receiveTime: e.receiveTime, from: e.from, text: e.display ?? e.masked }, items)
  } catch { return null }
  if (group.length === 0) return null
  const together = api.analyse([...group.map((g) => g.text), e.display ?? e.masked ?? ''].join('\n'))
  const added = newRules(e.rules, together.rules)
  const worse = higher(together.category, e.category)
  return (
    <Card>
      <h3>{t(group.length === 1 ? 'Read with the {n} message before it' : 'Read with the {n} messages before it', { n: group.length })}</h3>
      <p className="fine">{t('Approximate: grouped by the same unknown number in this app within 30 minutes. Numbers can be faked or change, and saved contacts are never grouped.')}</p>
      {worse || added.length > 0 ? (
        <>
          <p>{t('Together they look like')} <CategoryChip category={together.category} small />.</p>
          {added.length > 0 && <ul className="bullets">{added.map((r) => <li key={r.id}>{r.reason}</li>)}</ul>}
          <p className="fine">{t('This note does not change the result for this message.')}</p>
        </>
      ) : <p className="muted">{t('Read together, they show no extra warning signs.')}</p>}
    </Card>
  )
}
