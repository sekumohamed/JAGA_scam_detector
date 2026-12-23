package my.jaga.companion.analysis

import org.json.JSONObject

/** A language span: [start, end) code points in the masked text. */
data class LangSpan(val start: Int, val end: Int, val lang: String)

/**
 * Span-level language identification and the calibration-cell rule (REQ-ML-02, ML-15), from
 * rules/spec/langid.json. Picks a calibration cell and a support badge; never changes a category.
 * Kept identical to analysis/jaga/langid.py.
 */
class LangId(json: String) {
    private val lookup = HashMap<String, String>()
    private val minShare: Double
    private val dominantShare: Double

    init {
        val o = JSONObject(json)
        val w = o.getJSONObject("words")
        for ((lang, key) in listOf("en" to "en", "ms" to "ms", "particle" to "manglish_particles", "ta" to "ta_rom")) {
            val a = w.getJSONArray(key)
            for (i in 0 until a.length()) lookup.putIfAbsent(a.getString(i), lang)
        }
        minShare = o.getDouble("min_share")
        dominantShare = o.getDouble("dominant_share")
    }

    private data class Word(val s: Int, val e: Int, val lang: String)

    private fun words(norm: Normalised): List<Word> {
        val cps = norm.cps
        val n = cps.size
        val out = ArrayList<Word>()
        var i = 0
        while (i < n) {
            if (!Text.isWord(cps[i])) { i++; continue }
            val s = i
            if (Text.isCjk(cps[i])) {
                while (i < n && Text.isCjk(cps[i])) i++
                out += Word(s, i, "zh"); continue
            }
            while (i < n && Text.isWord(cps[i]) && !Text.isCjk(cps[i])) i++
            var tamil = false
            for (k in s until i) if (cps[k] in 0x0B80..0x0BFF) { tamil = true; break }
            val lang = if (tamil) "ta" else lookup[String(cps, s, i - s)] ?: "unk"
            out += Word(s, i, lang)
        }
        return out
    }

    fun identify(norm: Normalised): Pair<String, List<LangSpan>> {
        val ws = words(norm)
        val counts = linkedMapOf("en" to 0, "ms" to 0, "ta" to 0, "zh" to 0, "particle" to 0)
        for (w in ws) if (w.lang in counts) counts[w.lang] = counts.getValue(w.lang) + 1
        val spans = ArrayList<LangSpan>()
        for (w in ws) {
            val lang = if (w.lang == "particle") "manglish" else w.lang
            val ms = norm.starts[w.s]
            val me = norm.ends[w.e - 1]
            val last = spans.lastOrNull()
            when {
                last != null && (lang == "unk" || last.lang == lang) -> spans[spans.size - 1] = last.copy(end = me)
                last != null && last.lang == "unk" -> spans[spans.size - 1] = LangSpan(last.start, me, lang)
                else -> spans += LangSpan(ms, me, lang)
            }
        }
        return cell(counts) to spans
    }

    private fun cell(c: Map<String, Int>): String {
        val known = c.values.sum()
        if (known == 0) return "unk"
        val en = c.getValue("en"); val ms = c.getValue("ms"); val ta = c.getValue("ta"); val zh = c.getValue("zh")
        val particle = c.getValue("particle")
        val groups = listOf(en + ms + particle, ta, zh)
        if (groups.count { it >= minShare * known } >= 2) return "mixed"
        if (particle > 0 && en + ms + ta + zh == 0) return "manglish"
        if (particle > 0 && en + ms > 0) return "manglish"
        if (en >= minShare * known && ms >= minShare * known) return "manglish"
        var best = "en"
        for (k in listOf("ms", "ta", "zh")) if (c.getValue(k) > c.getValue(best)) best = k
        return if (c.getValue(best) >= dominantShare * known) best else "mixed"
    }
}
