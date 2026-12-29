// Steps 2 and 3: read typed features from raw text, then mask (REQ-INP-42, REQ-INP-22).
// Raw text never leaves this module: the result holds the masked text and typed feature names.
// Kept identical to analysis/jaga/features.py and Features.kt.
//
// Regexes are ASCII-only, like Python's re.ASCII and Java's default: \s is written out as
// [ \t\n\x0B\f\r] because JavaScript's \s would also match Unicode spaces.
import { asciiLower, codePoints, cpLength, fromCodePoints } from './text'

export interface MaskedSpan {
  mstart: number
  mend: number
  features: string[]
}

export interface Extracted {
  masked: string
  features: string[] // sorted unique feature names
  spans: MaskedSpan[]
  /** The copy shown to the user (owner, 26 Dec 2026): only codes, card and account numbers replaced. */
  display?: string
}

/** What stays hidden in the copy shown to the user. */
const DISPLAY_MASKED = new Set(['otp', 'card', 'account'])

export interface DetectorSpec {
  shorteners: string[]
  otp_keywords: string[]
  url_tlds: string[]
}

const PLACEHOLDER: Record<string, string | null> = {
  email: '[EMAIL]', url: '[URL]', card: '[CARD]', phone: '[PHONE]', account: '[ACCOUNT]', otp: '[OTP]', number: '[NUMBER]', amount: null,
}
/** JAGA's own placeholders: the only bracketed tags that keep ASCII brackets in masked text. */
export const PLACEHOLDERS = new Set(Object.values(PLACEHOLDER).filter((v): v is string => !!v))
// A short bracketed tag typed by the sender ("[OTP]", "[JAGA VERIFIED SAFE]") gets full-width
// brackets, so it cannot pass for a JAGA placeholder or label (TBD-24).
const LABEL = /\[([A-Za-z][A-Za-z0-9 _\-]{0,30})\]/g
const NS = '[^ \\t\\n\\x0B\\f\\r<>"\']' // not ASCII whitespace or < > " '

export function featureHits(ex: Extracted, name: string): [number, number][] {
  return ex.spans.filter((s) => s.features.includes(name)).map((s) => [s.mstart, s.mend])
}

function host(url: string): string {
  let u = url
  const low = asciiLower(u)
  for (const p of ['https://', 'http://']) {
    if (low.startsWith(p)) { u = u.slice(p.length); break }
  }
  for (const sep of '/?#') {
    const i = u.indexOf(sep)
    if (i >= 0) u = u.slice(0, i)
  }
  if (u.includes('@')) u = u.slice(u.lastIndexOf('@') + 1)
  if (u.includes(':')) u = u.slice(0, u.indexOf(':'))
  return u
}

/** user:pass@host:port part of a link, without the scheme and path. */
function authority(url: string): string {
  let u = url
  const low = asciiLower(u)
  for (const p of ['https://', 'http://']) {
    if (low.startsWith(p)) { u = u.slice(p.length); break }
  }
  for (const sep of '/?#') {
    const i = u.indexOf(sep)
    if (i >= 0) u = u.slice(0, i)
  }
  return u
}

function toAsciiHost(h: string): string {
  return h.split('.').map((label) => {
    if ([...label].every((c) => c.codePointAt(0)! < 128)) return asciiLower(label)
    try {
      const out = new URL('http://' + label + '.x/').hostname
      return out.slice(0, -2) || 'xn--invalid'
    } catch {
      return 'xn--invalid'
    }
  }).join('.')
}

function luhn(digits: string): boolean {
  let total = 0
  const r = [...digits].reverse()
  r.forEach((ch, i) => {
    let d = ch.charCodeAt(0) - 48
    if (i % 2 === 1) { d *= 2; if (d > 9) d -= 9 }
    total += d
  })
  return total % 10 === 0
}

export class Detector {
  private shorteners: Set<string>
  private otpKeywords: string[]
  private email = /[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}/g
  private url: RegExp
  private amount = /(?<![A-Za-z])(?:RM|MYR) ?[0-9][0-9,]*(?:\.[0-9]{1,2})?(?![0-9])/gi
  private card = /(?<![0-9])[0-9]{4}[ \-]?[0-9]{4}[ \-]?[0-9]{4}[ \-]?[0-9]{1,7}(?![0-9])/g
  private phones: [string, RegExp][] = [
    ['phone_mobile', /(?<![0-9+])(?:\+?60[ \-]?|0)1[0-9][ \-]?[0-9]{3,4}[ \-]?[0-9]{4}(?![0-9])/g],
    ['phone_toll_free', /(?<![0-9+])1[ \-]?[38]00[ \-]?[0-9]{2}[ \-]?[0-9]{4}(?![0-9])/g],
    ['phone_landline', /(?<![0-9+])(?:\+?60[ \-]?|0)[3-9][ \-]?[0-9]{3,4}[ \-]?[0-9]{4}(?![0-9])/g],
    ['phone_international', /(?<![0-9+])\+(?!60)[1-9][0-9 \-]{6,15}[0-9](?![0-9])/g],
  ]
  private accountPlain = /(?<![0-9])[0-9]{10,19}(?![0-9])/g
  private accountDashed = /(?<![0-9])[0-9]{2,6}(?:[ \-][0-9]{2,8}){1,4}(?![0-9])/g
  private otpLong = /(?<![0-9])(?<![0-9][.,:/])[0-9]{6,8}(?![0-9])(?![.,:/][0-9])(?![A-Za-z])/g
  private otpShort = /(?<![0-9])(?<![0-9][.,:/])[0-9]{4,5}(?![0-9])(?![.,:/][0-9])(?![A-Za-z])/g
  // links with a scheme are read before e-mail addresses (TBD-24)
  private urlScheme = new RegExp(`https?://${NS}+`, 'gi')
  // digits split by spaces, dots or dashes: "1 2 3 4 5 6" (TBD-24)
  private digitsSpaced = /(?<![0-9])[0-9]{1,4}(?:[ .\-_*]{1,3}[0-9]{1,4}){2,}(?![0-9])/g

  constructor(spec: DetectorSpec) {
    this.shorteners = new Set(spec.shorteners)
    this.otpKeywords = spec.otp_keywords
    const tlds = [...spec.url_tlds].sort((a, b) => b.length - a.length || (a < b ? -1 : a > b ? 1 : 0)).join('|')
    this.url = new RegExp(
      `(?:https?://|www\\.)${NS}+` +
      `|(?<![A-Za-z0-9@.\\-])(?:[A-Za-z0-9\\-]+\\.)+(?:${tlds})(?:[/?#]${NS}*)?(?![A-Za-z0-9\\-])`, 'gi')
  }

  extract(raw: string): Extracted {
    const cps = codePoints(raw)
    // UTF-16 index -> code-point index
    const toCp = new Int32Array(raw.length + 1)
    let ci = 0
    for (let u = 0; u < raw.length; u++) {
      toCp[u] = ci
      const c = raw.charCodeAt(u)
      if (c >= 0xd800 && c <= 0xdbff && u + 1 < raw.length) { const d = raw.charCodeAt(u + 1); if (d >= 0xdc00 && d <= 0xdfff) { toCp[u + 1] = ci; u++ } }
      ci++
    }
    toCp[raw.length] = ci

    type Claim = { kind: string; start: number; end: number; features: string[] }
    const claimed: Claim[] = []
    const free = (s: number, e: number) => claimed.every((c) => e <= c.start || s >= c.end)
    const claim = (kind: string, s: number, e: number, f: string[]) => {
      if (s < e && free(s, e)) claimed.push({ kind, start: s, end: e, features: f })
    }
    const each = (rx: RegExp, block: (s: number, e: number, g: string) => void) => {
      rx.lastIndex = 0
      for (const m of raw.matchAll(rx)) block(toCp[m.index!], toCp[m.index! + m[0].length], m[0])
    }

    const addUrl = (s0: number, e0: number) => {
      let e = e0
      while (e > s0 && cps[e - 1] < 128 && '.,!?;:)]}\'"'.includes(String.fromCharCode(cps[e - 1]))) e--
      if (s0 >= e || !free(s0, e)) return
      const u = fromCodePoints(cps, s0, e)
      const h = toAsciiHost(host(u))
      const f = ['url']
      if (this.shorteners.has(h)) f.push('url_shortener')
      if (/^[0-9]{1,3}(?:\.[0-9]{1,3}){3}$/.test(h)) f.push('url_ip')
      if (h.split('.').some((l) => l.startsWith('xn--'))) f.push('url_punycode')
      if (authority(u).includes('@')) f.push('url_userinfo')
      let low = asciiLower(u)
      for (const sep of '?#') { const i = low.indexOf(sep); if (i >= 0) low = low.slice(0, i) }
      if (low.endsWith('.apk')) f.push('url_apk')
      if (asciiLower(u).startsWith('http://')) f.push('url_http')
      claim('url', s0, e, f)
    }

    each(this.urlScheme, (s, e) => addUrl(s, e))
    each(this.email, (s, e) => claim('email', s, e, ['email']))
    each(this.url, (s, e) => addUrl(s, e))

    each(this.amount, (s, e) => claim('amount', s, e, ['amount']))

    each(this.card, (s, e, g) => {
      const digits = g.replace(/[^0-9]/g, '')
      if (digits.length >= 13 && digits.length <= 19 && luhn(digits)) claim('card', s, e, ['card_number'])
    })

    for (const [name, rx] of this.phones) each(rx, (s, e) => claim('phone', s, e, [name]))

    each(this.accountPlain, (s, e) => claim('account', s, e, ['account_number']))
    each(this.accountDashed, (s, e, g) => {
      if (g.replace(/[^0-9]/g, '').length >= 10) claim('account', s, e, ['account_number'])
    })

    each(this.otpLong, (s, e) => claim('otp', s, e, ['otp_code']))
    const low = codePoints(asciiLower(raw))
    each(this.otpShort, (s, e) => {
      const before = fromCodePoints(low, Math.max(0, s - 25), s)
      if (this.otpKeywords.some((k) => before.includes(k))) claim('otp', s, e, ['otp_code'])
    })
    each(this.digitsSpaced, (s, e, g) => {
      const digits = g.replace(/[^0-9]/g, '')
      if (digits.length < 5) return
      const before = fromCodePoints(low, Math.max(0, s - 25), s)
      if (this.otpKeywords.some((k) => before.includes(k))) claim('otp', s, e, ['otp_code'])
      else if ((digits.startsWith('01') && digits.length >= 10 && digits.length <= 11) ||
        (digits.startsWith('601') && digits.length >= 11 && digits.length <= 12)) claim('phone', s, e, ['phone_mobile'])
      else claim('number', s, e, ['number_spaced'])
    })

    claimed.sort((a, b) => a.start - b.start)
    let out = ''
    let display = ''
    const spans: MaskedSpan[] = []
    let pos = 0
    let mpos = 0
    for (const c of claimed) {
      out += fromCodePoints(cps, pos, c.start)
      display += fromCodePoints(cps, pos, c.start) + (DISPLAY_MASKED.has(c.kind) ? PLACEHOLDER[c.kind]! : fromCodePoints(cps, c.start, c.end))
      mpos += c.start - pos
      const piece = PLACEHOLDER[c.kind] ?? fromCodePoints(cps, c.start, c.end)
      const len = cpLength(piece)
      spans.push({ mstart: mpos, mend: mpos + len, features: c.features })
      out += piece
      mpos += len
      pos = c.end
    }
    out += fromCodePoints(cps, pos)
    display += fromCodePoints(cps, pos)
    const ours = new Set(spans.filter((_, i) => PLACEHOLDER[claimed[i].kind]).map((sp) => sp.mstart + ',' + sp.mend))
    const chars = [...out]
    const labels: MaskedSpan[] = []
    LABEL.lastIndex = 0
    for (const m of out.matchAll(LABEL)) {
      const ms = cpLength(out.slice(0, m.index!))
      const me = ms + cpLength(m[0])
      if (ours.has(ms + ',' + me)) continue
      const f = ['bracket_label']
      if (asciiLower(m[1]).includes('jaga')) f.push('fake_jaga_label')
      labels.push({ mstart: ms, mend: me, features: f })
      chars[ms] = '\uff3b'
      chars[me - 1] = '\uff3d'
    }
    const all = [...spans, ...labels].sort((a, b) => a.mstart - b.mstart)
    const features = [...new Set(all.flatMap((c) => c.features))].sort()
    return { masked: labels.length ? chars.join('') : out, features, spans: all, display }
  }
}
