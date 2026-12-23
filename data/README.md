# JAGA-MY-CS data: what exists and what is needed

**Today: no human-written messages exist.** Every language in `docs/LANGUAGE_SUPPORT.md` is therefore
*Unsupported*, and nothing in this repository claims accuracy. The 97 golden cases in
`rules/golden/cases.jsonl` are synthetic, written by the build assistant, and are used only to check
that the Kotlin and Python runtimes agree. They are not a benchmark.

## Format

One message per line in `data/items/*.jsonl`, following `data/schema/item.schema.json`. The key fields:

| Field | Meaning |
|---|---|
| `family_id` | Shared by a message and every paraphrase, translation or mutation of it. The whole family goes to one split. |
| `provenance.kind` | `human`, `synthetic` or `mutated`. Dev, calibration and test use **human** only. |
| `provenance.author_role` | For human items: `fluent_volunteer`, `reviewer` or `team`. Never a name. |
| `label` | `scam`, `suspicious`, `legit` or `chat`. |
| `hard_negative` | `true` for genuine messages that look risky (bank alerts, OTP notices, receipts, delivery updates). |
| `lang` | `en`, `ms`, `manglish`, `zh`, `ta`, `ta_rom` or `mixed`. |
| `fictional` | Must be `true`: every bank, name, number and link is invented. `.invalid` domains only. |

Splits are assigned by `analysis/jaga/data.py` from a hash of `family_id`: about 50% train, 15% dev,
20% calibration and 15% test. Nobody chooses them by hand. Synthetic and mutated items whose family
lands outside train are dropped.

## What is needed (proposed minimums)

The Supported tier needs at least **100 human-written test messages per language**
(`rules/support/thresholds.json`). With test at about 15% of families, that means writing about
**700 human messages per language** in total, so calibration and training get their share too.

| Language | Human-written messages needed | Of which hard negatives | Who can write them |
|---|---|---|---|
| English (Malaysian) | 700 | at least 150 | Any fluent team member or volunteer |
| Malay | 700 | at least 150 | Fluent Malay speakers |
| Manglish | 500 | at least 100 | Malaysian volunteers, informal style |
| Chinese (Simplified, some Traditional) | 700 | at least 150 | Fluent Chinese readers in Malaysia |
| Tamil (Tamil script) | 700 | at least 150 | Fluent Tamil speakers |
| Tamil in Latin letters | 500 | at least 100 | Tamil speakers who text in Latin letters |
| Mixed scripts | 300 | at least 60 | Any of the above |

Per language, cover these scam playbooks, with roughly equal numbers: fake police or court,
family "new number", parcel or customs fee, job or task scam, investment, romance, money mule
recruitment, bank or e-wallet phishing, OTP or TAC request, and prize or lucky draw. Include real-looking
genuine messages of the same kinds, which are the hard negatives.

Also needed:

- **Two reviewers per language** to check labels (`review.status`, `review.agreement`). Disputed items stay out of test.
- **Gold evidence spans** (`evidence`) on at least 100 scam messages per language, to measure whether the highlighted words are the right ones (REQ-ML-13).
- **Truncated versions** (`capture_state: TRUNCATED`) of about 100 messages per language, cut the way a notification preview cuts them. Truncated text gets its own calibration and is never mixed with full text (REQ-INT-24).
- **Written consent and terms** for each volunteer, and the terms of any AI generator used for synthetic items, recorded in `data/manifests/` (REQ-DAT-08/09).

## What is ready to use the data

- `analysis/train_classifier.py`: trains the compact classifier on the train split and calibrates it on the calibration split. It refuses to write a phone model until there are at least 600 human train and 300 human calibration messages.
- `analysis/support_matrix.py`: rebuilds the Language Support Matrix from the human test split, using the thresholds recorded before any result.
- `analysis/encoder/`: the encoder shortlist, an ONNX export and the phone speed test, for when there is enough data to compare encoders on the dev split.
