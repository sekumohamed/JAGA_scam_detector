import type { Category, RuleInfo } from './types'

/**
 * Thread buffer (CAP-12, REQ-INP-33): optional, off by default. Scams often arrive as several short
 * messages ("new number" ... "send RM800"), and each one alone can look harmless. When the user turns
 * this on, a message is read together with the messages just before it from the same unknown number in
 * the same app. The grouping is approximate: sender numbers can be faked or change, and saved contacts
 * are never grouped because JAGA keeps no contact names. It uses only what history already holds and
 * keeps nothing new; it adds a note and never changes the result stored for any message.
 */
export const THREAD_WINDOW = 30 * 60_000
export const THREAD_MAX = 6

const RANK: Record<Category, number> = { INSUFFICIENT: 0, CAUTION: 1, ELEVATED: 2, HIGH: 3, CRITICAL: 4 }
export const higher = (a: Category | null, b: Category | null) => RANK[a ?? 'INSUFFICIENT'] > RANK[b ?? 'INSUFFICIENT']

export interface ThreadItem { id: number; app: string; receiveTime: number; from?: string | null; text: string | null }

/** The earlier messages that belong with `me`, oldest first: same app, same unknown number, within the window. */
export function threadOf(me: ThreadItem, others: ThreadItem[]): ThreadItem[] {
  if (!me.from) return []
  return others
    .filter((o) => o.id !== me.id && o.app === me.app && o.from === me.from && o.text &&
      o.receiveTime <= me.receiveTime && me.receiveTime - o.receiveTime <= THREAD_WINDOW)
    .sort((a, b) => b.receiveTime - a.receiveTime)
    .slice(0, THREAD_MAX - 1)
    .reverse()
}

/** Rules that fire only when the messages are read together. */
export function newRules(alone: RuleInfo[], together: RuleInfo[]): RuleInfo[] {
  const have = new Set(alone.map((r) => r.id))
  return together.filter((r) => !have.has(r.id))
}
