// Phone app -> web app hand-off (TBD-22). Identical in android/.../handoff/HandOff.kt:
//
//   JAGA-HANDOFF/2 <keyId>.<nonce>.<cipher>.<sig>        (base64url parts)
//   cipher = JSON XOR keystream, block i = HMAC-SHA256(encKey, nonce || i as 4 bytes)
//   sig    = HMAC-SHA256(macKey, "JAGA-HANDOFF/2." + keyId + "." + nonce + "." + cipher)
//   encKey = HMAC-SHA256(key, "JAGA-HANDOFF enc"), macKey = HMAC-SHA256(key, "JAGA-HANDOFF mac")
//   JSON   = {v:2, sent, events:[{id, app, at, m, s, cat}]}
//
// The key was made by this web app and accepted on the phone once (pairing). The content is the
// MASKED copy the phone stores (names of other people already taken out), and it is encrypted, so
// even a hand-off that somehow reached a server could not be read there. It arrives only by being
// shared to this installed web app; the service worker keeps it in memory. This web app checks
// the signature, decrypts, and runs its own analysis before keeping anything.
//
// SHA-256 is written out here because the bridge is synchronous (crypto.subtle is async-only).

export const PREFIX = 'JAGA-HANDOFF/2 '
export const MAX_EVENTS = 50
const MAX_MASKED = 2000

// ---------------- SHA-256 / HMAC-SHA256 ----------------

const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
])

export function sha256(data: Uint8Array): Uint8Array {
  const h = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19])
  const len = data.length
  const padded = new Uint8Array(((len + 9 + 63) >> 6) << 6)
  padded.set(data)
  padded[len] = 0x80
  const bits = len * 8
  const view = new DataView(padded.buffer)
  view.setUint32(padded.length - 8, Math.floor(bits / 0x100000000))
  view.setUint32(padded.length - 4, bits >>> 0)
  const w = new Uint32Array(64)
  for (let off = 0; off < padded.length; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(off + i * 4)
    for (let i = 16; i < 64; i++) {
      const a = w[i - 15], b = w[i - 2]
      const s0 = ((a >>> 7) | (a << 25)) ^ ((a >>> 18) | (a << 14)) ^ (a >>> 3)
      const s1 = ((b >>> 17) | (b << 15)) ^ ((b >>> 19) | (b << 13)) ^ (b >>> 10)
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0
    }
    let [a, b, c, d, e, f, g, hh] = h
    for (let i = 0; i < 64; i++) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7))
      const t1 = (hh + S1 + ((e & f) ^ (~e & g)) + K[i] + w[i]) >>> 0
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10))
      const t2 = (S0 + ((a & b) ^ (a & c) ^ (b & c))) >>> 0
      hh = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0
    }
    h[0] += a; h[1] += b; h[2] += c; h[3] += d; h[4] += e; h[5] += f; h[6] += g; h[7] += hh
  }
  const out = new Uint8Array(32)
  const ov = new DataView(out.buffer)
  for (let i = 0; i < 8; i++) ov.setUint32(i * 4, h[i])
  return out
}

export function hmacSha256(key: Uint8Array, msg: Uint8Array): Uint8Array {
  let k = key.length > 64 ? sha256(key) : key
  const block = new Uint8Array(64)
  block.set(k)
  const inner = new Uint8Array(64 + msg.length)
  const outer = new Uint8Array(64 + 32)
  for (let i = 0; i < 64; i++) { inner[i] = block[i] ^ 0x36; outer[i] = block[i] ^ 0x5c }
  inner.set(msg, 64)
  outer.set(sha256(inner), 64)
  k = new Uint8Array(0)
  return sha256(outer)
}

// ---------------- encoding ----------------

const utf8 = new TextEncoder()

export function b64url(bytes: Uint8Array): string {
  let s = ''
  for (const b of bytes) s += String.fromCharCode(b)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export function fromB64url(s: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]*$/.test(s)) return null
  try {
    const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4))
    return Uint8Array.from(bin, (c) => c.charCodeAt(0))
  } catch { return null }
}

const hex = (b: Uint8Array) => [...b].map((x) => x.toString(16).padStart(2, '0')).join('')

/** Short public id of a key, so the phone and the web app can tell they hold the same one. */
export const keyId = (key: Uint8Array) => hex(sha256(key)).slice(0, 8)

/** Six digits both sides show while pairing; the user checks they match. */
export function pairCode(key: Uint8Array): string {
  const d = hmacSha256(key, utf8.encode('JAGA pair code'))
  const n = new DataView(d.buffer).getUint32(0) % 1_000_000
  return String(n).padStart(6, '0')
}

/** The link that hands the key to the phone app (Chrome on Android opens intent: links). */
export function pairLink(key: Uint8Array): string {
  return phoneAppLink(`pair?k=${b64url(key)}`)
}

/**
 * An intent: link to the JAGA phone app. If JAGA Protect is not installed, Chrome opens the
 * fallback instead: this web app's #/phone-missing page, which ends the stale link (owner,
 * 26 Dec 2026: "when i deleted the apk ... pwa says that it is connected"). The fallback holds
 * only this web app's own address, never the key.
 */
export function phoneAppLink(path: string): string {
  const here = typeof location !== 'undefined' ? location.origin + location.pathname : ''
  const fallback = here ? `S.browser_fallback_url=${encodeURIComponent(here + '#/phone-missing')};` : ''
  return `intent://${path}#Intent;scheme=jaga;package=my.jaga.companion;${fallback}end`
}

const subKey = (key: Uint8Array, label: string) => hmacSha256(key, utf8.encode(label))

function xorStream(encKey: Uint8Array, nonce: Uint8Array, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(data.length)
  const input = new Uint8Array(nonce.length + 4)
  input.set(nonce)
  for (let i = 0, block = 0; i < data.length; i += 32, block++) {
    new DataView(input.buffer).setUint32(nonce.length, block)
    const ks = hmacSha256(encKey, input)
    for (let j = 0; j < 32 && i + j < data.length; j++) out[i + j] = data[i + j] ^ ks[j]
  }
  return out
}

function sig(key: Uint8Array, head: string): Uint8Array {
  return hmacSha256(subKey(key, 'JAGA-HANDOFF mac'), utf8.encode(PREFIX.trim() + '.' + head))
}

function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false
  let d = 0
  for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i]
  return d === 0
}

// ---------------- parsing ----------------

export interface HandoffSpan { mstart: number; mend: number; features: string[] }
export interface HandoffEvent { id: number; app: string; at: number; masked: string; spans: HandoffSpan[]; features: string[]; phoneCategory: string | null
  /** copy for display (codes hidden) and an unknown sender's number; absent from older phone builds */
  display?: string; from?: string }

export type HandoffResult =
  | { ok: true; events: HandoffEvent[]; sent: number }
  | { ok: false; error: 'not_handoff' | 'not_paired' | 'bad_signature' | 'other_key' | 'bad_payload' }

const APPS = new Set(['WhatsApp', 'WhatsApp Business', 'Messages', 'Samsung Messages', 'SMS', 'Telegram', 'Signal', 'Demo'])

/** Checks the signature with the paired key, decrypts, then validates every field. Never throws. */
export function openEnvelope(text: string, key: Uint8Array | null): HandoffResult {
  const t = text.trim()
  if (!t.startsWith(PREFIX)) return { ok: false, error: 'not_handoff' }
  if (!key) return { ok: false, error: 'not_paired' }
  const parts = t.slice(PREFIX.length).split('.')
  if (parts.length !== 4 || t.length > 400_000) return { ok: false, error: 'bad_payload' }
  const [kid, nonceB64, cipherB64, sigB64] = parts
  if (kid !== keyId(key)) return { ok: false, error: 'other_key' }
  const nonce = fromB64url(nonceB64), cipher = fromB64url(cipherB64), got = fromB64url(sigB64)
  if (!nonce || nonce.length !== 16 || !cipher || !got || !sameBytes(got, sig(key, `${kid}.${nonceB64}.${cipherB64}`)))
    return { ok: false, error: 'bad_signature' }
  const plain = xorStream(subKey(key, 'JAGA-HANDOFF enc'), nonce, cipher)
  try {
    const o = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(plain))
    if (o.v !== 2 || !Array.isArray(o.events) || o.events.length > MAX_EVENTS) return { ok: false, error: 'bad_payload' }
    const events: HandoffEvent[] = []
    for (const e of o.events) {
      const masked = String(e.m ?? '')
      const n = [...masked].length
      if (!Number.isSafeInteger(e.id) || !Number.isFinite(e.at) || n === 0 || n > MAX_MASKED || !Array.isArray(e.s)) return { ok: false, error: 'bad_payload' }
      const spans: HandoffSpan[] = []
      for (const s of e.s) {
        const [a, b, f] = s
        if (!Number.isInteger(a) || !Number.isInteger(b) || a < 0 || b > n || a >= b || !Array.isArray(f) || f.length > 8) return { ok: false, error: 'bad_payload' }
        const feats = f.map(String).filter((x: string) => /^[a-z_]{1,32}$/.test(x))
        spans.push({ mstart: a, mend: b, features: feats })
      }
      const app = APPS.has(String(e.app)) ? String(e.app) : 'Phone app'
      const cat = typeof e.cat === 'string' && /^[A-Z]{1,16}$/.test(e.cat) ? e.cat : null
      const display = typeof e.d === 'string' && e.d.length > 0 && [...e.d].length <= MAX_MASKED * 2 ? e.d : undefined
      const from = typeof e.f === 'string' && /^[0-9+\-() ]{3,24}$/.test(e.f.trim()) ? e.f.trim() : undefined
      events.push({ id: e.id, app, at: e.at, masked, spans, features: [...new Set(spans.flatMap((s) => s.features))].sort(), phoneCategory: cat, display, from })
    }
    return { ok: true, events, sent: Number(o.sent) || 0 }
  } catch {
    return { ok: false, error: 'bad_payload' }
  }
}

/** Builds an envelope (used by tests; the phone app builds them in Kotlin). */
export function makeEnvelope(key: Uint8Array, events: { id: number; app: string; at: number; m: string; s: [number, number, string[]][]; cat: string | null }[], sent = 0,
  nonce: Uint8Array = crypto.getRandomValues(new Uint8Array(16))): string {
  const cipher = xorStream(subKey(key, 'JAGA-HANDOFF enc'), nonce, utf8.encode(JSON.stringify({ v: 2, sent, events })))
  const head = `${keyId(key)}.${b64url(nonce)}.${b64url(cipher)}`
  return PREFIX + head + '.' + b64url(sig(key, head))
}
