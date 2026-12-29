"""JAGA-MY-CS dataset items and the four family-separated splits (REQ-ML-01, ML-14, DAT-01..09).

Schema: data/schema/item.schema.json. Rules enforced here, and by analysis/tests/test_data.py:
  * a whole FAMILY (a message and all its paraphrases, translations and mutations) is in one
    split, so no near-copy of a test message is ever trained on;
  * dev, calibration and test hold HUMAN-WRITTEN items only; synthetic and mutated items of a
    family assigned there are dropped, never moved to train;
  * the split comes from a hash of the family id, so nobody chooses it by hand;
  * EXTERNAL items (public, licensed datasets such as the UCI SMS Spam Collection, owner's decision
    28 Dec 2026) are real messages, not written for JAGA and not Malaysian: they go to train only,
    never count as human-written, and are read from data/external/, which git ignores.
"""
import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / 'data'
SPLITS = ['train', 'dev', 'calibration', 'test']
# Share of human-written families per split (proposed; record any change before results exist).
SPLIT_SHARE = {'train': 0.50, 'dev': 0.15, 'calibration': 0.20, 'test': 0.15}
SPLIT_SALT = 'jaga-split-v1'
LABELS = ['scam', 'suspicious', 'legit', 'chat']
LANGS = ['en', 'ms', 'manglish', 'zh', 'ta', 'ta_rom', 'mixed']
PROVENANCE = ['human', 'synthetic', 'mutated', 'external']
RISK_OF_LABEL = {'scam': 'HIGH', 'suspicious': 'ELEVATED', 'legit': 'INSUFFICIENT', 'chat': 'INSUFFICIENT'}

REQUIRED = ['id', 'family_id', 'text', 'label', 'lang', 'provenance']


def family_split(family_id: str) -> str:
    h = int(hashlib.sha256(f'{SPLIT_SALT}|{family_id}'.encode('utf-8')).hexdigest()[:12], 16) / float(1 << 48)
    acc = 0.0
    for s in SPLITS:
        acc += SPLIT_SHARE[s]
        if h < acc:
            return s
    return SPLITS[-1]


def risk(item) -> str:
    return item.get('risk') or RISK_OF_LABEL[item['label']]


def problems(item) -> list:
    errs = [f"{item.get('id', '?')}: missing {k}" for k in REQUIRED if not item.get(k)]
    if errs:
        return errs
    p = item['provenance']
    if item['label'] not in LABELS:
        errs.append(f"{item['id']}: label {item['label']}")
    if item['lang'] not in LANGS:
        errs.append(f"{item['id']}: lang {item['lang']}")
    if p.get('kind') not in PROVENANCE:
        errs.append(f"{item['id']}: provenance.kind")
    if p.get('kind') == 'human' and not p.get('author_role'):
        errs.append(f"{item['id']}: human item needs provenance.author_role")
    if p.get('kind') == 'synthetic' and not p.get('generator'):
        errs.append(f"{item['id']}: synthetic item needs provenance.generator (DAT-09)")
    if p.get('kind') == 'mutated' and not (p.get('parent_id') and p.get('mutator')):
        errs.append(f"{item['id']}: mutated item needs parent_id and mutator")
    if p.get('kind') == 'external' and not (p.get('source') and p.get('licence') and p.get('masked_by')):
        errs.append(f"{item['id']}: external item needs provenance.source, licence and masked_by")
    if item.get('risk') and item['risk'] not in ('INSUFFICIENT', 'ELEVATED', 'HIGH'):
        errs.append(f"{item['id']}: risk {item['risk']}")
    if p.get('kind') == 'external':
        if item.get('fictional') is not False:
            errs.append(f"{item['id']}: external items are real public messages: fictional must be false")
    elif item.get('fictional') is not True:
        errs.append(f"{item['id']}: must be marked fictional: true (DAT-03), or be consented real data")
    return errs


def load_items(paths=None) -> list:
    """All items under data/items/*.jsonl and data/external/*.jsonl (or the given files)."""
    paths = paths or sorted((DATA / 'items').glob('*.jsonl')) + sorted((DATA / 'external').glob('*.jsonl'))
    items = []
    for p in paths:
        for line in Path(p).read_text(encoding='utf-8').splitlines():
            if line.strip():
                items.append(json.loads(line))
    return items


def assign(items) -> dict:
    """{split: [items]} with the human-only rule applied (external items: train only), plus a 'dropped' list."""
    out = {s: [] for s in SPLITS}
    out['dropped'] = []
    for it in items:
        if it['provenance']['kind'] == 'external':
            out['train'].append(it)      # train only, whatever the hash says
            continue
        s = family_split(it['family_id'])
        if s != 'train' and it['provenance']['kind'] != 'human':
            out['dropped'].append(it)
        else:
            out[s].append(it)
    return out


# ---- English beta from public data (owner's decision, 29 Dec 2026) ------------------------------------
# The human-data gate above stays for the "Supported" level. This separate, documented mode lets the
# English second opinion ship as a BETA trained and tested on the public external sets only. Its split
# is fixed here before any result exists: near-duplicate groups (same letters after lower-casing and
# dropping everything that is not a letter) stay together, so no variant of a test message is trained on.
BETA_SALT = 'jaga-external-beta-v1'
BETA_SHARE = {'train': 0.70, 'dev': 0.10, 'calibration': 0.10, 'test': 0.10}
BETA_LANGS = ('en',)


def near_dup_key(text: str) -> str:
    letters = ''.join(c for c in text.lower() if c.isalpha() or c == ' ')
    return ' '.join(letters.split())


def external_beta_splits(items) -> dict:
    """{split: [items]} for the English beta: external English items only, split by near-duplicate group."""
    out = {s: [] for s in SPLITS}
    for it in items:
        if it['provenance']['kind'] != 'external' or it['lang'] not in BETA_LANGS:
            continue
        g = hashlib.sha256(f'{BETA_SALT}|{near_dup_key(it["text"])}'.encode('utf-8')).hexdigest()
        h = int(g[:12], 16) / float(1 << 48)
        acc = 0.0
        for s in SPLITS:
            acc += BETA_SHARE[s]
            if h < acc:
                out[s].append(it)
                break
        else:
            out[SPLITS[-1]].append(it)
    return out


def golden_as_items():
    """The Phase 2 golden cases in item form: synthetic, written by the build assistant,
    for development only. They are NOT a benchmark and never set a support tier."""
    items = []
    for line in (ROOT / 'rules' / 'golden' / 'cases.jsonl').read_text(encoding='utf-8').splitlines():
        if not line.strip():
            continue
        c = json.loads(line)
        items.append({'id': c['id'], 'family_id': c['id'], 'text': c['text'], 'label': c['label'], 'lang': c['lang'],
                      'provenance': {'kind': 'synthetic', 'generator': 'build-assistant (Phase 2 golden set)'},
                      'fictional': True, 'capture_state': 'NEW'})
    return items
