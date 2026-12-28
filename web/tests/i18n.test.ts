// TBD-11: Malay screen drafts. Every rule and playbook step has a Malay draft, placeholders survive,
// and English stays the default.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import ms from '../src/i18n/ms.json'
import { missingReasons, reasonOf, setScreenLang, stepOf, t } from '../src/i18n'
import { PLAYBOOK_STEP } from '../src/playbook'

const spec = JSON.parse(readFileSync(resolve(import.meta.dirname, '../../rules/spec/jaga-rules.json'), 'utf-8')) as { rules: { id: string; reason: string }[] }

describe('screen language', () => {
  afterEach(() => setScreenLang('en'))
  it('is English by default and marked as a draft', () => {
    expect(t('History')).toBe('History')
    expect(ms._status).toMatch(/DRAFT/)
  })
  it('has a Malay draft for every rule reason and every next step', () => {
    expect(missingReasons(spec.rules.map((r) => r.id))).toEqual([])
    expect(Object.keys(PLAYBOOK_STEP).filter((k) => !(k in ms.steps))).toEqual([])
  })
  it('switches to Malay, keeps placeholders, and falls back to English for anything missing', () => {
    setScreenLang('ms')
    expect(t('History')).toBe('Sejarah')
    expect(t('Since {time}. Checking new messages from {apps}.', { time: '9:00', apps: 'WhatsApp' })).toContain('WhatsApp')
    expect(t('A sentence nobody translated')).toBe('A sentence nobody translated')
    expect(reasonOf({ id: 'OTP_REQUEST', reason: 'x' })).toMatch(/kod sekali guna/)
    expect(stepOf('otp-theft', PLAYBOOK_STEP['otp-theft'])).toMatch(/OTP/)
  })
  it('uses the same placeholders in both languages', () => {
    const ph = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join()
    for (const [en, m] of Object.entries(ms.ui as Record<string, string>)) expect(ph(m)).toBe(ph(en))
  })
})
