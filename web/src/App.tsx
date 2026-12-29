import { useState } from 'react'
import { hasNative } from './bridge'
import { Check } from './screens/Check'
import { PhoneGone, PhoneLinkResult } from './screens/PhoneLink'
import { SAMPLE_SMS } from './data'
import { DrillHome, DrillPlay } from './screens/Drill'
import { EventView, SampleView } from './screens/EventView'
import { History } from './screens/History'
import { Home } from './screens/Home'
import { Setup } from './screens/Setup'
import { Transfer } from './screens/Transfer'
import { Challenge } from './screens/Challenge'
import { AskJaga } from './screens/Ask'
import type { Lang } from './types'
import { BottomNav, Shield, UpdateBanner, useRoute } from './ui'
import { api } from './bridge'
import { screenLang, setScreenLang } from './i18n'

// TBD-11: the screen language is read once at start; changing it in Settings reloads the page.
try { setScreenLang(api.status().options?.screenLang) } catch { /* bridge missing: English */ }

function initialLang(): Lang {
  try {
    const raw = window.JagaNative?.status()
    const l = raw ? JSON.parse(raw).uiLang : 'en'
    return l === 'ms' || screenLang() === 'ms' ? 'ms' : 'en'   // drills start in the screen language; the drill can still switch
  } catch { return screenLang() }
}

export function App() {
  const route = useRoute()
  const [lang, setLang] = useState<Lang>(initialLang)
  const [gentle, setGentle] = useState(false)
  const [spot, setSpot] = useState(false)

  if (!hasNative()) {
    return (
      <main className="app">
        <section className="hero"><Shield size={40} /><h2 className="hero-title">JAGA could not start</h2>
          <p className="muted">This browser blocked JAGA's on-device storage. Try a normal (not private) window, or another browser.</p></section>
      </main>
    )
  }

  const [a, b, c, d] = route
  let screen
  let nav = a ?? ''
  if (!a) screen = <Home />
  else if (a === 'history') screen = <History />
  else if (a === 'check') { screen = <Check key={b ?? 'paste'} shared={b === 'shared'} />; nav = 'check' }
  else if (a === 'phone-link') { screen = <PhoneLinkResult added={Number(b) || 0} skipped={Number(c) || 0} differ={Number(d) || 0} />; nav = 'history' }
  else if (a === 'phone-missing' || a === 'phone-unpaired') { screen = <PhoneGone why={a === 'phone-missing' ? 'missing' : 'unpaired'} />; nav = 'setup' }
  else if (a === 'event' && b) { screen = <EventView key={b} id={Number(b)} />; nav = 'history' }
  // owner, 29 Dec 2026: no Privacy Receipt page; each message has its own, the request log is in Settings
  else if (a === 'receipt' && b) { screen = <EventView key={b} id={Number(b)} />; nav = 'history' }
  else if (a === 'receipt') { screen = <Setup />; nav = 'setup' }
  else if (a === 'transfer') { screen = <Transfer initialLang={lang} />; nav = '' }
  else if (a === 'challenge') { screen = <Challenge />; nav = '' }
  else if (a === 'ask') { screen = <AskJaga key={b ?? 'new'} eventId={b ? Number(b) : undefined} />; nav = 'ask' }
  else if (a === 'setup') screen = <Setup />
  else if (a === 'sample') { screen = <SampleView text={SAMPLE_SMS} />; nav = 'drill' }
  else if (a === 'drill' && b === 'play' && c) {
    const l: Lang = d === 'ms' ? 'ms' : d === 'en' ? 'en' : lang
    screen = <DrillPlay key={route.join('/')} scenarioId={c} initialLang={l} gentle={gentle} spot={spot} />
    nav = 'drill'
  }
  else if (a === 'drill') screen = <DrillHome lang={lang} setLang={setLang} gentle={gentle} setGentle={setGentle} spot={spot} setSpot={setSpot} />
  else screen = <Home />

  const playing = a === 'drill' && b === 'play'
  return (
    <>
      <main className={`app ${playing ? 'app-drill' : ''}`}><UpdateBanner />{screen}</main>
      {!playing && <BottomNav current={nav} />}
    </>
  )
}
