"""Train the compact classifier and calibrate it (REQ-INT-01/05, ML-14).

  python -I -X utf8 analysis/train_classifier.py            train on data/items train split,
                                                             calibrate on the calibration split
  python -I -X utf8 analysis/train_classifier.py --fixture  build the PARITY FIXTURE from the
                                                             synthetic golden set (never shipped)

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
from jaga.data import assign, golden_as_items, load_items, problems, risk  # noqa: E402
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


def train(items, an, status, trained_on, buckets=BUCKETS):
    rows = encode(items, an, buckets)
    y = [CLASSES.index(risk(it)) for it in items]
    W, b = fit(rows, y, len(CLASSES), buckets)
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
    args = ap.parse_args()
    an, li = Analyzer(), LangId()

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


if __name__ == '__main__':
    sys.exit(main())
