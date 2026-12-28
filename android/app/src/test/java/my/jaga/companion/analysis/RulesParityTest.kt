package my.jaga.companion.analysis

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/**
 * REQ-ARC-03: the Kotlin runtime reproduces rules/golden/expected.jsonl, written by the Python
 * runtime, exactly: masked text, features, category, fired rules and evidence spans.
 */
class RulesParityTest {
    private val root = generateSequence(File("").absoluteFile) { it.parentFile }
        .first { File(it, "rules/spec/jaga-rules.json").exists() }
    private val spec = Spec.parse(File(root, "rules/spec/jaga-rules.json").readText())
    private val analyzer = Analyzer(spec)

    private fun lines(name: String) = File(root, "rules/golden/$name").readLines().filter { it.isNotBlank() }.map(::JSONObject)

    @Test fun kotlinMatchesPythonOnEveryGoldenCase() {
        val expected = lines("expected.jsonl").associateBy { it.getString("id") }
        val cases = lines("cases.jsonl")
        assertTrue(cases.size >= 90)
        val mismatches = ArrayList<String>()
        for (c in cases) {
            val id = c.getString("id")
            val e = expected.getValue(id)
            val a = analyzer.analyse(c.getString("text"))
            val evidence = e.getJSONArray("evidence").let { arr ->
                List(arr.length()) { i -> arr.getJSONArray(i).let { Evidence(it.getInt(0), it.getInt(1), it.getString(2)) } }
            }
            val features = e.getJSONArray("features").let { arr -> List(arr.length()) { arr.getString(it) } }
            val rules = e.getJSONArray("rules").let { arr -> List(arr.length()) { arr.getString(it) } }
            if (a.masked != e.getString("masked")) mismatches += "$id masked: '${a.masked}' vs '${e.getString("masked")}'"
            if (a.features != features) mismatches += "$id features: ${a.features} vs $features"
            if (a.category.name != e.getString("category")) mismatches += "$id category: ${a.category} vs ${e.getString("category")}"
            if (a.rules != rules) mismatches += "$id rules: ${a.rules} vs $rules"
            if (a.evidence != evidence) mismatches += "$id evidence: ${a.evidence} vs $evidence"
            val signals = e.getJSONArray("signals").let { arr ->
                List(arr.length()) { i -> arr.getJSONArray(i).let { Signal(it.getInt(0), it.getInt(1), it.getString(2)) } }
            }
            if (a.signals != signals) mismatches += "$id signals: ${a.signals} vs $signals"
        }
        assertTrue(mismatches.joinToString("\n"), mismatches.isEmpty())
    }

    @Test fun storedExtractionReproducesTheSameResult() {
        // D2: a PENDING event is re-evaluated from its stored masked form after a crash.
        for (c in lines("cases.jsonl")) {
            val ex = analyzer.extract(c.getString("text"))
            assertEquals(analyzer.evaluate(ex), analyzer.evaluate(Extracted.fromJson(ex.toJson())))
        }
    }

    @Test fun maskedFormHoldsNoIdentifiers() {
        val ex = analyzer.extract("Call 012-345 6789, code 482913, see https://x.top/a")
        for (raw in listOf("012-345", "482913", "x.top")) assertFalse(ex.masked.contains(raw))
        // the stored record also holds the display copy (owner, 26 Dec 2026): links and phone numbers
        // readable there, one-time codes never
        assertFalse(ex.toJson().contains("482913"))
    }
}
