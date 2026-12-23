package my.jaga.companion.analysis

import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/**
 * REQ-DRL-03 / DRL-14: the drill coach on the phone shows exactly what this Kotlin analyser
 * returns for each authored line. This test checks, for every line in every language, that it
 * matches rules/drill/expected.json, written by the Python runtime (analysis/drill_check.py).
 */
class DrillParityTest {
    private val root = generateSequence(File("").absoluteFile) { it.parentFile }
        .first { File(it, "rules/drill/scenarios.json").exists() }
    private val analyzer = Analyzer(Spec.parse(File(root, "rules/spec/jaga-rules.json").readText()))
    private val drill = JSONObject(File(root, "rules/drill/scenarios.json").readText())
    private val expected = JSONObject(File(root, "rules/drill/expected.json").readText())

    @Test fun coachMatchesTheAnalyserOnEveryLine() {
        val langs = drill.getJSONArray("languages").let { a -> List(a.length()) { a.getString(it) } }
        val mismatches = ArrayList<String>()
        var n = 0
        val scenarios = drill.getJSONArray("scenarios")
        for (s in 0 until scenarios.length()) {
            val nodes = scenarios.getJSONObject(s).getJSONObject("nodes")
            for (nodeId in nodes.keys()) {
                val lines = nodes.getJSONObject(nodeId).optJSONArray("lines") ?: continue
                for (i in 0 until lines.length()) {
                    val line = lines.getJSONObject(i)
                    for (lang in langs) {
                        val key = "${line.getString("id")}|$lang"
                        val e = expected.getJSONObject(key)
                        val a = analyzer.analyse(line.getJSONObject("text").getString(lang))
                        n++
                        if (a.masked != e.getString("masked")) mismatches += "$key masked"
                        if (a.category.name != e.getString("category")) mismatches += "$key category ${a.category}"
                        if (a.rules != strings(e.getJSONArray("rules"))) mismatches += "$key rules ${a.rules}"
                        if (a.evidence.map { listOf(it.start, it.end, it.rule) } != triples(e.getJSONArray("evidence")))
                            mismatches += "$key evidence ${a.evidence}"
                        if (a.signals.map { listOf(it.start, it.end, it.lexicon) } != triples(e.getJSONArray("signals")))
                            mismatches += "$key signals ${a.signals}"
                    }
                }
            }
        }
        assertEquals(expected.length(), n)
        assertTrue(mismatches.joinToString("\n"), mismatches.isEmpty())
    }

    private fun strings(a: JSONArray) = List(a.length()) { a.getString(it) }
    private fun triples(a: JSONArray) = List(a.length()) { i ->
        a.getJSONArray(i).let { listOf(it.getInt(0), it.getInt(1), it.getString(2)) }
    }
}
