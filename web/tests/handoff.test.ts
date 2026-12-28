// Phone app -> web app hand-off (TBD-22). rules/golden/handoff_vector.json is written by the
// phone's own code (android/.../HandOffTest.kt): a fixed test key and a signed hand-off of the
// masked copies of golden cases. The web app must accept it, refuse any change to it, and its own
// analysis of every masked copy must give the phone's category.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import spec from '../../rules/spec/jaga-rules.json'
import { Analyzer, type RulesSpec } from '../src/analysis/analyzer'
import { fromB64url, hmacSha256, keyId, makeEnvelope, openEnvelope, pairCode, PREFIX, sha256 } from '../src/web/handoff'

const vector = JSON.parse(readFileSync(new URL('../../rules/golden/handoff_vector.json', import.meta.url), 'utf-8'))
const key = fromB64url(vector.key)!
const hex = (b: Uint8Array) => [...b].map((x) => x.toString(16).padStart(2, '0')).join('')
const enc = new TextEncoder()

describe('hand-off crypto', () => {
  it('SHA-256 and HMAC match the standard test vectors', () => {
    expect(hex(sha256(enc.encode('abc')))).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
    expect(hex(sha256(new Uint8Array(0)))).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855')
    expect(hex(hmacSha256(enc.encode('key'), enc.encode('The quick brown fox jumps over the lazy dog'))))
      .toBe('f7bc83f430538424b13298e6aa6fb143ef4d59a14946175997479dbc2d1a3cd8')
  })
  it('pairing code and key id agree with the phone', () => {
    expect(pairCode(key)).toBe(vector.code)
    expect(keyId(key)).toBe(vector.keyId)
  })
})

describe('hand-off from the phone app', () => {
  const analyzer = new Analyzer(spec as unknown as RulesSpec)

  it('accepts the phone-signed hand-off and re-checks every masked copy to the same category', () => {
    const r = openEnvelope(vector.envelope, key)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.events.length).toBe(vector.count)
    for (const e of r.events) {
      const a = analyzer.evaluate({ masked: e.masked, features: e.features, spans: e.spans })
      expect([e.id, a.category]).toEqual([e.id, e.phoneCategory])
    }
  })

  it('refuses changed, foreign or unpaired hand-offs', () => {
    const env: string = vector.envelope
    const [kid, nonce, cipher, sig] = env.slice(PREFIX.length).split('.')
    // flip one character of the encrypted content
    const flipped = PREFIX + [kid, nonce, cipher.slice(0, 20) + (cipher[20] === 'A' ? 'B' : 'A') + cipher.slice(21), sig].join('.')
    expect(openEnvelope(flipped, key)).toEqual({ ok: false, error: 'bad_signature' })
    expect(openEnvelope(env, new Uint8Array(32).fill(7))).toEqual({ ok: false, error: 'other_key' })
    expect(openEnvelope(env, null)).toEqual({ ok: false, error: 'not_paired' })
    expect(openEnvelope('hello', key)).toEqual({ ok: false, error: 'not_handoff' })
  })

  it('refuses spans that point outside the masked text', () => {
    const bad = makeEnvelope(key, [{ id: 1, app: 'WhatsApp', at: 1, m: 'short', s: [[0, 99, ['url']]], cat: 'HIGH' }])
    expect(openEnvelope(bad, key)).toEqual({ ok: false, error: 'bad_payload' })
  })

  it('the content is encrypted: no masked text or app name is readable in the hand-off', () => {
    const env = makeEnvelope(key, [{ id: 1, app: 'WhatsApp', at: 1, m: 'Bank Seroja: your account is suspended. Verify at [URL]', s: [[50, 55, ['url']]], cat: 'HIGH' }])
    const visible = env + Buffer.from(env.replace(PREFIX, '').split('.').join(''), 'base64url').toString('latin1')
    expect(/Seroja|WhatsApp|suspended|URL|HIGH/.test(visible)).toBe(false)
    expect(openEnvelope(env, key).ok).toBe(true)
  })

  it('an empty signed hello is accepted (it completes pairing)', () => {
    const r = openEnvelope(makeEnvelope(key, []), key)
    expect(r.ok && r.events.length).toBe(0)
  })
})

describe('phone app links (owner, 26 Dec 2026: deleted phone app still shown as paired)', () => {
  it('intent links name the JAGA Protect package and never put the key in the fallback', async () => {
    const { phoneAppLink, pairLink } = await import('../src/web/handoff')
    expect(phoneAppLink('sync')).toMatch(/^intent:\/\/sync#Intent;scheme=jaga;package=my\.jaga\.companion;.*end$/)
    const key = new Uint8Array(32).fill(7)
    const link = pairLink(key)
    const fb = link.match(/S\.browser_fallback_url=([^;]+);/)
    if (fb) expect(decodeURIComponent(fb[1]!)).not.toContain(link.slice(14, 57))
  })
})
