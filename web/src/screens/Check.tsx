import { useEffect, useRef, useState } from 'react'
import { api } from '../bridge'
import { Card, go, Header } from '../ui'
import { t } from '../i18n'
import { PREFIX } from '../web/handoff'
import { importHandoff } from './PhoneLink'
import { VoiceCheck } from './VoiceCheck'
import { voiceOn } from '../voice/gate'

const MAX = 2000

/**
 * Check a message by pasting it, or by sharing it to JAGA from WhatsApp or Messages (Web Share
 * Target, handled by the service worker). The text is analysed in this browser; only the masked
 * result is kept. Nothing is uploaded: the page cannot open network connections at all.
 */
export function Check({ shared }: { shared?: boolean }) {
  const [text, setText] = useState('')
  const [note, setNote] = useState<string | null>(null)
  const [audio, setAudio] = useState<File | null>(null)
  const area = useRef<HTMLTextAreaElement>(null)

  const run = (msg: string, source: 'paste' | 'share') => {
    const r = api.check(msg, source)
    if (r.ok && r.id) { setText(''); go(`event/${r.id}`) }
    else setNote(r.error === 'empty' ? t('Paste a message first.') : t('Could not check this message.'))
  }

  useEffect(() => {
    if (!shared) { area.current?.focus(); return }
    takeShared().then(({ text: got, audio: a }) => {
      if (a && voiceOn()) { setAudio(a); return }
      if (a) { setNote(t('JAGA does not check voice notes yet: that check is still being tested. Paste the message text instead.')); return }
      if (got && got.trim().startsWith(PREFIX)) setNote(importHandoff(got))
      else if (got && got.trim()) run(got, 'share')
      else setNote(t('The shared message did not arrive. Copy it in your messaging app and paste it here instead.'))
    })
  }, [shared]) // eslint-disable-line react-hooks/exhaustive-deps

  const fromClipboard = async () => {
    try { setText((await navigator.clipboard.readText()).slice(0, MAX)) } catch { setNote(t('This browser did not allow reading the clipboard. Long-press the box and choose Paste.')) }
  }

  return (
    <>
      <Header back title={t('Check a message')} />
      <Card>
        <label htmlFor="msg"><h3>{t('Paste the message')}</h3></label>
        <p className="muted">{t('Copy the whole message from WhatsApp, SMS or email and paste it below. Or, on Android, use Share → JAGA from your messaging app.')}</p>
        <textarea id="msg" ref={area} className="paste" rows={7} maxLength={MAX} value={text}
          onChange={(e) => { setText(e.target.value); setNote(null) }}
          placeholder={t('e.g. Your account has been suspended. Verify now at …')} aria-describedby="msg-help" />
        <p id="msg-help" className="fine">{t('{n} / {max} characters. Checked on this device. JAGA keeps the text with one-time codes, card and account numbers hidden.', { n: [...text].length, max: MAX })}</p>
        {note && <p className="note warn" role="alert">{note}</p>}
        <div className="row-gap">
          <button className="btn btn-primary" onClick={() => run(text, 'paste')} disabled={!text.trim()}>{t('Check message')}</button>
          {'clipboard' in navigator && <button className="btn" onClick={fromClipboard}>{t('Paste from clipboard')}</button>}
        </div>
      </Card>
      {voiceOn() && <VoiceCheck file={audio} />}
    </>
  )
}

/** Asks the service worker for the text that was just shared to JAGA. It hands it over once. */
function takeShared(): Promise<{ text: string | null; audio: File | null }> {
  const none = { text: null, audio: null }
  const sw = navigator.serviceWorker?.controller
  if (!sw) return Promise.resolve(none)
  return new Promise((resolve) => {
    const ch = new MessageChannel()
    const t = setTimeout(() => resolve(none), 3000)
    ch.port1.onmessage = (e) => {
      clearTimeout(t)
      const a = e.data?.audio
      resolve({ text: typeof e.data?.text === 'string' ? e.data.text : null, audio: a instanceof Blob ? new File([a], 'voice-note', { type: a.type }) : null })
    }
    sw.postMessage({ type: 'take-shared' }, [ch.port2])
  })
}
