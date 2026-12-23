"""JAGA-MY-CS dataset items and the four family-separated splits (REQ-ML-01, ML-14, DAT-01..09).

Schema: data/schema/item.schema.json. Rules enforced here, and by analysis/tests/test_data.py:
  * a whole FAMILY (a message and all its paraphrases, translations and mutations) is in one
    split, so no near-copy of a test message is ever trained on;
  * dev, calibration and test hold HUMAN-WRITTEN items only; synthetic and mutated items of a
    family assigned there are dropped, never moved to train;
  * the split comes from a hash of the family id, so nobody chooses it by hand.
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
PROVENANCE = ['human', 'synthetic', 'mutated']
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
    if item.get('risk') and item['risk'] not in ('INSUFFICIENT', 'ELEVATED', 'HIGH'):
        errs.append(f"{item['id']}: risk {item['risk']}")
    if item.get('fictional') is not True:
        errs.append(f"{item['id']}: must be marked fictional: true (DAT-03), or be consented real data")
    return errs


def load_items(paths=None) -> list:
    """All items under data/items/*.jsonl (or the given files)."""
    paths = paths or sorted((DATA / 'items').glob('*.jsonl'))
    items = []
    for p in paths:
        for line in Path(p).read_text(encoding='utf-8').splitlines():
            if line.strip():
                items.append(json.loads(line))
    return items


def assign(items) -> dict:
    """{split: [items]} with the human-only rule applied, plus a 'dropped' list."""
    out = {s: [] for s in SPLITS}
    out['dropped'] = []
    for it in items:
        s = family_split(it['family_id'])
        if s != 'train' and it['provenance']['kind'] != 'human':
            out['dropped'].append(it)
        else:
            out[s].append(it)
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
