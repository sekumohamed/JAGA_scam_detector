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
- Storage (IndexedDB) holds masked text, category, rule ids, spans, length and time: the same
  as the APK's store.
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

**Recommendation:** ship A for the hackathon (no new code, nothing to attack). Build B only if the
team wants one history, and only once the hosting origin is decided. B's rules: masked result
only, HMAC-SHA256 with a key created by the APK and accepted in the web app once by the user,
import can only add records (never edit or delete), and imported records are labelled.

## 6. Requirement IDs

Existing IDs keep their numbers. New: REQ-ARC-06 and REQ-WEB-01 to REQ-WEB-08, listed in
IMPLEMENTATION_PLAN.md §0.
