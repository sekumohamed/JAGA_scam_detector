package my.jaga.companion.analysis

import org.json.JSONObject
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import kotlin.math.abs

/**
 * REQ-ARC-03 for the model layer: language cell and spans, classifier probabilities (within
 * 1e-9), conformal set, abstention, final category and nudge all match
 * rules/golden/expected_model.jsonl, written by analysis/model_golden.py. Uses the parity
 * FIXTURE, which says nothing about accuracy.
 */
class ModelParityTest {
    private val root = generateSequence(File("").absoluteFile) { it.parentFile }
        .first { File(it, "rules/spec/jaga-rules.json").exists() }
    private val spec = Spec.parse(File(root, "rules/spec/jaga-rules.json").readText())
    private val analyzer = Analyzer(spec)
    private val langId = LangId(File(root, "rules/spec/langid.json").readText())

    private fun lines(name: String) = File(root, "rules/golden/$name").readLines().filter { it.isNotBlank() }.map(::JSONObject)

    @Test fun kotlinMatchesPythonModelLayer() = check("analysis/fixtures/model", "fixture.json", "expected_model.jsonl")

    /** The shipped English beta model (rules/model, 29 Dec 2026). */
    @Test fun kotlinMatchesPythonEnglishBeta() = check("rules/model", "jaga-clf.json", "expected_beta.jsonl")

    private fun check(dir: String, metaName: String, expectedName: String) {
        val d = File(root, dir)
        val metaText = File(d, metaName).readText()
        val clf = HashedClassifier(metaText, File(d, JSONObject(metaText).getString("weights")).readBytes())
        val conformal = Conformal(File(d, "conformal.json").readText())
        val expected = lines(expectedName).associateBy { it.getString("id") }
        val cases = lines("cases.jsonl")
        assertTrue(cases.size >= 90)
        val bad = ArrayList<String>()
        for (c in cases) {
            val id = c.getString("id")
            val e = expected.getValue(id)
            val a = analyzer.analyse(c.getString("text"))
            val norm = Normaliser.normalise(a.masked, spec.smsSpeak)
            val (cell, spans) = langId.identify(norm)
            if (cell != e.getString("lang_cell")) bad += "$id cell $cell vs ${e.getString("lang_cell")}"
            val es = e.getJSONArray("spans").let { arr -> List(arr.length()) { i -> arr.getJSONArray(i).let { LangSpan(it.getInt(0), it.getInt(1), it.getString(2)) } } }
            if (spans != es) bad += "$id spans $spans vs $es"
            val probs = clf.probabilities(norm.cps)
            val ep = e.getJSONArray("probs")
            for (k in probs.indices) if (abs(probs[k] - ep.getDouble(k)) > 1e-9) bad += "$id prob[$k] ${probs[k]} vs ${ep.getDouble(k)}"
            for (state in listOf("NEW", "TRUNCATED")) {
                val x = e.getJSONObject(state)
                val u = conformal.apply(probs, cell, state)
                val final = Conformal.finalCategory(a.category, u)
                val eset = x.getJSONArray("set").let { arr -> List(arr.length()) { arr.getString(it) } }
                fun s(k: String) = if (x.isNull(k)) null else x.getString(k)
                if (u.set != eset || u.low != s("low") || u.high != s("high") || u.abstain != s("abstain") || u.cell != s("cell"))
                    bad += "$id $state $u vs $x"
                if (final.name != x.getString("final")) bad += "$id $state final $final vs ${x.getString("final")}"
                if (Conformal.verifyNudge(final, u) != x.getBoolean("nudge")) bad += "$id $state nudge"
                assertTrue("$id: model lowered a category", final.ordinal >= a.category.ordinal)
            }
        }
        assertTrue(bad.take(20).joinToString("\n"), bad.isEmpty())
    }
}
