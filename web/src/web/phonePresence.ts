import { api } from '../bridge'

/**
 * Is JAGA Protect still installed on this phone? (owner, 26 Dec 2026: the web app said it was
 * paired after the phone app was deleted.) Asked of the browser only, on this phone:
 * navigator.getInstalledRelatedApps() answers for apps this web app lists in its manifest
 * (related_applications) that list this site back (asset_statements in the phone app). Nothing
 * is sent anywhere. Chrome on Android only; elsewhere the answer is "unknown" and nothing changes.
 */
export const PHONE_APP_ID = 'my.jaga.companion'
export const LINK_EVENT = 'jaga-link'

type RelatedApp = { platform?: string; id?: string }

export async function phoneAppInstalled(): Promise<boolean | null> {
  const nav = navigator as Navigator & { getInstalledRelatedApps?: () => Promise<RelatedApp[]> }
  if (typeof nav.getInstalledRelatedApps !== 'function') return null
  try {
    const apps = await nav.getInstalledRelatedApps()
    return apps.some((a) => a.id === PHONE_APP_ID)
  } catch { return null }
}

/**
 * Ends the link when the phone app is gone. "Not installed" is trusted only after the browser has
 * once reported it installed on this device, so a browser that cannot see the app never unpairs.
 */
export async function checkPhoneApp(): Promise<boolean | null> {
  const r = await phoneAppInstalled()
  const s = api.handoffStatus()
  if (!s) return r
  if (r === true) api.handoffAppSeen()
  else if (r === false && s.appSeen && (s.paired || s.pending)) linkLost('missing')
  return r
}

export function linkLost(why: 'missing' | 'unpaired') {
  const r = api.handoffLost(why)
  if (r?.ok) window.dispatchEvent(new Event(LINK_EVENT))
}

const MARKER = /\?pk=([0-9a-f]{8}|none)$/

/**
 * JAGA Protect opens this web app with "?pk=<its pairing id>" or "?pk=none" after the route (see
 * AutoSync.webAppLink). A reinstalled or unpaired JAGA Protect says "none": then a pairing shown
 * here is stale and is ended at once (owner, 28 Dec 2026). The marker is removed from the address
 * before the page reads its route. Returns true when it ended the link.
 */
export function checkPhoneMarker(): boolean {
  const m = location.hash.match(MARKER)
  if (!m) return false
  history.replaceState(null, '', location.pathname + location.search + location.hash.replace(MARKER, ''))
  const s = api.handoffStatus()
  if (!s?.paired) return false          // not paired, or a pairing still being confirmed: nothing to end
  if (m[1] !== 'none' && m[1] === s.keyId) return false
  linkLost('unpaired')
  return true
}

/** Checks when the web app starts and each time it comes back to the front. */
export function watchPhoneApp() {
  if (!/Android/i.test(navigator.userAgent)) return
  const run = () => { checkPhoneApp().then(() => window.dispatchEvent(new Event(LINK_EVENT))).catch(() => undefined) }
  run()
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') run() })
}
