"""Compact on-device classifier: hashed character n-grams + multinomial logistic regression.

This is the Tier 1 baseline of REQ-INT-01. It is small (a few hundred KB), needs no tokenizer
and can be reproduced exactly in Kotlin (HashedClassifier.kt), so the golden-set parity gate
(REQ-ARC-03) holds. A multilingual encoder (analysis/encoder/) may replace it once human-written
dev data exists to choose one (REQ-ML-05).

Input is the NORMALISED MASKED text: raw text never reaches the model. Inference is plain
Python in a fixed order so both runtimes add the same doubles in the same order.
"""
import hashlib
import json
import math
import struct
from pathlib import Path

from .normalise import normalise
from .text import is_word

CLASSES = ['INSUFFICIENT', 'ELEVATED', 'HIGH']   # the model's ordered risk classes
FNV_OFFSET, FNV_PRIME, MASK32 = 0x811C9DC5, 0x01000193, 0xFFFFFFFF


def fnv1a(values) -> int:
    """32-bit FNV-1a over 32-bit little-endian integers."""
    h = FNV_OFFSET
    for v in values:
        for shift in (0, 8, 16, 24):
            h ^= (v >> shift) & 0xFF
            h = (h * FNV_PRIME) & MASK32
    return h


def features(cps, ngrams, buckets):
    """Sorted [(bucket, weight)]: char n-grams over the normalised text (spaces collapsed,
    padded with one space) plus whole words, counted, then L2-normalised."""
    seq = [0x20]
    for c in cps:
        c = c if is_word(c) or c in (0x5B, 0x5D) else 0x20   # keep [PLACEHOLDER] brackets
        if not (c == 0x20 and seq[-1] == 0x20):
            seq.append(c)
    if seq[-1] != 0x20:
        seq.append(0x20)
    counts = {}
    for n in ngrams:
        for i in range(0, len(seq) - n + 1):
            b = fnv1a([n] + seq[i:i + n]) % buckets
            counts[b] = counts.get(b, 0) + 1
    i = 0
    while i < len(seq):                                       # whole words, tag 0x57 ('W')
        if seq[i] == 0x20:
            i += 1
            continue
        s = i
        while i < len(seq) and seq[i] != 0x20:
            i += 1
        b = fnv1a([0x57] + seq[s:i]) % buckets
        counts[b] = counts.get(b, 0) + 1
    norm = math.sqrt(sum(v * v for v in counts.values())) or 1.0
    return [(b, counts[b] / norm) for b in sorted(counts)]


class HashedClassifier:
    """Loads rules/model/<name>.json plus its float32 weight file."""

    def __init__(self, meta: dict, weights: list, bias: list):
        self.meta = meta
        self.ngrams = meta['ngrams']
        self.buckets = meta['buckets']
        self.classes = meta['classes']
        self.k = len(self.classes)
        self.w = weights        # flat, bucket-major: w[b * k + c]
        self.b = bias

    @classmethod
    def load(cls, meta_path):
        meta_path = Path(meta_path)
        meta = json.loads(meta_path.read_text(encoding='utf-8'))
        raw = (meta_path.parent / meta['weights']).read_bytes()
        if hashlib.sha256(raw).hexdigest() != meta['sha256']:
            raise ValueError('weights do not match their hash')
        floats = list(struct.unpack('<%df' % (len(raw) // 4), raw))
        k = len(meta['classes'])
        return cls(meta, floats[k:], floats[:k])            # file: k biases, then weights

    def probabilities(self, cps):
        logits = [float(x) for x in self.b]
        for bucket, v in features(cps, self.ngrams, self.buckets):
            base = bucket * self.k
            for c in range(self.k):
                logits[c] += self.w[base + c] * v
        top = max(logits)
        exps = [math.exp(z - top) for z in logits]
        total = sum(exps)
        return [e / total for e in exps]

    def predict_masked(self, masked: str, sms_speak: dict):
        return self.probabilities(normalise(masked, sms_speak).cps)


def save(meta: dict, bias, weights, directory: Path, name: str):
    """Writes <name>.bin (float32 LE: biases then weights) and <name>.json with its hash."""
    directory.mkdir(parents=True, exist_ok=True)
    raw = struct.pack('<%df' % (len(bias) + len(weights)), *bias, *weights)
    (directory / f'{name}.bin').write_bytes(raw)
    meta = {**meta, 'weights': f'{name}.bin', 'sha256': hashlib.sha256(raw).hexdigest()}
    (directory / f'{name}.json').write_text(json.dumps(meta, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    return meta
