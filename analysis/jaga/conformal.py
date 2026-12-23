"""Conformal layer (REQ-INT-02..09, ML-07, ML-15). Kept identical to Conformal.kt.

calibrate() runs offline on the CALIBRATION split only and writes a small JSON artifact.
apply() runs on the phone: model probabilities -> a prediction set of risk classes -> a
possible range [low, high], or an abstention with its reason.

Two guarantees, per calibration cell (model x language cell x capture state):
  * set coverage: the true class is in the set at rate >= 1 - alpha        (split conformal, LAC)
  * HIGH risk control: when the truth is HIGH, HIGH is in the set at rate >= 1 - alpha_high
    (threshold on p(HIGH) at the floor((n+1) * alpha_high)-th smallest calibration score)
Say it honestly (INT-23): "HIGH is included in the range at the stated rate", not "scams are
caught at this rate". The safety floor (INT-02): final = max(rule floor, low end of the range).
"""
import math

CLASSES = ['INSUFFICIENT', 'ELEVATED', 'HIGH']
CATEGORY_ORDER = ['INSUFFICIENT', 'CAUTION', 'ELEVATED', 'HIGH', 'CRITICAL']

# Sparse cells merge upwards (INT-06): exact cell -> language group -> everything.
LANG_GROUP = {'en': 'latin', 'ms': 'latin', 'manglish': 'latin', 'zh': 'zh', 'ta': 'ta', 'mixed': 'other', 'unk': 'other'}


def state_group(capture_state: str) -> str:
    return 'truncated' if capture_state == 'TRUNCATED' else 'full'


def cell_keys(lang_cell: str, capture_state: str):
    """Most specific first. Truncated text never borrows full-text calibration (INT-24)."""
    sg = state_group(capture_state)
    return [f'{lang_cell}|{sg}', f'{LANG_GROUP.get(lang_cell, "other")}|{sg}', f'*|{sg}']


def _qhat(scores, alpha):
    """Split-conformal quantile: the ceil((n+1)(1-alpha))-th smallest score, or inf."""
    n = len(scores)
    k = math.ceil((n + 1) * (1 - alpha))
    return math.inf if k > n else sorted(scores)[k - 1]


def _lambda_high(high_scores, alpha_high):
    """Include HIGH when p(HIGH) >= lambda. Missing HIGH needs a score below the
    floor((n+1)alpha)-th smallest of n exchangeable calibration scores: rate <= alpha."""
    n = len(high_scores)
    k = math.floor((n + 1) * alpha_high)
    return 0.0 if k < 1 else sorted(high_scores)[k - 1]


def calibrate(rows, model_id, alpha=0.1, alpha_high=0.1, min_cell=30):
    """rows: [(probs, true_class_index, lang_cell, capture_state)] from the calibration split."""
    pools = {}
    for probs, y, lang, state in rows:
        for key in cell_keys(lang, state):
            pools.setdefault(key, []).append((probs, y))
    cells = {}
    for key, items in sorted(pools.items()):
        n = len(items)
        n_high = sum(1 for _p, y in items if y == CLASSES.index('HIGH'))
        if n < min_cell:
            continue
        scores = [1.0 - p[y] for p, y in items]
        high = [p[CLASSES.index('HIGH')] for p, y in items if y == CLASSES.index('HIGH')]
        cells[key] = {
            'n': n,
            'n_high': n_high,
            'qhat': _qhat(scores, alpha),
            # too few HIGH examples to bound the miss rate: always include HIGH (wider, safer)
            'lambda_high': _lambda_high(high, alpha_high) if n_high >= min_cell // 3 else 0.0,
        }
    return {
        'artifact': 'jaga-conformal',
        'model': model_id,
        'alpha': alpha,
        'alpha_high': alpha_high,
        'min_cell': min_cell,
        'classes': CLASSES,
        'cells': {k: {**v, 'qhat': (None if v['qhat'] == math.inf else v['qhat'])} for k, v in cells.items()},
    }


def apply(art, probs, lang_cell, capture_state):
    """UncertaintyResult as a dict. Never lowers anything: callers take max(rule floor, low)."""
    if art is None:
        return _abstain('NO_CALIBRATION', None)
    if lang_cell == 'unk':
        return _abstain('UNUSUAL_LANGUAGE', None)                  # INT-09
    for key in cell_keys(lang_cell, capture_state):
        c = art['cells'].get(key)
        if c is None:
            continue
        qhat = math.inf if c['qhat'] is None else c['qhat']
        in_set = [i for i, p in enumerate(probs) if 1.0 - p <= qhat]
        hi = CLASSES.index('HIGH')
        if probs[hi] >= c['lambda_high'] and hi not in in_set:
            in_set.append(hi)
        in_set.sort()
        if not in_set:                                             # empty set: widen to everything
            in_set = list(range(len(CLASSES)))
        return {
            'set': [CLASSES[i] for i in in_set],
            'low': CLASSES[in_set[0]],
            'high': CLASSES[in_set[-1]],
            'abstain': None,
            'cell': key,
            'n': c['n'],
            'alpha': art['alpha'],
            'alpha_high': art['alpha_high'],
            'model': art['model'],
        }
    return _abstain('TRUNCATED_NOT_CALIBRATED' if state_group(capture_state) == 'truncated' else 'CELL_TOO_SMALL', art)


def _abstain(reason, art):
    return {'set': list(CLASSES), 'low': None, 'high': None, 'abstain': reason, 'cell': None, 'n': 0,
            'alpha': art['alpha'] if art else None, 'alpha_high': art['alpha_high'] if art else None,
            'model': art['model'] if art else None}


def final_category(rule_floor: str, result: dict) -> str:
    """INT-02 safety floor: the model can only raise a category, never lower it."""
    low = result.get('low')
    if low is None:
        return rule_floor
    return max(rule_floor, low, key=CATEGORY_ORDER.index)


def verify_nudge(final: str, result: dict) -> bool:
    """INT-08: the upper end may suggest checking (and offer Before You Transfer), never alarm."""
    return result.get('high') == 'HIGH' and CATEGORY_ORDER.index(final) < CATEGORY_ORDER.index('HIGH')
