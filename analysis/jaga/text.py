"""Character classes shared by every step. Kept identical to Text.kt."""
import unicodedata

ZERO_WIDTH = {0x200B, 0x200C, 0x200D, 0x2060, 0xFEFF, 0x00AD, 0x180E}

WHITESPACE = {9, 10, 11, 12, 13, 32, 0x85, 0x1680, 0x2028, 0x2029, 0x202F, 0x205F, 0x3000} | set(range(0x2000, 0x200B))

# Look-alike letters mapped to Latin (REQ-ML-03). Applied after NFKC, before lower-casing.
HOMOGLYPHS = {
    # Cyrillic
    0x0430: 'a', 0x0435: 'e', 0x043E: 'o', 0x0440: 'p', 0x0441: 'c', 0x0443: 'y', 0x0445: 'x',
    0x0456: 'i', 0x0458: 'j', 0x0455: 's', 0x0501: 'd', 0x04CF: 'l', 0x043A: 'k', 0x043C: 'm', 0x0442: 't', 0x043D: 'h',
    0x0410: 'A', 0x0412: 'B', 0x0415: 'E', 0x041A: 'K', 0x041C: 'M', 0x041D: 'H', 0x041E: 'O', 0x0420: 'P',
    0x0421: 'C', 0x0422: 'T', 0x0425: 'X', 0x0423: 'Y', 0x0406: 'I', 0x0408: 'J', 0x0405: 'S',
    # Greek
    0x03BF: 'o', 0x03B1: 'a', 0x03BD: 'v', 0x03B9: 'i', 0x03BA: 'k', 0x03C1: 'p', 0x03C4: 't', 0x03C5: 'u',
    0x039F: 'O', 0x0391: 'A', 0x0392: 'B', 0x0395: 'E', 0x0397: 'H', 0x0399: 'I', 0x039A: 'K', 0x039C: 'M',
    0x039D: 'N', 0x03A1: 'P', 0x03A4: 'T', 0x03A7: 'X', 0x03A5: 'Y', 0x0396: 'Z',
}
HOMOGLYPHS = {k: ord(v) for k, v in HOMOGLYPHS.items()}

# Digits and symbols used as letters inside words ("acc0unt", "p@y").
LEET = {ord('0'): ord('o'), ord('1'): ord('i'), ord('3'): ord('e'), ord('4'): ord('a'), ord('5'): ord('s'),
        ord('7'): ord('t'), ord('@'): ord('a'), ord('$'): ord('s')}

SPACED_SEPARATORS = {ord(' '), ord('.'), ord('-'), ord('_'), ord('*')}


def is_word(cp: int) -> bool:
    """Letter, mark or number: Unicode categories L*, M*, N*."""
    return unicodedata.category(chr(cp))[0] in 'LMN'


def is_cjk(cp: int) -> bool:
    return (0x3040 <= cp <= 0x30FF or 0x3400 <= cp <= 0x4DBF or 0x4E00 <= cp <= 0x9FFF
            or 0xF900 <= cp <= 0xFAFF or 0x20000 <= cp <= 0x2FFFF)


def is_ascii_lower(cp: int) -> bool:
    return 0x61 <= cp <= 0x7A


def is_ascii_letter(cp: int) -> bool:
    return 0x61 <= cp <= 0x7A or 0x41 <= cp <= 0x5A


def ascii_lower(s: str) -> str:
    return ''.join(chr(ord(c) + 32) if 'A' <= c <= 'Z' else c for c in s)
