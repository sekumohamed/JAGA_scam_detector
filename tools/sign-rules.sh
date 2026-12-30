#!/usr/bin/env bash
# Signs the rule pack (SEC-01): rules/spec/jaga-rules.json -> rules/spec/jaga-rules.sig.json.
# ECDSA P-256 / SHA-256 over "JAGA-RULES/1\n<file>\n<version>\n<sha256>\n<issued>\n<expires>", where sha256 is of
# the file with CRLF turned into LF (so a Windows checkout verifies the same). The private key stays outside
# the repository (default ../JAGA_keys/rules-signing-p256.pem); the apps carry rules/spec/jaga-rules.pub.pem
# and check the signature, the hash, the minimum version and the expiry before they use the rules.
#   bash tools/sign-rules.sh [expires YYYY-MM-DD]
set -euo pipefail
cd "$(dirname "$0")/.."
KEY="${JAGA_RULES_KEY:-../JAGA_keys/rules-signing-p256.pem}"
F=rules/spec/jaga-rules.json
VERSION=$(grep -m1 '"version"' "$F" | sed -E 's/.*"version": *"([^"]+)".*/\1/')
SHA=$(tr -d '\r' < "$F" | openssl dgst -sha256 -r | cut -d' ' -f1)
ISSUED=$(date -u +%Y-%m-%d)
EXPIRES="${1:-$(date -u -d '+180 days' +%Y-%m-%d)}"
MSG=$(printf 'JAGA-RULES/1\n%s\n%s\n%s\n%s\n%s' jaga-rules.json "$VERSION" "$SHA" "$ISSUED" "$EXPIRES")
SIG=$(printf '%s' "$MSG" | openssl dgst -sha256 -sign "$KEY" | openssl base64 -A)
TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT
printf '%s' "$SIG" | openssl base64 -d -A > "$TMP/sig.der"
printf '%s' "$MSG" | openssl dgst -sha256 -verify rules/spec/jaga-rules.pub.pem -signature "$TMP/sig.der" >/dev/null
cat > rules/spec/jaga-rules.sig.json <<JSON
{
  "format": "JAGA-RULES/1",
  "file": "jaga-rules.json",
  "version": "$VERSION",
  "sha256": "$SHA",
  "issued": "$ISSUED",
  "expires": "$EXPIRES",
  "alg": "ECDSA-P256-SHA256 (DER, base64)",
  "signature": "$SIG"
}
JSON
echo "signed $F $VERSION sha256 $SHA, expires $EXPIRES"
