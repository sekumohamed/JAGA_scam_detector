import { useMemo } from 'react'
import { languageOf } from '../analysis/language'
import { Card } from '../ui'

const TIER_NOTE: Record<string, string> = {
  Supported: 'Tested on real messages in this language.',
  Experimental: 'Tested on a small set of real messages in this language only.',
  Unsupported: 'Not tested on real messages in this language yet: treat the result as a rough guide.',
}

export function LanguageCard({ masked }: { masked: string }) {
  const l = useMemo(() => languageOf(masked), [masked])
  return (
    <Card>
      <h3>Language</h3>
      <p><span className={`tier tier-${l.tier.toLowerCase()}`}>{l.name} · {l.tier}</span></p>
      <p className="fine">{l.cell === 'unk' ? 'JAGA could not tell the language from the words left after masking.' : TIER_NOTE[l.tier]} The rules work the same in every language. The AI second opinion is off in this prototype: it will be switched on only after it is trained and tested on real, human-written messages.</p>
    </Card>
  )
}
