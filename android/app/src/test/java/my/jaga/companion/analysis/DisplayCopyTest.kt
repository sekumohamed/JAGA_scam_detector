package my.jaga.companion.analysis

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/** The copy shown to the user (owner, 26 Dec 2026): codes hidden, links and numbers kept. Same as the web app. */
class DisplayCopyTest {
    private val root = generateSequence(File("").absoluteFile) { it.parentFile }
        .first { File(it, "rules/spec/jaga-rules.json").exists() }
    private val analyzer = Analyzer(Spec.parse(File(root, "rules/spec/jaga-rules.json").readText()))
    private val raw = "Bank: your OTP is 482913. Card 4111 1111 1111 1111, acc 1234567890123. Verify at https://seroja-secure.invalid/login or call 012-345 6789"

    @Test fun hidesCodesKeepsLinksAndNumbers() {
        val ex = analyzer.extract(raw)
        val d = ex.display!!
        assertTrue(d.contains("[OTP]") && d.contains("[CARD]") && d.contains("[ACCOUNT]"))
        assertFalse(Regex("482913|4111|1234567890123").containsMatchIn(d))
        assertTrue(d.contains("https://seroja-secure.invalid/login") && d.contains("012-345 6789"))
        assertFalse(ex.masked.contains("seroja-secure"))
    }

    @Test fun displayAndNumberSurviveStorage() {
        val ex = analyzer.extract(raw).withFrom("+60 12-345 6789")
        val back = Extracted.fromJson(ex.toJson())
        assertEquals(ex.display, back.display)
        assertEquals("+60 12-345 6789", back.from)
        assertEquals(null, Extracted.fromJson("""{"m":"x","s":[]}""").display)
    }
}
