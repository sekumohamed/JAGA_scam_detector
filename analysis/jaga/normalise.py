"""Step 4: normalise masked text, keeping an offset map back to it (REQ-ML-03).

Each output code point carries [start, end) in the masked text, so evidence found in
normalised text is quoted from the masked text. Kept identical to Normaliser.kt.
"""
import unicodedata

from .text import (HOMOGLYPHS, LEET, SPACED_SEPARATORS, WHITESPACE, ZERO_WIDTH,
                   is_ascii_letter, is_ascii_lower, is_word)


class Normalised:
    __slots__ = ('cps', 'starts', 'ends')

    def __init__(self, cps, starts, ends):
        self.cps, self.starts, self.ends = cps, starts, ends

    @property
    def text(self):
        return ''.join(map(chr, self.cps))


def normalise(masked: str, sms_speak: dict) -> Normalised:
    # 1. drop zero-width; NFKC per code point; homoglyphs; lower-case
    out = []
    for i, ch in enumerate(masked):
        c = ord(ch)
        if c in ZERO_WIDTH:
            continue
        for n in unicodedata.normalize('NFKC', ch):
            h = HOMOGLYPHS.get(ord(n), ord(n))
            for low in chr(h).lower():
                out.append([ord(low), i, i + 1])

    # 2. digits and symbols used as letters, only between two letters
    n = len(out)
    orig = [o[0] for o in out]
    for k in range(1, n - 1):
        if orig[k] in LEET and is_ascii_lower(orig[k - 1]) and is_ascii_lower(orig[k + 1]):
            out[k][0] = LEET[orig[k]]

    # 3. spaced-out letters "o t p" -> "otp" (three or more single letters)
    cps = [o[0] for o in out]
    drop = set()
    k = 0
    while k < n:
        if (is_ascii_letter(cps[k]) and (k == 0 or not is_word(cps[k - 1]))
                and (k + 1 == n or not is_word(cps[k + 1]))):
            letters = 1
            j = k
            seps = []
            while (j + 2 < n and cps[j + 1] in SPACED_SEPARATORS and is_ascii_letter(cps[j + 2])
                   and (j + 3 == n or not is_word(cps[j + 3]))):
                seps.append(j + 1)
                letters += 1
                j += 2
            if letters >= 3:
                drop.update(seps)
                k = j + 1
                continue
        k += 1
    out = [o for idx, o in enumerate(out) if idx not in drop]

    # 4. whitespace: one space, trimmed
    spaced = []
    for o in out:
        if o[0] in WHITESPACE:
            if spaced and spaced[-1][0] == 32:
                continue
            spaced.append([32, o[1], o[2]])
        else:
            spaced.append(o)
    while spaced and spaced[0][0] == 32:
        spaced.pop(0)
    while spaced and spaced[-1][0] == 32:
        spaced.pop()

    # 5. SMS-speak, whole ASCII words only
    result = []
    n = len(spaced)
    k = 0
    while k < n:
        c = spaced[k][0]
        if is_ascii_lower(c) and (k == 0 or not is_word(spaced[k - 1][0])):
            j = k
            while j < n and is_ascii_lower(spaced[j][0]):
                j += 1
            if j == n or not is_word(spaced[j][0]):
                token = ''.join(chr(spaced[t][0]) for t in range(k, j))
                if token in sms_speak:
                    s, e = spaced[k][1], spaced[j - 1][2]
                    for ch in sms_speak[token]:
                        result.append([ord(ch), s, e])
                    k = j
                    continue
            result.extend(spaced[k:j])
            k = j
            continue
        result.append(spaced[k])
        k += 1

    return Normalised([o[0] for o in result], [o[1] for o in result], [o[2] for o in result])
