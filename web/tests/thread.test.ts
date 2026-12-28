// CAP-12 thread buffer: grouping is by the same unknown number in the same app within 30 minutes.
import { describe, expect, it } from 'vitest'
import { higher, newRules, threadOf } from '../src/thread'

const t0 = Date.UTC(2026, 11, 28, 9, 0)
const me = { id: 10, app: 'WhatsApp', receiveTime: t0, from: '+60110000229', text: 'Please send RM800 now' }
const msg = (id: number, minsBefore: number, over: object = {}) =>
  ({ id, app: 'WhatsApp', receiveTime: t0 - minsBefore * 60_000, from: '+60110000229', text: `m${id}`, ...over })

describe('thread buffer', () => {
  it('groups earlier messages from the same number, oldest first', () => {
    expect(threadOf(me, [msg(9, 2), msg(8, 10)]).map((m) => m.id)).toEqual([8, 9])
  })
  it('leaves out other numbers, other apps, later and older-than-30-minute messages', () => {
    const others = [msg(1, 5, { from: '+60110000999' }), msg(2, 5, { app: 'Messages' }), msg(3, -5), msg(4, 31), msg(5, 5, { text: null })]
    expect(threadOf(me, others)).toEqual([])
  })
  it('never groups saved contacts or pasted messages (no number kept)', () => {
    expect(threadOf({ ...me, from: null }, [msg(9, 2, { from: null })])).toEqual([])
  })
  it('keeps at most five earlier messages', () => {
    expect(threadOf(me, [1, 2, 3, 4, 5, 6, 7].map((m) => msg(m, m))).map((m) => m.id)).toEqual([5, 4, 3, 2, 1])
  })
  it('reports only rules found when read together', () => {
    const r = (id: string) => ({ id, category: 'HIGH' as const, reason: id, playbook: '' })
    expect(newRules([r('A')], [r('A'), r('B')]).map((x) => x.id)).toEqual(['B'])
    expect(higher('HIGH', 'ELEVATED')).toBe(true)
    expect(higher(null, 'CAUTION')).toBe(false)
  })
})
