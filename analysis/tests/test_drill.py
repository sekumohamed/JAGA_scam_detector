"""Scam Drill gates on the Python side (REQ-DRL-03, DRL-08, DRL-14). Run: python -I -X utf8 analysis/tests/test_drill.py"""
import json
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'analysis'))

import drill_check  # noqa: E402
from jaga import Analyzer  # noqa: E402

DRILL = drill_check.load()
RESULTS = drill_check.analyse_all(DRILL, Analyzer())


class DrillGates(unittest.TestCase):
    def test_scenarios_are_well_formed_and_fictional(self):
        """Every node reachable, a three-decision path, both languages, fictional names, dead links."""
        self.assertEqual([], drill_check.problems(DRILL))

    def test_first_two_scenarios_present(self):
        """DRL-02: fake police and family emergency from a new number come first, then the rest (TBD-14)."""
        self.assertEqual(['fake_police', 'family_new_number', 'parcel', 'job', 'investment', 'romance', 'mule'],
                         [s['id'] for s in DRILL['scenarios']])

    def test_expected_file_is_current(self):
        """expected.json is what the coach on the phone must show; Kotlin reproduces it exactly."""
        expected = json.loads(drill_check.EXPECTED.read_text(encoding='utf-8'))
        self.assertEqual(expected, json.loads(json.dumps(RESULTS)))

    def test_every_line_in_every_language_is_analysed(self):
        n = sum(1 for _ in drill_check.lines(DRILL)) * len(DRILL['languages'])
        self.assertEqual(n, len(RESULTS))

    def test_tactic_maps_name_real_rules_and_lexicons(self):
        spec = Analyzer().spec
        self.assertEqual(sorted(r['id'] for r in spec['rules']), sorted(DRILL['rule_tactics']))
        for lex in DRILL['lexicon_tactics']:
            self.assertIn(lex, spec['signal_lexicons'])
        for tactics in list(DRILL['rule_tactics'].values()) + list(DRILL['lexicon_tactics'].values()):
            for t in tactics:
                self.assertIn(t, DRILL['tactics'])

    def test_gaps_are_classified(self):
        """A miss is a language gap only when another language covers the same line."""
        for line_id, lang, tactic, kind in drill_check.gaps(DRILL, RESULTS):
            others = [RESULTS[f'{line_id}|{o}']['covered'] for o in DRILL['languages'] if o != lang]
            self.assertEqual(kind == 'language', any(tactic in c for c in others))


if __name__ == '__main__':
    unittest.main()
