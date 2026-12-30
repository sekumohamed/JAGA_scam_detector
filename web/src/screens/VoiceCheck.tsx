import { useRef, useState } from 'react'
import { api, platform } from '../bridge'
import { Card, go } from '../ui'
import { screenLang, t } from '../i18n'
import { VOICE_PASSED } from '../voice/gate'

const MAX_BYTES = 25_000_000      // a few minutes of a messaging app's voice note
const MAX_SECONDS = 180
const ASKED = 'jaga-voice-ok'     // the person agreed to the one-time download on this device

/**
 * Voice-note check (beta, REQ-INT-12/16). The person picks or shares an audio file; it is turned into
 * text on this device and checked like a pasted message. No microphone, no call recording, no
 * voiceprint; the audio is not stored and is wiped from memory once it is text.
 */
export function VoiceCheck({ file: given }: { file?: File | null }) {
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const [ask, setAsk] = useState<{ file: File; mb: number } | null>(null)
  const [lang, setLang] = useState<'en' | 'ms'>(VOICE_PASSED.includes(screenLang()) ? screenLang() : VOICE_PASSED[0])

  const run = async (file: File) => {
    setNote(null); setAsk(null)
    if (file.size > MAX_BYTES) { setNote(t('This audio file is too long. JAGA checks voice notes up to 3 minutes.')); return }
    const v = await import('../voice/voice')
    if (localStorage.getItem(ASKED) !== '1') {
      setAsk({ file, mb: Math.round((await v.voiceDownloadBytes()) / 1e6) }); return
    }
    setBusy(t('Getting the voice model ready on this device…'))
    try {
      const r = await v.transcribe(file, lang, (p) => setBusy(p < 1 ? t('Getting the voice model ready on this device… {p}%', { p: Math.round(p * 100) }) : t('Listening on this device…')))
      if (r.seconds > MAX_SECONDS + 5) { setNote(t('This audio file is too long. JAGA checks voice notes up to 3 minutes.')); return }
      if (!r.text) { setNote(t('JAGA could not hear any words in this voice note.')); return }
      const c = api.check(r.text, 'voice')
      if (c.ok && c.id) go(`event/${c.id}`)
      else setNote(t('Could not check this message.'))
    } catch (e) {
      console.error('voice check failed', e)
      setNote(t('JAGA could not open this audio file. Try a WhatsApp or phone voice note (OGG, Opus, M4A, MP3 or WAV).'))
    } finally {
      setBusy(null)
      if (input.current) input.current.value = ''
    }
  }


  if (platform === 'android') return (
    <Card className="voice">
      <h3>{t('Check a voice note')} <span className="tier tier-experimental">{t('Beta')}</span></h3>
      <p className="muted">{t('Voice notes are checked in the JAGA web app on this phone: in WhatsApp, long-press the voice note, tap Share and choose JAGA. It is turned into text on the phone; the audio is not saved.')}</p>
      <button className="btn" onClick={() => api.open('webapp')}>{t('Open the JAGA web app')}</button>
    </Card>
  )
  return (
    <Card className="voice">
      <h3>{t('Check a voice note')} <span className="tier tier-experimental">{t('Beta')}</span></h3>
      <p className="muted">{t('Pick a voice note you received, or share it to JAGA. JAGA turns the speech into text on this device and checks the words. It may mishear, so you decide.')}</p>
      <p className="fine">{t('No microphone and no call recording. The audio is not saved: it is deleted from memory as soon as it is text. JAGA does not tell whether a voice is real or copied.')}</p>
      {ask ? (
        <div className="note">
          <p>{t('The first voice check needs JAGA\'s voice model: about {mb} MB, loaded once from JAGA\'s own site and then kept on this device. Your audio is not sent anywhere.', { mb: ask.mb })}</p>
          <div className="row-gap">
            <button className="btn btn-primary" onClick={() => { localStorage.setItem(ASKED, '1'); void run(ask.file) }}>{t('OK, load it')}</button>
            <button className="btn btn-ghost" onClick={() => setAsk(null)}>{t('Not now')}</button>
          </div>
        </div>
      ) : busy ? <p className="note" role="status">{busy}</p> : (
        <>
          <div className="row-gap" role="radiogroup" aria-label={t('Language spoken in the voice note')}>
            <span className="muted">{t('Spoken in:')}</span>
            {VOICE_PASSED.map((l) => (
              <label key={l} className="check"><input type="radio" name="voice-lang" checked={lang === l} onChange={() => setLang(l)} />
                <span>{l === 'en' ? 'English' : 'Bahasa Melayu'}</span></label>
            ))}
          </div>
          <input ref={input} id="voice-file" type="file" accept="audio/*,.opus,.ogg,.m4a,.mp3,.wav,.aac,.amr" hidden
            onChange={(e) => { const f = e.target.files?.[0]; if (f) void run(f) }} />
          {given
            ? <><p className="note">{t('A voice note was shared to JAGA. Choose the language spoken in it, then check it.')}</p>
                <button className="btn btn-primary" onClick={() => void run(given)}>{t('Check this voice note')}</button></>
            : <button className="btn" onClick={() => input.current?.click()}>{t('Choose a voice note')}</button>}
        </>
      )}
      {note && <p className="note warn" role="alert">{note}</p>}
    </Card>
  )
}
