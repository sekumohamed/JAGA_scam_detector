// Step 4: normalise masked text, keeping an offset map back to it (REQ-ML-03).
// Kept identical to analysis/jaga/normalise.py and Normaliser.kt.
import { HOMOGLYPHS, LEET, SPACED_SEPARATORS, WHITESPACE, ZERO_WIDTH, isAsciiLetter, isAsciiLower, isWord } from './text'

export interface Normalised {
  cps: number[]
  starts: number[]
  ends: number[]
}

type Item = [number, number, number] // code point, start, end (masked code points)

export function normalise(masked: string, smsSpeak: Record<string, string>): Normalised {
  // 1. drop zero-width; NFKC per code point; homoglyphs; lower-case
  let out: Item[] = []
  let i = 0
  for (const ch of masked) {
    const c = ch.codePointAt(0)!
    if (!ZERO_WIDTH.has(c)) {
      for (const n of ch.normalize('NFKC')) {
        const nc = n.codePointAt(0)!
        const h = HOMOGLYPHS.get(nc) ?? nc
        for (const low of String.fromCodePoint(h).toLowerCase()) out.push([low.codePointAt(0)!, i, i + 1])
      }
    }
    i++
  }

  // 2. digits and symbols used as letters, only between two letters
  let n = out.length
  const orig = out.map((o) => o[0])
  for (let k = 1; k < n - 1; k++) {
    const l = LEET.get(orig[k])
    if (l !== undefined && isAsciiLower(orig[k - 1]) && isAsciiLower(orig[k + 1])) out[k][0] = l
  }

  // 3. spaced-out letters "o t p" -> "otp" (three or more single letters)
  const cps = out.map((o) => o[0])
  const drop = new Set<number>()
  let k = 0
  while (k < n) {
    if (isAsciiLetter(cps[k]) && (k === 0 || !isWord(cps[k - 1])) && (k + 1 === n || !isWord(cps[k + 1]))) {
      let letters = 1
      let j = k
      const seps: number[] = []
      while (j + 2 < n && SPACED_SEPARATORS.has(cps[j + 1]) && isAsciiLetter(cps[j + 2]) &&
        (j + 3 === n || !isWord(cps[j + 3]))) {
        seps.push(j + 1)
        letters++
        j += 2
      }
      if (letters >= 3) {
        seps.forEach((s) => drop.add(s))
        k = j + 1
        continue
      }
    }
    k++
  }
  out = out.filter((_, idx) => !drop.has(idx))

  // 4. whitespace: one space, trimmed
  const spaced: Item[] = []
  for (const o of out) {
    if (WHITESPACE.has(o[0])) {
      if (spaced.length && spaced[spaced.length - 1][0] === 32) continue
      spaced.push([32, o[1], o[2]])
    } else spaced.push(o)
  }
  while (spaced.length && spaced[0][0] === 32) spaced.shift()
  while (spaced.length && spaced[spaced.length - 1][0] === 32) spaced.pop()

  // 5. SMS-speak, whole ASCII words only
  const result: Item[] = []
  n = spaced.length
  k = 0
  while (k < n) {
    const c = spaced[k][0]
    if (isAsciiLower(c) && (k === 0 || !isWord(spaced[k - 1][0]))) {
      let j = k
      while (j < n && isAsciiLower(spaced[j][0])) j++
      if (j === n || !isWord(spaced[j][0])) {
        const token = String.fromCodePoint(...spaced.slice(k, j).map((s) => s[0]))
        if (Object.prototype.hasOwnProperty.call(smsSpeak, token)) {
          const s = spaced[k][1]
          const e = spaced[j - 1][2]
          for (const ch of smsSpeak[token]) result.push([ch.codePointAt(0)!, s, e])
          k = j
          continue
        }
      }
      for (let t = k; t < j; t++) result.push(spaced[t])
      k = j
      continue
    }
    result.push(spaced[k])
    k++
  }
  return { cps: result.map((o) => o[0]), starts: result.map((o) => o[1]), ends: result.map((o) => o[2]) }
}
