import { CATEGORY_TITLE } from './categories'
import { PLAYBOOK_STEP } from './playbook'
import type { EventDetail } from './types'

const when = (t: number) => new Date(t).toLocaleString([], { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })

/**
 * Evidence Pack (Should tier, "vault and Evidence Pack"): a plain-text case report for the bank or the
 * National Scam Response Centre (997). Built from what JAGA already keeps, so it carries the message with
 * one-time codes, card and account numbers hidden and other people's names taken out; an unknown sender's
 * number is included because that is what the bank or police need. Made on the device and saved as a
 * file (web) or handed to the share sheet (phone app): the user decides where it goes; nothing is uploaded.
 */
export function caseReport(e: EventDetail, rulesVersion: string, now = Date.now()): string {
  const steps = Array.from(new Set(e.rules.map((r) => PLAYBOOK_STEP[r.playbook]).filter((s): s is string => !!s)))
  const text = e.display ?? e.masked ?? '(JAGA did not keep a copy of this message)'
  const lines = [
    'JAGA case report (masked)',
    `Made ${when(now)} on this device by JAGA, rules ${rulesVersion}. Nothing was uploaded.`,
    '',
    'MESSAGE',
    `Received: ${when(e.receiveTime)} in ${e.app.replace(' · from phone', '')}`,
    ...(e.from ? [`From: ${e.from} (not a saved contact)`] : []),
    'Text (one-time codes, card and account numbers hidden; other people\'s names taken out):',
    ...text.split('\n').map((l) => '  ' + l),
    '',
    `JAGA'S RESULT: ${e.category ? CATEGORY_TITLE[e.category] : 'Not checked'}`,
    ...(e.rules.length ? ['Why:', ...e.rules.map((r) => '  - ' + r.reason)] : ['No rule matched.']),
    '',
    'WHAT TO DO',
    ...steps.map((s) => '  - ' + s),
    '  - Money already sent? Call your bank at once on the number on your card, and the National Scam Response Centre on 997.',
    '',
    'NOTE',
    'This is an automatic check by a prototype app, not proof that the message is a scam. JAGA never opens links.',
    'The original message is still on your phone if the bank or police need it.',
  ]
  return lines.join('\n') + '\n'
}

export function reportFileName(e: EventDetail): string {
  const d = new Date(e.receiveTime)
  const p = (n: number) => String(n).padStart(2, '0')
  return `JAGA-case-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}.txt`
}

