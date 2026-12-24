import { useEffect, useRef, useState } from 'react'
import { api } from '../bridge'
import { Card, go, Header } from '../ui'
import { PREFIX } from '../web/handoff'
import { importHandoff } from './PhoneLink'

const MAX = 2000

/**
 * Check a message by pasting it, or by sharing it to JAGA from WhatsApp or Messages (Web Share
 * Target, handled by the service worker). The text is analysed in this browser; only the masked
 * result is kept. Nothing is uploaded: the page cannot open network connections at all.
 */
export function Check({ shared }: { shared?: boolean }) {
  const [text, setText] = useState('')
  const [note, setNote] = useState<string | null>(null)
  const area = useRef<HTMLTextAreaElement>(null)

  const run = (t: string, source: 'paste' | 'share') => {
    const r = api.check(t, source)
    if (r.ok && r.id) { setText(''); go(`event/${r.id}`) }
    else setNote(r.error === 'empty' ? 'Paste a message first.' : 'Could not check this message.')
  }

  useEffect(() => {
    if (!shared) { area.current?.focus(); return }
    takeShared().then((t) => {
      if (t && t.trim().startsWith(PREFIX)) setNote(importHandoff(t))
      else if (t && t.trim()) run(t, 'share')
      else setNote('The shared message did not arrive. Copy it in your messaging app and paste it here instead.')
    })
  }, [shared]) // eslint-disable-line react-hooks/exhaustive-deps

  const fromClipboard = async () => {
    try { setText((await navigator.clipboard.readText()).slice(0, MAX)) } catch { setNote('This browser did not allow reading the clipboard. Long-press the box and choose Paste.') }
  }

  return (
    <>
      <Header back title="Check a message" />
      <Card>
        <label htmlFor="msg"><h3>Paste the message</h3></label>
        <p className="muted">Copy the whole message from WhatsApp, SMS or email and paste it below. Or, on Android, use Share → JAGA from your messaging app.</p>
        <textarea id="msg" ref={area} className="paste" rows={7} maxLength={MAX} value={text}
          onChange={(e) => { setText(e.target.value); setNote(null) }}
          placeholder="e.g. Your account has been suspended. Verify now at …" aria-describedby="msg-help" />
        <p id="msg-help" className="fine">{[...text].length} / {MAX} characters. Checked on this device; only a masked copy is kept.</p>
        {note && <p className="note warn" role="alert">{note}</p>}
        <div className="row-gap">
          <button className="btn btn-primary" onClick={() => run(text, 'paste')} disabled={!text.trim()}>Check message</button>
          {'clipboard' in navigator && <button className="btn" onClick={fromClipboard}>Paste from clipboard</button>}
        </div>
      </Card>
      <Card>
        <h3>What happens to the text</h3>
        <ul className="bullets">
          <li>JAGA's rules read it here, in your browser. It is not sent anywhere.</li>
          <li>Links, phone numbers, codes, card and account numbers are replaced before anything is saved.</li>
          <li>The masked copy and the result stay in this browser until you delete them in Setup.</li>
        </ul>
      </Card>
    </>
  )
}

/** Asks the service worker for the text that was just shared to JAGA. It hands it over once. */
function takeShared(): Promise<string | null> {
  const sw = navigator.serviceWorker?.controller
  if (!sw) return Promise.resolve(null)
  return new Promise((resolve) => {
    const ch = new MessageChannel()
    const t = setTimeout(() => resolve(null), 3000)
    ch.port1.onmessage = (e) => { clearTimeout(t); resolve(typeof e.data?.text === 'string' ? e.data.text : null) }
    sw.postMessage({ type: 'take-shared' }, [ch.port2])
  })
}
