"""Phase 4 checks: splits, provenance, conformal guarantees, safety floor, pre-registered thresholds.

  python -I -X utf8 -m unittest discover -s analysis/tests
"""
import hashlib
import json
import random
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'analysis'))

from jaga import conformal  # noqa: E402
from jaga.data import assign, family_split, golden_as_items, problems  # noqa: E402

def item(i, fam, kind, label='scam', lang='en'):
    prov = {'kind': kind}
    if kind == 'human':
        prov['author_role'] = 'fluent_volunteer'
    if kind == 'synthetic':
        prov['generator'] = 'test'
    if kind == 'mutated':
        prov.update(parent_id='x', mutator='homoglyph')
    return {'id': str(i), 'family_id': fam, 'text': 't', 'label': label, 'lang': lang, 'provenance': prov, 'fictional': True}


class Splits(unittest.TestCase):
    def test_family_stays_together_and_heldout_is_human_only(self):
        items = []
        for f in range(400):
            for k, kind in enumerate(('human', 'synthetic', 'mutated')):
                items.append(item(f'{f}-{k}', f'fam{f}', kind))
        out = assign(items)
        where = {}
        for s in ('train', 'dev', 'calibration', 'test'):
            for it in out[s]:
                where.setdefault(it['family_id'], set()).add(s)
                if s != 'train':
                    self.assertEqual(it['provenance']['kind'], 'human', it)
        self.assertTrue(all(len(v) == 1 for v in where.values()))
        self.assertTrue(all(it['provenance']['kind'] != 'human' for it in out['dropped']))
        shares = {s: sum(1 for f in range(400) if family_split(f'fam{f}') == s) / 400 for s in ('train', 'dev', 'calibration', 'test')}
        self.assertTrue(0.4 < shares['train'] < 0.6, shares)

    def test_split_is_stable(self):
        self.assertEqual(family_split('fam-a'), family_split('fam-a'))

    def test_provenance_rules(self):
        self.assertEqual(problems(item(1, 'f', 'human')), [])
        bad = item(2, 'f', 'synthetic')
        del bad['provenance']['generator']
        self.assertTrue(problems(bad))
        bad = item(3, 'f', 'human')
        bad['fictional'] = False
        self.assertTrue(problems(bad))
        self.assertTrue(all(not problems(it) for it in golden_as_items()))


class Conformal(unittest.TestCase):
    def synth(self, n, seed):
        """Exchangeable fake model outputs; the guarantee holds for ANY model."""
        rnd = random.Random(seed)
        rows = []
        for _ in range(n):
            y = rnd.randrange(3)
            raw = [rnd.random() for _ in range(3)]
            raw[y] += rnd.random() * 1.5
            s = sum(raw)
            rows.append(([r / s for r in raw], y, 'en', 'NEW'))
        return rows

    def test_coverage_and_high_risk_control(self):
        cover = high_in = high_n = total = 0
        for seed in range(20):
            rows = self.synth(1200, seed)
            art = conformal.calibrate(rows[:600], 'm', alpha=0.1, alpha_high=0.1, min_cell=30)
            for probs, y, lang, state in rows[600:]:
                u = conformal.apply(art, probs, lang, state)
                total += 1
                cover += conformal.CLASSES[y] in u['set']
                if y == 2:
                    high_n += 1
                    high_in += 'HIGH' in u['set']
        self.assertGreaterEqual(cover / total, 0.88)          # 1 - alpha, minus sampling noise
        self.assertGreaterEqual(high_in / high_n, 0.88)       # 1 - alpha_high

    def test_small_cell_merges_up_and_truncated_never_borrows(self):
        rows = self.synth(200, 1)
        rows += [(p, y, 'ta', 'NEW') for p, y, _l, _s in self.synth(5, 2)]
        art = conformal.calibrate(rows, 'm', min_cell=30)
        self.assertNotIn('ta|full', art['cells'])
        self.assertEqual(conformal.apply(art, [0.2, 0.3, 0.5], 'ta', 'NEW')['cell'], '*|full')
        u = conformal.apply(art, [0.2, 0.3, 0.5], 'en', 'TRUNCATED')
        self.assertEqual(u['abstain'], 'TRUNCATED_NOT_CALIBRATED')
        self.assertEqual(conformal.apply(art, [0.2, 0.3, 0.5], 'unk', 'NEW')['abstain'], 'UNUSUAL_LANGUAGE')
        self.assertEqual(conformal.apply(None, [0.2, 0.3, 0.5], 'en', 'NEW')['abstain'], 'NO_CALIBRATION')

    def test_model_never_lowers_a_category(self):
        art = conformal.calibrate(self.synth(300, 3), 'm', min_cell=30)
        for floor in conformal.CATEGORY_ORDER:
            for probs in ([0.98, 0.01, 0.01], [0.01, 0.01, 0.98], [0.34, 0.33, 0.33]):
                u = conformal.apply(art, probs, 'en', 'NEW')
                final = conformal.final_category(floor, u)
                self.assertGreaterEqual(conformal.CATEGORY_ORDER.index(final), conformal.CATEGORY_ORDER.index(floor))


class Registered(unittest.TestCase):
    def test_thresholds_frozen(self):
        raw = (ROOT / 'rules' / 'support' / 'thresholds.json').read_bytes()
        recorded = (ROOT / 'rules' / 'support' / 'thresholds.sha256').read_text(encoding='ascii').split()[0]
        self.assertEqual(hashlib.sha256(raw.replace(b'\r\n', b'\n')).hexdigest(), recorded,
                         'thresholds.json changed: thresholds may not change after results exist (ML-09)')

    def test_matrix_makes_no_claim_without_human_test_data(self):
        m = json.loads((ROOT / 'rules' / 'support' / 'language_matrix.json').read_text(encoding='utf-8'))
        for row in m['languages']:
            if row['human_test_items'] == 0:
                self.assertEqual(row['tier'], 'Unsupported', row)
                self.assertIsNone(row['metrics'], row)
            if row['tier'] == 'Supported':
                self.assertGreaterEqual(row['human_test_items'], m['thresholds']['supported']['min_human_test_items'])


if __name__ == '__main__':
    unittest.main()
