// The voice check's gate (owner, 30 Dec 2026: off until tested; voice-model/GATE.json).
// For each language folder data/voice-test/<lang>/ (labels.json: [{ file, label: 'scam'|'genuine',
// text: the script that was read aloud, recorded_by: a pseudonym }]) it runs every voice note through a
// gate-open build of the app in a real browser, checks the typed script the same way, and compares:
//   word error rate of the transcript, verdict agreement (voice vs typed), scams missed, genuine flagged High.
// A language passes only on a human-recorded set that meets GATE.json "criteria"; then it is added to
// "passed" and the app shows the voice check for it. --dry runs any folder and writes nothing.
//
//   VITE_VOICE_TEST=1 npm run build        (gate-open copy in dist/voicetest)
//   npx vite preview --outDir dist/voicetest --port 4174 --strictPort --host 127.0.0.1
//   node tests/voice-gate.mjs [--dry] [folder]   (default ../data/voice-test)
import { chromium } from 'playwright-core'
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const dry = process.argv.includes('--dry')
const root = resolve(process.argv.filter((a) => !a.startsWith('--'))[2] ?? '../data/voice-test')
const BASE = process.env.JAGA_URL ?? 'http://127.0.0.1:4174/'
const GATE = resolve('voice-model/GATE.json')
const gate = JSON.parse(readFileSync(GATE, 'utf-8'))
const C = gate.criteria
const LEVEL = { INSUFFICIENT: 0, CAUTION: 1, ELEVATED: 2, HIGH: 3, CRITICAL: 4 }

const words = (s) => s.toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean)
function wer(ref, hyp) {
  const r = words(ref), h = words(hyp)
  const d = Array.from({ length: r.length + 1 }, (_, i) => [i, ...Array(h.length).fill(0)])
  for (let j = 1; j <= h.length; j++) d[0][j] = j
  for (let i = 1; i <= r.length; i++) for (let j = 1; j <= h.length; j++)
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (r[i - 1] === h[j - 1] ? 0 : 1))
  return { edits: d[r.length][h.length], n: r.length }
}

const b = await chromium.launch({ executablePath: process.env.JAGA_BROWSER ?? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe' })
const page = await (await b.newContext()).newPage()
const level = async () => {
  await page.waitForURL(/#\/event\/\d+/, { timeout: 240000 }); await page.waitForSelector('main .alert-head .chip, main .alert-head')
  const cls = await page.getAttribute('main .alert-head', 'class')
  const m = /cat-bg-([a-z]+)/.exec(cls ?? '')
  return { cat: (m?.[1] ?? 'none').toUpperCase(), text: (await page.textContent('main .msg-text')) ?? '' }
}
await page.goto(BASE + '#/check'); await page.waitForSelector('text=Choose a voice note')

const results = {}
const passed = []
for (const lang of readdirSync(root).filter((d) => existsSync(join(root, d, 'labels.json')))) {
  const items = JSON.parse(readFileSync(join(root, lang, 'labels.json'), 'utf-8'))
  let edits = 0, n = 0, agree = 0, missed = 0, genuineHigh = 0
  // human-recorded only: machine voices (text-to-speech) do not count towards the gate
  const people = new Set(items.map((x) => x.recorded_by).filter((p) => p && !/tts|text-to-speech|synthetic/i.test(p)))
  for (const it of items) {
    await page.goto(BASE + '#/check'); await page.waitForSelector('text=Choose a voice note')
    await page.locator(`text=${lang === 'ms' ? 'Bahasa Melayu' : 'English'}`).click()
    await page.setInputFiles('#voice-file', join(root, lang, it.file))
    const ok = page.locator('text=OK, load it')
    if (await Promise.race([ok.waitFor({ timeout: 30000 }).then(() => true), page.waitForURL(/#\/event\//, { timeout: 240000 }).then(() => false)])) await ok.click()
    const v = await level()
    await page.goto(BASE + '#/check'); await page.fill('#msg', it.text); await page.click('text=Check message')
    const typed = await level()
    const w = wer(typed.text, v.text); edits += w.edits; n += w.n
    if (v.cat === typed.cat) agree++
    if (it.label === 'scam' && (LEVEL[v.cat] ?? 0) < LEVEL.ELEVATED) missed++
    if (it.label === 'genuine' && (LEVEL[v.cat] ?? 0) >= LEVEL.HIGH) genuineHigh++
    console.log(JSON.stringify({ lang, file: it.file, label: it.label, voice: v.cat, typed: typed.cat, wer: +(w.edits / Math.max(1, w.n)).toFixed(2) }))
  }
  const r = {
    notes: items.length, scams: items.filter((x) => x.label === 'scam').length, genuine: items.filter((x) => x.label === 'genuine').length,
    speakers: people.size, word_error_rate: +(edits / Math.max(1, n)).toFixed(3), verdict_agreement: +(agree / Math.max(1, items.length)).toFixed(3),
    scams_missed: missed, genuine_flagged_high: genuineHigh,
  }
  r.pass = r.scams >= 10 && r.genuine >= 10 && r.speakers >= 3 && r.word_error_rate <= C.word_error_rate_max &&
    r.verdict_agreement >= C.verdict_agreement_min && r.scams_missed <= C.scams_missed_max && r.genuine_flagged_high <= C.genuine_flagged_high_max
  results[lang] = r
  if (r.pass) passed.push(lang)
  console.log(lang, JSON.stringify(r))
}
await b.close()
if (dry) { console.log('dry run: GATE.json not changed'); process.exit(0) }
gate.passed = passed.sort()
gate.results = { at: new Date().toISOString().slice(0, 10), set: root.split(/[\\/]/).slice(-2).join('/'), ...results }
writeFileSync(GATE, JSON.stringify(gate, null, 2) + '\n')
console.log('GATE.json written; passed:', gate.passed)
