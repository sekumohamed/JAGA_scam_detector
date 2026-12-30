package my.jaga.companion.analysis

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import java.time.LocalDate

class RulePackTest {
    private val root = generateSequence(File("").absoluteFile) { it.parentFile }
        .first { File(it, "rules/spec/jaga-rules.json").exists() }
    private val spec = File(root, "rules/spec/jaga-rules.json").readText()
    private val sig = File(root, "rules/spec/jaga-rules.sig.json").readText()
    private val pem = File(root, "rules/spec/jaga-rules.pub.pem").readText()

    @Test fun shippedPackVerifies() {
        assertTrue(RulePack.check(spec, sig, pem).ok)
        assertTrue(RulePack.check(spec.replace("\r\n", "\n").replace("\n", "\r\n"), sig, pem).ok)
    }
    @Test fun changedRulesRefused() = assertFalse(RulePack.check(spec.replace("\"version\"", "\"version\" "), sig, pem).ok)
    @Test fun changedDatesRefused() = assertFalse(RulePack.check(spec, sig.replace(Regex("\"expires\": \"[^\"]+\""), "\"expires\": \"2099-01-01\""), pem).ok)
    @Test fun olderVersionRefused() = assertFalse(RulePack.check(spec, sig.replace(Regex("\"version\": \"[^\"]+\""), "\"version\": \"0.3.0\""), pem).ok)
    @Test fun expiredFlagged() {
        val c = RulePack.check(spec, sig, pem, LocalDate.of(2099, 1, 1))
        assertTrue(c.ok && c.expired)
    }
}
