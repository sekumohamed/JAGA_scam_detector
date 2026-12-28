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
  navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => undefined)
}
