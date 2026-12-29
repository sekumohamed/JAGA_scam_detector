import { useMemo } from 'react'
import { languageOf } from '../analysis/language'
import { Card } from '../ui'
import { t } from '../i18n'

const TIER_NOTE: Record<string, string> = {
  Supported: 'Tested on real messages in this language.',
  Experimental: 'Tested on a small set of real messages in this language only.',
  Unsupported: 'Not tested on real messages in this language yet: treat the result as a rough guide.',
}

// Languages JAGA claims for the prototype (owner, 29 Dec 2026): English and Bahasa Melayu.
const CLAIM: Record<string, string> = {
  zh: 'Chinese is experimental in this prototype and not one of the languages JAGA claims.',
  ta: 'Tamil is experimental in this prototype and not one of the languages JAGA claims.',
}

export function LanguageCard({ masked }: { masked: string }) {
  const l = useMemo(() => languageOf(masked), [masked])
  return (
    <Card>
      <h3>{t('Language')}</h3>
      <p><span className={`tier tier-${l.tier.toLowerCase()}`}>{l.name} · {l.tier}</span></p>
      <p className="fine">{t(l.cell === 'unk' ? 'JAGA could not tell the language from the words left after masking.' : TIER_NOTE[l.tier])} {CLAIM[l.cell] ? t(CLAIM[l.cell]) : ''} {t('The rules work the same in every language. The AI second opinion is an English beta: it adds a range to English messages only.')}</p>
    </Card>
  )
}
