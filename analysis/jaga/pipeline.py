"""Steps 2-5 of the pipeline, rules only (Phase 2). Kept identical to Analyzer.kt / RuleEngine.kt."""
import json
from dataclasses import dataclass, field
from pathlib import Path

from .features import Detector, Extracted
from .normalise import normalise
from .text import is_cjk, is_word

TERMINATORS = set('.!?\n\u3002\uff01\uff1f')
CATEGORIES = ['INSUFFICIENT', 'CAUTION', 'ELEVATED', 'HIGH', 'CRITICAL']
SPEC_PATH = Path(__file__).resolve().parents[2] / 'rules' / 'spec' / 'jaga-rules.json'


def load_spec(path=SPEC_PATH):
    return json.loads(Path(path).read_text(encoding='utf-8'))


@dataclass
class Analysis:
    masked: str
    features: list
    category: str
    rules: list                                   # fired rule ids, spec order
    evidence: list = field(default_factory=list)  # [start, end, rule_id] in masked code points
    signals: list = field(default_factory=list)   # [start, end, lexicon] warning-sign words; never change the category

    def to_json(self):
        return {'masked': self.masked, 'features': self.features, 'category': self.category,
                'rules': self.rules, 'evidence': self.evidence, 'signals': self.signals}


class Analyzer:
    def __init__(self, spec=None):
        self.spec = spec or load_spec()
        self.detector = Detector(self.spec)
        self.sms = self.spec['detectors']['sms_speak']
        self.rules = self.spec['rules']
        self.lexicons = {}
        for name, phrases in self.spec['lexicons'].items():
            seen = []
            for p in phrases:
                prefix = p.endswith('*')
                body = normalise(p[:-1] if prefix else p, self.sms).cps
                entry = (tuple(body), prefix)
                if body and entry not in seen:
                    seen.append(entry)
            self.lexicons[name] = seen

    # ---- public ----
    def analyse(self, raw: str) -> Analysis:
        return self.evaluate(self.detector.extract(raw))

    def evaluate(self, ex: Extracted) -> Analysis:
        norm = normalise(ex.masked, self.sms)
        cache = {}

        def lex_hits(name):
            if name not in cache:
                cache[name] = self._find(name, norm)
            return cache[name]

        def hits(cond):
            if 'lex' in cond:
                return lex_hits(cond['lex'])
            if 'feature' in cond:
                return sorted(set(ex.feature_hits(cond['feature'])))
            return sorted({h for c in cond['any'] for h in hits(c)})

        fired, evidence, best = [], [], 0
        for rule in self.rules:
            chosen = self._match(rule, hits, lex_hits, ex.masked)
            if chosen is None:
                continue
            fired.append(rule['id'])
            best = max(best, CATEGORIES.index(rule['category']))
            for s, e in sorted(set(chosen)):
                evidence.append([s, e, rule['id']])
        evidence.sort(key=lambda x: (x[0], x[1], x[2]))
        signals = sorted([s, e, name] for name in self.spec.get('signal_lexicons', []) for s, e in lex_hits(name))
        return Analysis(ex.masked, ex.features, CATEGORIES[best], fired, evidence, signals)

    # ---- internals ----
    def _find(self, name, norm):
        cps, n = norm.cps, len(norm.cps)
        found = set()
        for body, prefix in self.lexicons[name]:
            m = len(body)
            first, last = body[0], body[-1]
            check_start = is_word(first) and not is_cjk(first)
            check_end = (not prefix) and is_word(last) and not is_cjk(last)
            for i in range(0, n - m + 1):
                if cps[i] != first or tuple(cps[i:i + m]) != body:
                    continue
                if check_start and i > 0 and is_word(cps[i - 1]):
                    continue
                if check_end and i + m < n and is_word(cps[i + m]):
                    continue
                found.add((norm.starts[i], norm.ends[i + m - 1]))
        return sorted(found)

    @staticmethod
    def _match(rule, hits, lex_hits, masked):
        conds = rule['all']
        lists = [hits(c) for c in conds]
        if any(not h for h in lists):
            return None
        window = rule.get('window')
        for anchor in lists[0]:
            chosen = [anchor]
            ok = True
            for other in lists[1:]:
                best = None
                for h in other:
                    d = abs(h[0] - anchor[0])
                    if window is not None and d > window:
                        continue
                    if best is None or d < best[0] or (d == best[0] and h[0] < best[1][0]):
                        best = (d, h)
                if best is None:
                    ok = False
                    break
                chosen.append(best[1])
            if not ok:
                continue
            if Analyzer._blocked(rule, chosen, lex_hits, masked):
                continue
            return chosen
        return None

    @staticmethod
    def _blocked(rule, chosen, lex_hits, masked):
        """A negation blocks the rule when it sits near the matched words in the same sentence."""
        start = min(h[0] for h in chosen)
        end = max(h[1] for h in chosen)

        def same_sentence(a, b):
            return not any(ch in TERMINATORS for ch in masked[a:b])

        for near in rule.get('none_near', []):
            for h in lex_hits(near['lex']):
                if 'before' in near and start - near['before'] <= h[0] < end and same_sentence(h[1], start):
                    return True
                if 'after' in near and start <= h[0] < end + near['after'] and same_sentence(end, h[0]):
                    return True
        return False
