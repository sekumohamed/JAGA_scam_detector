# Credits for public datasets used in training

JAGA's training data may include masked messages from these public datasets (CC BY 4.0). They are
used for TRAINING ONLY: never for calibration or testing, and never counted as human-written
Malaysian data. The prepared file (data/external/) is not published; only this credit is.
Any model trained with them must ship with this credit.

- **SMS Spam Collection** — Tiago A. Almeida and José María Gómez Hidalgo (2011). UCI Machine Learning
  Repository. https://doi.org/10.24432/C5CC84 — https://archive.ics.uci.edu/dataset/228/sms+spam+collection
  Licence: CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/).
- **SMS Phishing Dataset for Machine Learning and Pattern Recognition** — Sandhya Mishra and Devpriya
  Soni (2022). Mendeley Data, V1. https://doi.org/10.17632/f45bkkt8pr.1
  Licence: CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/).
- **Dataset for smishing message classification** — Agnius Liutkevičius, Audronė Janavičiūtė and
  Nerijus Morkevičius (2026). Zenodo. https://doi.org/10.5281/zenodo.25485809 — licence CC BY 4.0.
  It compiles: UCI SMS Spam Collection and the Mendeley set (above); 367 of the authors' own messages;
  and smishing from A. Nahapetyan, S. Prasad, K. Childs, A. Oest, Y. Ladwig, A. Kapravelos and
  B. Reaves, "On SMS Phishing Tactics and Infrastructure", IEEE S&P 2024. Its ExAIS_SMS rows are NOT used.
- **Smishing dataset of "Fishing for Smishing: Understanding SMS Phishing Infrastructure and Strategies
  by Mining Public User Reports"** — Sharad Agarwal, Antonis Papasavva, Guillermo Suarez-Tangil and
  Marie Vasek. ACM IMC 2025. https://doi.org/10.1145/3730567.3764431 —
  https://github.com/reportsmishing/Smishing-Dataset-IMC25 — licence CC BY 4.0. English, Malay, Chinese
  and Tamil rows only.

Changes made by JAGA: one-time codes, card and account numbers, phone numbers and links masked by
JAGA's analyser; duplicates removed across both sets (the Mendeley label kept); labels mapped to
JAGA's (smishing or scam → scam, spam → suspicious, ham → legit; every IMC 2025 report is scam except its "spam" type); English or Malay rows in non-Latin scripts left out; sender, receiver and network
columns never read; any long number JAGA's masking left is masked as [PHONE].

# Voice-note model (beta)

- **Whisper tiny** — OpenAI (2022), "Robust Speech Recognition via Large-Scale Weak Supervision".
  Weights (tiny.pt) from OpenAI's own release link, listed in github.com/openai/whisper
  (whisper/__init__.py), with its SHA-256 checked; tokenizer and language list from that repository at a
  pinned commit. Licence: MIT. Sources and SHA-256 of every file in web/voice-model/MANIFEST.json.
  Changes made by JAGA: converted to the Transformers layout, exported to ONNX and its weights quantised to
  8 bits (tools/make_whisper.py). Not trained or fine-tuned on any data by JAGA.
- **ONNX Runtime Web** (Microsoft, MIT) and **Transformers.js** (Hugging Face, Apache-2.0) run it in the browser.
