// Character classes shared by every step. Kept identical to analysis/jaga/text.py and Text.kt.
// All positions in the analyser are Unicode CODE POINTS, never UTF-16 units.

export const ZERO_WIDTH = new Set([0x200b, 0x200c, 0x200d, 0x2060, 0xfeff, 0x00ad, 0x180e])

export const WHITESPACE = new Set<number>([9, 10, 11, 12, 13, 32, 0x85, 0x1680, 0x2028, 0x2029, 0x202f, 0x205f, 0x3000])
for (let c = 0x2000; c < 0x200b; c++) WHITESPACE.add(c)

const HG: Record<number, string> = {
  // Cyrillic
  0x0430: 'a', 0x0435: 'e', 0x043e: 'o', 0x0440: 'p', 0x0441: 'c', 0x0443: 'y', 0x0445: 'x',
  0x0456: 'i', 0x0458: 'j', 0x0455: 's', 0x0501: 'd', 0x04cf: 'l', 0x043a: 'k', 0x043c: 'm', 0x0442: 't', 0x043d: 'h',
  0x0410: 'A', 0x0412: 'B', 0x0415: 'E', 0x041a: 'K', 0x041c: 'M', 0x041d: 'H', 0x041e: 'O', 0x0420: 'P',
  0x0421: 'C', 0x0422: 'T', 0x0425: 'X', 0x0423: 'Y', 0x0406: 'I', 0x0408: 'J', 0x0405: 'S',
  // Greek
  0x03bf: 'o', 0x03b1: 'a', 0x03bd: 'v', 0x03b9: 'i', 0x03ba: 'k', 0x03c1: 'p', 0x03c4: 't', 0x03c5: 'u',
  0x039f: 'O', 0x0391: 'A', 0x0392: 'B', 0x0395: 'E', 0x0397: 'H', 0x0399: 'I', 0x039a: 'K', 0x039c: 'M',
  0x039d: 'N', 0x03a1: 'P', 0x03a4: 'T', 0x03a7: 'X', 0x03a5: 'Y', 0x0396: 'Z',
}
export const HOMOGLYPHS = new Map<number, number>(Object.entries(HG).map(([k, v]) => [Number(k), v.codePointAt(0)!]))

export const LEET = new Map<number, number>([
  ['0', 'o'], ['1', 'i'], ['3', 'e'], ['4', 'a'], ['5', 's'], ['7', 't'], ['@', 'a'], ['$', 's'],
].map(([a, b]) => [a.codePointAt(0)!, b.codePointAt(0)!]))

export const SPACED_SEPARATORS = new Set([' ', '.', '-', '_', '*'].map((c) => c.codePointAt(0)!))

const WORD = /^[\p{L}\p{M}\p{N}]$/u

/** Letter, mark or number: Unicode categories L*, M*, N*. */
export function isWord(cp: number): boolean {
  if (cp < 128) return (cp >= 48 && cp <= 57) || (cp >= 65 && cp <= 90) || (cp >= 97 && cp <= 122)
  return WORD.test(String.fromCodePoint(cp))
}

export function isCjk(cp: number): boolean {
  return (cp >= 0x3040 && cp <= 0x30ff) || (cp >= 0x3400 && cp <= 0x4dbf) || (cp >= 0x4e00 && cp <= 0x9fff) ||
    (cp >= 0xf900 && cp <= 0xfaff) || (cp >= 0x20000 && cp <= 0x2ffff)
}

export const isAsciiLower = (cp: number) => cp >= 0x61 && cp <= 0x7a
export const isAsciiLetter = (cp: number) => (cp >= 0x61 && cp <= 0x7a) || (cp >= 0x41 && cp <= 0x5a)

export function asciiLower(s: string): string {
  return s.replace(/[A-Z]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 32))
}

export function codePoints(s: string): number[] {
  const out: number[] = []
  for (const ch of s) out.push(ch.codePointAt(0)!)
  return out
}

export function fromCodePoints(cps: number[], from = 0, to = cps.length): string {
  let s = ''
  for (let i = from; i < to; i++) s += String.fromCodePoint(cps[i])
  return s
}

/** Code-point length of a JS string. */
export function cpLength(s: string): number {
  let n = 0
  for (const _ of s) n++
  return n
}
