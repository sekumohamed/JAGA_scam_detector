"""Scam Drill checks (REQ-DRL-03, DRL-04, DRL-08, DRL-14).

  python -I -X utf8 analysis/drill_check.py          report per line and language
  python -I -X utf8 analysis/drill_check.py --write  also rewrite rules/drill/expected.json

Every authored line, in every language, goes through the real analyser. The coach on the phone
shows only what the Kotlin analyser returns for that line; expected.json is the contract that the
Kotlin runtime must reproduce exactly (DrillParityTest), so the coach and this report agree.

A tagged tactic that no fired rule covers is a gap. It is a LANGUAGE gap when the same line is
covered in another language, and a RULE gap when no language covers it. The coach shows both.
"""
import json
import re
import sys
from collections import deque
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'analysis'))

from jaga import Analyzer  # noqa: E402

SCENARIOS = ROOT / 'rules' / 'drill' / 'scenarios.json'
EXPECTED = ROOT / 'rules' / 'drill' / 'expected.json'

# DRL-08: no real institution may appear in drill text. Detection lexicons may name them; drills may not.
REAL_NAMES = ['pdrm', 'polis diraja', 'royal malaysia', 'lhdn', 'bank negara', 'bnm', 'mcmc', 'sprm', 'macc',
              'maybank', 'cimb', 'public bank', 'rhb', 'hong leong', 'ambank', 'bank islam', 'bsn', 'affin',
              'pos laju', 'poslaju', 'j&t', 'shopee', 'lazada', 'touch n go', "touch 'n go", 'tng', 'grab']
URL = re.compile(r'(?:https?://|www\.)[^\s]+', re.I)
PHONE_DIGITS = re.compile(r'\+?[0-9][0-9 \-]{7,}[0-9]')


def load():
    return json.loads(SCENARIOS.read_text(encoding='utf-8'))


def lines(drill):
    for sc in drill['scenarios']:
        for node_id, node in sc['nodes'].items():
            for line in node.get('lines', []):
                yield sc, node_id, line


def analyse_all(drill, analyzer=None):
    """{"<line id>|<lang>": analysis + covered tactics} for every line and language."""
    analyzer = analyzer or Analyzer()
    out = {}
    for _sc, _node, line in lines(drill):
        for lang in drill['languages']:
            a = analyzer.analyse(line['text'][lang]).to_json()
            by_rule = sorted({t for r in a["rules"] for t in drill["rule_tactics"].get(r, [])})
            by_signal = sorted({t for _s, _e, lex in a["signals"] for t in drill["lexicon_tactics"].get(lex, [])})
            out[f"{line['id']}|{lang}"] = {**a, "rule_tactics": by_rule, "signal_tactics": by_signal,
                                              "covered": sorted(set(by_rule) | set(by_signal))}
    return out


def gaps(drill, results):
    """[(line id, lang, tactic, 'language'|'rule')] for every tagged tactic the analyser missed."""
    found = []
    for _sc, _node, line in lines(drill):
        for lang in drill['languages']:
            covered = set(results[f"{line['id']}|{lang}"]['covered'])
            for t in line['tactics']:
                if t in covered:
                    continue
                elsewhere = any(t in results[f"{line['id']}|{o}"]['covered'] for o in drill['languages'] if o != lang)
                found.append((line['id'], lang, t, 'language' if elsewhere else 'rule'))
    return found


def problems(drill):
    """Authoring errors. An empty list means the scenario graph is well formed and fictional."""
    errs = []
    langs = drill['languages']
    ids = set()
    for sc in drill['scenarios']:
        nodes = sc['nodes']
        if sc['start'] not in nodes:
            errs.append(f"{sc['id']}: start node missing")
        for key in ('title', 'summary', 'sender'):
            errs += [f"{sc['id']}: {key} missing {l}" for l in langs if not sc[key].get(l)]
        for c in sc['checks']:
            if c not in drill['checks']:
                errs.append(f"{sc['id']}: unknown check {c}")
        for nid, node in nodes.items():
            if node.get('end'):
                errs += [f"{sc['id']}.{nid}: end text missing {l}" for l in langs if not node['text'].get(l)]
                if node.get('outcome') not in ('safe', 'recovered', 'loss'):
                    errs.append(f"{sc['id']}.{nid}: bad outcome")
                continue
            if not node.get('lines') or not node.get('choices'):
                errs.append(f"{sc['id']}.{nid}: needs lines and choices")
            for line in node.get('lines', []):
                if line['id'] in ids:
                    errs.append(f"duplicate line id {line['id']}")
                ids.add(line['id'])
                errs += [f"{line['id']}: unknown tactic {t}" for t in line['tactics'] if t not in drill['tactics']]
                errs += [f"{line['id']}: missing {l}" for l in langs if not line['text'].get(l)]
                for l in langs:
                    text = line['text'].get(l, '')
                    low = text.lower()
                    errs += [f"{line['id']}|{l}: real name '{n}'" for n in REAL_NAMES
                             if re.search(r'(?<![a-z])' + re.escape(n) + r'(?![a-z])', low)]
                    for u in URL.findall(text):
                        host = re.sub(r'^(?:https?://|www\.)', '', u, flags=re.I).split('/')[0].lower()
                        if not host.endswith('.invalid'):
                            errs.append(f"{line['id']}|{l}: link host {host} must end in .invalid")
                    for p in PHONE_DIGITS.findall(text):
                        if '000' not in re.sub(r'[ \-]', '', p):
                            errs.append(f"{line['id']}|{l}: number {p} must contain a 000 block")
            for ch in node.get('choices', []):
                if ch['next'] not in nodes:
                    errs.append(f"{sc['id']}.{nid}.{ch['id']}: next {ch['next']} missing")
                if ch['intent'] not in drill['intent_words']:
                    errs.append(f"{sc['id']}.{nid}.{ch['id']}: unknown intent")
                errs += [f"{sc['id']}.{nid}.{ch['id']}: label missing {l}" for l in langs if not ch['label'].get(l)]
                errs += [f"{sc['id']}.{nid}.{ch['id']}: unknown check {c}" for c in ch.get('checks', []) if c not in sc['checks']]
        # every node reachable; at least one path with three decisions (DRL-01)
        seen, depth = {sc['start']}, {sc['start']: 0}
        q = deque([sc['start']])
        while q:
            n = q.popleft()
            for ch in nodes.get(n, {}).get('choices', []):
                if ch['next'] in nodes and ch['next'] not in seen:
                    seen.add(ch['next'])
                    depth[ch['next']] = depth[n] + 1
                    q.append(ch['next'])
        errs += [f"{sc['id']}: node {n} unreachable" for n in nodes if n not in seen]
        if max(depth.values()) < 3:
            errs.append(f"{sc['id']}: no path with three decisions")
        if not any(n.get('outcome') == 'safe' for n in nodes.values() if n.get('end')):
            errs.append(f"{sc['id']}: no safe ending")
    return errs


def main():
    drill = load()
    errs = problems(drill)
    for e in errs:
        print('ERROR', e)
    results = analyse_all(drill)
    for key, a in results.items():
        print(f"{key:24} {a['category']:12} {','.join(a['rules']) or '-'}")
    g = gaps(drill, results)
    print(f"\n{len(results)} line-language pairs, {len(g)} tactic gaps "
          f"({sum(1 for x in g if x[3] == 'language')} language, {sum(1 for x in g if x[3] == 'rule')} rule)")
    for line_id, lang, t, kind in g:
        print(f"  gap {kind:8} {line_id}|{lang} {t}")
    if '--write' in sys.argv:
        EXPECTED.write_text(json.dumps(results, ensure_ascii=False, indent=1, sort_keys=True) + '\n', encoding='utf-8')
        print(f'wrote {EXPECTED.relative_to(ROOT)}')
    return 1 if errs else 0


if __name__ == '__main__':
    sys.exit(main())
