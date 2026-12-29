"""Dataset rules (REQ-ML-01, ML-14, DAT-01..09), including external public data (28 Dec 2026)."""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from jaga.data import assign, problems  # noqa: E402

EXT = {'id': 'ext-uci-00001', 'family_id': 'ext-abc', 'text': 'Call [PHONE] now to claim', 'label': 'suspicious', 'lang': 'en',
       'provenance': {'kind': 'external', 'source': 'UCI', 'licence': 'CC BY 4.0', 'masked_by': 'JAGA rules x'}, 'fictional': False}


class ExternalData(unittest.TestCase):
    def test_external_items_are_valid_only_with_source_licence_and_masking(self):
        self.assertEqual(problems(EXT), [])
        bad = {**EXT, 'provenance': {'kind': 'external', 'source': 'UCI'}}
        self.assertTrue(problems(bad))
        self.assertTrue(problems({**EXT, 'fictional': True}))

    def test_external_items_go_to_train_only_and_never_count_as_human(self):
        items = [{**EXT, 'id': f'e{i}', 'family_id': f'ext-{i}'} for i in range(200)]
        s = assign(items)
        self.assertEqual(len(s['train']), 200)
        for split in ('dev', 'calibration', 'test', 'dropped'):
            self.assertEqual(s[split], [])
        self.assertEqual(sum(1 for it in s['train'] if it['provenance']['kind'] == 'human'), 0)

    def test_human_items_still_need_to_be_fictional(self):
        h = {**EXT, 'provenance': {'kind': 'human', 'author_role': 'team'}, 'fictional': False}
        self.assertTrue(problems(h))


if __name__ == '__main__':
    unittest.main()
