package my.jaga.companion.analysis

import android.content.res.AssetManager
import org.json.JSONObject
import java.security.KeyFactory
import java.security.MessageDigest
import java.security.Signature
import java.security.spec.X509EncodedKeySpec
import java.time.LocalDate
import java.util.Base64

/**
 * SEC-01: the rule pack is signed (tools/sign-rules.sh, key outside the repository). The app checks the
 * signature with the bundled public key, the SHA-256 of jaga-rules.json (CRLF read as LF), a minimum
 * version, and flags an expired pack. Rules that fail the check are never used: no message is analysed.
 */
object RulePack {
    const val MIN_VERSION = "0.4.0"

    data class Check(val ok: Boolean, val version: String, val expires: String, val expired: Boolean, val error: String? = null)

    fun check(specText: String, sigJson: String, publicPem: String, today: LocalDate = LocalDate.now()): Check {
        val s = JSONObject(sigJson)
        val version = s.getString("version"); val expires = s.getString("expires")
        val base = Check(false, version, expires, runCatching { LocalDate.parse(expires).isBefore(today) }.getOrDefault(true))
        return runCatching {
            val sha = MessageDigest.getInstance("SHA-256").digest(specText.replace("\r\n", "\n").toByteArray(Charsets.UTF_8))
                .joinToString("") { "%02x".format(it) }
            if (sha != s.getString("sha256")) return base.copy(error = "the rules file does not match its signature")
            if (newer(MIN_VERSION, version)) return base.copy(error = "an older rule pack than this app accepts")
            val der = Base64.getDecoder().decode(publicPem.replace(Regex("-----[^-]+-----|\\s"), ""))
            val key = KeyFactory.getInstance("EC").generatePublic(X509EncodedKeySpec(der))
            val msg = listOf("JAGA-RULES/1", s.getString("file"), version, s.getString("sha256"), s.getString("issued"), expires).joinToString("\n")
            val v = Signature.getInstance("SHA256withECDSA").apply { initVerify(key); update(msg.toByteArray(Charsets.UTF_8)) }
            if (v.verify(Base64.getDecoder().decode(s.getString("signature")))) base.copy(ok = true)
            else base.copy(error = "the rule pack signature is not valid")
        }.getOrElse { base.copy(error = "the rule pack could not be checked") }
    }

    private fun newer(a: String, b: String): Boolean {
        val x = a.split('.').map { it.toIntOrNull() ?: 0 }; val y = b.split('.').map { it.toIntOrNull() ?: 0 }
        for (i in 0 until 3) if (x.getOrElse(i) { 0 } != y.getOrElse(i) { 0 }) return x.getOrElse(i) { 0 } > y.getOrElse(i) { 0 }
        return false
    }

    @Volatile private var cached: Pair<Check, String>? = null

    /** The checked rules text from the app's assets; throws if the check fails, so nothing is analysed. */
    fun load(assets: AssetManager): Pair<Check, String> = cached ?: run {
        fun read(n: String) = assets.open(n).bufferedReader().use { it.readText() }
        val text = read("jaga-rules.json")
        val c = check(text, read("jaga-rules.sig.json"), read("jaga-rules.pub.pem"))
        if (!c.ok) throw IllegalStateException("rule pack check failed")
        (c to text).also { cached = it }
    }
}
