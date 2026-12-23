# JAGA: the scam detector

JAGA checks messages for scam signs **on your own device**. Paste a message, or share it to JAGA from
WhatsApp or Messages, and JAGA shows a risk level, the exact words that raised it, a plain reason and
what to do next. Message text is never sent anywhere: the web app's content policy
(`connect-src 'none'`) stops the page from opening any connection at all, and the Privacy Receipt
lists every request the app made.

JAGA is **web-first**. The web app is the product. An optional Android companion adds what a browser
cannot do: it reads new WhatsApp and SMS notifications automatically and alerts on the phone. Both
use the same screens and the same rules.

## What is in this repository

| Folder | What it is |
|---|---|
| `web/` | The web app: React + TypeScript, installable and offline (service worker, manifest, Share to JAGA). `src/analysis/` is the TypeScript analyser that runs in the browser. |
| `android/` | The Android companion (Kotlin): notification listener, on-phone analyser and alerts, and the same web screens in a WebView with no open network port. `android/bench/` is an optional speed benchmark. |
| `rules/` | The shared rules file (`spec/jaga-rules.json`), the golden test cases and expected results, the Scam Drill scripts, and the Before You Transfer checklist. Every analyser reads these files. |
| `analysis/` | The Python reference analyser, its tests, the scripts that regenerate expected results, and the Phase 4 model pipeline (language ID, small classifier, conformal thresholds, encoder export). |
| `data/` | The data schema and how training data is handled. No real messages are included. |
| `docs/` | `WEB_FIRST.md` (architecture, privacy, the APK's role) and `LANGUAGE_SUPPORT.md`. |
| `tools/` | Build scripts for Windows and the icon generator. |

## Run the web app

Needs Node.js 20 or newer.

```
cd web
npm ci
npm run dev          # open the address it prints
```

For the installable, offline build: `npm run build`, then `npm run preview` and open
http://127.0.0.1:4173/. Installing and Share to JAGA need HTTPS or localhost.

## Check that the three analysers agree

```
cd web && npm test                                   # TypeScript vs the golden results (137 checks)
python -I -X utf8 -m unittest discover -s analysis/tests   # Python reference (Python 3.13)
tools/build-companion.ps1                            # Kotlin unit tests + debug APK (Windows, Android Studio)
```

`npm run e2e` runs the browser test (Microsoft Edge, after `npm run preview`): it checks the offline
install, paste and share, that no request carries message text, and that only masked text is stored.

## Build the Android companion (optional)

Windows with Android Studio installed: `powershell -ExecutionPolicy Bypass -File tools\build-companion.ps1`.
It builds the web screens, runs the Kotlin tests and writes `android/app/build/outputs/apk/debug/app-debug.apk`.
The app asks for notification access only for the messaging apps you pick.

## Privacy, in short

- Links, phone numbers, codes, card and account numbers are replaced (`[URL]`, `[PHONE]`, `[OTP]` …)
  before anything is saved; the raw text is never stored.
- Text a sender types in brackets, such as "[JAGA VERIFIED SAFE]", is shown with different brackets
  and gets its own warning, so it cannot pass for JAGA's own notes.
- Delete all data is one button in Settings.

## Prototype status

This is a hackathon prototype. All test and drill messages are made up: names are fictional, links use
the reserved `.invalid` domain and phone numbers are dummies. The rules cover English, Malay,
Manglish and some Tamil and Chinese; `docs/LANGUAGE_SUPPORT.md` says how well each is covered. The
small classifier from Phase 4 is trained on generated data only and is not yet used in the live checks.
