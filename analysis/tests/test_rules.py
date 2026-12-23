"""Phase 2 gates on the Python side. Run: python -I -m unittest discover -s analysis/tests"""
import json
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'analysis'))

import golden  # noqa: E402
from jaga import Analyzer  # noqa: E402
from jaga.normalise import normalise  # noqa: E402

AN = Analyzer()


class GoldenSet(unittest.TestCase):
    def test_expected_file_is_current(self):
        """expected.jsonl is the parity contract with Kotlin; it must match this runtime."""
        expected = {}
        for line in golden.EXPECTED.read_text(encoding='utf-8').splitlines():
            row = json.loads(line)
            expected[row.pop('id')] = row
        for case, a in golden.run(AN):
            self.assertEqual(expected[case['id']], a.to_json(), case['id'])

    def test_per_rule_false_alarm_limits(self):
        """REQ-INT-25: every rule stays under its limit on legitimate and chat messages."""
        for rid, (n, total, limit) in golden.per_rule_rates(golden.run(AN), AN.spec).items():
            self.assertLessEqual(n / total, limit, f'{rid}: {n}/{total} over {limit}')

    def test_evidence_quotes_come_from_masked_text(self):
        """REQ-INP-26: every evidence span lies inside the masked text."""
        for case, a in golden.run(AN):
            for s, e, _ in a.evidence:
                self.assertTrue(0 <= s < e <= len(a.masked), case['id'])


class Masking(unittest.TestCase):
    def test_identifiers_are_masked(self):
        a = AN.analyse('Call 012-345 6789, card 4111 1111 1111 1111, acc 1234567890, code 482913, mail a@b.co, see https://x.top/a')
        for raw in ('012-345', '4111', '1234567890', '482913', 'a@b.co', 'x.top'):
            self.assertNotIn(raw, a.masked)
        self.assertEqual(
            a.masked, 'Call [PHONE], card [CARD], acc [ACCOUNT], code [OTP], mail [EMAIL], see [URL]')

    def test_amounts_stay(self):
        self.assertIn('RM2.50', AN.analyse('Pay RM2.50 now').masked)

    def test_short_code_only_near_keyword(self):
        self.assertIn('[OTP]', AN.analyse('Your TAC: 4821').masked)
        self.assertIn('2026', AN.analyse('See you in 2026').masked)


class Normaliser(unittest.TestCase):
    def test_offsets_point_into_masked_text(self):
        src = 'Y\u200bour acc0unt  is S U S P E N D E D, pls'
        n = normalise(src, AN.sms)
        self.assertEqual(n.text, 'your account is suspended, please')
        for s, e in zip(n.starts, n.ends):
            self.assertTrue(0 <= s < e <= len(src))

    def test_homoglyph_and_fullwidth(self):
        self.assertEqual(normalise('b\u0430nk \uff2f\uff34\uff30', AN.sms).text, 'bank otp')


class Negation(unittest.TestCase):
    def test_bank_notice_is_not_a_request(self):
        self.assertEqual(AN.analyse('Never share your TAC with anyone.').rules, [])

    def test_negation_in_earlier_sentence_does_not_block(self):
        self.assertIn('OTP_REQUEST', AN.analyse('Do not worry. Send me the OTP now.').rules)

    def test_tamil_negation_after_verb(self):
        self.assertEqual(AN.analyse('உங்கள் OTP-ஐ பகிர வேண்டாம்').rules, [])


if __name__ == '__main__':
    unittest.main()
