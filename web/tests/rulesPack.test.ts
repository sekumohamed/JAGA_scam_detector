import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { checkPack } from '../src/rulesPack'

const root = resolve(__dirname, '../..')
const raw = readFileSync(resolve(root, 'rules/spec/jaga-rules.json'), 'utf-8')
const sig = JSON.parse(readFileSync(resolve(root, 'rules/spec/jaga-rules.sig.json'), 'utf-8'))

describe('signed rule pack (SEC-01)', () => {
  it('accepts the shipped pack, with either line ending', async () => {
    expect((await checkPack(raw, sig)).ok).toBe(true)
    expect((await checkPack(raw.replace(/\r?\n/g, '\r\n'), sig)).ok).toBe(true)
  })
  it('refuses a changed rules file', async () => {
    const r = await checkPack(raw.replace('"version"', '"version" ').replace('Bank', 'Bonk'), sig)
    expect(r.ok).toBe(false)
  })
  it('refuses a forged signature or changed dates', async () => {
    expect((await checkPack(raw, { ...sig, expires: '2099-01-01' })).ok).toBe(false)
    const bad = sig.signature.slice(0, 20) + (sig.signature[20] === 'A' ? 'B' : 'A') + sig.signature.slice(21)
    expect((await checkPack(raw, { ...sig, signature: bad })).ok).toBe(false)
  })
  it('refuses a pack older than the app accepts, and flags an expired one', async () => {
    expect((await checkPack(raw, { ...sig, version: '0.3.0' })).ok).toBe(false)
    const later = Date.parse(sig.expires) + 3 * 86400000
    const r = await checkPack(raw, sig, later)
    expect(r.ok && r.expired).toBe(true)
  })
})
