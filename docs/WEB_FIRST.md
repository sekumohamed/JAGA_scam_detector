# Web-first JAGA: architecture, Android companion role and hand-off

Decided by the owner on 23 Dec 2026 (TBD-16): the hackathon is web-based, so **the web app is the
product** and the Android APK is kept only for what a browser cannot do: reading new message
notifications automatically.

## 1. What runs where

```
WEB APP (primary; any phone or computer browser; installable, works offline)
  paste a message  ─┐
  Share → JAGA     ─┼─> TypeScript analyser (same rule spec, parity-tested)
  (Android menu)   ─┘     features -> mask -> normalise -> rules
                           -> masked result in IndexedDB -> React interface
                           -> Privacy Receipt lists every request the app made
  The page's content policy is connect-src 'none': it cannot send anything anywhere.

ANDROID COMPANION (optional; automatic capture only)
  notification listener -> gate -> Kotlin analyser (same spec) -> on-phone alert
  -> the same React interface, bundled in the APK, in a WebView with no open port
```

Three runtimes now read `rules/spec/jaga-rules.json`: Python (reference, writes the golden
expectations), Kotlin (APK) and TypeScript (web). All three must reproduce
`rules/golden/expected.jsonl` and `rules/drill/expected.json` exactly (REQ-ARC-03).

| File | Role |
|---|---|
| `web/src/analysis/*.ts` | TypeScript port of features, masking, normalising and rules |
| `web/tests/parity.test.ts` | `npm test`: golden cases and drill lines match Python (and so Kotlin) |
| `web/src/web/browserBridge.ts` | The browser side of the bridge: IndexedDB store, check, receipt |
| `web/src/bridge.ts` | Picks the phone's bridge inside the APK, the browser bridge elsewhere |
| `web/sw/sw.js` | Service worker: offline cache, Share to JAGA, request log |
| `web/public/manifest.webmanifest` | Install, icons, Web Share Target |
| `web/tests/e2e.mjs` | Real-browser check: offline, share, no leak, masked storage, receipt |

## 2. What the web app can and cannot do

| | Web app | Android companion |
|---|---|---|
| Check a pasted message | Yes | Yes (drill coach; no history) |
| Share → JAGA from WhatsApp or Messages | Yes, on Android once installed (Web Share Target); not on iPhone | Not needed |
| Read new messages automatically | **No.** No browser lets a page read notifications or SMS | Yes (Notification Access) |
| Warn without the user doing anything | No | Yes, on-phone alert |
| Works offline | Yes, after one visit | Yes |
| Install | From the browser menu; no store, no sideloading | USB or sideload; Restricted Settings on Android 13+ |

The honest pitch: **the web app checks what you give it; the companion watches for you.**

## 3. Privacy in the browser

- Analysis runs in the page. The raw text exists only in memory while it is analysed.
- Shared text: Android POSTs it to `./share`; the service worker answers the request itself
  (it never reaches the host), keeps the text in memory only, hands it to the page once, and
  forgets it after 30 seconds.
- Storage (IndexedDB) holds the fully masked text the rules read, the display copy (codes, card and
  account numbers hidden; links and phone numbers kept, owner 26 Dec 2026), an unknown sender's number
  for phone messages, category, rule ids, spans, length and time: the same as the APK's store.
- `connect-src 'none'`: the page cannot open fetch, XHR, WebSocket or beacon connections.
- **Network requests do happen**, to load JAGA's own files from wherever it is hosted. The receipt
  lists each one (time, host, path, bytes, page or service worker). It also names what a page
  cannot see: the browser's own update checks of `sw.js`, the manifest and icons fetched on install,
  and the browser's safe-browsing service. The host sees the visitor's IP address and the time
  when files are fetched; it never sees message text.
- Hosting is **not done**: nothing is published without the owner's explicit OK. For testing,
  `npx vite preview --host 127.0.0.1` serves it on this PC only.

## 4. The Android companion's reduced role

Keep: notification listener, allowlist, activation and watermark gate, capture states, Kotlin
analyser, on-phone alert, masked store, the bundled interface (the same React build), Pause,
Delete all data.
Stop developing: anything that is not capture or alerting. New interface work happens once, in
`web/`, and reaches the APK automatically because the APK bundles the same build.

## 5. Handing results from the APK to the web app

The APK and the browser keep separate storage; Android lets neither read the other's. The
options, safest first:

| Option | How | Network hop | Open port | Raw text leaves the APK | Trade-offs |
|---|---|---|---|---|---|
| **A. No hand-off (recommended now)** | The APK shows its own alert and opens its own copy of the interface | No | No | No | Two separate histories. Simplest and safest; already built and tested. |
| **B. Signed fragment link (recommended if a joint history is wanted)** | Alert tap opens `https://<host>/#/import?r=<masked result>&sig=<HMAC>`. On Android, Chrome usually opens links in an installed web app's scope in that app. The page checks the HMAC with a key shared once at pairing, then stores the result marked "from the Android companion". | No: the part after `#` is never sent to the host | No | No, masked result only | Needs a hosting origin and a one-time pairing step. Unsigned or wrong links are refused, so a scammer cannot plant a fake "safe" result. The masked result enters browser history as a URL. |
| C. Android share intent | The APK shares the raw text to the web app's share target | No | No | **Yes**, raw text through Android's share sheet | The user must pick JAGA each time; the browser re-analyses. Raw text passes between apps. Not recommended. |
| D. Local web server on the phone | The APK serves results on `localhost` | No | **Yes** | Masked | Any app on the phone could read it (this is why D6 chose a WebView). **Rejected.** |
| E. Cloud relay | Both talk to a server | **Yes** | No | Masked | Breaks local-only by default. Phase 6 only, with per-use consent. **Rejected for now.** |

**Decision (24 Dec 2026, owner): B is built** (TBD-22), so what the APK catches reaches the web app.
How it works, and how it differs from the B row above:

- **Pairing, once.** In the web app's Settings, *Pair with the phone app* makes a random 32-byte key,
  keeps it in IndexedDB, and shows six digits. *Open the JAGA phone app* passes the key to the APK
  through an Android `intent://pair` link (a local app-to-app hand-over, not a web address; nothing
  is sent to a server). The APK's pairing screen (`handoff/PairActivity.kt`) shows the same six
  digits and stores the key only if the user taps **Pair**. It then sends an empty signed "hello",
  which completes the pairing in the web app. The key is made by the web app, so a link from anyone
  else cannot plant a key there; the phone app sends only to the web address built into it
  (`HandOff.WEB_APP_URL`), so a pairing link cannot redirect hand-offs to another site.
- **What crosses.** `JAGA-HANDOFF/2 <keyId>.<nonce>.<cipher>.<sig>`: the masked text and masked
  feature spans the APK already stores for each checked message, the app name (WhatsApp, Messages),
  the time and the APK's category. **Encrypted** (HMAC-SHA256 keystream from the pairing key, fresh
  random nonce) and **signed** (HMAC-SHA256), so even if a hand-off ever reached a server it could
  not be read there (`web/src/web/handoff.ts`, `android/.../handoff/HandOff.kt`). Since 26 Dec 2026
  (owner's choice, "show text, hide codes") each message also carries `d`, the copy shown to the user
  (one-time codes, card and account numbers hidden; links and phone numbers kept), and `f`, the sender's
  number when the sender is a bare number rather than a saved contact. No raw text, contact name, chat
  title or group name. Up to 50 messages per hand-off.
- **Other people's names (TBD-10, 24 Dec 2026).** `capture/NameMask.kt` runs in memory before a
  message is hashed, masked or stored: in group chats the leading "Name: " and the sending member's
  name inside the text become "(name)" or are removed; in one-to-one chats a leading "Name: " is
  removed when it is the sender's name (a business name inside the text is kept, it is a scam
  signal). Messages stored before this fix are never handed off.
- **How it crosses: the installed web app only.** The APK shares the hand-off straight to the
  installed web app (a Chrome WebAPK for `HandOff.WEB_APP_URL`, explicit package, no share sheet).
  The service worker keeps it in memory and the page takes it: it never appears in an address bar,
  browser history or sync. **There is no link fallback**: if the web app is not installed, nothing is
  sent and the APK asks the user to install it, and pairing also needs it installed. The web app
  refuses hand-offs that arrive any other way.
- **Automatic sending and one icon (owner, 24 Dec 2026: "one click at the beginning", then "one
  web app icon").** The web app is the only JAGA icon on the phone. The phone app has no launcher
  entry: the web app's Settings opens its setup (`jaga://setup`, a tap). Pairing turns on "Send to the
  web app automatically". Waiting messages then go across with no Send step when the user taps a JAGA
  alert (it opens the web app) or "Get messages from phone" on the web app's Home or History
  (`jaga://sync`; Chrome needs a tap to open another app). Both go through `handoff/SyncActivity.kt`
  (up to 50 per hand-off, never twice). Android does not let an app bring another app to the front in
  the background, so messages arrive at the next tap, not instantly. Same content and privacy as
  before; messages from before the name fix stay on the phone.
- **What the web app does.** Checks the signature (wrong key, changed bytes, spans outside the
  text: refused), skips messages it already has, **runs its own analysis on the masked copy**, and
  adds the result to history labelled "WhatsApp · from phone" (or Messages). It never edits or
  deletes anything. If its category differs from the phone's, it says so and shows its own.
- **When.** Only when the user taps *Send to web app* on an alert, or *Send new messages to the web
  app* in the APK's Settings. Android does not let an app open another app from the background, so
  hand-offs cannot be fully automatic.
- **Receipts.** The APK's Privacy Receipt lists every hand-off under Exports (time, how many, how
  sent). The web app's receipt lists its own requests as before; a hand-off makes none.
- **Tests.** `HandOffTest.kt` signs the masked copies of 50 golden cases with a fixed test key and
  writes `rules/golden/handoff_vector.json`; `web/tests/handoff.test.ts` checks the web app accepts
  it, refuses any change, and re-checks every message to the phone's category. `web/tests/e2e.mjs`
  pairs, receives by share, refuses a hand-off in a link, skips duplicates and refuses a changed
  hand-off in a real browser.
- **Today's M31 test (24 Dec 2026), honestly.** Pairing worked. The pairing "hello" (no message, no
  name: version, key id, time, empty list, signature) went by the old link fallback, so Chrome's
  history on the M31 may hold that one link; it carries no personal data. The first message sent
  started with a group member's first name ("Name: ..."); it was shared to the web app but did not
  arrive (Android blocked the launch from the background), so no name was stored in the web app and
  nothing reached GitHub. The phone still holds that masked copy, as before.

## 6. Requirement IDs

Existing IDs keep their numbers. New: REQ-ARC-06 and REQ-WEB-01 to REQ-WEB-08, listed in
IMPLEMENTATION_PLAN.md §0.
