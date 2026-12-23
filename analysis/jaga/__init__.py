"""JAGA rules-only analysis, Python runtime.

Mirrors android/app/src/main/java/my/jaga/companion/analysis exactly. Both read
rules/spec/jaga-rules.json; rules/golden/expected.jsonl proves they agree (REQ-ARC-01/03).
All offsets are Unicode code points.
"""
from .pipeline import Analysis, Analyzer, load_spec  # noqa: F401
