"""Train the compact classifier and calibrate it (REQ-INT-01/05, ML-14).

  python -I -X utf8 analysis/train_classifier.py            train on data/items train split,
                                                             calibrate on the calibration split
  python -I -X utf8 analysis/train_classifier.py --fixture  build the PARITY FIXTURE from the
                                                             synthetic golden set (never shipped)
  python -I -X utf8 analysis/train_classifier.py --external-beta
                                                             ENGLISH BETA (owner, 29 Dec 2026): train
                                                             and calibrate on the public external sets
                                                             only (jaga.data.external_beta_splits); the
                                                             test split is never read here

A model meant for the phone is written to rules/model/ only when the splits hold enough
human-written data (MIN_HUMAN_*). Until then this script says what is missing and stops: a model
trained on a handful of synthetic messages would raise false alarms (INT-02 lets a model only
raise a category, so a bad model is noisy, not silent).
"""
import argparse
import json
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'analysis'))

from jaga import Analyzer  # noqa: E402
from jaga import conformal  # noqa: E402
from jaga.classifier import CLASSES, HashedClassifier, features, save  # noqa: E402
from jaga.data import BETA_SALT, BETA_SHARE, assign, external_beta_splits, golden_as_items, load_items, problems, risk  # noqa: E402
from jaga.langid import LangId  # noqa: E402
from jaga.normalise import normalise  # noqa: E402

MODEL_DIR = ROOT / 'rules' / 'model'
FIXTURE_DIR = ROOT / 'analysis' / 'fixtures' / 'model'
NGRAMS = [2, 3, 4]
BUCKETS = 1 << 16
MIN_HUMAN_TRAIN = 600          # proposed: enough to train at all
MIN_HUMAN_CALIBRATION = 300    # proposed: 30 per cell for about ten cells


def encode(items, an, buckets=BUCKETS):
    rows = []
    for it in items:
        masked = an.detector.extract(it['text']).masked          # the model only ever sees masked text
        rows.append(features(normalise(masked, an.sms).cps, NGRAMS, buckets))
    return rows


def fit(rows, y, k, buckets=BUCKETS, l2=1e-4, epochs=300, lr=2.0):
    """Full-batch gradient descent on softmax cross-entropy with L2. Deterministic."""
    n = len(rows)
    idx = np.array([b for r in rows for b, _v in r], dtype=np.int64)
    val = np.array([v for r in rows for _b, v in r], dtype=np.float64)
    ptr = np.cumsum([0] + [len(r) for r in rows])
    row_of = np.repeat(np.arange(n), np.diff(ptr))
    W = np.zeros((buckets, k))
    b = np.zeros(k)
    Y = np.eye(k)[np.array(y)]
    counts = np.bincount(np.array(y), minlength=k).astype(float)
    cw = (n / (k * np.maximum(counts, 1)))[np.array(y)]          # balance classes
    for _ in range(epochs):
        Z = np.zeros((n, k))
        np.add.at(Z, row_of, W[idx] * val[:, None])
        Z += b
        Z -= Z.max(axis=1, keepdims=True)
        P = np.exp(Z)
        P /= P.sum(axis=1, keepdims=True)
        G = (P - Y) * cw[:, None] / n
        gW = np.zeros_like(W)
        np.add.at(gW, idx, G[row_of] * val[:, None])
        W -= lr * (gW + l2 * W)
        b -= lr * G.sum(axis=0)
    return W.astype(np.float32), b.astype(np.float32)


def fit_sparse(rows, y, k, buckets, l2=1e-4, epochs=300, lr=2.0, weights=None):
    """The same objective and steps as fit(), with sparse matrices so tens of thousands of rows train in seconds."""
    from scipy.sparse import csr_matrix
    n = len(rows)
    X = csr_matrix(([v for r in rows for _b, v in r], ([i for i, r in enumerate(rows) for _ in r], [b for r in rows for b, _v in r])),
                   shape=(n, buckets), dtype=np.float64)
    W, b = np.zeros((buckets, k)), np.zeros(k)
    Y = np.eye(k)[np.array(y)]
    counts = np.bincount(np.array(y), minlength=k).astype(float)
    cw = (n / (k * np.maximum(counts, 1)))[np.array(y)]
    if weights is not None:
        cw = cw * np.array(weights, dtype=np.float64)
    XT = X.T.tocsr()
    for _ in range(epochs):
        Z = X @ W + b
        Z -= Z.max(axis=1, keepdims=True)
        P = np.exp(Z)
        P /= P.sum(axis=1, keepdims=True)
        G = (P - Y) * cw[:, None] / n
        W -= lr * (XT @ G + l2 * W)
        b -= lr * G.sum(axis=0)
    return W.astype(np.float32), b.astype(np.float32)


def train(items, an, status, trained_on, buckets=BUCKETS, sparse=False, weights=None):
    rows = encode(items, an, buckets)
    y = [CLASSES.index(risk(it)) for it in items]
    W, b = (fit_sparse(rows, y, len(CLASSES), buckets, weights=weights) if sparse else fit(rows, y, len(CLASSES), buckets))
    meta = {'artifact': 'jaga-hashed-classifier', 'version': '0.1.0', 'status': status, 'trained_on': trained_on,
            'classes': CLASSES, 'ngrams': NGRAMS, 'buckets': buckets, 'input': 'normalised masked text'}
    return meta, b.tolist(), W.reshape(-1).tolist()


def calibration_rows(items, clf, an, li):
    rows = []
    for it in items:
        masked = an.detector.extract(it['text']).masked
        norm = normalise(masked, an.sms)
        cell, _spans = li.identify(norm)
        rows.append((clf.probabilities(norm.cps), CLASSES.index(risk(it)), cell, it.get('capture_state', 'NEW')))
    return rows


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--fixture', action='store_true')
    ap.add_argument('--external-beta', action='store_true')
    ap.add_argument('--notice-weight', default='1')
    args = ap.parse_args()
    an, li = Analyzer(), LangId()

    if args.external_beta:
        return external_beta(an, li)

    if args.fixture:
        items = golden_as_items()
        meta, b, w = train(items, an, 'FIXTURE for runtime parity tests only. Trained on 97 synthetic dev messages. '
                                       'Never shipped, never evaluated, says nothing about accuracy.', 'rules/golden/cases.jsonl', buckets=1 << 12)  # small: parity only
        meta = save(meta, b, w, FIXTURE_DIR, 'fixture')
        clf = HashedClassifier.load(FIXTURE_DIR / 'fixture.json')
        art = conformal.calibrate(calibration_rows(items, clf, an, li), 'fixture:' + meta['sha256'][:12],
                                  alpha=0.1, alpha_high=0.1, min_cell=9)   # tiny cells: mechanics only
        art['status'] = 'FIXTURE: calibrated on its own training data, so its coverage means nothing.'
        (FIXTURE_DIR / 'conformal.json').write_text(json.dumps(art, indent=2) + '\n', encoding='utf-8')
        print('fixture written to', FIXTURE_DIR.relative_to(ROOT), 'cells:', sorted(art['cells']))
        return 0

    items = load_items()
    errs = [e for it in items for e in problems(it)]
    if errs:
        print('\n'.join(errs[:50]))
        return 1
    splits = assign(items)
    human = {s: sum(1 for it in splits[s] if it['provenance']['kind'] == 'human') for s in ('train', 'calibration')}
    print(f"items: {len(items)}; human train {human['train']}, human calibration {human['calibration']}; "
          f"synthetic/mutated dropped from held-out splits: {len(splits['dropped'])}")
    if human['train'] < MIN_HUMAN_TRAIN or human['calibration'] < MIN_HUMAN_CALIBRATION:
        print(f'Not enough human-written data to train a model for the phone (need {MIN_HUMAN_TRAIN} train and '
              f'{MIN_HUMAN_CALIBRATION} calibration). See data/README.md. No model written.')
        return 2
    meta, b, w = train(splits['train'], an, 'PROTOTYPE. Trained on the train split; see the benchmark report before any claim.',
                       'data/items train split')
    meta = save(meta, b, w, MODEL_DIR, 'jaga-clf')
    clf = HashedClassifier.load(MODEL_DIR / 'jaga-clf.json')
    t = json.loads((ROOT / 'rules' / 'support' / 'thresholds.json').read_text(encoding='utf-8'))['conformal']
    art = conformal.calibrate(calibration_rows(splits['calibration'], clf, an, li), 'jaga-clf:' + meta['sha256'][:12], **t)
    (MODEL_DIR / 'conformal.json').write_text(json.dumps(art, indent=2) + '\n', encoding='utf-8')
    print('model and calibration written to', MODEL_DIR.relative_to(ROOT))
    return 0


NOTICE_WEIGHT = float(next((a.split('=')[1] for a in sys.argv if a.startswith('--notice-weight=')), 1.0))
BETA_BUCKETS = 1 << 15     # 384 KB of weights: small enough for the phone and the web app
BETA_STATUS = ('ENGLISH BETA. Trained and calibrated on public SMS datasets (UCI, Mendeley, Zenodo, IMC 2025; CC BY 4.0), '
               'mostly UK, US and Indian messages, not Malaysian. Tested on a held-back part of the same data only. '
               'Not tested on human-written Malaysian messages (TBD-17): never "Supported".')


def external_beta(an, li):
    items = [it for it in load_items() if it['provenance']['kind'] == 'external']
    errs = [e for it in items for e in problems(it)]
    if errs:
        print('\n'.join(errs[:50]))
        return 1
    sp = external_beta_splits(items)
    print('English beta split (salt %s, shares %s):' % (BETA_SALT, BETA_SHARE),
          {s: len(v) for s, v in sp.items()})
    # Made-up genuine notices (owner, 29 Dec 2026): templates whose number is a multiple of 5 are kept
    # back as a notice DEV set for tuning; the frozen held-out set (data/synthetic/beta_heldout.jsonl) is never read here.
    notices = load_items([ROOT / 'data' / 'synthetic' / 'beta_train_notices.jsonl'])
    n_dev = [it for it in notices if int(it['family_id'][-2:]) % 5 == 0]
    n_train = [it for it in notices if int(it['family_id'][-2:]) % 5 != 0]
    train_items = sp['train'] + n_train
    weights = [NOTICE_WEIGHT if it['provenance']['kind'] == 'synthetic' else 1.0 for it in train_items]
    print(f'notices: {len(n_train)} train, {len(n_dev)} dev; weight {NOTICE_WEIGHT}')
    meta, b, w = train(train_items, an, BETA_STATUS, 'data/external (public, CC BY 4.0) English beta train split + '
                       'data/synthetic/beta_train_notices.jsonl (fictional genuine notices)', buckets=BETA_BUCKETS, sparse=True, weights=weights)
    meta = {**meta, 'level': 'beta', 'languages': ['en'], 'split_salt': BETA_SALT, 'split_share': BETA_SHARE, 'notice_weight': NOTICE_WEIGHT}
    meta = save(meta, b, w, MODEL_DIR, 'jaga-clf')
    clf = HashedClassifier.load(MODEL_DIR / 'jaga-clf.json')
    dev = calibration_rows(sp['dev'], clf, an, li)
    acc = sum(1 for p, y, _c, _s in dev if max(range(3), key=lambda i: p[i]) == y) / max(len(dev), 1)
    print(f'dev accuracy (model alone, argmax): {acc:.3f} on {len(dev)}')
    t = json.loads((ROOT / 'rules' / 'support' / 'thresholds.json').read_text(encoding='utf-8'))['conformal']
    rows = calibration_rows(sp['calibration'], clf, an, li)
    cells = {}
    for _p, _y, c, _s in rows:
        cells[c] = cells.get(c, 0) + 1
    print('calibration language cells:', cells)
    en = [r for r in rows if r[2] == 'en']
    art = conformal.calibrate(en, 'jaga-clf:' + meta['sha256'][:12], **t)
    art['cells'] = {k: v for k, v in art['cells'].items() if k == 'en|full'}   # English only: no other cell borrows it
    art['status'] = 'ENGLISH BETA: calibrated on the public-data calibration split, English cell only.'
    (MODEL_DIR / 'conformal.json').write_text(json.dumps(art, indent=2) + '\n', encoding='utf-8')
    print('model', meta['sha256'][:12], 'and calibration', art['cells'], 'written to', MODEL_DIR.relative_to(ROOT))
    fa = 0
    for it in n_dev:
        a = an.analyse(it['text'])
        norm = normalise(a.masked, an.sms)
        u = conformal.apply(art, clf.probabilities(norm.cps), li.identify(norm)[0], 'NEW')
        if conformal.CATEGORY_ORDER.index(conformal.final_category(a.category, u)) >= conformal.CATEGORY_ORDER.index('ELEVATED'):
            fa += 1
    print(f'notice dev: {fa}/{len(n_dev)} genuine notices get a warning (rules + AI)')
    return 0


if __name__ == '__main__':
    sys.exit(main())
