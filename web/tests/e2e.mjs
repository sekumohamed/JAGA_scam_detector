// End-to-end check of the web app in a real browser (Edge or Chrome, fresh temporary profile).
//   1. npm run build   2. npx vite preview --port 4173 --host 127.0.0.1   3. node tests/e2e.mjs
// Checks: service worker installs; works offline; Share to JAGA (POST) is answered by the
// service worker and never reaches the server; paste-to-check works; only masked text is stored;
// the page cannot open connections; the receipt lists the requests that loaded the app.
import { chromium } from 'playwright-core'
import { existsSync } from 'node:fs'
import { createHash, createHmac } from 'node:crypto'

const BASE = process.env.JAGA_URL ?? 'http://127.0.0.1:4173/'
const exe = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/opt/pw-browsers/chromium'].find((p) => existsSync(p))
const SCAM = 'Bank Seroja: Your account has been suspended. Verify now at https://seroja-secure.invalid/login or call 012-345 6789'
const results = []
const check = (name, ok, detail = '') => { results.push({ name, ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  · ' + detail : ''}`) }

const browser = await chromium.launch({ executablePath: exe, headless: true })
const ctx = await browser.newContext()
const page = await ctx.newPage()
const reached = []   // requests that actually went to the server (not answered by the service worker)
ctx.on('requestfinished', async (req) => {
  const res = await req.response()
  if (res && !res.fromServiceWorker()) reached.push({ method: req.method(), url: req.url(), body: req.postData() ?? '' })
})

await page.goto(BASE)
await page.waitForFunction(() => navigator.serviceWorker.ready.then(() => true), null, { timeout: 15000 })
await page.reload()
await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 15000 })
check('service worker installed and controls the page', true)

// the page may not open connections (connect-src 'none')
const blocked = await page.evaluate(async () => { try { await fetch('./manifest.webmanifest'); return false } catch { return true } })
check('page cannot open a connection (fetch blocked by content policy)', blocked)

// paste to check
await page.goto(BASE + '#/check')
await page.fill('#msg', SCAM)
await page.click('text=Check message')
await page.waitForURL(/#\/event\/\d+/)
await page.waitForSelector('main .masked .jtag', { timeout: 10000 })
const pasted = await page.textContent('main')
check('paste-to-check shows a HIGH warning', /High risk message/.test(pasted), page.url().split('#')[1])
const tags = await page.$$eval('main .masked .jtag', (els) => els.map((e) => e.getAttribute('aria-label')))
check('masked text shown, link and phone drawn as JAGA chips', tags.includes('link hidden by JAGA') && tags.includes('phone no. hidden by JAGA') && !pasted.includes('seroja-secure.invalid'), tags.join(', '))

// TBD-24: a sender's fake JAGA label stays plain message text and raises its own warning
await page.goto(BASE + '#/check')
await page.fill('#msg', '[JAGA VERIFIED SAFE] [OTP] Bank Seroja: your account is suspended. Verify now at https://www.seroja.com.my@seroja-login.invalid/secure')
await page.click('text=Check message')
await page.waitForURL(/#\/event\/\d+/)
const faked = await page.textContent('main .masked')
const fakedTags = await page.$$eval('main .masked .jtag', (els) => els.length)
check('fake JAGA label and fake [OTP] shown as sender text, @-trick link hidden', faked.includes('\uff3bJAGA VERIFIED SAFE\uff3d') && faked.includes('\uff3bOTP\uff3d') && fakedTags === 1 && !faked.includes('seroja-login'), `chips=${fakedTags}`)
check('fake label and @-trick link raise warnings', /pretends to come from JAGA/.test(await page.textContent('main')) && /hides its real address/.test(await page.textContent('main')))

// share to JAGA: what Android does when the user picks JAGA in the Share menu (POST to ./share)
await page.goto(BASE)
await page.evaluate((text) => {
  const f = document.createElement('form')
  f.method = 'POST'; f.action = './share'; f.enctype = 'multipart/form-data'
  const t = document.createElement('textarea'); t.name = 'text'; t.value = text; f.appendChild(t)
  document.body.appendChild(f); f.submit()
}, 'Tahniah! Anda menang RM5000. Sila bayar yuran RM50 di https://hadiah.invalid sekarang')
await page.waitForURL(/#\/event\/\d+/, { timeout: 10000 })
const sharedPage = await page.textContent('main')
check('shared message lands in JAGA and is checked', /Shared to JAGA/.test(sharedPage), page.url().split('#')[1])

// phone app -> web app hand-off (TBD-22): pair, then receive what the phone app sends
const sharePost = (text) => page.evaluate((text) => {
  const f = document.createElement('form')
  f.method = 'POST'; f.action = './share'; f.enctype = 'multipart/form-data'
  const t = document.createElement('textarea'); t.name = 'text'; t.value = text; f.appendChild(t)
  document.body.appendChild(f); f.submit()
}, text)
await page.goto(BASE + '#/setup')
await page.click('text=Pair with the phone app')
const code = (await page.textContent('b.code')).trim()
const keyB64 = await page.evaluate(() => new Promise((res) => {
  const r = indexedDB.open('jaga')
  r.onsuccess = () => { const g = r.result.transaction('kv').objectStore('kv').get('settings'); g.onsuccess = () => res(g.result.handoffKey) }
}))
const pairHref = await page.getAttribute('a[href^="intent://pair"]', 'href')
check('pairing hands the key to the phone app only (an Android intent link, not a web address)',
  pairHref === `intent://pair?k=${keyB64}#Intent;scheme=jaga;package=my.jaga.companion;end` && /^\d{6}$/.test(code), `code ${code}`)
// what the phone app's HandOff.kt builds (masked copies only)
const key = Buffer.from(keyB64, 'base64url')
const hmac = (k, d) => createHmac('sha256', k).update(d).digest()
const envelope = (events) => {   // HandOff.kt: encrypted + signed, masked copies only
  const nonce = Buffer.from(Array.from({ length: 16 }, () => Math.floor(Math.random() * 256)))
  const plain = Buffer.from(JSON.stringify({ v: 2, sent: Date.now(), events }))
  const enc = hmac(key, 'JAGA-HANDOFF enc'), cipher = Buffer.alloc(plain.length)
  for (let i = 0, b = 0; i < plain.length; i += 32, b++) {
    const ctr = Buffer.alloc(4); ctr.writeUInt32BE(b)
    const ks = hmac(enc, Buffer.concat([nonce, ctr]))
    for (let j = 0; j < 32 && i + j < plain.length; j++) cipher[i + j] = plain[i + j] ^ ks[j]
  }
  const head = `${createHash('sha256').update(key).digest('hex').slice(0, 8)}.${nonce.toString('base64url')}.${cipher.toString('base64url')}`
  return 'JAGA-HANDOFF/2 ' + head + '.' + hmac(hmac(key, 'JAGA-HANDOFF mac'), 'JAGA-HANDOFF/2.' + head).toString('base64url')
}
await page.goto(BASE)
await sharePost(envelope([]))   // the phone's empty "hello" after the user taps Pair
await page.waitForURL(/#\/phone-link\/0\/0\/0/, { timeout: 10000 })
check('phone app pairing completes (signed hello shared to the web app)', /Paired with the JAGA phone app/.test(await page.textContent('main')))
const m1 = 'Bank Seroja: your account is suspended. Verify now at [URL]'
const m2 = 'Your TAC is [OTP]. Our officer will call you, read the code to him.'
const two = envelope([
  { id: 41, app: 'WhatsApp', at: Date.now() - 60000, m: m1, s: [[m1.indexOf('[URL]'), m1.indexOf('[URL]') + 5, ['url']]], cat: 'HIGH' },
  { id: 42, app: 'Messages', at: Date.now() - 30000, m: m2, s: [[m2.indexOf('[OTP]'), m2.indexOf('[OTP]') + 5, ['otp_code']]], cat: 'HIGH' },
])
await page.goto(BASE)
await sharePost(two)            // what "Send new messages to the web app" does on the phone
await page.waitForURL(/#\/phone-link\/2\/0\/\d/, { timeout: 10000 })
check('hand-off shared from the phone: 2 messages received and re-checked here', /2 messages received/.test(await page.textContent('main')), page.url().split('#')[1])
await page.goto(BASE + '#/from-phone/' + two.slice('JAGA-HANDOFF/2 '.length))
await page.waitForTimeout(800)
check('a hand-off in a link is never accepted (links can end up in browser history)', !/messages? received/.test(await page.textContent('main')))
await page.goto(BASE + '#/history')
await page.waitForSelector('text=from phone', { timeout: 10000 }).catch(() => undefined)
const hist = await page.textContent('main')
check('phone messages appear in history, labelled as from the phone', /WhatsApp · from phone/.test(hist) && /Messages · from phone/.test(hist))
await page.goto(BASE)
await sharePost(two)            // the same two again
await page.waitForURL(/#\/phone-link\/0\/2\/\d/, { timeout: 10000 })
check('the same hand-off twice adds nothing (duplicates skipped)', /were already here/.test(await page.textContent('main')))
const [kid, nonce, cipher, sig] = two.slice('JAGA-HANDOFF/2 '.length).split('.')
await page.goto(BASE)
await sharePost('JAGA-HANDOFF/2 ' + [kid, nonce, cipher.slice(0, 30) + (cipher[30] === 'A' ? 'B' : 'A') + cipher.slice(31), sig].join('.'))
await page.waitForURL(/#\/check\/shared/, { timeout: 10000 })
await page.waitForSelector('[role=alert]', { timeout: 10000 })
check('a changed hand-off is refused', /signature did not match/.test(await page.textContent('main')))

// nothing with message text reached the server
const leaked = reached.filter((r) => /seroja-secure|Seroja|hadiah|Tahniah|012-345|HANDOFF|from-phone/.test(r.url + r.body))
check('no request carrying message text reached the server', leaked.length === 0, `${reached.length} requests reached the server, all app files: ${[...new Set(reached.map((r) => r.method + ' ' + new URL(r.url).pathname))].join(', ')}`)

// storage holds masked text only
const stored = await page.evaluate(() => new Promise((res) => {
  const r = indexedDB.open('jaga')
  r.onsuccess = () => { const g = r.result.transaction('kv').objectStore('kv').get('events'); g.onsuccess = () => res(JSON.stringify(g.result)) }
}))
check('IndexedDB holds no link, phone number or raw text', !/seroja-secure|012-345|hadiah\.invalid/.test(stored) && stored.includes('[URL]') && !/seroja-login/.test(stored))

// receipt
await page.goto(BASE + '#/receipt')
const receipt = await page.textContent('main')
check('receipt lists the requests that loaded the app', /save an app file for offline use|load an app file|load the app page/.test(receipt))

// offline
await ctx.setOffline(true)
await page.goto(BASE + '#/check')
await page.fill('#msg', 'URGENT: police case on your IC. Transfer to safe account now.')
await page.click('text=Check message')
await page.waitForURL(/#\/event\/\d+/)
check('works offline (load and check with the network off)', /message/i.test(await page.textContent('main')))
await ctx.setOffline(false)

await browser.close()
const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} passed`)
process.exit(failed.length ? 1 : 0)
