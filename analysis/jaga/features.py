"""Step 2 and 3: read typed features from raw text, then mask (REQ-INP-42, REQ-INP-22).

Raw text never leaves this module: the result holds the masked text and typed feature
names only. Hostnames are used here, in memory, and dropped.
Kept identical to Features.kt.
"""
import re
from dataclasses import dataclass, field

from .text import ascii_lower

F = re.ASCII
FI = re.ASCII | re.IGNORECASE

PLACEHOLDER = {
    'email': '[EMAIL]', 'url': '[URL]', 'card': '[CARD]', 'phone': '[PHONE]',
    'account': '[ACCOUNT]', 'otp': '[OTP]', 'number': '[NUMBER]', 'amount': None,
}
PLACEHOLDER_TEXTS = {v for v in PLACEHOLDER.values() if v}
# A short bracketed tag typed by the sender ("[OTP]", "[JAGA VERIFIED SAFE]"). Its brackets are
# turned into full-width brackets in the masked text, so only JAGA's own placeholders ever use
# ASCII brackets and the screen can tell them apart (TBD-24).
LABEL = re.compile(r'\[([A-Za-z][A-Za-z0-9 _\-]{0,30})\]', re.ASCII)
FW_OPEN, FW_CLOSE = '\uff3b', '\uff3d'


@dataclass
class Span:
    kind: str
    start: int
    end: int
    features: list
    mstart: int = 0
    mend: int = 0


@dataclass
class Extracted:
    masked: str
    features: list          # sorted unique feature names
    spans: list = field(default_factory=list)   # Span with masked positions

    def feature_hits(self, name):
        return [(s.mstart, s.mend) for s in self.spans if name in s.features]


def _trim_url(text, s, e):
    while e > s and text[e - 1] in '.,!?;:)]}\'"':
        e -= 1
    return s, e


def _host(url: str) -> str:
    u = url
    low = ascii_lower(u)
    for p in ('https://', 'http://'):
        if low.startswith(p):
            u = u[len(p):]
            break
    for sep in '/?#':
        i = u.find(sep)
        if i >= 0:
            u = u[:i]
    if '@' in u:
        u = u[u.rfind('@') + 1:]
    if ':' in u:
        u = u[:u.find(':')]
    return u


def _authority(url: str) -> str:
    """user:pass@host:port part of a link, without the scheme and path."""
    u = url
    low = ascii_lower(u)
    for p in ('https://', 'http://'):
        if low.startswith(p):
            u = u[len(p):]
            break
    for sep in '/?#':
        i = u.find(sep)
        if i >= 0:
            u = u[:i]
    return u


def _to_ascii_host(host: str) -> str:
    labels = []
    for label in host.split('.'):
        if all(ord(c) < 128 for c in label):
            labels.append(ascii_lower(label))
        else:
            try:
                labels.append(label.encode('idna').decode('ascii'))
            except UnicodeError:
                labels.append('xn--invalid')
    return '.'.join(labels)


def _luhn(digits: str) -> bool:
    total = 0
    for i, ch in enumerate(reversed(digits)):
        d = ord(ch) - 48
        if i % 2 == 1:
            d *= 2
            if d > 9:
                d -= 9
        total += d
    return total % 10 == 0


class Detector:
    def __init__(self, spec):
        det = spec['detectors']
        self.shorteners = set(det['shorteners'])
        self.otp_keywords = det['otp_keywords']
        tlds = '|'.join(sorted(det['url_tlds'], key=lambda t: (-len(t), t)))
        self.email = re.compile(r'[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}', F)
        self.url = re.compile(
            r'(?:https?://|www\.)[^\s<>"\']+'
            r'|(?<![A-Za-z0-9@.\-])(?:[A-Za-z0-9\-]+\.)+(?:' + tlds + r')(?:[/?#][^\s<>"\']*)?(?![A-Za-z0-9\-])', FI)
        self.amount = re.compile(r'(?<![A-Za-z])(?:RM|MYR) ?[0-9][0-9,]*(?:\.[0-9]{1,2})?(?![0-9])', FI)
        self.card = re.compile(r'(?<![0-9])[0-9]{4}[ \-]?[0-9]{4}[ \-]?[0-9]{4}[ \-]?[0-9]{1,7}(?![0-9])', F)
        self.phones = [
            ('phone_mobile', re.compile(r'(?<![0-9+])(?:\+?60[ \-]?|0)1[0-9][ \-]?[0-9]{3,4}[ \-]?[0-9]{4}(?![0-9])', F)),
            ('phone_toll_free', re.compile(r'(?<![0-9+])1[ \-]?[38]00[ \-]?[0-9]{2}[ \-]?[0-9]{4}(?![0-9])', F)),
            ('phone_landline', re.compile(r'(?<![0-9+])(?:\+?60[ \-]?|0)[3-9][ \-]?[0-9]{3,4}[ \-]?[0-9]{4}(?![0-9])', F)),
            ('phone_international', re.compile(r'(?<![0-9+])\+(?!60)[1-9][0-9 \-]{6,15}[0-9](?![0-9])', F)),
        ]
        self.account_plain = re.compile(r'(?<![0-9])[0-9]{10,19}(?![0-9])', F)
        self.account_dashed = re.compile(r'(?<![0-9])[0-9]{2,6}(?:[ \-][0-9]{2,8}){1,4}(?![0-9])', F)
        self.otp_long = re.compile(r'(?<![0-9])(?<![0-9][.,:/])[0-9]{6,8}(?![0-9])(?![.,:/][0-9])(?![A-Za-z])', F)
        self.otp_short = re.compile(r'(?<![0-9])(?<![0-9][.,:/])[0-9]{4,5}(?![0-9])(?![.,:/][0-9])(?![A-Za-z])', F)
        # links with a scheme are read before e-mail addresses, so "https://bank.com.my@x.invalid"
        # is a link (TBD-24)
        self.url_scheme = re.compile(r'https?://[^\s<>"\']+', FI)
        # digits split by spaces, dots or dashes: "1 2 3 4 5 6", "012 - 345 67 89" (TBD-24)
        self.digits_spaced = re.compile(r'(?<![0-9])[0-9]{1,4}(?:[ .\-_*]{1,3}[0-9]{1,4}){2,}(?![0-9])', F)

    def extract(self, raw: str) -> Extracted:
        claimed = []

        def free(s, e):
            return all(e <= c.start or s >= c.end for c in claimed)

        def claim(kind, s, e, feats):
            if s < e and free(s, e):
                claimed.append(Span(kind, s, e, feats))

        def add_url(s, e):
            s, e = _trim_url(raw, s, e)
            if s >= e or not free(s, e):
                return
            url = raw[s:e]
            host = _to_ascii_host(_host(url))
            feats = ['url']
            if host in self.shorteners:
                feats.append('url_shortener')
            if re.fullmatch(r'[0-9]{1,3}(?:\.[0-9]{1,3}){3}', host, F):
                feats.append('url_ip')
            if any(label.startswith('xn--') for label in host.split('.')):
                feats.append('url_punycode')
            if '@' in _authority(url):
                feats.append('url_userinfo')
            low = ascii_lower(url)
            for sep in '?#':
                if sep in low:
                    low = low[:low.find(sep)]
            if low.endswith('.apk'):
                feats.append('url_apk')
            if ascii_lower(url).startswith('http://'):
                feats.append('url_http')
            claim('url', s, e, feats)

        for m in self.url_scheme.finditer(raw):
            add_url(m.start(), m.end())

        for m in self.email.finditer(raw):
            claim('email', m.start(), m.end(), ['email'])

        for m in self.url.finditer(raw):
            add_url(m.start(), m.end())

        for m in self.amount.finditer(raw):
            claim('amount', m.start(), m.end(), ['amount'])

        for m in self.card.finditer(raw):
            digits = ''.join(c for c in m.group(0) if '0' <= c <= '9')
            if 13 <= len(digits) <= 19 and _luhn(digits):
                claim('card', m.start(), m.end(), ['card_number'])

        for name, rx in self.phones:
            for m in rx.finditer(raw):
                claim('phone', m.start(), m.end(), [name])

        for m in self.account_plain.finditer(raw):
            claim('account', m.start(), m.end(), ['account_number'])
        for m in self.account_dashed.finditer(raw):
            digits = sum(1 for c in m.group(0) if '0' <= c <= '9')
            if digits >= 10:
                claim('account', m.start(), m.end(), ['account_number'])

        for m in self.otp_long.finditer(raw):
            claim('otp', m.start(), m.end(), ['otp_code'])
        low = ascii_lower(raw)
        for m in self.otp_short.finditer(raw):
            before = low[max(0, m.start() - 25):m.start()]
            if any(k in before for k in self.otp_keywords):
                claim('otp', m.start(), m.end(), ['otp_code'])
        for m in self.digits_spaced.finditer(raw):
            digits = ''.join(c for c in m.group(0) if '0' <= c <= '9')
            if len(digits) < 5:
                continue
            before = low[max(0, m.start() - 25):m.start()]
            if any(k in before for k in self.otp_keywords):
                claim('otp', m.start(), m.end(), ['otp_code'])
            elif (digits.startswith('01') and 10 <= len(digits) <= 11) or (digits.startswith('601') and 11 <= len(digits) <= 12):
                claim('phone', m.start(), m.end(), ['phone_mobile'])
            else:
                claim('number', m.start(), m.end(), ['number_spaced'])

        claimed.sort(key=lambda c: c.start)
        out = []
        pos = 0
        mpos = 0
        for c in claimed:
            out.append(raw[pos:c.start])
            mpos += c.start - pos
            piece = PLACEHOLDER[c.kind] or raw[c.start:c.end]
            c.mstart, c.mend = mpos, mpos + len(piece)
            out.append(piece)
            mpos += len(piece)
            pos = c.end
        out.append(raw[pos:])
        masked = ''.join(out)
        ours = {(c.mstart, c.mend) for c in claimed if PLACEHOLDER[c.kind]}
        labels = []
        for m in LABEL.finditer(masked):
            if (m.start(), m.end()) in ours:
                continue
            f = ['bracket_label'] + (['fake_jaga_label'] if 'jaga' in ascii_lower(m.group(1)) else [])
            labels.append(Span('label', -1, -1, f, m.start(), m.end()))
        if labels:
            chars = list(masked)
            for sp in labels:
                chars[sp.mstart], chars[sp.mend - 1] = FW_OPEN, FW_CLOSE
            masked = ''.join(chars)
        spans = sorted(claimed + labels, key=lambda c: c.mstart)
        feats = sorted({f for c in spans for f in c.features})
        for c in claimed:
            c.start = c.end = -1   # raw positions are not kept
        return Extracted(masked, feats, spans)
