"""Run the golden set through the Python runtime.

  python -I analysis/golden.py          report per-rule false alarms and recall
  python -I analysis/golden.py --write  also rewrite rules/golden/expected.jsonl

expected.jsonl is what the Kotlin runtime must reproduce exactly (REQ-ARC-03).
The cases are synthetic, written for development (dev split), fictional entities only.
"""
import json
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'analysis'))

from jaga import Analyzer  # noqa: E402

CASES = ROOT / 'rules' / 'golden' / 'cases.jsonl'
EXPECTED = ROOT / 'rules' / 'golden' / 'expected.jsonl'


def load_cases():
    return [json.loads(line) for line in CASES.read_text(encoding='utf-8').splitlines() if line.strip()]


def run(analyzer=None):
    analyzer = analyzer or Analyzer()
    return [(c, analyzer.analyse(c['text'])) for c in load_cases()]


def per_rule_rates(results, spec):
    negatives = [a for c, a in results if c['label'] != 'scam']
    fired = Counter(r for a in negatives for r in a.rules)
    return {rule['id']: (fired[rule['id']], len(negatives), rule['fp_limit']) for rule in spec['rules']}


def main():
    analyzer = Analyzer()
    results = run(analyzer)
    if '--write' in sys.argv:
        with EXPECTED.open('w', encoding='utf-8', newline='\n') as f:
            for c, a in results:
                f.write(json.dumps({'id': c['id'], **a.to_json()}, ensure_ascii=False) + '\n')
        print(f'wrote {EXPECTED.relative_to(ROOT)} ({len(results)} cases)')

    print('\nper-rule false alarms on legitimate + chat messages')
    for rid, (n, total, limit) in per_rule_rates(results, analyzer.spec).items():
        flag = 'FAIL' if n / total > limit else 'ok'
        print(f'  {rid:28} {n:2}/{total}  limit {limit:.0%}  {flag}')

    print('\nby case')
    for c, a in results:
        print(f"  {c['id']:7} {c['label']:5} {a.category:12} {','.join(a.rules)}")

    scams = [a for c, a in results if c['label'] == 'scam']
    caught = sum(1 for a in scams if a.category != 'INSUFFICIENT')
    print(f'\nscams flagged (any category above INSUFFICIENT): {caught}/{len(scams)}')
    by_lang = Counter()
    hit_lang = Counter()
    for c, a in results:
        if c['label'] == 'scam':
            by_lang[c['lang']] += 1
            hit_lang[c['lang']] += a.category != 'INSUFFICIENT'
    for lang in sorted(by_lang):
        print(f'  {lang:9} {hit_lang[lang]}/{by_lang[lang]}')


if __name__ == '__main__':
    main()
