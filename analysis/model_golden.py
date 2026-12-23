"""Golden expectations for the model layer: language cell and spans, classifier probabilities,
conformal result and final category, for every golden case (REQ-ARC-03).

  python -I -X utf8 analysis/model_golden.py --write   rewrite rules/golden/expected_model.jsonl

Uses the PARITY FIXTURE (analysis/fixtures/model), which says nothing about accuracy. Kotlin's
ModelParityTest must reproduce this file: probabilities within 1e-9, everything else exactly.
"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'analysis'))

import golden  # noqa: E402
from jaga import Analyzer, conformal  # noqa: E402
from jaga.classifier import HashedClassifier  # noqa: E402
from jaga.langid import LangId  # noqa: E402
from jaga.normalise import normalise  # noqa: E402

FIXTURE = ROOT / 'analysis' / 'fixtures' / 'model'
EXPECTED = ROOT / 'rules' / 'golden' / 'expected_model.jsonl'


def run():
    an, li = Analyzer(), LangId()
    clf = HashedClassifier.load(FIXTURE / 'fixture.json')
    art = json.loads((FIXTURE / 'conformal.json').read_text(encoding='utf-8'))
    out = []
    for case in golden.load_cases():
        a = an.analyse(case['text'])
        norm = normalise(a.masked, an.sms)
        cell, spans = li.identify(norm)
        probs = clf.probabilities(norm.cps)
        row = {'id': case['id'], 'lang_cell': cell, 'spans': spans, 'probs': probs}
        for state in ('NEW', 'TRUNCATED'):
            u = conformal.apply(art, probs, cell, state)
            final = conformal.final_category(a.category, u)
            row[state] = {'set': u['set'], 'low': u['low'], 'high': u['high'], 'abstain': u['abstain'], 'cell': u['cell'],
                          'final': final, 'nudge': conformal.verify_nudge(final, u)}
        out.append(row)
    return out


def main():
    rows = run()
    cells = {}
    for r in rows:
        cells[r['lang_cell']] = cells.get(r['lang_cell'], 0) + 1
    raised = sum(1 for r, c in zip(rows, golden.load_cases()) if r['NEW']['final'] != Analyzer().analyse(c['text']).category)
    print('language cells:', cells, '| categories raised by the fixture model:', raised)
    if '--write' in sys.argv:
        EXPECTED.write_text(''.join(json.dumps(r, ensure_ascii=False) + '\n' for r in rows), encoding='utf-8')
        print('wrote', EXPECTED.relative_to(ROOT))


if __name__ == '__main__':
    main()
