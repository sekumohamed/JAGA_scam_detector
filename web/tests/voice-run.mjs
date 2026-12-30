import { chromium } from 'playwright-core'
const BASE = process.env.JAGA_URL || 'http://127.0.0.1:4173/'
const files = process.argv.slice(2)
const b = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe' })
const page = await (await b.newContext()).newPage()
const errs = []; page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.text().slice(0, 300)) })
const reqs = []; page.on('request', r => reqs.push(r.url())); page.on('requestfailed', r => reqs.push('FAILED ' + r.url() + ' ' + r.failure()?.errorText))
await page.goto(BASE); await page.waitForTimeout(1500)
for (const f of files) {
  await page.goto(BASE + '#/check'); await page.waitForSelector('text=Choose a voice note')
  const t0 = Date.now()
  await page.setInputFiles('#voice-file', f)
  const lang = /\bms-/.test(f) ? 'ms' : 'en'
  void lang
  const ok = page.locator('text=OK, load it')
  const first = await Promise.race([ok.waitFor({ timeout: 30000 }).then(() => true), page.waitForURL(/#\/event\/\d+/, { timeout: 240000 }).then(() => false)])
  let wait = 0
  if (first) { const w0 = Date.now(); await ok.click(); wait = Date.now() - w0 }
  try {
    await page.waitForURL(/#\/event\/\d+/, { timeout: 240000 }); await page.waitForSelector('main .alert-head')
    const head = (await page.textContent('main .alert-head h2'))
    const msg = (await page.textContent('main .msg-text'))
    console.log(JSON.stringify({ f: f.split(/[\\/]/).pop(), ms: Date.now() - t0, head, msg }))
  } catch (e) { console.log('FAIL', f, (await page.textContent('main .voice'))) }
}
console.log('errors', errs.slice(0, 8))
console.log('third-party requests', reqs.filter(u => !u.startsWith(BASE) && !u.startsWith('data:') && !u.startsWith('blob:')))
await b.close()
