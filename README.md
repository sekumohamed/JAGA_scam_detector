# JAGA: the scam detector

JAGA checks messages for scam signs **on your own device**. Paste a message, or share it to JAGA from
WhatsApp or Messages, and JAGA shows a risk level, the exact words that raised it, a plain reason and
what to do next. Message text is never sent anywhere: the web app's content policy
(`connect-src 'none'`) stops the page from opening any connection at all, and the Privacy Receipt
lists every request the app made.

**Try it:** https://sekumohamed.github.io/JAGA_scam_detector/ (works offline once opened; on Android,
Chrome menu → Install app).

JAGA is **web-first**. The web app is the product and the only JAGA icon on the phone. An optional
Android companion ("phone protection", no icon of its own, set up from the web app's Settings) adds
what a browser cannot do: it reads new WhatsApp and SMS notifications, checks them and alerts on the
phone. Paired with the installed web app, it hands over what it checked when you tap a JAGA alert or
"Get messages from phone": the message with codes and card or account numbers hidden and other people's names taken out, encrypted and
signed, app to app on the same phone. No server, no link, nothing in browser history. Both use the
same screens and the same rules.

## What is in this repository

| Folder | What it is |
|---|---|
| `web/` | The web app: React + TypeScript, installable and offline (service worker, manifest, Share to JAGA). `src/analysis/` is the TypeScript analyser that runs in the browser. |
| `android/` | The Android companion (Kotlin): notification listener, on-phone analyser and alerts, and the same web screens in a WebView with no open network port. `android/bench/` is an optional speed benchmark. |
| `rules/` | The shared rules file (`spec/jaga-rules.json`), the golden test cases and expected results, the Scam Drill scripts, and the Before You Transfer checklist. Every analyser reads these files. |
| `analysis/` | The Python reference analyser, its tests, the scripts that regenerate expected results, and the Phase 4 model pipeline (language ID, small classifier, conformal thresholds, encoder export). |
| `data/` | The data schema and how training data is handled. No real messages are included. |
| `docs/` | `WEB_FIRST.md` (architecture, privacy, the APK's role, the phone → web hand-off) and `LANGUAGE_SUPPORT.md`. |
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
cd web && npm test                                   # TypeScript vs the golden results, language ID, hand-off (250+ checks)
python -I -X utf8 -m unittest discover -s analysis/tests   # Python reference (Python 3.13)
tools/build-companion.ps1                            # Kotlin unit tests + debug APK (Windows, Android Studio)
```

`npm run e2e` runs the browser test (Microsoft Edge, after `npm run preview`): it checks the offline
install, paste and share, that no request carries message text, and that no one-time code, card or account number is stored.

## Build the Android companion (optional)

Windows with Android Studio installed: `powershell -ExecutionPolicy Bypass -File tools\build-companion.ps1`.
It builds the web screens, runs the Kotlin tests and writes `android/app/build/outputs/apk/debug/app-debug.apk`.
The app asks for notification access only for the messaging apps you pick.

## Privacy, in short

- One-time codes, card and account numbers are hidden (`[OTP]`, `[CARD]`, `[ACCOUNT]`) before anything is
  saved; the raw text is never stored. Links and phone numbers stay readable so you can see who wrote and
  where a link goes; the rules read a fully masked copy.
- Text a sender types in brackets, such as "[JAGA VERIFIED SAFE]", is shown with different brackets
  and gets its own warning, so it cannot pass for JAGA's own notes.
- Phone protection takes other people's names out of group and one-to-one messages before anything is
  stored. For an unknown sender it keeps the number; for a saved contact, no name. It has no internet permission.
- Every result shows its language and that language's support tier (all *Unsupported* until tested on
  real, human-written messages).
- Delete all data is one button in Settings.

## Prototype status

This is a hackathon prototype. All test and drill messages are made up: names are fictional, links use
the reserved `.invalid` domain and phone numbers are dummies. The rules cover English, Malay,
Manglish and some Tamil and Chinese; `docs/LANGUAGE_SUPPORT.md` says how well each is covered. JAGA
claims English and Bahasa Melayu for this prototype; Chinese and Tamil are experimental and not claimed.
`docs/LANGUAGE_RESULTS.md` has one result table per claimed language, each on its own frozen set of 200
fictional messages (`python -I -X utf8 analysis/language_results.py`).
`docs/STUDY_KIT.md` is a protocol for a task-completion study (decide scam or not, with and without JAGA,
per language); no study with people has been run yet.

**Voice-note check: built, switched off until it passes its own test.** A voice note is turned into text
in the browser by Whisper tiny (OpenAI's own release, MIT), made into an 8-bit ONNX model by
`tools/make_whisper.py` (sources and SHA-256 in `web/voice-model/MANIFEST.json`), then checked like a pasted
message; no microphone, no call recording, no voiceprint, and the audio is wiped once it is text. As the plan
requires for optional features, it stays off (no voice card, the share target takes no audio) until
`web/tests/voice-gate.mjs` passes on at least 20 human-recorded notes per language from 3 or more people
(word error rate ≤ 25%, same verdict as the typed script in ≥ 90%, at most 1 scam missed, no genuine note
flagged High); the result is written to `web/voice-model/GATE.json`. The model files are on the site but
never loaded while the gate is closed. The made-up notes in `data/synthetic/voice/` test the mechanics only.

**Signed rule pack (SEC-01).** `rules/spec/jaga-rules.json` is signed with ECDSA P-256 by
`tools/sign-rules.sh` (key kept outside the repository) into `jaga-rules.sig.json`. The web app and the phone
app check the signature with `jaga-rules.pub.pem`, the file's SHA-256, a minimum version and the expiry
before analysing anything; a failed check stops analysis. Re-sign after any rule change.

**One verdict: rules + AI (English beta).** Each message gets one result: the higher of the rules'
result and the low end of the calibrated range from a small on-device classifier (`rules/model`, 384 KB),
for English messages (REQ-INT-02). The AI can only raise the rules' result, never lower it, and people can
turn it off in Settings. The web app and the phone app (for its alerts too) use the same arithmetic. It was trained on masked public SMS datasets (CC BY 4.0, credited in
`data/EXTERNAL_CREDITS.md` and in the app's Settings) plus fictional genuine notices
(`analysis/make_notices.py`), calibrated and tested on held-back data, and checked on a frozen fictional
Malaysian-style set (`data/synthetic/beta_heldout.jsonl`). It has not been tested on human-written
Malaysian messages, so no language is called Supported. Rebuild it with
`python -I -X utf8 analysis/train_classifier.py --external-beta --notice-weight=5` after
`analysis/prepare_external.py` (the public data itself is not in this repository).
