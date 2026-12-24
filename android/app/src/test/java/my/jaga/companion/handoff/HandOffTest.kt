package my.jaga.companion.handoff

import my.jaga.companion.analysis.Analyzer
import my.jaga.companion.analysis.Spec
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import java.io.File

/**
 * Writes rules/golden/handoff_vector.json: a fixed key and a signed hand-off of every golden case's
 * MASKED copy, built by this phone code. web/tests/handoff.test.ts checks the web app accepts it
 * and that its own analysis of each masked copy gives the same category as the phone (TBD-22).
 */
class HandOffTest {
    private val root = generateSequence(File("").absoluteFile) { it.parentFile }.first { File(it, "rules/spec/jaga-rules.json").exists() }
    private val key = ByteArray(32) { it.toByte() }

    @Test fun pairCodeAndKeyIdAreStable() {
        assertEquals(6, HandOff.pairCode(key).length)
        assertEquals(8, HandOff.keyId(key).length)
        assertEquals(key.toList(), HandOff.parseKey(HandOff.b64url(key))!!.toList())
        assertNull(HandOff.parseKey("short"))
        assertNull(HandOff.parseKey(HandOff.b64url(ByteArray(16))))
    }

    @Test fun signedVectorForTheWebApp() {
        val analyzer = Analyzer(Spec.parse(File(root, "rules/spec/jaga-rules.json").readText()))
        val items = File(root, "rules/golden/cases.jsonl").readLines().filter { it.isNotBlank() }.take(HandOff.MAX_EVENTS).mapIndexed { i, line ->
            val c = JSONObject(line)
            val ex = analyzer.extract(c.getString("text"))
            val a = analyzer.evaluate(ex)
            val stored = JSONObject(ex.toJson()) // exactly what the phone keeps for an event
            HandOff.Item(i + 1L, "WhatsApp", 1_766_000_000_000L + i, stored.getString("m"), stored.getJSONArray("s"), a.category.name)
        }
        val env = HandOff.envelope(key, items, 1_766_100_000_000L, nonce = ByteArray(16) { (100 + it).toByte() })
        val out = JSONObject().put("key", HandOff.b64url(key)).put("code", HandOff.pairCode(key)).put("keyId", HandOff.keyId(key))
            .put("envelope", env).put("count", items.size)
        val f = File(root, "rules/golden/handoff_vector.json")
        val text = out.toString(1) + "\n"
        if (System.getenv("JAGA_WRITE_VECTOR") == "1" || !f.exists()) f.writeText(text)
        assertEquals("handoff_vector.json is out of date: run with JAGA_WRITE_VECTOR=1", text, f.readText())
    }
}
