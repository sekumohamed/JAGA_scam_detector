package my.jaga.companion.analysis

import kotlin.math.abs

/** One piece of evidence: [start, end) code points in the masked text, and the rule it supports. */
data class Evidence(val start: Int, val end: Int, val rule: String)

/** A warning-sign word: [start, end) code points in the masked text and its lexicon. Explains only. */
data class Signal(val start: Int, val end: Int, val lexicon: String)

data class Analysis(
    val masked: String,
    val features: List<String>,
    val category: Category,
    /** Fired rule ids, in spec order. */
    val rules: List<String>,
    val evidence: List<Evidence>,
    val signals: List<Signal> = emptyList(),
)

/**
 * Steps 4-5 of the pipeline, rules only (Phase 2): normalise, match lexicons, apply rules, take
 * the highest category as the rule floor (REQ-INT-02). Kept identical to analysis/jaga/pipeline.py.
 */
class Analyzer(val spec: Spec) {
    private val detector = Detector(spec)
    private val lexicons: Map<String, List<Pair<IntArray, Boolean>>> = spec.lexicons.mapValues { (_, phrases) ->
        val seen = ArrayList<Pair<IntArray, Boolean>>()
        for (p in phrases) {
            val prefix = p.endsWith("*")
            val body = Normaliser.normalise(if (prefix) p.dropLast(1) else p, spec.smsSpeak).cps
            if (body.isNotEmpty() && seen.none { it.second == prefix && it.first.contentEquals(body) }) seen += body to prefix
        }
        seen
    }

    fun analyse(raw: CharSequence): Analysis = evaluate(detector.extract(raw.toString()))

    /** Masking only; the caller stores this before evaluating (D2). */
    fun extract(raw: CharSequence): Extracted = detector.extract(raw.toString())

    fun evaluate(ex: Extracted): Analysis {
        val norm = Normaliser.normalise(ex.masked, spec.smsSpeak)
        val masked = Text.codePoints(ex.masked)
        val cache = HashMap<String, List<Pair<Int, Int>>>()
        val lexHits: (String) -> List<Pair<Int, Int>> = { name -> cache.getOrPut(name) { find(name, norm) } }

        fun hits(c: Spec.Cond): List<Pair<Int, Int>> = when (c) {
            is Spec.Cond.Lex -> lexHits(c.name)
            is Spec.Cond.Feature -> sorted(ex.featureHits(c.name))
            is Spec.Cond.Any -> sorted(c.of.flatMap { hits(it) })
        }

        val fired = ArrayList<String>()
        val evidence = ArrayList<Evidence>()
        var best = Category.INSUFFICIENT
        for (rule in spec.rules) {
            val chosen = match(rule, ::hits, lexHits, masked) ?: continue
            fired += rule.id
            if (rule.category > best) best = rule.category
            for ((s, e) in sorted(chosen)) evidence += Evidence(s, e, rule.id)
        }
        evidence.sortWith(compareBy<Evidence>({ it.start }, { it.end }, { it.rule }))
        val signals = spec.signalLexicons.flatMap { name -> lexHits(name).map { Signal(it.first, it.second, name) } }
            .sortedWith(compareBy<Signal>({ it.start }, { it.end }, { it.lexicon }))
        return Analysis(ex.masked, ex.features, best, fired, evidence, signals)
    }

    private fun sorted(l: List<Pair<Int, Int>>) = l.toSortedSet(compareBy<Pair<Int, Int>>({ it.first }, { it.second })).toList()

    private fun find(name: String, norm: Normalised): List<Pair<Int, Int>> {
        val cps = norm.cps
        val n = cps.size
        val found = ArrayList<Pair<Int, Int>>()
        for ((body, prefix) in lexicons.getValue(name)) {
            val m = body.size
            val first = body[0]
            val last = body[m - 1]
            val checkStart = Text.isWord(first) && !Text.isCjk(first)
            val checkEnd = !prefix && Text.isWord(last) && !Text.isCjk(last)
            for (i in 0..n - m) {
                if (cps[i] != first) continue
                var same = true
                for (t in 1 until m) if (cps[i + t] != body[t]) { same = false; break }
                if (!same) continue
                if (checkStart && i > 0 && Text.isWord(cps[i - 1])) continue
                if (checkEnd && i + m < n && Text.isWord(cps[i + m])) continue
                found += norm.starts[i] to norm.ends[i + m - 1]
            }
        }
        return sorted(found)
    }

    private fun match(
        rule: Spec.Rule,
        hits: (Spec.Cond) -> List<Pair<Int, Int>>,
        lexHits: (String) -> List<Pair<Int, Int>>,
        masked: IntArray,
    ): List<Pair<Int, Int>>? {
        val lists = rule.all.map(hits)
        if (lists.any { it.isEmpty() }) return null
        for (anchor in lists[0]) {
            val chosen = arrayListOf(anchor)
            var ok = true
            for (other in lists.drop(1)) {
                var bestD = -1
                var bestH: Pair<Int, Int>? = null
                for (h in other) {
                    val d = abs(h.first - anchor.first)
                    if (rule.window != null && d > rule.window) continue
                    if (bestH == null || d < bestD || (d == bestD && h.first < bestH.first)) { bestD = d; bestH = h }
                }
                if (bestH == null) { ok = false; break }
                chosen += bestH
            }
            if (!ok) continue
            if (blocked(rule, chosen, lexHits, masked)) continue
            return chosen
        }
        return null
    }

    /** A negation blocks the rule when it sits near the matched words in the same sentence. */
    private fun blocked(
        rule: Spec.Rule,
        chosen: List<Pair<Int, Int>>,
        lexHits: (String) -> List<Pair<Int, Int>>,
        masked: IntArray,
    ): Boolean {
        val start = chosen.minOf { it.first }
        val end = chosen.maxOf { it.second }
        fun sameSentence(a: Int, b: Int): Boolean {
            for (i in a until b) if (masked[i] in Text.TERMINATORS) return false
            return true
        }
        for (near in rule.noneNear) {
            for (h in lexHits(near.lex)) {
                if (near.before != null && h.first >= start - near.before && h.first < end && sameSentence(h.second, start)) return true
                if (near.after != null && h.first >= start && h.first < end + near.after && sameSentence(end, h.first)) return true
            }
        }
        return false
    }
}
