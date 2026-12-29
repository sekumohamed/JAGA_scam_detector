import { useState } from 'react'
import { TRANSFER } from '../data'
import type { Lang } from '../types'
import { Card, Header, LangToggle } from '../ui'
import { t } from '../i18n'

/** REQ-PRV-09 / ALR-07: the Before You Transfer checklist, from the template file. Ticks are not stored. */
export function TransferChecklist({ lang, compact }: { lang: Lang; compact?: boolean }) {
  const [done, setDone] = useState<Set<string>>(new Set())
  const t = TRANSFER
  return (
    <>
      {!compact && <p className="lead">{t.intro[lang]}</p>}
      <ol className="checklist">
        {t.steps.map(s => (
          <li key={s.id}>
            <label className="check">
              <input type="checkbox" checked={done.has(s.id)} onChange={() => {
                const n = new Set(done); if (n.has(s.id)) n.delete(s.id); else n.add(s.id); setDone(n)
              }} />
              <span>{s.text[lang]}</span>
            </label>
          </li>
        ))}
      </ol>
      <div className="callout">
        <h4>{t.already_paid.title[lang]}</h4>
        <p>{t.already_paid.text[lang]}</p>
      </div>
    </>
  )
}

export function Transfer({ initialLang }: { initialLang: Lang }) {
  const [lang, setLang] = useState<Lang>(initialLang)
  return (
    <>
      <Header back title={TRANSFER.title[lang]} />
      <div className="pad"><LangToggle lang={lang} onChange={setLang} /></div>
      <Card><TransferChecklist lang={lang} /></Card>
      <p className="fine pad">{TRANSFER.footer[lang]}</p>
      <p className="fine pad">{t('Draft wording, not yet reviewed by fluent speakers or a fraud adviser.')}</p>
    </>
  )
}
