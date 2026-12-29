"""Score a filled task-completion study sheet (docs/STUDY_KIT.md).

  python -I -X utf8 analysis/study_score.py path/to/filled_scoring_sheet.csv

Per language and condition (without JAGA / with JAGA): correct decisions (scam called scam, genuine called
genuine; "unsure" counts as not correct), safe actions on scams, task completion (correct decision AND, on a
scam, a safe action), median seconds per message. Then the paired difference per participant (with minus
without) with a 95% bootstrap interval. Prints a Markdown table; writes nothing. A pilot of a few people per
language shows direction only: the interval says how unsure the result still is.
"""
import csv
import random
import statistics
import sys
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
STUDY = ROOT / 'docs' / 'study'


def key(lang):
    with (STUDY / f'key_{lang}.csv').open(encoding='utf-8') as f:
        return {r['stimulus_id']: r['truth'] for r in csv.DictReader(f)}


def score(rows):
    keys = {}
    per = defaultdict(lambda: defaultdict(list))            # (lang, condition) -> measure -> values
    person = defaultdict(lambda: defaultdict(list))         # (lang, participant) -> condition -> completion
    problems = []
    for i, r in enumerate(rows, 2):
        lang = r['language'].strip()
        if lang not in keys:
            keys[lang] = key(lang)
        truth = keys[lang].get(r['stimulus_id'].strip())
        cond = r['condition'].strip()
        if truth is None or cond not in ('without', 'with'):
            problems.append(f'row {i}: unknown stimulus or condition')
            continue
        decision = r['decision'].strip().lower()
        correct = decision == truth
        safe = r['action'].strip().lower() == 'safe'
        done = correct and (safe or truth == 'genuine')
        g = per[(lang, cond)]
        g['correct'].append(correct)
        g['done'].append(done)
        if truth == 'scam':
            g['safe_on_scam'].append(safe)
        if r['seconds'].strip():
            g['seconds'].append(float(r['seconds']))
        person[(lang, r['participant_code'].strip())][cond].append(done)
    return per, person, problems


def boot(diffs, n=2000, seed=1):
    if not diffs:
        return (0.0, 0.0)
    r = random.Random(seed)
    means = sorted(statistics.mean(r.choice(diffs) for _ in diffs) for _ in range(n))
    return means[int(0.025 * n)], means[int(0.975 * n) - 1]


def table(per, person):
    rate = lambda xs: f'{100 * sum(xs) / len(xs):.0f}%' if xs else '-'
    out = ['| Language | Condition | Messages | Correct decisions | Safe action on scams | Task completed | Median seconds |',
           '|---|---|---|---|---|---|---|']
    for (lang, cond) in sorted(per, key=lambda k: (k[0], k[1] != 'without')):
        g = per[(lang, cond)]
        med = f"{statistics.median(g['seconds']):.0f}" if g['seconds'] else '-'
        out.append(f"| {lang} | {cond} JAGA | {len(g['correct'])} | {rate(g['correct'])} | {rate(g['safe_on_scam'])} | {rate(g['done'])} | {med} |")
    out += ['', '| Language | Participants | Task completed, with minus without (mean) | 95% interval |', '|---|---|---|---|']
    for lang in sorted({k[0] for k in person}):
        diffs = [statistics.mean(c['with']) - statistics.mean(c['without'])
                 for (l, _), c in person.items() if l == lang and c['with'] and c['without']]
        lo, hi = boot(diffs)
        mean = statistics.mean(diffs) if diffs else 0.0
        out.append(f'| {lang} | {len(diffs)} | {100 * mean:+.0f} points | {100 * lo:+.0f} to {100 * hi:+.0f} |')
    return '\n'.join(out)


def main():
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    with Path(sys.argv[1]).open(encoding='utf-8') as f:
        rows = list(csv.DictReader(f))
    per, person, problems = score(rows)
    for p in problems:
        print('warning:', p)
    print(table(per, person))


if __name__ == '__main__':
    main()
