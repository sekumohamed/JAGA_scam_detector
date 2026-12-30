// SEC-01: the rule pack is signed (tools/sign-rules.sh, key kept outside the repository). Before the rules
// are used, this checks the signature with the bundled public key, the file's SHA-256, a minimum version
// (older packs are refused) and the expiry date (an expired pack still runs, flagged in Settings).
import raw from '../../rules/spec/jaga-rules.json?raw'
import sig from '../../rules/spec/jaga-rules.sig.json'
import pem from '../../rules/spec/jaga-rules.pub.pem?raw'

export const MIN_RULES_VERSION = '0.4.0'
export interface PackCheck { ok: boolean; version: string; issued: string; expires: string; expired: boolean; error?: string }

const b64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))
const hex = (b: ArrayBuffer) => Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, '0')).join('')
const newer = (a: string, b: string) => {
  const x = a.split('.').map(Number), y = b.split('.').map(Number)
  for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0)
  return false
}

/** DER ECDSA signature → the raw r||s form WebCrypto expects (P-256: 32 + 32 bytes). */
export function derToRaw(der: Uint8Array): Uint8Array {
  let i = 2
  const part = () => {
    if (der[i++] !== 0x02) throw new Error('bad signature')
    const len = der[i++]; let v = der.slice(i, i + len); i += len
    while (v.length > 32 && v[0] === 0) v = v.slice(1)
    const out = new Uint8Array(32); out.set(v, 32 - v.length); return out
  }
  if (der[0] !== 0x30) throw new Error('bad signature')
  const r = part(), s = part()
  const o = new Uint8Array(64); o.set(r); o.set(s, 32); return o
}

export async function checkPack(text = raw, s = sig as Record<string, string>, now = Date.now()): Promise<PackCheck> {
  const base = { version: s.version, issued: s.issued, expires: s.expires, expired: Date.parse(s.expires + 'T23:59:59Z') < now }
  try {
    const sha = hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text.replace(/\r\n/g, '\n'))))
    if (sha !== s.sha256) return { ...base, ok: false, error: 'the rules file does not match its signature' }
    if (newer(MIN_RULES_VERSION, s.version)) return { ...base, ok: false, error: 'an older rule pack than this app accepts' }
    const spki = b64(pem.replace(/-----[^-]+-----|\s/g, ''))
    const key = await crypto.subtle.importKey('spki', spki, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify'])
    const msg = ['JAGA-RULES/1', s.file, s.version, s.sha256, s.issued, s.expires].join('\n')
    const ok = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, derToRaw(b64(s.signature)) as BufferSource, new TextEncoder().encode(msg))
    return ok ? { ...base, ok: true } : { ...base, ok: false, error: 'the rule pack signature is not valid' }
  } catch (e) {
    return { ...base, ok: false, error: 'the rule pack could not be checked' }
  }
}
