"""The study kit: balanced blocks, no answers on participant sheets, and scoring on a made-up filled sheet."""
import csv
import io
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'analysis'))

import study_score  # noqa: E402

STUDY = ROOT / 'docs' / 'study'


def read(name):
    with (STUDY / name).open(encoding='utf-8') as f:
        return list(csv.DictReader(f))


HAVE_KEYS = (STUDY / 'key_en.csv').exists() and (STUDY / 'stimuli_en.csv').exists()


class StudyKit(unittest.TestCase):
    @unittest.skipUnless(HAVE_KEYS, 'message sheets and answer keys are held back until the study is done')
    def test_blocks_are_balanced_and_sheets_hide_the_answers(self):
        for lang in ('en', 'ms'):
            key, stim = read(f'key_{lang}.csv'), read(f'stimuli_{lang}.csv')
            self.assertEqual([r['stimulus_id'] for r in key], [r['stimulus_id'] for r in stim])
            for blk in 'AB':
                truths = sorted(r['truth'] for r in key if r['block'] == blk)
                self.assertEqual(truths, ['genuine'] * 4 + ['scam'] * 4)
            self.assertEqual(set(stim[0]), {'stimulus_id', 'block', 'message'})
            for r in stim:                                   # neutral ids, fictional links only
                self.assertRegex(r['stimulus_id'], rf'^{lang.upper()}-[AB]\d$')
                for url in [w for w in r['message'].split() if w.startswith('http')]:
                    self.assertIn('.invalid', url)

    def test_counterbalancing_has_four_equal_arms(self):
        arms = [(r['order'], r['jaga_block']) for r in read('schedule.csv')]
        self.assertEqual(len(set(arms)), 4)
        self.assertEqual(len({arms.count(a) for a in set(arms)}), 1)

    @unittest.skipUnless(HAVE_KEYS, 'message sheets and answer keys are held back until the study is done')
    def test_scoring_a_made_up_sheet(self):
        key = read('key_en.csv')
        rows = []
        for p in ('T1', 'T2'):
            for k in key:
                cond = 'with' if k['block'] == 'A' else 'without'
                right = cond == 'with' or k['truth'] == 'genuine'     # made up: wrong on scams without JAGA
                rows.append({'participant_code': p, 'language': 'en', 'stimulus_id': k['stimulus_id'], 'condition': cond,
                             'decision': k['truth'] if right else 'genuine', 'action': 'safe' if right else 'unsafe',
                             'seconds': '10' if cond == 'with' else '6'})
        per, person, problems = study_score.score(rows)
        self.assertEqual(problems, [])
        self.assertEqual(sum(per[('en', 'with')]['done']), 16)
        self.assertEqual(sum(per[('en', 'without')]['done']), 8)
        out = study_score.table(per, person)
        self.assertIn('| en | with JAGA | 16 | 100% | 100% | 100% | 10 |', out)
        self.assertIn('| en | without JAGA | 16 | 50% | 0% | 50% | 6 |', out)
        self.assertIn('+50 points', out)


if __name__ == '__main__':
    unittest.main()
