import { api } from '../bridge'
import type { Receipt } from '../types'
import { Card, CategoryChip, fmtTime, Header } from '../ui'

/**
 * REQ-PRV-02 / ALR-06: source, where processed, every network call since the alert, what was
 * kept, expiry and exports. The list of calls comes from the phone's own log; this build has no
 * internet permission, which the phone checks and reports.
 */
export function ReceiptView({ id }: { id?: number }) {
  let r: (Receipt & { ok?: boolean }) | null = null
  try { r = id ? api.receipt(id) : api.receiptOverall() } catch { r = null }
  if (!r || r.ok === false) return <><Header back={!!id} title="Privacy Receipt" /><p className="pad">No receipt for this message.</p></>
  const since = id ? r.receiveTime : r.since
  if (r.platform === 'web') return <WebReceipt r={r} id={id} since={since ?? null} />
  return (
    <>
      <Header back={!!id} title="Privacy Receipt" />
      <section className="receipt">
        <p className="tag">[ {id ? `MESSAGE #${r.eventId}` : 'THIS PROTECTION PERIOD'} ]</p>

        {id && (
          <div className="rc-row">
            <span className="rc-k">Source</span>
            <span className="rc-v">{r.app} · received {fmtTime(r.receiveTime)} {r.category !== undefined && <CategoryChip small category={r.category ?? null} />}{r.demo ? ' · demo log' : ''}</span>
          </div>
        )}
        <div className="rc-row"><span className="rc-k">Mode</span><span className="rc-v">Local-only. No message content leaves this phone.</span></div>
        <div className="rc-row"><span className="rc-k">Where processed</span><span className="rc-v">On this phone, by JAGA's rules {r.rulesVersion}. No server and no cloud model were used.</span></div>

        <div className="rc-row">
          <span className="rc-k">Network calls {since ? `since ${fmtTime(since)}` : ''}</span>
          <span className="rc-v">
            {r.networkCalls.length === 0
              ? <><strong className="big-num">0</strong> recorded.</>
              : <ul className="calls">{r.networkCalls.map((c, i) => (
                  <li key={i}>{fmtTime(c.at)} · {c.host} · {c.purpose} · {c.bytesOut} B out / {c.bytesIn} B in {c.ok ? '' : '(failed)'}</li>
                ))}</ul>}
            <br />
            {r.internetPermission
              ? <span className="warn">This build declares the internet permission; every call it makes is listed above.</span>
              : <span className="ok">Checked on this phone just now: this build of JAGA has no internet permission, so Android blocks any network call. The interface is bundled in the app and loads nothing from the internet.</span>}
            <br /><span className="fine">Android's WebView, a separate system app that draws this screen, may update itself on its own. JAGA turns off its usage reports and never passes it message content.</span>
          </span>
        </div>

        <div className="rc-row">
          <span className="rc-k">Kept on this phone</span>
          <span className="rc-v">
            <ul className="bullets">
              {(!id || r.maskedKept) && <li>A masked copy of the message: numbers, links, codes and account numbers replaced</li>}
              <li>The category, the rules that matched and where in the masked text</li>
              <li>Message length, capture state and times</li>
              <li>A keyed hash, so the same message is not checked twice</li>
            </ul>
          </span>
        </div>
        <div className="rc-row">
          <span className="rc-k">Not kept</span>
          <span className="rc-v">The original message text, and any code, link, phone or account number as written. The conversation is kept only as a keyed hash. Note: some apps put a person's name inside the message text (for example in group chats); that name is not masked yet and stays in the masked copy.</span>
        </div>
        <div className="rc-row"><span className="rc-k">Expiry</span><span className="rc-v">{r.expiry ? fmtTime(r.expiry) : 'No automatic expiry yet. Kept until you choose Delete all JAGA data in Setup.'}</span></div>
        <div className="rc-row"><span className="rc-k">Exports</span><span className="rc-v">{r.exports.length === 0 ? 'None. Nothing has been shared from this phone.' : `${r.exports.length} export(s)`}</span></div>
      </section>
      <Card>
        <p className="fine">This receipt describes engineering safeguards, not a legal conclusion. A Malaysian legal and Play policy review is still pending (REQ-PRV-01).</p>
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
      <Header back={!!id} title="Privacy Receipt" />
      <section className="receipt">
        <p className="tag">[ {id ? `MESSAGE #${r.eventId}` : 'THIS BROWSER'} ]</p>
        {id && (
          <div className="rc-row">
            <span className="rc-k">Source</span>
            <span className="rc-v">{r.app} · checked {fmtTime(r.receiveTime)} {r.category !== undefined && <CategoryChip small category={r.category ?? null} />}{r.demo ? ' · demo log' : ''}</span>
          </div>
        )}
        <div className="rc-row"><span className="rc-k">Mode</span><span className="rc-v">Local-only. No message content leaves this browser.</span></div>
        <div className="rc-row"><span className="rc-k">Where processed</span><span className="rc-v">In this browser, by JAGA's rules {r.rulesVersion}. No server and no cloud model were used.</span></div>
        <div className="rc-row">
          <span className="rc-k">Network requests {since ? `since ${fmtTime(since)}` : ''}</span>
          <span className="rc-v">
            {r.networkCalls.length === 0
              ? <><strong className="big-num">0</strong> recorded.</>
              : <ul className="calls">{r.networkCalls.map((c, i) => (
                  <li key={i}>{fmtTime(c.at)} · {c.host} · {c.purpose} · {c.bytesIn} B in {c.ok ? '' : '(failed)'}</li>
                ))}</ul>}
            <br /><span className="ok">Every request above fetched one of JAGA's own files from {host}. None carried message text: the page's content policy blocks it from opening any connection (connect-src 'none'), and the browser enforces that.</span>
            <br /><span className="fine">Not visible to this page, so not listed: the browser itself re-checks JAGA's service worker file for updates (about once a day), fetches the app icon and manifest when you install it, and may check addresses with its own safe-browsing service. None of these includes message text. {host} can see your IP address and the time whenever a file is fetched.</span>
          </span>
        </div>
        <div className="rc-row">
          <span className="rc-k">Kept in this browser</span>
          <span className="rc-v"><ul className="bullets">
            <li>A masked copy of the message: numbers, links, codes and account numbers replaced</li>
            <li>The category, the rules that matched and where in the masked text</li>
            <li>Message length and the time you checked it</li>
            <li>The list of network requests shown above</li>
          </ul></span>
        </div>
        <div className="rc-row">
          <span className="rc-k">Not kept</span>
          <span className="rc-v">The original text, and any code, link, phone or account number as written. Text shared to JAGA from another app is passed from the service worker to the page in memory and never saved as written. Names inside a message are not masked yet.</span>
        </div>
        <div className="rc-row"><span className="rc-k">Expiry</span><span className="rc-v">No automatic expiry yet. Kept until you choose Delete all JAGA data in Settings, or clear this site's data in the browser.</span></div>
        <div className="rc-row"><span className="rc-k">Exports</span><span className="rc-v">None. Nothing has been shared from this browser.</span></div>
      </section>
      <Card><p className="fine">This receipt describes engineering safeguards, not a legal conclusion. A Malaysian legal review is still pending (REQ-PRV-01).</p></Card>
    </>
  )
}
