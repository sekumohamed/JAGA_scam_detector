"""Evaluate the ENGLISH BETA second opinion once, on the held-out TEST split of the public data.

  python -I -X utf8 analysis/eval_beta.py     writes docs/EVAL_ENGLISH_BETA.md and analysis/eval_beta.json

Systems compared on the same messages (all see only masked text):
  (a) keyword checker  - a naive baseline: counts words from KEYWORDS below (1 hit: Elevated, 2+: High)
  (b) JAGA rules alone - what the app shows today
  (c) model alone      - the classifier's most likely class (for reference; never shown on its own)
  (d) rules + AI       - what the beta shows: the rules' result, raised to the low end of the calibrated
                         range when that is higher (INT-02: the model can only raise, never lower)
Categories are compared on three levels: No signs (INSUFFICIENT and CAUTION), Elevated, High (HIGH, CRITICAL).
A "warning" is Elevated or above (rules/support/thresholds.json positive_category).

Also runs the 107 synthetic golden cases (written by the build assistant, Malaysian-style): a sanity
check only, NOT evidence of accuracy.
"""
import json
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'analysis'))

from jaga import Analyzer, conformal  # noqa: E402
from jaga.classifier import CLASSES, HashedClassifier  # noqa: E402
from jaga.data import BETA_SALT, BETA_SHARE, external_beta_splits, golden_as_items, load_items, risk  # noqa: E402
from jaga.langid import LangId  # noqa: E402
from jaga.normalise import normalise  # noqa: E402

MODEL = Path(next((x.split('=', 1)[1] for x in sys.argv if x.startswith('--model-dir=')), ROOT / 'rules' / 'model'))
LEVEL = {'INSUFFICIENT': 0, 'CAUTION': 0, 'ELEVATED': 1, 'HIGH': 2, 'CRITICAL': 2}
NAMES = ['No signs', 'Elevated', 'High']
KEYWORDS = ['verify', 'account', 'suspended', 'blocked', 'click', '[url]', 'prize', 'won', 'winner', 'claim', 'urgent',
            'free', 'cash', 'reward', 'bank', 'password', 'otp', 'call now', 'txt', 'reply', 'delivery', 'parcel', 'refund']


def keyword_level(masked):
    t = masked.lower()
    n = sum(1 for k in KEYWORDS if k in t)
    return 0 if n == 0 else 1 if n == 1 else 2


def run(items, an, li, clf, art):
    out = []
    for it in items:
        a = an.analyse(it['text'])
        norm = normalise(a.masked, an.sms)
        cell, _ = li.identify(norm)
        probs = clf.probabilities(norm.cps)
        u = conformal.apply(art, probs, cell, it.get('capture_state', 'NEW'))
        final = conformal.final_category(a.category, u)
        out.append({'truth': LEVEL[risk(it)], 'cell': cell, 'keyword': keyword_level(a.masked), 'rules': LEVEL[a.category],
                    'model': max(range(3), key=lambda i: probs[i]), 'combined': LEVEL[final],
                    'set': u['set'], 'abstain': u['abstain'], 'nudge': conformal.verify_nudge(final, u),
                    'raised': LEVEL[final] > LEVEL[a.category]})
    return out


def metrics(rows, key):
    cm = [[0] * 3 for _ in range(3)]
    for r in rows:
        cm[r['truth']][r[key]] += 1
    per = []
    for c in range(3):
        tp = cm[c][c]
        fp = sum(cm[t][c] for t in range(3)) - tp
        fn = sum(cm[c]) - tp
        p = tp / (tp + fp) if tp + fp else 0.0
        rc = tp / (tp + fn) if tp + fn else 0.0
        per.append({'class': NAMES[c], 'precision': p, 'recall': rc, 'f1': 2 * p * rc / (p + rc) if p + rc else 0.0, 'n': sum(cm[c])})
    legit = [r for r in rows if r['truth'] == 0]
    bad = [r for r in rows if r['truth'] > 0]
    warn_tp = sum(1 for r in bad if r[key] > 0)
    warn_fp = sum(1 for r in legit if r[key] > 0)
    return {'confusion': cm, 'per_class': per,
            'warning_precision': warn_tp / (warn_tp + warn_fp) if warn_tp + warn_fp else 0.0,
            'warning_recall': warn_tp / len(bad) if bad else 0.0,
            'false_alarm_rate_on_legit': warn_fp / len(legit) if legit else 0.0,
            'high_recall_on_scam': sum(1 for r in rows if r['truth'] == 2 and r[key] == 2) / max(1, sum(1 for r in rows if r['truth'] == 2)),
            'accuracy': sum(1 for r in rows if r[key] == r['truth']) / max(1, len(rows))}


def main():
    an, li = Analyzer(), LangId()
    clf = HashedClassifier.load(MODEL / 'jaga-clf.json')
    art = json.loads((MODEL / 'conformal.json').read_text(encoding='utf-8'))
    sp = external_beta_splits([it for it in load_items() if it['provenance']['kind'] == 'external'])
    test = run(sp['test'], an, li, clf, art)
    gold = run(golden_as_items(), an, li, clf, art)
    fresh = run(load_items([ROOT / 'data' / 'synthetic' / 'beta_heldout.jsonl']), an, li, clf, art)
    r5 = next(it for it in golden_as_items() if it['id'] == 'en-l01')
    a5 = an.analyse(r5['text'])
    n5 = normalise(a5.masked, an.sms)
    u5 = conformal.apply(art, clf.probabilities(n5.cps), li.identify(n5)[0], 'NEW')
    systems = {'keyword': 'Keyword checker (baseline)', 'rules': 'JAGA rules alone (today)', 'model': 'Model alone (reference)',
               'combined': 'JAGA: rules + AI, the higher (beta)'}
    res = {'model': clf.meta['sha256'][:12], 'split_salt': BETA_SALT, 'split_share': BETA_SHARE, 'test_n': len(test),
           'test_truth': dict(Counter(NAMES[r['truth']] for r in test)), 'test_cells': dict(Counter(r['cell'] for r in test)),
           'test': {k: metrics(test, k) for k in systems}, 'golden_synthetic': {k: metrics(gold, k) for k in systems},
           'fresh_heldout': {k: metrics(fresh, k) for k in systems},
           'r5_demo': {'rules': a5.category, 'final': conformal.final_category(a5.category, u5), 'range': u5['set'],
                       'nudge': conformal.verify_nudge(conformal.final_category(a5.category, u5), u5)}}
    en = [r for r in test if r['cell'] == 'en']
    hi_in = [r for r in en if r['truth'] == 2 and not r['abstain']]
    res['conformal_en'] = {
        'n': len(en), 'abstained': sum(1 for r in en if r['abstain']),
        'set_coverage': sum(1 for r in en if not r['abstain'] and NAMES_CLS(r['truth']) in r['set']) / max(1, sum(1 for r in en if not r['abstain'])),
        'high_included_when_scam': sum(1 for r in hi_in if 'HIGH' in r['set']) / max(1, len(hi_in)),
        'alpha': art['alpha'], 'alpha_high': art['alpha_high']}
    res['raised_by_ai'] = {'test': sum(1 for r in test if r['raised']), 'test_legit_raised_to_warning':
                           sum(1 for r in test if r['raised'] and r['truth'] == 0 and r['combined'] > 0),
                           'golden': sum(1 for r in gold if r['raised'])}
    res['nudges'] = {'test': sum(1 for r in test if r['nudge']), 'test_legit': sum(1 for r in test if r['nudge'] and r['truth'] == 0)}
    if MODEL != ROOT / 'rules' / 'model':                      # comparing an older model: print only
        for k in systems:
            print(k, 'public', {x: round(res['test'][k][x], 3) for x in ('warning_recall', 'false_alarm_rate_on_legit')},
                  'fresh', {x: round(res['fresh_heldout'][k][x], 3) for x in ('warning_recall', 'false_alarm_rate_on_legit')},
                  'golden', {x: round(res['golden_synthetic'][k][x], 3) for x in ('warning_recall', 'false_alarm_rate_on_legit')})
        print('r5', res['r5_demo'])
        return
    (ROOT / 'analysis' / 'eval_beta.json').write_text(json.dumps(res, indent=2) + '\n', encoding='utf-8')
    write_report(res, systems)
    for k, name in systems.items():
        m = res['test'][k]
        print(f"{name:36} warn P {m['warning_precision']:.3f} R {m['warning_recall']:.3f} false alarms {m['false_alarm_rate_on_legit']:.3f} acc {m['accuracy']:.3f}")
    print('conformal', res['conformal_en'], 'raised', res['raised_by_ai'], 'nudges', res['nudges'])


def NAMES_CLS(level):
    return CLASSES[level]


def pct(x):
    return f'{100 * x:.1f}%'


def write_report(res, systems):
    L = ['# English beta: evaluation on held-out public data (PRIVATE until reviewed)', '',
         f"Model `{res['model']}`. Split fixed before training: salt `{res['split_salt']}`, shares {res['split_share']}, "
         'near-duplicates kept together. The test split was read once, by this script, after training and calibration.', '',
         f"Test messages: {res['test_n']} ({', '.join(f'{k} {v}' for k, v in res['test_truth'].items())}). "
         'Public SMS from the UK, US and India (UCI, Mendeley, Zenodo, IMC 2025), masked, names removed. '
         '**Not Malaysian, not human-written for JAGA: these numbers do not show how JAGA does on Malaysian messages.**', '',
         '## Warnings (Elevated or above)', '', '| System | Precision | Recall | False alarms on normal messages | Scams rated High | Accuracy (3 levels) |',
         '|---|---|---|---|---|---|']
    for k, name in systems.items():
        m = res['test'][k]
        L.append(f"| {name} | {pct(m['warning_precision'])} | {pct(m['warning_recall'])} | {pct(m['false_alarm_rate_on_legit'])} | "
                 f"{pct(m['high_recall_on_scam'])} | {pct(m['accuracy'])} |")
    L += ['', '## Per class, rules + AI (beta)', '', '| Class | Precision | Recall | F1 | n |', '|---|---|---|---|---|']
    for c in res['test']['combined']['per_class']:
        L.append(f"| {c['class']} | {pct(c['precision'])} | {pct(c['recall'])} | {pct(c['f1'])} | {c['n']} |")
    for k in ('rules', 'combined'):
        L += ['', f'## Confusion matrix, {systems[k]} (rows: truth, columns: shown)', '', '| | ' + ' | '.join(NAMES) + ' |', '|---|---|---|---|']
        for i, row in enumerate(res['test'][k]['confusion']):
            L.append(f'| {NAMES[i]} | ' + ' | '.join(str(x) for x in row) + ' |')
    c = res['conformal_en']
    L += ['', '## Calibrated range (English cell)', '',
          f"- Messages in the English cell: {c['n']}; no range given: {c['abstained']}.",
          f"- The true level was inside the range for {pct(c['set_coverage'])} (target at least {pct(1 - c['alpha'])}).",
          f"- For scams, High was inside the range for {pct(c['high_included_when_scam'])} (target at least {pct(1 - c['alpha_high'])}).",
          f"- Messages the AI raised above the rules: {res['raised_by_ai']['test']}; of them, normal messages raised to a warning: "
          f"{res['raised_by_ai']['test_legit_raised_to_warning']}.",
          f"- \"Check before you act\" nudges: {res['nudges']['test']} (on normal messages: {res['nudges']['test_legit']}).",
          f"- Language cells in the test split: {res['test_cells']}. Only the English cell gets a range.",
          '', '## Fresh held-out set (frozen before retraining; 100 genuine notices + 100 scams, fictional, written by the build assistant)', '',
          '| System | Scams caught (warning) | Genuine notices warned (false alarms) | Scams rated High |', '|---|---|---|---|']
    for k, name in systems.items():
        m = res['fresh_heldout'][k]
        L.append(f"| {name} | {pct(m['warning_recall'])} | {pct(m['false_alarm_rate_on_legit'])} | {pct(m['high_recall_on_scam'])} |")
    r5 = res['r5_demo']
    L += ['', f"Demo message R5 (genuine debit alert): rules {r5['rules']}, rules + AI {r5['final']}, range {r5['range']}, nudge {r5['nudge']}.",
          '', '## Synthetic golden set (107, written by the build assistant, Malaysian-style): sanity check only, not evidence', '',
          '| System | Warning precision | Warning recall | False alarms | Accuracy |', '|---|---|---|---|---|']
    for k, name in systems.items():
        m = res['golden_synthetic'][k]
        L.append(f"| {name} | {pct(m['warning_precision'])} | {pct(m['warning_recall'])} | {pct(m['false_alarm_rate_on_legit'])} | {pct(m['accuracy'])} |")
    L += [f"\nThe AI raised {res['raised_by_ai']['golden']} golden messages above the rules.", '',
          '## Keyword checker baseline', '', 'Counts these words in the masked text: ' + ', '.join(f'`{k}`' for k in KEYWORDS) +
          '. One hit: Elevated; two or more: High.', '']
    (ROOT / 'docs' / 'EVAL_ENGLISH_BETA.md').write_text('\n'.join(L), encoding='utf-8')


if __name__ == '__main__':
    main()
