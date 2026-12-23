# JAGA interface: web app and on-phone screens

React + TypeScript, built with Vite into `dist/web`. Gradle bundles that folder into the APK as
`assets/web`, and `MainActivity` shows it in a WebView by intercepting
`https://appassets.androidplatform.net/web/…`: no network port is opened and every other address
is refused (D6, REQ-PRV-11). The page talks to the phone only through `window.JagaNative`
(`android/.../ui/WebBridge.kt`).

- Build: `tools/build-companion.ps1` runs `npm run build` here, then Gradle.
- Web app (web-first): with no `window.JagaNative`, the same screens run on `src/web/browserBridge.ts`,
  which checks messages in the browser with the TypeScript analyser (`src/analysis`) and keeps only
  masked results in IndexedDB. `npm run dev` to develop, `npm run build` for the installable,
  offline web app (service worker, manifest, Share to JAGA). See `docs/WEB_FIRST.md`.
- Tests: `npm test` (parity with Python and Kotlin), `npm run e2e` (real browser, after `npm run preview`).

Content comes from shared files that the Python and Kotlin checks also read:

- `rules/drill/scenarios.json`: the two drill scenarios (fake police, family emergency from a new
  number), English and Malay, fictional names, `.invalid` links.
- `rules/drill/expected.json`: what the analyser returns for every drill line in every language.
  Rewrite with `python -I -X utf8 analysis/drill_check.py --write`; `DrillParityTest` checks Kotlin.
- `rules/templates/before_you_transfer.json`: the checklist, English and Malay (draft).

The drill coach shows only what the phone's analyser returns for each line. Tactics the script
uses that the rules miss are shown as "Missed", or as a "Language Gap" when the other language
catches them.
