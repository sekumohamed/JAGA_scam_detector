import { api } from '../bridge'
import { useMemo } from 'react'
import { languageOf } from '../analysis/language'
import type { AiUse, Receipt } from '../types'
import { Card, fmtTime } from '../ui'
import { t } from '../i18n'

/**
 * REQ-PRV-02 / ALR-06. Owner, 29 Dec 2026: no separate Privacy Receipt page; each message carries its
 * own receipt (MessageReceipt, on the message screen), and the app-wide request log lives in Settings
 * (NetworkActivity). Source, where processed, the requests around the check, what was kept, expiry, exports.
 */
/** TBD-13: the receipt states how long the message is kept. */
function expiryText(r: Receipt, where: string): string {
  const w = t(where)
  if (r.expiry) return t('Deleted automatically on {date}. You can change how long history is kept in {where}.', { date: new Date(r.expiry).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' }), where: w })
  if (r.expiryDays) return t('Each message is deleted automatically {n} days after it arrived (change this in {where}).', { n: r.expiryDays, where: w })
  if (r.expiryDays === 0) return t('Kept until you delete it: you chose "Until I delete it" in {where}, or choose Delete all JAGA data.', { where: w })
  return t('No automatic expiry in this version. Kept until you choose Delete all JAGA data in {where}.', { where: w })
}

const KEPT_WEB = [
  'The message with one-time codes, card and account numbers hidden (links and phone numbers are kept, so you can see them)',
  'A fully masked copy for the rules: links and numbers replaced too',
  'The category, the rules that matched and where in the masked text',
  'Message length and the time you checked it',
]
const KEPT_PHONE = [
  'The message with one-time codes, card and account numbers hidden and other people\'s names taken out (links and phone numbers are kept, so you can see them)',
  'The number of an unknown sender (never a saved contact\'s name)',
  'A fully masked copy for the rules: links and numbers replaced too',
  'The category, the rules that matched and where in the masked text',
  'Message length, capture state and times',
  'A keyed hash, so the same message is not checked twice',
]

/** The receipt for one message, shown on its own message screen. */
const AI_NOTE: Record<AiUse, string> = {
  raised: 'Rules, and the on-device AI model (English beta), which raised the result.',
  same: 'Rules, and the on-device AI model (English beta), which agreed or found less, so the rules\' result stands.',
  other: 'Rules only: the on-device AI model is an English beta and this message is not in English.',
  off: 'Rules only: the on-device AI model is turned off in Settings.',
  pending: 'Rules only so far: the on-device AI model had not loaded yet.',
}

export function MessageReceipt({ id, masked, ai, voice }: { id: number; masked?: string | null; ai?: AiUse | null; voice?: boolean }) {
  const lang = useMemo(() => (masked ? languageOf(masked) : null), [masked])
  let r: (Receipt & { ok?: boolean }) | null = null
  try { r = api.receipt(id) } catch { r = null }
  if (!r || r.ok === false) return null
  const web = r.platform === 'web'
  const at = r.checkedAt ?? r.receiveTime ?? 0
  // the phone app keeps its own log; count what it recorded from 1 s before to 5 s after the check
  const calls = r.checkCalls ?? r.networkCalls.filter(c => c.at >= at - 1000 && c.at <= at + 5000).length
  const fromPhone = /from phone/.test(r.app ?? '')
  const exports = r.exports.length
  return (
    <Card className="receipt msg-receipt">
      <div className="row-between"><h3>{t('Privacy receipt for this message')}</h3><span className="chip chip-ok">{t('Local-only')}</span></div>
      <div className="rc-row">
        <span className="rc-k">{t('Where processed')}</span>
        <span className="rc-v">{web
          ? t('In this browser, by JAGA\'s rules {v}. No server and no cloud model were used.', { v: r.rulesVersion })
          : t('On this phone, by JAGA\'s rules {v}. No server and no cloud model were used.', { v: r.rulesVersion })}
          {at ? <> {t('Checked {time}.', { time: fmtTime(at) })}</> : null}
          {fromPhone && <> {t('The JAGA phone app checked it first; this web app checked it again itself.')}</>}
        </span>
      </div>
      {voice && <div className="rc-row">
        <span className="rc-k">{t('Voice note')}</span>
        <span className="rc-v">{t('Turned into text on this device (beta, may mishear). The audio was deleted right after; JAGA keeps only the masked text. No voiceprint.')}</span>
      </div>}
      <div className="rc-row">
        <span className="rc-k">{t('Checked by')}</span>
        <span className="rc-v">{t(AI_NOTE[ai ?? 'pending'])}</span>
      </div>
      {lang && <div className="rc-row">
        <span className="rc-k">{t('Language')}</span>
        <span className="rc-v">{t('{name}. Not yet tested on real messages in this language, so treat the result as a guide.', { name: lang.cell === 'unk' ? t('Not clear') : lang.name })}</span>
      </div>}
      <div className="rc-row">
        <span className="rc-k">{t('Requests carrying this message')}</span>
        <span className="rc-v">
          <strong className="big-num">0</strong>{' '}
          {web ? t('The page is blocked from opening any connection, so the message could not be sent anywhere.')
               : (r.internetPermission ? t('This build declares the internet permission; every call it makes is listed in Setup.') : t('This build of JAGA has no internet permission, so Android blocks every network call.'))}
          {calls > 0 && <><br /><span className="fine">{t(calls === 1 ? "Around the time of the check, {n} request loaded one of JAGA's own files (listed in Settings)." : "Around the time of the check, {n} requests loaded JAGA's own files (listed in Settings).", { n: calls })}</span></>}
        </span>
      </div>
      <div className="rc-row"><span className="rc-k">{t('Expiry')}</span><span className="rc-v">{expiryText(r, web ? 'Settings' : 'Setup')}</span></div>
      <div className="rc-row"><span className="rc-k">{t('Exports')}</span><span className="rc-v">{exports === 0
        ? t('None. Nothing has been saved or shared from this message.')
        : t(exports === 1 ? '{n} case report saved as a file on this device, last on {time}. Each holds the message with codes, card and account numbers hidden and names taken out. Saving a file sends nothing; where it goes after that is up to you.' : '{n} case reports saved as a file on this device, last on {time}. Each holds the message with codes, card and account numbers hidden and names taken out. Saving a file sends nothing; where it goes after that is up to you.',
            { n: exports, time: fmtTime(Math.max(...(r.exports as { at?: number }[]).map((x) => x.at ?? 0))) })}</span></div>
      <details className="rc-more">
        <summary>{t('What was kept, and what was not')}</summary>
        <div className="rc-row">
          <span className="rc-k">{t(web ? 'Kept in this browser' : 'Kept on this phone')}</span>
          <span className="rc-v"><ul className="bullets">{(web && !fromPhone ? KEPT_WEB : KEPT_PHONE).map(k => <li key={k}>{t(k)}</li>)}</ul></span>
        </div>
        <div className="rc-row">
          <span className="rc-k">{t('Not kept')}</span>
          <span className="rc-v">{web
            ? t('The original text, one-time codes, card and account numbers, and saved contacts\' names. Text shared to JAGA from another app is passed from the service worker to the page in memory and never saved as written. Names inside a message you paste or share yourself are not masked yet.')
            : t('The original message text, one-time codes, card and account numbers, and saved contacts\' names. The conversation is kept only as a keyed hash. Other people\'s names: in group chats the member\'s name in front of and inside the message is taken out before anything is kept; in one-to-one chats the sender\'s name in front is taken out. Messages kept before 24 Dec 2026 may still contain a name; they are never sent to the web app.')}</span>
        </div>
        {fromPhone && <div className="rc-row">
          <span className="rc-k">{t('From the phone app')}</span>
          <span className="rc-v">{t('Messages the JAGA phone app sends you arrive app to app on this phone, shared straight into this installed web app: never through a server, never in a link or browser history. They are encrypted and signed with the pairing key, carry the message with one-time codes, card and account numbers hidden (other people\'s names taken out on the phone; an unknown sender\'s number, but never a contact\'s name, chat or group name), and this web app checks each one again itself. Receiving them makes no network request. If automatic sending is on in the phone app, it sends whenever you open JAGA; "Get messages from phone" asks for them with one tap.')}</span>
        </div>}
        <p className="fine">{t(web ? 'Every request JAGA has made since you first opened it is listed in Settings, under Network activity.' : 'Every network call JAGA has made is listed in Setup, under Network activity.')}</p>
      </details>
    </Card>
  )
}

/** The app-wide request log and the data credits, in Settings (web) or Setup (phone app). */
export function NetworkActivity() {
  let r: Receipt | null = null
  try { r = api.receiptOverall() } catch { r = null }
  if (!r) return null
  if (r.platform !== 'web') return (
    <Card className="receipt">
      <h3>{t('Network activity')}</h3>
      <div className="rc-row"><span className="rc-k">{t('Mode')}</span><span className="rc-v">{t('Local-only. No message content leaves this phone.')}</span></div>
      <div className="rc-row">
        <span className="rc-k">{t('Network calls')} {r.since ? `since ${fmtTime(r.since)}` : ''}</span>
        <span className="rc-v">
          {r.networkCalls.length === 0
            ? <><strong className="big-num">0</strong> {t('recorded.')}</>
            : <ul className="calls">{r.networkCalls.map((c, i) => (
                <li key={i}>{fmtTime(c.at)} · {c.host} · {c.purpose} · {c.bytesOut} B out / {c.bytesIn} B in {c.ok ? '' : '(failed)'}</li>
              ))}</ul>}
          <br />
          {r.internetPermission
            ? <span className="warn">{t('This build declares the internet permission; every call it makes is listed above.')}</span>
            : <span className="ok">{t('Checked on this phone just now: this build of JAGA has no internet permission, so Android blocks any network call. The interface is bundled in the app and loads nothing from the internet.')}</span>}
          <br /><span className="fine">{t('Android\'s WebView, a separate system app that draws this screen, may update itself on its own. JAGA turns off its usage reports and never passes it message content.')}</span>
        </span>
      </div>
      <p className="fine">{t('This receipt describes engineering safeguards, not a legal conclusion. A Malaysian legal and Play policy review is still pending (REQ-PRV-01).')}</p>
    </Card>
  )
  const host = location.host || 'this file'
  return (
    <>
      <Card className="receipt">
        <h3>{t('Network activity')}</h3>
        <div className="rc-row"><span className="rc-k">{t('Mode')}</span><span className="rc-v">{t('Local-only. No message content leaves this browser.')}</span></div>
        <details className="rc-more">
          <summary>{t('Every request since {time}: {n}', { time: r.since ? fmtTime(r.since) : '-', n: r.networkCalls.length })}</summary>
          {r.networkCalls.length === 0
            ? <p><strong className="big-num">0</strong> {t('recorded.')}</p>
            : <ul className="calls">{r.networkCalls.map((c, i) => (
                <li key={i}>{fmtTime(c.at)} · {c.host} · {c.purpose} · {c.bytesIn} B in {c.ok ? '' : '(failed)'}</li>
              ))}</ul>}
        </details>
        <p className="ok">{t('Every request above fetched one of JAGA\'s own files from {host}. None carried message text: the page\'s content policy blocks it from opening any connection (connect-src \'none\'), and the browser enforces that.', { host })}</p>
        <p className="fine">{t('Not visible to this page, so not listed: the browser itself re-checks JAGA\'s service worker file for updates (about once a day), fetches the app icon and manifest when you install it, and may check addresses with its own safe-browsing service. None of these includes message text.')} {t('{host} can see your IP address and the time whenever a file is fetched.', { host })}</p>
        <p className="fine">{t('This receipt describes engineering safeguards, not a legal conclusion. A Malaysian legal review is still pending (REQ-PRV-01).')}</p>
      </Card>
      <Card>
        <h3>{t('AI second opinion and data credits')}</h3>
        <p className="fine">{t('The English beta AI second opinion is a small model inside this app (under 400 KB). It runs on this device and sends nothing anywhere. It was trained on masked public SMS datasets, used under the Creative Commons Attribution 4.0 licence (CC BY 4.0), plus fictional notices written for JAGA:')}</p>
        <ul className="bullets fine">
          <li>SMS Spam Collection: T. A. Almeida and J. M. G. Hidalgo, UCI Machine Learning Repository, doi 10.24432/C5CC84.</li>
          <li>SMS Phishing Dataset: S. Mishra and D. Soni, Mendeley Data, doi 10.17632/f45bkkt8pr.1.</li>
          <li>Dataset for smishing message classification: A. Liutkevičius, A. Janavičiūtė and N. Morkevičius, Zenodo, doi 10.5281/zenodo.25485809.</li>
          <li>Smishing dataset of &quot;Fishing for Smishing&quot;: S. Agarwal, A. Papasavva, G. Suarez-Tangil and M. Vasek, ACM IMC 2025.</li>
        </ul>
        <p className="fine">{t('JAGA changed them: phone numbers, links, codes and personal names masked, duplicates removed, labels mapped to JAGA\'s risk levels. Licence: https://creativecommons.org/licenses/by/4.0/')}</p>
        <p className="fine">{t("Voice notes (beta) are turned into text by Whisper tiny, a speech model released by OpenAI (MIT licence, github.com/openai/whisper), taken from OpenAI's own release and converted by JAGA to run in the browser with ONNX Runtime Web (Microsoft, MIT licence) and Transformers.js (Hugging Face, Apache-2.0). They run on this device.")}</p>
      </Card>
    </>
  )
}
