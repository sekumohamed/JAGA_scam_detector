"""Prepares public, licensed SMS datasets for TRAINING ONLY (owner's decision, 28 Dec 2026).

  python -I -X utf8 analysis/prepare_external.py <folder with the official downloads>

  folder/uci/smsspamcollection.zip                 UCI SMS Spam Collection
  folder/mendeley_sms_phishing/Dataset_5971.zip    Mishra & Soni (Mendeley Data)
  folder/zenodo_25485809/mixed-smishing.csv        Liutkevicius et al. (Zenodo); ExAIS rows left out (licence unclear)
  folder/imc25/final_dataset_output.csv            Agarwal et al., IMC 2025 (GitHub); only en, ms, zh, ta rows

Reads the official downloads without unpacking them, keeps only JAGA-masked text (codes, card and
account numbers, phone numbers and links replaced exactly as in the apps), removes duplicates across
all sets (Mendeley's label wins: it separates smishing from spam), maps the labels
(smishing/scam -> scam, spam -> suspicious, ham -> legit), and writes data/external/public_sms.jsonl.
Sender and receiver numbers, network names and translations in the downloads are never read.

These are real messages, not Malaysian and not written for JAGA: data.assign() puts them in train
only, they never count as human-written, and data/external/ is git-ignored. Credit:
data/EXTERNAL_CREDITS.md. Nothing in the downloads is ever executed.
"""
import csv
import hashlib
import io
import json
import re
import sys
import zipfile
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'analysis'))
from jaga import Analyzer  # noqa: E402

OUT = ROOT / 'data' / 'external' / 'public_sms.jsonl'
LABEL = {'smishing': 'scam', 'scam': 'scam', 'spam': 'suspicious', 'ham': 'legit'}
IMC_LANG = {'English': 'en', 'Malay': 'ms', 'Chinese': 'zh', 'Tamil': 'ta'}
SOURCES = {
    'uci': ('UCI SMS Spam Collection (Almeida & Hidalgo, 2011), https://archive.ics.uci.edu/dataset/228/sms+spam+collection', 'CC BY 4.0'),
    'mendeley': ('SMS Phishing Dataset for Machine Learning and Pattern Recognition (Mishra & Soni, 2022), '
                 'doi 10.17632/f45bkkt8pr.1, https://data.mendeley.com/datasets/f45bkkt8pr/1', 'CC BY 4.0'),
    'zenodo': ('Dataset for smishing message classification (Liutkevicius, Janaviciute & Morkevicius, 2026), '
               'doi 10.5281/zenodo.25485809, https://zenodo.org/records/25485809', 'CC BY 4.0'),
    'imc25': ('Smishing dataset of "Fishing for Smishing" (Agarwal, Papasavva, Suarez-Tangil & Vasek, IMC 2025), '
              'https://github.com/reportsmishing/Smishing-Dataset-IMC25', 'CC BY 4.0'),
}
# Stricter than the apps, for data we did not write: any digit run JAGA's masking left (UK and Indian
# formats such as 0871750.77.11 or 995309696) becomes [PHONE] too.
LEFTOVER_NUMBER = re.compile(r'\d[\d.\- ]{5,}\d')

# ---- personal names (T&C 8.1: no real personal data) ----------------------------------------------
# These are real messages, so greetings and sign-offs carry real first names ("Hi John", "love, Priya").
# A word is masked as [NAME] when it is written Capitalised, is not an ordinary word (its lower-case
# form never appears in lower case anywhere in the corpus), and either follows a greeting or sign-off,
# is on the list of common first names below, or is rare (in fewer than RARE_DOCS messages). Brands
# that appear in many messages (Amazon, Netflix) stay; so do ALL-CAPS words. Heuristic: it errs on the
# side of masking, and some names written in lower case will be missed.
NAME_WORD = re.compile(r"(?<![\w\[])([A-Z][a-z]+(?:['’-][A-Za-z]+)?)(?![\w\]])")
GREETING = re.compile(r"(?i)\b(?:hi|hii+|hey|heya|hello|helo|hiya|dear|morning|evening|night|nite|thanks|thank you|thx|tq|"
                      r"love|luv|lots of love|cheers|bye|regards|from|with|dad|mum|mom|uncle|aunty|auntie|bro|sis)[\s,.!:-]+$")
RARE_DOCS = 30
FIRST_NAMES = set("""
aaron abby abdul adam adrian ahmad ahmed aisha ajay akash alan albert alex alexander alice alison amanda amber amit amy
ana andrew andy angela anil anita ann anna anne anthony anu arjun arun ashley ashok asha ben benjamin beth bill bob brad
brandon brian bruce carl carol caroline catherine charles charlie chloe chris christina christine christopher claire
craig dan daniel danny dave david deepa deepak dennis derek diana divya donna doug dylan ed eddie edward elizabeth ellie
emily emma eric erica eva frank fred gary gaurav gavin geeta george gita grace greg hannah harry hari helen henry ian
isaac jack jacob jake james jamie jane janet jason jay jean jeff jen jenny jennifer jeremy jess jessica jim jo joan joe
john johnny jon jonathan jordan joseph josh joshua joy julia julie justin karan karen kate katie kavya kelly ken kevin
kim kiran kumar kyle laura lauren lee leo lily linda lisa liz lucy luke maria mark martin mary matt matthew meera megan
melissa michael michelle mike mohamed mohammed muhammad nancy naveen neha nick nicole nikhil nina nisha noah olivia
oliver pam pat patrick paul peter phil pooja prakash priya rachel raj raja rajesh ram ramesh ravi rebecca richard rick
rob robert robin rohan rohit ron rose ross ruth ryan sachin sam samuel sandra sanjay sarah sara scott sean sharon
shreya simon sneha sophie stephen steve steven sue suresh susan tom tony tracy uma vicky victor vijay vikram vinay
vivek will william zoe
""".split())


def strip_names(texts, stats):
    """Returns the texts with personal names replaced by [NAME]; counts what it did."""
    lower_seen, docs = set(), Counter()
    for t in texts:
        for w in re.findall(r"[A-Za-z]+", t):
            if w.islower():
                lower_seen.add(w)
        for w in set(NAME_WORD.findall(t)):
            docs[w] += 1
    out = []
    for t in texts:
        def repl(m):
            w = m.group(1)
            base = re.split(r"['’-]", w)[0].lower()
            if base in lower_seen and base not in FIRST_NAMES:
                return w                                     # an ordinary word written with a capital
            if base in FIRST_NAMES or GREETING.search(t[:m.start()]) or docs[w] < RARE_DOCS:
                stats['words masked as [NAME]'] += 1
                return '[NAME]'
            return w
        new = NAME_WORD.sub(repl, t)
        if new != t:
            stats['rows with a name masked'] += 1
        out.append(new)
    return out
NON_LATIN = re.compile(r'[\u0b80-\u0bff\u4e00-\u9fff\u0600-\u06ff\u0900-\u0dff]')


def key(text: str) -> str:
    return re.sub(r'\s+', ' ', text).strip().lower()


csv.field_size_limit(10 ** 8)


def read_uci(folder):
    raw = zipfile.ZipFile(folder / 'uci' / 'smsspamcollection.zip').read('SMSSpamCollection').decode('utf-8', 'replace')
    return [(lab.strip().lower(), text, 'en') for lab, text in (l.split('\t', 1) for l in raw.splitlines() if '\t' in l)]


def read_mendeley(folder):
    raw = zipfile.ZipFile(folder / 'mendeley_sms_phishing' / 'Dataset_5971.zip').read('Dataset_5971.csv').decode('utf-8', 'replace')
    return [(r['LABEL'].strip().lower(), r['TEXT'], 'en') for r in csv.DictReader(io.StringIO(raw))]


def read_zenodo(folder, stats):
    out = []
    with open(folder / 'zenodo_25485809' / 'mixed-smishing.csv', encoding='utf-8', newline='') as f:
        for r in csv.DictReader(f):
            if r['objectID'] == 'exais':          # ExAIS_SMS: no clear licence, left out
                stats['skipped zenodo: ExAIS rows (licence unclear)'] += 1
                continue
            out.append((r['label'].strip().lower(), r['message'], 'en'))
    return out


def read_imc25(folder, stats):
    out = []
    with open(folder / 'imc25' / 'final_dataset_output.csv', encoding='utf-8', newline='') as f:
        for r in csv.DictReader(f):
            lang = IMC_LANG.get(r['language'])
            if not lang:
                stats['skipped imc25: language JAGA does not cover'] += 1
                continue
            out.append(('spam' if r['scam_type'] == 'spam' else 'smishing', r['text'], lang))   # every row is a reported smish
    return out


def main(folder):
    folder = Path(folder)
    an = Analyzer()
    version = an.spec['version'] if isinstance(an.spec, dict) else getattr(an.spec, 'version', '?')
    stats = Counter()
    chosen = {}   # raw key -> (source, own label, text, lang); Mendeley read last, so its label wins
    sets = (('uci', read_uci(folder)), ('zenodo', read_zenodo(folder, stats)), ('imc25', read_imc25(folder, stats)),
            ('mendeley', read_mendeley(folder)))
    for src, rows in sets:
        for lab, text, lang in rows:
            stats[f'read {src}'] += 1
            if lab not in LABEL or not text.strip():
                stats[f'skipped {src}: unknown label or empty'] += 1
                continue
            if lang in ('en', 'ms') and NON_LATIN.search(text):
                stats[f'skipped {src}: non-Latin script (not English)'] += 1
                continue
            k = key(text)
            if k in chosen:
                stats['duplicates merged'] += 1
                if chosen[k][1] != lab:
                    stats[f'label changed {chosen[k][1]} -> {lab} ({chosen[k][0]} -> {src})'] += 1
            chosen[k] = (src, lab, text, lang)
    rows = list(chosen.values())
    first = []
    for src, lab, text, lang in rows:
        masked = an.analyse(text).masked
        before = masked
        masked = LEFTOVER_NUMBER.sub(lambda m: '[PHONE]' if sum(c.isdigit() for c in m.group(0)) >= 7 else m.group(0), masked)
        if masked != before:
            stats['rows with a leftover number masked'] += 1
        first.append(masked)
    named = strip_names(first, stats)
    items, seen_masked = [], set()
    for n, ((src, lab, text, lang), masked) in enumerate(zip(rows, named)):
        mk = key(masked)
        if mk in seen_masked:
            stats['duplicates after masking'] += 1
            continue
        seen_masked.add(mk)
        source, licence = SOURCES[src]
        items.append({'id': f'ext-{src}-{n:05d}', 'family_id': 'ext-' + hashlib.sha256(mk.encode('utf-8')).hexdigest()[:16],
                      'text': masked, 'label': LABEL[lab], 'lang': lang, 'capture_state': 'NEW', 'hard_negative': False,
                      'provenance': {'kind': 'external', 'source': f'{source} (label: {lab})', 'licence': licence,
                                     'masked_by': f'JAGA rules {version} + leftover numbers + names'},
                      'fictional': False})
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(''.join(json.dumps(i, ensure_ascii=False) + '\n' for i in items), encoding='utf-8')
    for k, v in sorted(stats.items()):
        print(f'{v:6}  {k}')
    print(f'{len(items):6}  written to {OUT.relative_to(ROOT)}')
    for lab, c in Counter(i['label'] for i in items).most_common():
        print(f'{c:6}  label {lab}')
    for s, c in Counter(i['id'].split('-')[1] for i in items).most_common():
        print(f'{c:6}  kept from {s}')
    for (lang, lab), c in sorted(Counter((i['lang'], i['label']) for i in items).items()):
        print(f'{c:6}  {lang} {lab}')


if __name__ == '__main__':
    main(sys.argv[1])
