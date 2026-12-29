import { api } from '../bridge'
import type { Receipt } from '../types'
import { Card, CategoryChip, fmtTime, Header } from '../ui'
import { t } from '../i18n'

/**
 * REQ-PRV-02 / ALR-06: source, where processed, every network call since the alert, what was
 * kept, expiry and exports. The list of calls comes from the phone's own log; this build has no
 * internet permission, which the phone checks and reports.
 */
/** TBD-13: the receipt states how long the message is kept. */
function expiryText(r: Receipt, where: string): string {
  const w = t(where)
  if (r.expiry) return t('Deleted automatically on {date}. You can change how long history is kept in {where}.', { date: new Date(r.expiry).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' }), where: w })
  if (r.expiryDays) return t('Each message is deleted automatically {n} days after it arrived (change this in {where}).', { n: r.expiryDays, where: w })
  if (r.expiryDays === 0) return t('Kept until you delete it: you chose "Until I delete it" in {where}, or choose Delete all JAGA data.', { where: w })
  return t('No automatic expiry in this version. Kept until you choose Delete all JAGA data in {where}.', { where: w })
}

export function ReceiptView({ id }: { id?: number }) {
  let r: (Receipt & { ok?: boolean }) | null = null
  try { r = id ? api.receipt(id) : api.receiptOverall() } catch { r = null }
  if (!r || r.ok === false) return <><Header back={!!id} title={t('Privacy Receipt')} /><p className="pad">{t('No receipt for this message.')}</p></>
  const since = id ? r.receiveTime : r.since
  if (r.platform === 'web') return <WebReceipt r={r} id={id} since={since ?? null} />
  return (
    <>
      <Header back={!!id} title={t('Privacy Receipt')} />
      <section className="receipt">
        <p className="tag">[ {id ? t('MESSAGE #{n}', { n: r.eventId ?? '' }) : t('THIS PROTECTION PERIOD')} ]</p>

        {id && (
          <div className="rc-row">
            <span className="rc-k">{t('Source')}</span>
            <span className="rc-v">{r.app} · received {fmtTime(r.receiveTime)} {r.category !== undefined && <CategoryChip small category={r.category ?? null} />}{r.demo ? ' · demo log' : ''}</span>
          </div>
        )}
        <div className="rc-row"><span className="rc-k">{t('Mode')}</span><span className="rc-v">{t('Local-only. No message content leaves this phone.')}</span></div>
        <div className="rc-row"><span className="rc-k">{t('Where processed')}</span><span className="rc-v">{t('On this phone, by JAGA\'s rules {v}. No server and no cloud model were used.', { v: r.rulesVersion })}</span></div>

        <div className="rc-row">
          <span className="rc-k">{t('Network calls')} {since ? `since ${fmtTime(since)}` : ''}</span>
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

        <div className="rc-row">
          <span className="rc-k">{t('Kept on this phone')}</span>
          <span className="rc-v">
            <ul className="bullets">
              {(!id || r.maskedKept) && <li>{t('The message with one-time codes, card and account numbers hidden and other people\'s names taken out (links and phone numbers are kept, so you can see them)')}</li>}
              {(!id || r.maskedKept) && <li>{t('The number of an unknown sender (never a saved contact\'s name)')}</li>}
              {(!id || r.maskedKept) && <li>{t('A fully masked copy for the rules: links and numbers replaced too')}</li>}
              <li>{t('The category, the rules that matched and where in the masked text')}</li>
              <li>{t('Message length, capture state and times')}</li>
              <li>{t('A keyed hash, so the same message is not checked twice')}</li>
            </ul>
          </span>
        </div>
        <div className="rc-row">
          <span className="rc-k">{t('Not kept')}</span>
          <span className="rc-v">{t('The original message text, one-time codes, card and account numbers, and saved contacts\' names. The conversation is kept only as a keyed hash. Other people\'s names: in group chats the member\'s name in front of and inside the message is taken out before anything is kept; in one-to-one chats the sender\'s name in front is taken out. Messages kept before 24 Dec 2026 may still contain a name; they are never sent to the web app.')}</span>
        </div>
        <div className="rc-row"><span className="rc-k">{t('Expiry')}</span><span className="rc-v">{expiryText(r, 'Setup')}</span></div>
        <div className="rc-row"><span className="rc-k">{t('Exports')}</span><span className="rc-v">{r.exports.length === 0 ? t('None. Nothing has been shared from this phone.') : t('{n} hand-off(s) to the JAGA web app on this phone, {m} masked message(s) in all. App to app on this phone; no server.', { n: r.exports.length, m: (r.exports as { items?: number }[]).reduce((n, x) => n + (x.items ?? 0), 0) })}</span></div>
      </section>
      <Card>
        <p className="fine">{t('This receipt describes engineering safeguards, not a legal conclusion. A Malaysian legal and Play policy review is still pending (REQ-PRV-01).')}</p>
      </Card>
    </>
  )
}

/**
 * The receipt for the web app. It lists every request the page and its service worker made,
 * including loading the app's own files from where it is hosted, and names the requests the
 * browser makes by itself that a page cannot see.
 */
function WebReceipt({ r, id, since }: { r: Receipt; id?: number; since: number | null }) {
  const host = location.host || 'this file'
  return (
    <>
      <Header back={!!id} title={t('Privacy Receipt')} />
      <section className="receipt">
        <p className="tag">[ {id ? t('MESSAGE #{n}', { n: r.eventId ?? '' }) : t('THIS BROWSER')} ]</p>
        {id && (
          <div className="rc-row">
            <span className="rc-k">{t('Source')}</span>
            <span className="rc-v">{r.app} · checked {fmtTime(r.receiveTime)} {r.category !== undefined && <CategoryChip small category={r.category ?? null} />}{r.demo ? ' · demo log' : ''}</span>
          </div>
        )}
        <div className="rc-row"><span className="rc-k">{t('Mode')}</span><span className="rc-v">{t('Local-only. No message content leaves this browser.')}</span></div>
        <div className="rc-row"><span className="rc-k">{t('Where processed')}</span><span className="rc-v">{t('In this browser, by JAGA\'s rules {v}. No server and no cloud model were used.', { v: r.rulesVersion })}</span></div>
        <div className="rc-row">
          <span className="rc-k">{t('Network requests')} {since ? `since ${fmtTime(since)}` : ''}</span>
          <span className="rc-v">
            {r.networkCalls.length === 0
              ? <><strong className="big-num">0</strong> {t('recorded.')}</>
              : <ul className="calls">{r.networkCalls.map((c, i) => (
                  <li key={i}>{fmtTime(c.at)} · {c.host} · {c.purpose} · {c.bytesIn} B in {c.ok ? '' : '(failed)'}</li>
                ))}</ul>}
            <br /><span className="ok">{t('Every request above fetched one of JAGA\'s own files from {host}. None carried message text: the page\'s content policy blocks it from opening any connection (connect-src \'none\'), and the browser enforces that.', { host })}</span>
            <br /><span className="fine">{t('Not visible to this page, so not listed: the browser itself re-checks JAGA\'s service worker file for updates (about once a day), fetches the app icon and manifest when you install it, and may check addresses with its own safe-browsing service. None of these includes message text.')} {host} can see your IP address and the time whenever a file is fetched.</span>
          </span>
        </div>
        <div className="rc-row">
          <span className="rc-k">{t('Kept in this browser')}</span>
          <span className="rc-v"><ul className="bullets">
            <li>{t('The message with one-time codes, card and account numbers hidden (links and phone numbers are kept, so you can see them)')}</li>
            <li>{t('A fully masked copy for the rules: links and numbers replaced too')}</li>
            <li>{t('The category, the rules that matched and where in the masked text')}</li>
            <li>{t('Message length and the time you checked it')}</li>
            <li>{t('The list of network requests shown above')}</li>
            <li>{t('If you paired the JAGA phone app: the pairing key, and the messages it sent you (codes hidden, names taken out, an unknown sender\'s number), marked "from phone"')}</li>
          </ul></span>
        </div>
        <div className="rc-row">
          <span className="rc-k">{t('Not kept')}</span>
          <span className="rc-v">{t('The original text, one-time codes, card and account numbers, and saved contacts\' names. Text shared to JAGA from another app is passed from the service worker to the page in memory and never saved as written. Names inside a message you paste or share yourself are not masked yet.')}</span>
        </div>
        <div className="rc-row">
          <span className="rc-k">{t('From the phone app')}</span>
          <span className="rc-v">{t('Messages the JAGA phone app sends you arrive app to app on this phone, shared straight into this installed web app: never through a server, never in a link or browser history. They are encrypted and signed with the pairing key, carry the message with one-time codes, card and account numbers hidden (other people\'s names taken out on the phone; an unknown sender\'s number, but never a contact\'s name, chat or group name), and this web app checks each one again itself. Receiving them makes no network request. If automatic sending is on in the phone app, it sends whenever you open JAGA; "Get messages from phone" asks for them with one tap.')}</span>
        </div>
        <div className="rc-row"><span className="rc-k">{t('Expiry')}</span><span className="rc-v">{expiryText(r, 'Settings')}{r.expiryDays !== 0 ? '' : ' ' + t("Clearing this site's data in the browser also deletes it.")}</span></div>
        <div className="rc-row"><span className="rc-k">{t('Exports')}</span><span className="rc-v">{r.exports.length === 0
          ? t('None. Nothing has been saved or shared from this browser.')
          : t(r.exports.length === 1 ? '{n} case report saved as a file on this device, last on {time}. Each holds the message with codes, card and account numbers hidden and names taken out. Saving a file sends nothing; where it goes after that is up to you.' : '{n} case reports saved as a file on this device, last on {time}. Each holds the message with codes, card and account numbers hidden and names taken out. Saving a file sends nothing; where it goes after that is up to you.', { n: r.exports.length, time: fmtTime(Math.max(...(r.exports as { at: number }[]).map((x) => x.at))) })}</span></div>
      </section>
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
      </Card>
      <Card><p className="fine">{t('This receipt describes engineering safeguards, not a legal conclusion. A Malaysian legal review is still pending (REQ-PRV-01).')}</p></Card>
    </>
  )
}
