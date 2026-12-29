// Ask JAGA (queued plan item 1, owner 29 Dec 2026): a guided chat that walks a person through a message
// step by step and ends with plain advice. Everything here runs on the device: fixed questions, fixed
// advice, no free-text replies and no network. JAGA's rules (and the English AI where it applies) only
// pre-mark likely answers; the person answers and decides. Pure functions so they can be tested.
import type { Category, RuleInfo } from './types'

export type Who = 'bank' | 'official' | 'family' | 'company' | 'unknown'
export type Ask = 'code' | 'money' | 'link' | 'details' | 'secret'
export type Done = 'no' | 'money' | 'code' | 'app'

export const WHO: Who[] = ['bank', 'official', 'family', 'company', 'unknown']
export const ASKS: Ask[] = ['code', 'money', 'link', 'details', 'secret']
export const DONE: Done[] = ['no', 'money', 'code', 'app']

const WHO_RULES: Record<Who, string[]> = {
  bank: ['BANK_LINK', 'ACCOUNT_THREAT_LINK', 'CREDENTIAL_REQUEST'],
  official: ['AUTHORITY_THREAT_PAYMENT', 'AUTHORITY_THREAT', 'OFFICIAL_ON_MOBILE_NUMBER', 'THREAT_WITH_PAYMENT'],
  family: ['FAMILY_NEW_NUMBER_MONEY', 'NEW_NUMBER', 'EMOTIONAL_MONEY_PLEA'],
  company: ['PARCEL_FEE_LINK', 'HELD_ITEM_FEE', 'JOB_LURE', 'MULE_RECRUIT', 'PRIZE_WITH_FEE_OR_LINK', 'PRIZE_WITH_DETAILS', 'INVESTMENT_PUSH', 'GUARANTEED_RETURN', 'FEE_TO_RELEASE'],
  unknown: [],
}
const ASK_RULES: Record<Ask, string[]> = {
  code: ['OTP_REQUEST', 'GIFT_CARD_CODES'],
  money: ['SAFE_ACCOUNT_TRANSFER', 'AUTHORITY_THREAT_PAYMENT', 'TRANSFER_TO_ACCOUNT_URGENT', 'FAMILY_NEW_NUMBER_MONEY', 'THREAT_WITH_PAYMENT',
    'EMOTIONAL_MONEY_PLEA', 'HELD_ITEM_FEE', 'FEE_TO_RELEASE', 'PRIZE_WITH_FEE_OR_LINK', 'PARCEL_FEE_LINK', 'INVESTMENT_PUSH', 'GIFT_CARD_CODES'],
  link: ['BANK_LINK', 'ACCOUNT_THREAT_LINK', 'APK_LINK', 'INSTALL_LURE', 'SHORT_LINK_WITH_LURE', 'SHORT_LINK', 'RISKY_LINK_HOST', 'URL_USERINFO', 'FAKE_TECH_SUPPORT'],
  details: ['CREDENTIAL_REQUEST', 'PRIZE_WITH_DETAILS'],
  secret: ['SECRECY_WITH_CODE_OR_MONEY'],
}

/** Answers JAGA's rules point to. Shown as "JAGA noticed", never chosen for the person. */
export function hints(rules: Pick<RuleInfo, 'id'>[]): { who: Set<Who>; asks: Set<Ask> } {
  const ids = new Set(rules.map(r => r.id))
  const who = new Set(WHO.filter(w => WHO_RULES[w].some(id => ids.has(id))))
  const asks = new Set(ASKS.filter(a => ASK_RULES[a].some(id => ids.has(id))))
  return { who, asks }
}

export interface Advice {
  tone: 'urgent' | 'warn' | 'calm'
  title: string
  steps: string[]
  /** Show who to call (bank, NSRC 997): always labelled demonstration only (T&C 8.3). */
  call: boolean
}

const RISKY: Category[] = ['ELEVATED', 'HIGH', 'CRITICAL']

/** English advice; the screen translates each line with t(). */
export function advise(who: Who | null, asks: Set<Ask>, done: Done, category: Category | null): Advice {
  if (done !== 'no') {
    const steps = done === 'money'
      ? ['Call your bank now on the number on your card or in its app. Ask them to stop or recall the transfer.',
        'Call the National Scam Response Centre on 997 as soon as you can. Acting fast gives the best chance of stopping the money.',
        'Stop replying to the sender and do not send more, even if they promise a refund.']
      : done === 'code'
        ? ['Call your bank now on the number on your card. Ask them to block your card or online banking.',
          'Change your online banking password from the bank\'s own app, not from a link.',
          'If money has already left your account, call the National Scam Response Centre on 997.']
        : ['Turn on airplane mode, then uninstall the app the message sent you.',
          'Do not open your banking app on this phone until it has been checked. Call your bank on the number on your card.',
          'If money has already left your account, call the National Scam Response Centre on 997.']
    steps.push('Make a police report afterwards. A JAGA case report (on the message screen) can help.')
    return { tone: 'urgent', title: 'Act now: call your bank', steps, call: true }
  }
  const risky = asks.size > 0 || (category !== null && RISKY.includes(category))
  if (!risky) {
    return {
      tone: 'calm', call: false, title: 'No clear warning signs',
      steps: ['Nothing you described asks for a code, money, details or a click.',
        'If anything still feels off, check with the sender using a number you already know.'],
    }
  }
  const steps: string[] = []
  if (asks.has('code')) steps.push('Do not share the code. No bank, courier or official ever needs it.')
  if (asks.has('details')) steps.push('Never send your PIN, card number or banking login, to anyone.')
  if (asks.has('money')) steps.push('Do not pay or transfer anything yet.')
  if (asks.has('link')) steps.push('Do not open the link or install anything. Open the bank\'s or courier\'s own app yourself.')
  if (asks.has('secret')) steps.push('Talk to someone you trust now. Being told to keep it secret is a warning sign.')
  if (who === 'family') steps.push('Call your family member on the number you saved before, not this one. Ask your family question.')
  else if (who === 'official') steps.push('Police, courts and government offices never ask for payment or bank details by message. Call the office on its official number.')
  else if (who === 'bank') steps.push('Call your bank on the number on your card or in its app, not a number from the message.')
  else steps.push('Check with the sender using a number or app you already know, not one from the message.')
  return { tone: 'warn', title: 'Stop: this looks like a scam', steps, call: who === 'official' || who === 'bank' || asks.has('money') }
}
