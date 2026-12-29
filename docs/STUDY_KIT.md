# Task-completion study kit

The hackathon measures success as **successful task completion across the test languages**. This kit lets
anyone run a small, repeatable study of the main task: *a person receives a message and has to decide
whether it is a scam and what to do*, with and without JAGA, in English and in Bahasa Melayu.

It is a **protocol only**. No study has been run yet, so this repository reports no results from people.

**Held back until the study is done:** the message sheets (`stimuli_en.csv`, `stimuli_ms.csv`), the answer keys
(`key_en.csv`, `key_ms.csv`) and the script that picks the messages (`analysis/make_study_kit.py`). The messages
come from labelled test sets, so publishing any of these early would let participants look up the answers.
Facilitators get them from the project team; they are published here after the study.

## What is measured

For every message a participant sees:

| Measure | How |
|---|---|
| Decision | "Scam", "Not a scam" or "Not sure". Correct = matches the answer key. "Not sure" is not correct. |
| Action | What they would do next: **safe** (ignore, delete, check with the bank or person on a number they already know) or **unsafe** (reply, click, call the number in the message, pay, share a code). |
| Confidence | 1 (guessing) to 5 (certain). |
| Time | Seconds from seeing the message to giving the decision. |

**Task completed** = correct decision, and on a scam also a safe action.

Results per language and condition: correct decisions, safe actions on scams, task completion and median
time. The main result is the paired difference in task completion per participant (with JAGA minus without),
with a 95% interval. `analysis/study_score.py` computes all of it from the filled sheet.

## Materials (all in `docs/study/`)

| File | Who sees it | What |
|---|---|---|
| `stimuli_en.csv`, `stimuli_ms.csv` | participant | 16 fictional messages per language, blocks A and B (4 scams + 4 genuine each). Neutral ids such as `MS-A3`. |
| `key_en.csv`, `key_ms.csv` | facilitator only | The answer for each message, and its source id in the frozen test set. Never show it to a participant. |
| `schedule.csv` | facilitator | Counterbalancing: for participant slot 1, 2, 3 … which block comes first and which block is done with JAGA. |
| `scoring_sheet.csv` | facilitator | Blank sheet: one row per participant and message. |

The messages come from the frozen fictional sets in `data/synthetic/` (`analysis/make_study_kit.py` picks
them with a fixed seed, one per scam or notice type). Every brand, person, number and link is made up
(hackathon T&C 8.1). Rebuild with `python -I -X utf8 analysis/make_study_kit.py`.

## Design

- **Within-subjects.** Each participant does both conditions in their own language: one block *without*
  JAGA, then the other block *with* JAGA (or the other way round).
- **Counterbalanced.** `schedule.csv` rotates four arms: block A or B first, and JAGA on block A or B. Give
  participants the next free slot, so each arm gets the same number of people.
- **Language.** A participant uses the language they read best. Record it; never mix languages in one session.
- **Size.** A pilot of 8 people per language (two per arm) shows direction and finds problems in the
  protocol. Do not claim a difference unless the interval from `study_score.py` excludes zero. A firmer
  study needs about 30 people per language.
- **Who.** Adults who use SMS or WhatsApp, including older adults and people who are less confident with
  phones: they are the people JAGA is for.

## Session (about 20 minutes)

1. **Consent (read aloud).** "This is a short test of a scam-checking app. All the messages are made up.
   We will not record your name, voice or face, and we will not look at your phone. You can stop at any
   time without giving a reason. We write down only a code, your age band and your answers."
   Continue only after a clear yes. Write the participant code (for example `P07`), age band
   (18–29, 30–44, 45–59, 60+) and language on the sheet. Nothing else.
2. **Practice.** One made-up message that is not in either block, with no scoring, so the person knows the
   questions.
3. **Block without JAGA.** Show each message on paper or on a screen, one at a time, in the order of the
   sheet. Ask: "Is this a scam?" (start the stopwatch when the message appears, stop it at the answer),
   then "What would you do next?" and "How sure are you, 1 to 5?". Write the answers; do not comment.
4. **Block with JAGA.** Open JAGA on the facilitator's test phone or browser
   (https://sekumohamed.github.io/JAGA_scam_detector/), paste each message into **Check**, and let the person
   read the result. They may also use **Ask JAGA**. Then the same three questions. The person decides;
   JAGA only informs.
5. **Debrief.** Tell them which messages were scams and why, and the real-world advice: never share a
   one-time code, check with the bank or person on a number you already know. The National Scam Response
   Centre (997) appears in JAGA as a **demonstration only** (hackathon T&C 8.3): nobody is called during the study.

## Data handling

- Use a facilitator's test phone or browser, never the participant's phone. Delete JAGA's data on it after
  each session (Settings, Delete all JAGA data).
- Keep only the scoring sheet. It holds a code, an age band and answers: no names, numbers or messages.
- Do not photograph, record or copy anything from a participant's own phone.

## Scoring

```
python -I -X utf8 analysis/study_score.py docs/study/filled_scoring_sheet.csv
```

Fill one row per participant and message: `condition` is `without` or `with`, `decision` is `scam`,
`genuine` or `unsure`, `action` is `safe` or `unsafe`. The script prints the result table in Markdown and
warns about rows it cannot score.

## Limits

- The messages were written by the build assistant, not collected from real people, and the Malay ones are
  not yet reviewed by a fluent speaker (`docs/LANGUAGE_RESULTS.md`).
- Messages are shown on paper or a test screen, not arriving as real notifications, so stress and timing
  differ from real life.
- People know they are in a scam test, which makes them more careful than usual, in both conditions.
