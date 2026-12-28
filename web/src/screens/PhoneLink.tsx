import { useEffect, useState } from 'react'
import { api, type HandoffStatus } from '../bridge'
import { Card, fmtTime, go, Header } from '../ui'
import { phoneAppLink } from '../web/handoff'
import { checkPhoneApp, LINK_EVENT, linkLost } from '../web/phonePresence'

/**
 * Phone app -> web app hand-off (TBD-22, docs/WEB_FIRST.md section 5).
 *
 * Pairing: the web app makes a random key and hands it to the phone app through an Android
 * intent: link (never a web address, never sent to a server). The phone shows the same six
 * digits and asks before it accepts the key, then sends an empty signed "hello" back.
 * After that the phone app can send MASKED results, signed with that key; the web app checks the
 * signature and runs its own analysis on the masked copy before keeping it.
 */

const ERRORS: Record<string, string> = {
  not_paired: 'This web app is not paired with a JAGA phone app yet. Pair it in Settings first.',
  other_key: 'This came from a JAGA phone app that is paired with a different web app, so it was not saved.',
  bad_signature: 'The signature did not match, so JAGA did not save it. Only messages sent by your paired phone app are accepted.',
  bad_payload: 'The hand-off was damaged or too large, so nothing was saved.',
  not_handoff: 'This is not a hand-off from the JAGA phone app.',
}

/** Saves a hand-off from the phone app, then opens the result. Shared by Check and #/from-phone. */
export function importHandoff(text: string): string | null {
  const r = api.handoffImport(text)
  if (!r.ok) return ERRORS[r.error ?? ''] ?? 'Could not read the hand-off.'
  if (r.id) go(`event/${r.id}`)
  else go(`phone-link/${r.added ?? 0}/${r.skipped ?? 0}/${r.differ ?? 0}`)
  return null
}

/** Web Settings: pair with the phone app, or show the pairing. */
const PHONE_SETUP = phoneAppLink('setup')
const android = typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent)

/** Re-reads the link status every few seconds and whenever the phone-app check changes it. */
function useHandoffStatus(every: number) {
  const [s, setS] = useState<HandoffStatus | null>(() => api.handoffStatus())
  useEffect(() => {
    const refresh = () => setS(api.handoffStatus())
    const t = setInterval(refresh, every)
    window.addEventListener(LINK_EVENT, refresh)
    return () => { clearInterval(t); window.removeEventListener(LINK_EVENT, refresh) }
  }, [every])
  return [s, () => setS(api.handoffStatus())] as const
}

/** Why the link was ended, shown until the next pairing. */
function LostNote({ s }: { s: HandoffStatus }) {
  if (s.paired || s.pending || !s.lostAt) return null
  return s.lostWhy === 'unpaired'
    ? <p className="note warn">JAGA Protect on this phone is no longer paired with this web app (it was reinstalled or unpaired), so the link was ended on {fmtTime(s.lostAt)}. Messages already received stay in your history. Pair again below.</p>
    : <p className="note warn">JAGA Protect is not installed on this phone any more, so the link was ended on {fmtTime(s.lostAt)}. Messages already received stay in your history. To link again, install JAGA Protect, then tap <b>Pair with the phone app</b>.</p>
}

export function WebPhoneCard() {
  const [s, refresh] = useHandoffStatus(2000)
  const [link, setLink] = useState<string | null>(null)
  const [installed, setInstalled] = useState<boolean | null>(null)
  useEffect(() => { checkPhoneApp().then(setInstalled).catch(() => undefined) }, [])
  if (!s) return null

  const pair = () => { const r = api.handoffPair(); if (r.ok && r.link) setLink(r.link); refresh() }
  const unpair = () => { if (confirm('Unpair the phone app? Messages already received stay in your history.')) { api.handoffUnpair(); setLink(null); refresh() } }

  return (
    <Card>
      <h3>Phone protection</h3>
      {android && (
        <>
          <p className="muted">JAGA Protect, the phone app, reads new SMS and WhatsApp messages on this phone, warns you, and passes them to this web app. Its own icon shows whether it is on and linked; set it up from here or from that icon.</p>
          <a className="btn" href={PHONE_SETUP}>Open phone protection settings</a>
          <p className="fine">{installed === true ? 'JAGA Protect is installed on this phone.' : installed === false ? 'JAGA Protect is not installed on this phone.' : 'Nothing happens? JAGA Protect is not installed on this phone yet.'}</p>
        </>
      )}
      <LostNote s={s} />
      {s.paired ? (
        <>
          <p className="ok">Paired with JAGA Protect since {fmtTime(s.pairedAt)}.</p>
          <p className="muted">{s.received ?? 0} message{s.received === 1 ? '' : 's'} received. New ones come across when you tap a JAGA alert or <b>Get messages from phone</b> on Home or History. Pairing code {s.code}.</p>
          <button className="btn btn-ghost" onClick={unpair}>Unpair</button>
        </>
      ) : s.pending && link ? (
        <>
          <p>Pairing code: <b className="code">{s.code}</b></p>
          <ol className="bullets">
            <li><a className="btn btn-primary" href={link}>Open the JAGA phone app</a></li>
            <li>Check that the phone shows the same six digits, then tap <b>Pair</b> there.</li>
            <li>The phone opens this web app again and the pairing is done.</li>
          </ol>
          <p className="fine">The code expires in 10 minutes. This needs the JAGA phone app on this same phone.</p>
        </>
      ) : (
        <>
          <p className="muted">The JAGA Android companion reads new SMS and WhatsApp messages on this phone. Pair it with this web app and it can send you what it caught, so your checks are all in one place.</p>
          <ul className="bullets">
            <li>Each message comes across with one-time codes, card and account numbers hidden and other people's names taken out, on the phone. An unknown sender's number comes across so you can see who sent it; a saved contact's name, chat and group names never do.</li>
            <li>It goes from app to app on this phone, into this installed web app only. Nothing goes through a server, and it is never put in a link, so it never enters browser history.</li>
            <li>Each hand-off is encrypted and signed with a key made here; anything else is refused. This web app then checks the message again itself.</li>
          </ul>
          <button className="btn btn-primary" onClick={pair}>Pair with the phone app</button>
        </>
      )}
    </Card>
  )
}

/** Result page after a hand-off of several messages. Route: #/phone-link/<added>/<skipped>/<differ> */
export function PhoneLinkResult({ added, skipped, differ }: { added: number; skipped: number; differ: number }) {
  return (
    <>
      <Header back title="From your phone" />
      <Card>
        <h3>{added === 0 && skipped === 0 ? 'Paired with the JAGA phone app' : `${added} message${added === 1 ? '' : 's'} received from the phone app`}</h3>
        {skipped > 0 && <p className="muted">{skipped} were already here and were not added again.</p>}
        {differ > 0 && <p className="note warn">For {differ}, this web app's check gave a different result from the phone's. The web app's result is shown.</p>}
        <p className="muted">Each one was checked again here before it was saved. Codes and card or account numbers stayed hidden, and names were taken out.</p>
        <button className="btn btn-primary" onClick={() => go('history')}>Open history</button>
      </Card>
    </>
  )
}

/** Android Settings: the web app link (pair status, send new messages). */
export function AndroidWebAppCard({ toast }: { toast: (t: string) => void }) {
  const [s, setS] = useState<HandoffStatus | null>(() => api.handoffStatus())
  const refresh = () => setS(api.handoffStatus())
  useEffect(() => { const t = setInterval(refresh, 3000); return () => clearInterval(t) }, [])
  if (!s) return null
  const send = () => {
    const r = api.handoffSend('new')
    if (r.ok) toast(r.sent ? `Sending ${r.sent} message${r.sent === 1 ? '' : 's'} to the web app` : 'No new messages to send')
    else toast(r.error === 'not_paired' ? 'Pair with the web app first' : r.error === 'no_web_app' ? 'Install the JAGA web app first (Chrome menu, Install app)' : 'Could not send')
    refresh()
  }
  return (
    <Card>
      <h3>JAGA web app</h3>
      {s.paired ? (
        <>
          <p className="ok">Paired since {fmtTime(s.pairedAt)} (code {s.code}).</p>
          <label className="row-gap">
            <input type="checkbox" checked={!!s.auto} disabled={!s.webAppInstalled} onChange={e => {
              const r = api.handoffAuto(e.target.checked)
              if (e.target.checked && r.ok) toast(r.sent ? `On. Sending ${r.sent} waiting message${r.sent === 1 ? '' : 's'} now` : 'On. New messages go to the web app whenever you open JAGA')
              refresh()
            }} />
            <span><b>Send to the web app automatically</b></span>
          </label>
          <p className="fine">{s.auto
            ? 'On. Messages waiting here are sent when you tap a JAGA alert, or tap "Get messages from phone" in the web app. Android does not let JAGA open the web app by itself in the background, so they arrive the next time you do either.'
            : 'Off. Use the button below to send.'}</p>
          <p className="muted">{s.unsent ?? 0} checked message{s.unsent === 1 ? '' : 's'} waiting. Only masked copies are sent, with other people's names taken out, encrypted, from this app to the installed web app on this phone. No server, no link, nothing in browser history. Messages checked before 24 Dec 2026 may contain a name, so they stay on this phone.</p>
          <div className="row-gap">
            <button className="btn btn-primary" onClick={send} disabled={!s.unsent || !s.webAppInstalled}>Send now</button>
            <button className="btn btn-ghost" onClick={() => { if (confirm('Unpair the web app? It keeps what it already received.')) { api.handoffUnpair(); refresh() } }}>Unpair</button>
          </div>
          {!s.webAppInstalled && <p className="note warn">The JAGA web app is not installed on this phone, so nothing can be sent. In Chrome, open it and choose menu, Install app.</p>}
        </>
      ) : (
        <>
          <p className="muted">Send what this app catches to the JAGA web app, so all your checks are in one place. Open the web app, go to Settings, and tap <b>Pair with the phone app</b>.</p>
          <button className="btn" onClick={() => api.open('webapp')}>Open the web app</button>
        </>
      )}
    </Card>
  )
}

/** Web app on an Android phone, paired: one tap asks the phone app for waiting messages (jaga://sync).
 *  The phone app then shares them straight back into this installed web app. Nothing goes over the network. */
export function GetFromPhoneButton() {
  const [s] = useHandoffStatus(5000)
  if (!android || !s) return null
  if (!s.paired && !s.pending && s.lostAt) return (
    <div className="pad">
      <LostNote s={s} />
      <button className="btn" onClick={() => go('setup')}>Open Settings</button>
    </div>
  )
  if (!s.paired) return null
  return (
    <div className="pad">
      <button className="btn" onClick={() => { location.href = phoneAppLink('sync') }}>Get messages from phone</button>
      <p className="fine">Asks the JAGA phone app on this phone for new checked messages. Masked, encrypted, app to app.</p>
    </div>
  )
}

/** Alert / history detail on Android: send this one message to the web app. */
export function SendToWebButton({ id }: { id: number }) {
  const s = api.handoffStatus()
  const [note, setNote] = useState<string | null>(null)
  if (!s?.paired) return null
  return (
    <>
      <button className="btn" onClick={() => { const r = api.handoffSend(id); setNote(r.ok ? 'Opening the web app…' : 'Could not send this message.') }}>Send to web app</button>
      {note && <p className="fine">{note}</p>}
    </>
  )
}

/**
 * Routes #/phone-missing and #/phone-unpaired. #/phone-missing is where Chrome goes when an intent:
 * link to JAGA Protect finds no app installed; #/phone-unpaired is opened by JAGA Protect itself
 * when it has no pairing key (it was reinstalled or unpaired). Either way the stored key is dead.
 */
export function PhoneGone({ why }: { why: 'missing' | 'unpaired' }) {
  useEffect(() => { linkLost(why) }, [why])
  return (
    <>
      <Header back title="Phone protection" />
      <Card>
        {why === 'missing' ? (
          <>
            <h3>JAGA Protect is not installed</h3>
            <p className="muted">This phone does not have the JAGA Protect app any more, so this web app is no longer linked to it. Messages already received stay in your history.</p>
            <p className="muted">To link again, install JAGA Protect, turn it on, then come back to Settings and tap <b>Pair with the phone app</b>.</p>
          </>
        ) : (
          <>
            <h3>Pair again</h3>
            <p className="muted">JAGA Protect on this phone is not paired with this web app any more (it was reinstalled or unpaired), so the old link was ended. Messages already received stay in your history.</p>
          </>
        )}
        <button className="btn btn-primary" onClick={() => go('setup')}>Open Settings</button>
      </Card>
    </>
  )
}
