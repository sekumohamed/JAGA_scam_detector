import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { advise, ASKS, DONE, hints, WHO } from '../src/ask'
import ms from '../src/i18n/ms.json'
import spec from '../../rules/spec/jaga-rules.json'

const UI = ms.ui as Record<string, string>

describe('Ask JAGA', () => {
  it('only names rules that exist', () => {
    const ids = new Set(spec.rules.map((r) => r.id))
    const src = readFileSync(new URL('../src/ask.ts', import.meta.url), 'utf8')
    const named = [...src.matchAll(/'([A-Z][A-Z_]+[A-Z])'/g)].map((m) => m[1])
    expect(named.length).toBeGreaterThan(20)
    expect(named.filter((n) => !ids.has(n) && !spec.categories.includes(n))).toEqual([])
  })

  it('marks likely answers from the rules but never chooses them', () => {
    const h = hints([{ id: 'OTP_REQUEST' }, { id: 'FAMILY_NEW_NUMBER_MONEY' }])
    expect([...h.asks].sort()).toEqual(['code', 'money'])
    expect([...h.who]).toEqual(['family'])
    expect(hints([]).asks.size).toBe(0)
  })

  it('tells someone who already sent money or a code to call the bank and 997 now', () => {
    for (const d of ['money', 'code', 'app'] as const) {
      const a = advise('bank', new Set(), d, null)
      expect(a.tone).toBe('urgent')
      expect(a.call).toBe(true)
      expect(a.steps.join(' ')).toMatch(/997/)
    }
  })

  it('warns when the message asks for a code or money, with steps for who it claims to be', () => {
    const a = advise('family', new Set(['money']), 'no', 'INSUFFICIENT')
    expect(a.tone).toBe('warn')
    expect(a.steps.join(' ')).toMatch(/number you saved before/)
    expect(advise('official', new Set(['code']), 'no', null).steps.join(' ')).toMatch(/official number/)
  })

  it('warns on a risky rules result even if the person picked nothing', () => {
    expect(advise('unknown', new Set(), 'no', 'HIGH').tone).toBe('warn')
  })

  it('stays calm only when nothing is asked and the rules saw nothing', () => {
    const a = advise('company', new Set(), 'no', 'INSUFFICIENT')
    expect(a.tone).toBe('calm')
    expect(a.call).toBe(false)
  })

  it('has a Malay draft for every question, answer and advice line', () => {
    const lines = new Set<string>()
    for (const w of WHO) for (const a of [new Set<never>(), new Set(ASKS)]) for (const d of DONE)
      for (const c of ['INSUFFICIENT', 'HIGH'] as const) {
        const r = advise(w, a, d, c); lines.add(r.title); r.steps.forEach((s) => lines.add(s))
      }
    const src = readFileSync(new URL('../src/screens/Ask.tsx', import.meta.url), 'utf8')
    for (const m of src.matchAll(/t\('((?:[^'\\]|\\.)+)'\)/g)) lines.add(m[1].replace(/\\'/g, "'"))
    for (const m of src.matchAll(/^\s+\w+: '((?:[^'\\]|\\.)+)',?/gm)) lines.add(m[1].replace(/\\'/g, "'"))
    for (const m of src.matchAll(/, \w+: '((?:[^'\\]|\\.)+)'/g)) lines.add(m[1].replace(/\\'/g, "'"))
    expect(lines.size).toBeGreaterThan(50)
    expect([...lines].filter((l) => !UI[l])).toEqual([])
  })

  it('labels the call card demonstration only (T&C 8.3)', () => {
    const src = readFileSync(new URL('../src/screens/Ask.tsx', import.meta.url), 'utf8')
    expect(src).toMatch(/DEMONSTRATION ONLY/)
    expect(src).not.toMatch(/href="tel:/)
  })
})
