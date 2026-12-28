import { describe, expect, it } from 'vitest'
import spec from '../../rules/spec/jaga-rules.json'
import { Analyzer, type RulesSpec } from '../src/analysis/analyzer'

const an = new Analyzer(spec as unknown as RulesSpec)

describe('copy shown to the user (owner, 26 Dec 2026)', () => {
  const ex = an.detector.extract('Bank: your OTP is 482913. Card 4111 1111 1111 1111, acc 1234567890123. Verify at https://seroja-secure.invalid/login or call 012-345 6789')
  it('hides codes, card and account numbers', () => {
    expect(ex.display).toContain('[OTP]')
    expect(ex.display).toContain('[CARD]')
    expect(ex.display).toContain('[ACCOUNT]')
    expect(ex.display).not.toMatch(/482913|4111|1234567890123/)
  })
  it('keeps links and phone numbers readable', () => {
    expect(ex.display).toContain('https://seroja-secure.invalid/login')
    expect(ex.display).toContain('012-345 6789')
  })
  it('the copy the rules read still hides everything', () => {
    expect(ex.masked).not.toMatch(/seroja-secure|012-345/)
  })
})
