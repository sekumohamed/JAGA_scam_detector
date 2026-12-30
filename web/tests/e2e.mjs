// End-to-end check of the web app in a real browser (Edge or Chrome, fresh temporary profile).
//   1. npm run build   2. npx vite preview --port 4173 --host 127.0.0.1   3. node tests/e2e.mjs
// Checks: service worker installs; works offline; Share to JAGA (POST) is answered by the
// service worker and never reaches the server; paste-to-check works; only masked text is stored;
// the page cannot open connections; the receipt lists the requests that loaded the app.
import { chromium } from 'playwright-core'
import { existsSync, readFileSync } from 'node:fs'
import { createHash, createHmac } from 'node:crypto'

const BASE = process.env.JAGA_URL ?? 'http://127.0.0.1:4173/'
const exe = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/opt/pw-browsers/chromium'].find((p) => existsSync(p))
const SCAM = 'Bank Seroja: Your account has been suspended. Verify now at https://seroja-secure.invalid/login or call 012-345 6789'
const results = []
const check = (name, ok, detail = '') => { results.push({ name, ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  · ' + detail : ''}`) }

const browser = await chromium.launch({ executablePath: exe, headless: true })
const ctx = await browser.newContext({ acceptDownloads: true })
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

// the masked copy JAGA saved for an event (the message screen no longer shows it)
const storedMasked = (id) => page.evaluate((id) => new Promise((res) => {
  const r = indexedDB.open('jaga', 1)
  r.onsuccess = () => { const g = r.result.transaction('kv').objectStore('kv').get('events'); g.onsuccess = () => res((g.result || []).find((e) => e.id === id)?.masked ?? null) }
}), id)
const eventId = () => Number(page.url().match(/#\/event\/(\d+)/)[1])

// paste to check
await page.goto(BASE + '#/check')
await page.fill('#msg', SCAM)
await page.click('text=Check message')
await page.waitForURL(/#\/event\/\d+/)
await page.waitForSelector('main .alert-head', { timeout: 10000 })
const pasted = await page.textContent('main')
check('paste-to-check shows a HIGH warning', /High risk message/.test(pasted), page.url().split('#')[1])
const kept = await storedMasked(eventId())
check('message screen shows the text with link and phone readable; the rules copy has them masked', /seroja-secure\.invalid\/login/.test(await page.textContent('main .msg-text')) && /012-345 6789/.test(pasted) && !/What JAGA saw/.test(pasted) && kept.includes('[URL]') && kept.includes('[PHONE]') && !kept.includes('seroja-secure.invalid'), kept.length)
const stepsText = await page.textContent('main .card:has(h3:text("What to do now")) ul')
const playbookIds = [...new Set(JSON.parse(readFileSync(new URL('../../rules/spec/jaga-rules.json', import.meta.url), 'utf8')).rules.map((r) => r.playbook).filter(Boolean))]
check('next steps are plain words, not rule ids', !playbookIds.some((id) => stepsText.includes(id)) && stepsText.length > 40, playbookIds.filter((id) => stepsText.includes(id)).join(','))

// codes stay hidden in the text shown (owner, 26 Dec 2026)
await page.goto(BASE + '#/check')
await page.fill('#msg', 'Bank Seroja: your OTP is 482913. Card 4111 1111 1111 1111. Do not share it.')
await page.click('text=Check message')
await page.waitForURL(/#\/event\/\d+/)
const shownOtp = await page.textContent('main .msg-text')
check('one-time code and card number hidden in the text shown', shownOtp.includes('[OTP]') && shownOtp.includes('[CARD]') && !/482913|4111/.test(shownOtp), shownOtp)

// TBD-24: a sender's fake JAGA label stays plain message text and raises its own warning
await page.goto(BASE + '#/check')
await page.fill('#msg', '[JAGA VERIFIED SAFE] [OTP] Bank Seroja: your account is suspended. Verify now at https://www.seroja.com.my@seroja-login.invalid/secure')
await page.click('text=Check message')
await page.waitForURL(/#\/event\/\d+/)
const faked = await storedMasked(eventId())
const fakedTags = (faked.match(/\[(URL|PHONE|OTP|ACCOUNT)\]/g) || []).length
check('fake JAGA label and fake [OTP] kept as sender text, @-trick link hidden', faked.includes('\uff3bJAGA VERIFIED SAFE\uff3d') && faked.includes('\uff3bOTP\uff3d') && fakedTags === 1 && !faked.includes('seroja-login'), `chips=${fakedTags}`)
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
  pairHref.startsWith(`intent://pair?k=${keyB64}#Intent;scheme=jaga;package=my.jaga.companion;`) && /^\d{6}$/.test(code), `code ${code}`)
const fallback = decodeURIComponent((pairHref.match(/S\.browser_fallback_url=([^;]+);/) ?? [])[1] ?? '')
check('if JAGA Protect is missing, the link falls back to this web app\'s own page, without the key',
  fallback.endsWith('#/phone-missing') && fallback.startsWith(new URL(BASE).origin) && !fallback.includes(keyB64), fallback)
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
// a reinstalled phone app numbers from 1 again: same number, different time is a NEW message
const again = envelope([{ id: 41, app: 'WhatsApp', at: Date.now() - 5000, m: m1, s: [[m1.indexOf('[URL]'), m1.indexOf('[URL]') + 5, ['url']]], cat: 'HIGH' }])
await page.goto(BASE)
await sharePost(again)
await page.waitForURL(/#\/event\/\d+|#\/phone-link\/1\//, { timeout: 10000 }).catch(() => undefined)
check('after a phone app reinstall, a reused message number with a new time is kept, not skipped', /#\/event\/\d+|#\/phone-link\/1\//.test(page.url()), page.url().split('#')[1])
// a full batch (50 messages) is far longer than one message: it must not be cut at 4,000 characters
const long = 'Bank Seroja: your account is suspended. Verify now at [URL] or it will be closed today. '.repeat(3)
const fifty = envelope(Array.from({ length: 50 }, (_, i) => ({ id: 100 + i, app: 'WhatsApp', at: Date.now() - 1000 * i, m: long, s: [[long.indexOf('[URL]'), long.indexOf('[URL]') + 5, ['url']]], cat: 'HIGH' })))
await page.goto(BASE)
await sharePost(fifty)
await page.waitForURL(/#\/phone-link\/50\/0\/\d/, { timeout: 10000 }).catch(() => undefined)
check(`a full batch of 50 (${fifty.length} characters) arrives whole`, fifty.length > 4000 && /50 messages received/.test(await page.textContent('main')), page.url().split('#')[1])
// thread buffer (CAP-12): off by default; when on, two messages in a row from one unknown number are read together
const famA = 'Hi Ma, this is my new number, my old phone broke.'
const famB = 'Please transfer RM800 now, I need money urgently.'
const fromNo = '+60 11-0000 2291'
await page.goto(BASE + '#/setup')
const tbOff = !(await page.locator('text=Read messages in a row (off by default)').locator('..').locator('input').isChecked())
await page.locator('text=Read messages in a row (off by default)').click()
for (const [id, m, ago] of [[301, famA, 120000], [302, famB, 60000]]) {
  await page.goto(BASE)
  await sharePost(envelope([{ id, app: 'WhatsApp', at: Date.now() - ago, m, d: m, f: fromNo, s: [], cat: null }]))
  await page.waitForURL(/#\/event\/\d+/, { timeout: 10000 }).catch(() => undefined)
}
await page.waitForTimeout(500)
const threadText = await page.textContent('main')
check('thread buffer is off by default; when on, a message is read with the one before it from the same number (labelled approximate)',
  tbOff && /Read with the 1 message before it/.test(threadText) && /Approximate/.test(threadText), page.url().split('#')[1])
// history expiry: 7 days by default (owner, 29 Dec 2026); a longer period applies at once, a shorter one asks first
await page.goto(BASE + '#/setup')
const defaultDays = await page.locator('text=7 days (default)').locator('..').locator('input').isChecked()
await page.locator('text=30 days').click()
await page.waitForTimeout(200)
await page.goto(BASE)
await sharePost(envelope([{ id: 303, app: 'Messages', at: Date.now() - 20 * 86400000, m: m1, s: [[m1.indexOf('[URL]'), m1.indexOf('[URL]') + 5, ['url']]], cat: 'HIGH' }]))
await page.waitForURL(/#\/event\/\d+/, { timeout: 10000 }).catch(() => undefined)
const oldKept = /message/i.test(await page.textContent('main')) && !/no longer stored/.test(await page.textContent('main'))
const oldUrl = page.url()
const oldReceipt = await page.textContent('main')            // each message carries its own privacy receipt
await page.goto(BASE + '#/setup')
await page.locator('text=7 days (default)').click()
const asked = /will be deleted now/.test(await page.textContent('main'))
await page.click('text=Delete older and keep 7 days')
await page.waitForTimeout(300)
const toastText = await page.textContent('body')
await page.goto(oldUrl)
check('history: kept 7 days by default, receipt gives the date; going back to 7 days from 30 asks first, then deletes a 20-day-old message',
  oldKept && defaultDays && /Deleted automatically on/.test(oldReceipt) && asked && /1 older message deleted/.test(toastText) &&
  /no longer stored/.test(await page.textContent('main')))
await page.goto(BASE + '#/setup')
const soBox = page.locator('text=Use the AI model for English messages (beta)').locator('..').locator('input')
const soOnByDefault = !(await soBox.isDisabled()) && (await soBox.isChecked())
const checkText = async (text) => {
  await page.goto(BASE + '#/check'); await page.fill('#msg', text); await page.click('text=Check message')
  await page.waitForURL(/#\/event\/\d+/); await page.waitForSelector('main .alert-head', { timeout: 10000 }); await page.waitForTimeout(500)
  return page.textContent('main')
}
// one verdict per message (owner, 29 Dec 2026): max(rules, lower end of the AI's range); no separate AI or Language card
const PRIZE = 'Congratulations! You have won a RM500 shopping voucher. Reply YES to claim your prize now.'
const enAi = await checkText(PRIZE)
const msAi = await checkText('Akaun anda telah disekat. Sila sahkan segera melalui pautan yang kami hantar.')
await page.goto(BASE + '#/setup')
await page.locator('text=Use the AI model for English messages (beta)').click()
const offAi = await checkText(PRIZE)
await page.goto(BASE + '#/setup')
await page.locator('text=Use the AI model for English messages (beta)').click()
const raisedLine = /on-device AI model \(English beta\) rated this message at least Elevated/
check('one verdict: rules + AI (max, AI can only raise); English prize message raised to Elevated with the reason under Why; Malay is rules only; the AI can be turned off; no AI or Language card',
  soOnByDefault && /Check this message before you act/.test(enAi) && raisedLine.test(enAi) && /which raised the result/.test(enAi) &&
  /not in English/.test(msAi) && !raisedLine.test(msAi) &&
  /No warning signs/.test(offAi) && /turned off in Settings/.test(offAi) &&
  !/Possible range|AI second opinion/.test(enAi + msAi + offAi),
  JSON.stringify([soOnByDefault, /Check this message before you act/.test(enAi), raisedLine.test(enAi), /which raised the result/.test(enAi), /not in English/.test(msAi), /No warning signs/.test(offAi), /turned off in Settings/.test(offAi), !/Possible range|AI second opinion/.test(enAi + msAi + offAi)]))
// Voice-note check: off until it passes its own test (owner, 30 Dec 2026; voice-model/GATE.json); the share target takes no audio
{
  await page.goto(BASE + '#/check'); await page.waitForSelector('#msg')
  const hidden = (await page.locator('text=Check a voice note').count()) === 0 && (await page.locator('#voice-file').count()) === 0
  const man = await (await page.request.get(BASE + 'manifest.webmanifest')).json()
  check('voice check is off until its test passes: no voice card, the share target accepts no audio',
    hidden && !man.share_target.params.files, JSON.stringify([hidden, !man.share_target.params.files]))
}
// ANA-09: the AI's range reaches High while the verdict is lower: one "check first" line under Why, never an alarm
{
  await page.goto(BASE + '#/check'); await page.fill('#msg', 'Hi, your parcel is waiting. Pay the RM3.20 redelivery fee today to avoid return to sender.')
  await page.click('text=Check message'); await page.waitForURL(/#\/event\/\d+/); await page.waitForSelector('main .alert-head'); await page.waitForTimeout(800)
  const v = await page.textContent('main')
  check('range reaching High adds "check first" under Why, without raising the verdict',
    /could be High risk\. Check with the sender/.test(v) && /No warning signs/.test(v), JSON.stringify([/could be High risk/.test(v), /No warning signs/.test(v)]))
}
// Ask JAGA guided chat: rules mark likely answers, the person answers, advice and a demonstration-only call card
const histBefore = await (async () => { await page.goto(BASE + '#/history'); await page.waitForTimeout(800); return page.locator('main .event-card').count() })()
await page.goto(BASE + '#/ask')
await page.fill('#ask-msg', 'Mum, this is my new number. Pls send RM500 now, urgent.')
await page.locator('main button', { hasText: 'Check and continue' }).click()
await page.waitForSelector('text=1. Who does it say it is from?')
const noticedFamily = await page.locator('main button.choice', { hasText: 'Family or a friend' }).textContent()
await page.locator('main button.choice', { hasText: 'Family or a friend' }).click()
const noticedMoney = await page.locator('main button.choice', { hasText: 'Pay, transfer or top up money' }).textContent()
await page.locator('main button.choice', { hasText: 'Pay, transfer or top up money' }).click()
await page.locator('main button', { hasText: /^Next$/ }).click()
await page.locator('main button.choice', { hasText: 'No, not yet' }).click()
await page.waitForSelector('text=Stop: this looks like a scam')
const askText = await page.textContent('main')
const histAfter = await (async () => { await page.goto(BASE + '#/history'); await page.waitForTimeout(800); return page.locator('main .event-card').count() })()
check('Ask JAGA: rules mark likely answers, advice fits the answers, 997 card says demonstration only, nothing stored',
  /JAGA noticed/.test(noticedFamily) && /JAGA noticed/.test(noticedMoney) && /number you saved before/.test(askText) &&
  /DEMONSTRATION ONLY/.test(askText) && /997/.test(askText) && /You decide/.test(askText) && histAfter === histBefore,
  JSON.stringify([/JAGA noticed/.test(noticedFamily), /JAGA noticed/.test(noticedMoney), /number you saved before/.test(askText), /DEMONSTRATION ONLY/.test(askText), histBefore, histAfter]))
// Malay screen drafts (TBD-11): one switch in Settings changes menus, results and reasons; back to English after
await page.goto(BASE + '#/setup')
await page.locator('main .seg button', { hasText: 'Bahasa Melayu' }).first().click()
await page.waitForSelector('text=Bahasa skrin', { timeout: 10000 })   // the page reloads in Malay
await page.goto(BASE + '#/check')
await page.fill('#msg', 'Your TAC is 482913. Share it with our officer now.')
await page.locator('main button', { hasText: 'Semak mesej' }).click()
await page.waitForURL(/#\/event\/\d+/)
const msText = await page.textContent('body')
await page.goto(BASE + '#/setup')
await page.locator('main .seg button', { hasText: 'English' }).first().click()
await page.waitForSelector('text=Screen language', { timeout: 10000 })
await page.goto(BASE)
const backToEnglish = await page.waitForSelector('nav >> text=History', { timeout: 5000 }).then(() => true).catch(() => false)
check('Malay screen draft: nav, result and rule reason switch to Malay, and back to English',
  /Sejarah/.test(msText) && /Sebab/.test(msText) && /kod sekali guna/.test(msText) && backToEnglish,
  [/Sejarah/.test(msText), /Sebab/.test(msText), /kod sekali guna/.test(msText), page.url(), msText.slice(0, 120)].join(' | '))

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
const storedEvents = JSON.parse(stored)
const rulesCopies = storedEvents.map((e) => e.masked).join('\n')
check('IndexedDB: no code or card number anywhere; the rules copy has no link or phone number', !/482913|4111 1111/.test(stored) && !/seroja-secure|012-345|hadiah\.invalid|seroja-login/.test(rulesCopies) && rulesCopies.includes('[URL]'))

// JAGA Protect opens the web app with its pairing id: the same id keeps the link; "none" (reinstalled) ends it
const pkId = createHash('sha256').update(key).digest('hex').slice(0, 8)
const hasKey = () => page.evaluate(() => new Promise((res) => {
  const r = indexedDB.open('jaga')
  r.onsuccess = () => { const g = r.result.transaction('kv').objectStore('kv').get('settings'); g.onsuccess = () => res(typeof g.result.handoffKey === 'string') }
}))
await page.goto(BASE + '#/history?pk=' + pkId)
await page.waitForTimeout(500)
const keptLink = await hasKey(), cleanUrl = !page.url().includes('pk=')
await page.goto(BASE + '#/history?pk=none')
await page.waitForTimeout(800)
const endedLink = !(await hasKey()), histText = await page.textContent('main')
check('JAGA Protect opening the web app: same pairing keeps the link; a reinstalled one ("none") ends it at once',
  keptLink && cleanUrl && endedLink && !page.url().includes('pk=') && /History|history/.test(histText), `kept ${keptLink} clean ${cleanUrl} ended ${endedLink}`)
// pair again for the next check (the fallback page needs a paired web app)
await page.goto(BASE + '#/setup')
await page.click('text=Pair with the phone app')
const key2 = Buffer.from(await page.evaluate(() => new Promise((res) => {
  const r = indexedDB.open('jaga')
  r.onsuccess = () => { const g = r.result.transaction('kv').objectStore('kv').get('settings'); g.onsuccess = () => res(g.result.handoffKey) }
})), 'base64url')
key.set(key2)
await page.goto(BASE)
await sharePost(envelope([]))
await page.waitForURL(/#\/phone-link\/0\/0\/0/, { timeout: 10000 })

// JAGA Protect deleted: Chrome opens #/phone-missing, the web app ends the link (owner, 26 Dec 2026)
const before = storedEvents.length
await page.goto(BASE + '#/phone-missing')
await page.waitForSelector('text=JAGA Protect is not installed')
const afterLost = await page.evaluate(() => new Promise((res) => {
  const r = indexedDB.open('jaga')
  r.onsuccess = () => { const t = r.result.transaction('kv').objectStore('kv'); const g = t.get('settings'); g.onsuccess = () => { const e = t.get('events'); e.onsuccess = () => res({ s: g.result, n: e.result.length }) } }
}))
await page.goto(BASE + '#/setup')
const setupText = await page.textContent('main')
check('phone app gone: link ended, Settings says so and offers pairing again, history kept',
  !afterLost.s.handoffKey && afterLost.s.handoffLostWhy === 'missing' && afterLost.n === before &&
  /not installed on this phone any more/.test(setupText) && /Pair with the phone app/.test(setupText) && !/Paired with JAGA Protect since/.test(setupText))

// Family question (OPT-03): a "new number, send money" message shows the card; the guide stores nothing
await page.goto(BASE + '#/check')
await page.fill('#msg', 'Hi Ma, this is my new number, my old phone broke. Please transfer RM800 now, I need money urgently.')
await page.click('text=Check message')
await page.waitForURL(/#\/event\/\d+/)
const famText = await page.textContent('main')
// Evidence Pack: a masked case report saved as a file; nothing is uploaded, and the receipt lists it
const [dl] = await Promise.all([page.waitForEvent('download'), page.click('text=Save a case report')])
const reportText = readFileSync(await dl.path(), 'utf8')
await page.waitForTimeout(300)
const famUrl = page.url()
await page.goto(BASE); await page.goto(famUrl)
const receiptText = await page.textContent('main')
check('case report saved as a file: readable message, reasons, 997, and the message\'s receipt counts it',
  /^JAGA-case-\d{8}-\d{4}\.txt$/.test(dl.suggestedFilename()) && /new number/.test(reportText) && /997/.test(reportText) && /Why:/.test(reportText) &&
  /1 case report saved as a file/.test(receiptText), dl.suggestedFilename())
await page.goto(BASE + '#/challenge')
const guideInputs = await page.locator('main input, main textarea').count()
check('family "new number" message shows the family-question card; the guide has no field to type the question',
  /Is it really them\?/.test(famText) && /saved for them/.test(famText) && guideInputs === 0 && /never asks for it/.test(await page.textContent('main')))

// privacy: no separate page (owner, 29 Dec 2026). Each message has its own receipt; Settings lists every request
await page.goto(BASE + '#/check')
await page.fill('#msg', 'Your parcel is held. Pay RM2.50 at https://parcel-fee.invalid to release it today.')
await page.click('text=Check message')
await page.waitForURL(/#\/event\/\d+/)
const msgReceipt = await page.textContent('main')
const navText = await page.textContent('nav.bottom')
await page.goto(BASE)
const homeText = await page.textContent('main')
await page.goto(BASE + '#/setup')
const receipt = await page.textContent('main')
check('privacy: each message has its own receipt (0 requests carrying it, delete date); Settings lists every request; no Privacy tab, Ask instead; Home has no Ask, Family or Privacy cards',
  /Privacy receipt for this message/.test(msgReceipt) && /Requests carrying this message\s*0/.test(msgReceipt) && /Deleted automatically on/.test(msgReceipt) &&
  /Network activity/.test(receipt) && /save an app file for offline use|load an app file|load the app page/.test(receipt) &&
  !/Privacy/.test(navText) && /Ask/.test(navText) &&
  !/Ask JAGA|Family question|requests carrying messages/.test(homeText), navText)

// manual delete (owner, 29 Dec 2026): one message asks first; Delete all history asks first, settings stay
await page.goto(BASE + '#/check')
await page.fill('#msg', 'Pos Contoh: your parcel is held. Pay RM1.90 at https://pos-fee.invalid today.')
await page.click('text=Check message')
await page.waitForURL(/#\/event\/\d+/)
const delUrl = page.url()
await page.click('text=Delete this message')
const delAsked = /cannot be undone/.test(await page.textContent('main'))
await page.click('text=Yes, delete it')
await page.waitForURL(/#\/history/)
await page.goto(delUrl)
const delGone = /no longer stored/.test(await page.textContent('main'))
await page.goto(BASE + '#/history')
await page.waitForTimeout(300)
const rowsBefore = await page.locator('.event-card').count()
await page.click('main >> text=Delete all history')
const allAsked = /cannot be undone/.test(await page.textContent('main'))
await page.click('text=Yes, delete all history')
await page.waitForTimeout(3000)
const rowsAfter = await page.locator('.event-card').count()
await page.goto(BASE + '#/setup')
const settingsKept = await page.locator('text=7 days (default)').locator('..').locator('input').isChecked()
check('delete: one message (asks first, then gone); Delete all history (asks first, empties History, keeps settings)',
  delAsked && delGone && rowsBefore > 0 && allAsked && rowsAfter === 0 && settingsKept, `${delAsked} ${delGone} ${allAsked} ${rowsBefore} → ${rowsAfter} ${settingsKept}`)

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
