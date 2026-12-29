import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { platform } from './bridge'
import { checkPhoneMarker, watchPhoneApp } from './web/phonePresence'
import './styles.css'

if (platform === 'android') document.documentElement.classList.add('native')

if (platform === 'web') {
  // before the page reads its route: JAGA Protect's "?pk=" marker (registered before the router's listener)
  checkPhoneMarker()
  window.addEventListener('hashchange', () => { checkPhoneMarker() })
  watchPhoneApp()
}

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)

// Browser only: offline use and Share to JAGA. Inside the Android app the page is served from
// the APK with no network, so no service worker is needed there.
if (platform === 'web' && import.meta.env.PROD && 'serviceWorker' in navigator && location.protocol !== 'file:') {
  // An installed app can stay open for days, so look for a new version whenever it is opened or
  // comes back to the front. The new worker takes over at once (skipWaiting + claim in sw.js); the
  // page that is already running still has the old code, so offer a reload (owner, 29 Dec 2026).
  const hadController = !!navigator.serviceWorker.controller
  navigator.serviceWorker.register('./sw.js', { scope: './', updateViaCache: 'none' }).then((reg) => {
    const check = () => { reg.update().catch(() => undefined) }
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check() })
    setInterval(check, 60 * 60 * 1000)
  }).catch(() => undefined)
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController) window.dispatchEvent(new Event('jaga-update-ready'))
  })
}
