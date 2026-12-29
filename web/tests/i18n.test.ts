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

describe('Malay screen drafts cover every screen', () => {
  it('has a Malay draft for every fixed string the screens translate', async () => {
    const { readFileSync, readdirSync } = await import('node:fs')
    const ui = (await import('../src/i18n/ms.json')).default.ui as Record<string, string>
    const dir = new URL('../src/screens/', import.meta.url)
    const files = [...readdirSync(dir).map((f) => new URL(f, dir)), new URL('../src/ui.tsx', import.meta.url)]
    const keys = new Set<string>()
    for (const f of files) {
      const s = readFileSync(f, 'utf8')
      for (const m of s.matchAll(/\b(?:t|tr)\(\s*'((?:[^'\\]|\\.)*)'/g)) keys.add(m[1].replace(/\\'/g, "'"))
      for (const m of s.matchAll(/\b(?:t|tr)\(\s*"((?:[^"\\]|\\.)*)"/g)) keys.add(m[1])
      // tables of fixed text that the screens translate when they show them
      for (const tbl of s.matchAll(/const (?:ERRORS|STATE_NOTE|TIER_NOTE|CLAIM|ABSTAIN|LANG_NAME): Record<string, string> = \{([\s\S]*?)\n?\}/g))
        for (const m of tbl[1].matchAll(/:\s*(['"])((?:(?!\1)[^\\]|\\.)*)\1/g)) keys.add(m[2].replace(/\\'/g, "'"))
      for (const m of s.matchAll(/\bt\((?:[^()'"]|\([^()]*\))*?\?\s*'((?:[^'\\]|\\.)*)'\s*:\s*'((?:[^'\\]|\\.)*)'/g)) { keys.add(m[1]); keys.add(m[2]) }
    }
    expect(keys.size).toBeGreaterThan(250)
    expect([...keys].filter((k) => !ui[k])).toEqual([])
  })
})
