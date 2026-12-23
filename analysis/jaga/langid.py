"""Span-level language identification (REQ-ML-02) and the calibration-cell rule (REQ-ML-15).

Reads rules/spec/langid.json. Works on the normalised masked text and reports spans as
[start, end, lang] in masked code points. It picks a calibration cell and a support badge;
it never changes a category. Kept identical to LangId.kt.
"""
import json
from pathlib import Path

from .normalise import Normalised
from .text import is_cjk, is_word

LANGID_PATH = Path(__file__).resolve().parents[2] / 'rules' / 'spec' / 'langid.json'
CELLS = ['en', 'ms', 'manglish', 'zh', 'ta', 'mixed', 'unk']


def load_langid(path=LANGID_PATH):
    return json.loads(Path(path).read_text(encoding='utf-8'))


def is_tamil(cp: int) -> bool:
    return 0x0B80 <= cp <= 0x0BFF


class LangId:
    def __init__(self, spec=None):
        self.spec = spec or load_langid()
        w = self.spec['words']
        self.lookup = {}
        for lang, key in (('en', 'en'), ('ms', 'ms'), ('particle', 'manglish_particles'), ('ta', 'ta_rom')):
            for word in w[key]:
                self.lookup.setdefault(word, lang)  # first list wins; lists do not overlap
        self.min_share = self.spec['min_share']
        self.dominant_share = self.spec['dominant_share']

    def words(self, norm: Normalised):
        """[(start, end, lang)] per word, start/end in normalised code points."""
        cps, n, out, i = norm.cps, len(norm.cps), [], 0
        while i < n:
            if not is_word(cps[i]):
                i += 1
                continue
            s = i
            if is_cjk(cps[i]):
                while i < n and is_cjk(cps[i]):
                    i += 1
                out.append((s, i, 'zh'))
                continue
            while i < n and is_word(cps[i]) and not is_cjk(cps[i]):
                i += 1
            word = cps[s:i]
            if any(is_tamil(c) for c in word):
                lang = 'ta'
            else:
                lang = self.lookup.get(''.join(map(chr, word)), 'unk')
            out.append((s, i, lang))
        return out

    def identify(self, norm: Normalised):
        """(cell, spans) where spans are [start, end, lang] in MASKED code points."""
        words = self.words(norm)
        counts = {'en': 0, 'ms': 0, 'ta': 0, 'zh': 0, 'particle': 0}
        for _s, _e, lang in words:
            if lang in counts:
                counts[lang] += 1
        spans = []   # unknown words (names, numbers, placeholders) join the span they sit in
        for s, e, lang in words:
            lang = 'manglish' if lang == 'particle' else lang
            ms, me = norm.starts[s], norm.ends[e - 1]
            if spans and (lang == 'unk' or spans[-1][2] == lang):
                spans[-1][1] = me
            elif spans and spans[-1][2] == 'unk':
                spans[-1][1] = me
                spans[-1][2] = lang
            else:
                spans.append([ms, me, lang])
        return self.cell(counts), spans

    def cell(self, counts):
        known = sum(counts.values())
        if known == 0:
            return 'unk'
        latin = counts['en'] + counts['ms'] + counts['particle']
        groups = [latin, counts['ta'], counts['zh']]
        if sum(1 for g in groups if g >= self.min_share * known) >= 2:
            return 'mixed'
        if counts['particle'] > 0 and counts['en'] + counts['ms'] + counts['ta'] + counts['zh'] == 0:
            return 'manglish'
        if counts['particle'] > 0 and counts['en'] + counts['ms'] > 0:
            return 'manglish'
        if counts['en'] >= self.min_share * known and counts['ms'] >= self.min_share * known:
            return 'manglish'
        best = max(('en', 'ms', 'ta', 'zh'), key=lambda k: (counts[k], -('en', 'ms', 'ta', 'zh').index(k)))
        if counts[best] >= self.dominant_share * known:
            return best
        return 'mixed'
