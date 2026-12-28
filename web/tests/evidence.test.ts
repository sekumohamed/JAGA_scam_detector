// Evidence Pack: the case report is built only from what JAGA keeps (codes hidden, names out).
import { describe, expect, it } from 'vitest'
import { caseReport, reportFileName } from '../src/caseReport'
import type { EventDetail } from '../src/types'

const e = {
  id: 7, app: 'Messages · from phone', receiveTime: Date.UTC(2026, 11, 28, 9, 30), entryTime: 0, state: 'NEW', status: 'DONE',
  length: 90, category: 'HIGH', alerted: false, demo: false,
  rules: [{ id: 'OTP_REQUEST', category: 'HIGH', reason: 'Asks you to share a one-time code.', playbook: 'otp-theft' }],
  evidence: [], masked: 'Your TAC is [OTP]. Call [PHONE] now at [URL]',
  display: 'Your TAC is [OTP]. Call 012-3456789 now at https://seroja-secure.top',
  from: '+60123456789',
} as unknown as EventDetail

describe('case report', () => {
  const r = caseReport(e, '0.3.0', Date.UTC(2026, 11, 28, 10, 0))
  it('shows the readable copy with the code still hidden, the unknown number and the reasons', () => {
    expect(r).toContain('Your TAC is [OTP]')
    expect(r).toContain('From: +60123456789 (not a saved contact)')
    expect(r).toContain('Asks you to share a one-time code.')
    expect(r).toContain('997')
    expect(r).toContain('Never share a one-time code')
    expect(r).not.toContain('from phone')
  })
  it('has a plain file name with no message content', () => {
    expect(reportFileName(e)).toMatch(/^JAGA-case-\d{8}-\d{4}\.txt$/)
  })
  it('leaves out the sender line for saved contacts and pasted messages', () => {
    expect(caseReport({ ...e, from: null }, '0.3.0')).not.toContain('From:')
  })
})
