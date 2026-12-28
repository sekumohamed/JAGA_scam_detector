package my.jaga.companion.handoff

import org.json.JSONArray
import org.json.JSONObject
import java.security.MessageDigest
import java.util.Base64
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

/**
 * Phone app -> web app hand-off (TBD-22, docs/WEB_FIRST.md section 5). Kept identical to
 * web/src/web/handoff.ts:
 *
 *   JAGA-HANDOFF/2 <keyId>.<nonce>.<cipher>.<sig>        (base64url parts)
 *   cipher = JSON XOR keystream, block i = HMAC-SHA256(encKey, nonce || i as 4 bytes)
 *   sig    = HMAC-SHA256(macKey, "JAGA-HANDOFF/2." + keyId + "." + nonce + "." + cipher)
 *   encKey = HMAC-SHA256(key, "JAGA-HANDOFF enc"), macKey = HMAC-SHA256(key, "JAGA-HANDOFF mac")
 *   JSON   = {v:2, sent, events:[{id, app, at, m, s, cat, d?, f?}]}
 *
 * m and s are the MASKED text and spans the phone already stores; names of other people were taken
 * out before masking (NameMask). d is the copy shown to the user (codes, card and account numbers hidden;
 * owner, 26 Dec 2026) and f an unknown sender's number. No raw text, contact name, chat or group name is in it, and the
 * whole content is encrypted: only the paired web app on this phone can read it. Hand-offs go only
 * by sharing to the INSTALLED web app (never as a link), so they never enter browser history.
 */
object HandOff {
    const val PREFIX = "JAGA-HANDOFF/2 "
    const val MAX_EVENTS = 50

    /** The only web app this phone app sends to. Not taken from any link, so a pairing request
     *  from another site cannot redirect hand-offs. */
    const val WEB_APP_URL = "https://sekumohamed.github.io/JAGA_scam_detector/"

    class Item(val id: Long, val app: String, val at: Long, val masked: String, val spans: JSONArray, val phoneCategory: String?,
               val display: String? = null, val from: String? = null)

    fun envelope(key: ByteArray, items: List<Item>, sent: Long, nonce: ByteArray = ByteArray(16).also { java.security.SecureRandom().nextBytes(it) }): String {
        require(items.size <= MAX_EVENTS)
        val events = JSONArray()
        items.forEach { e ->
            events.put(JSONObject().put("id", e.id).put("app", e.app).put("at", e.at).put("m", e.masked).put("s", e.spans)
                .put("cat", e.phoneCategory ?: JSONObject.NULL)
                .apply { if (e.display != null) put("d", e.display); if (e.from != null) put("f", e.from) })
        }
        val plain = JSONObject().put("v", 2).put("sent", sent).put("events", events).toString().toByteArray(Charsets.UTF_8)
        val cipher = xorStream(hmac(key, "JAGA-HANDOFF enc".toByteArray(Charsets.US_ASCII)), nonce, plain)
        val head = keyId(key) + "." + b64url(nonce) + "." + b64url(cipher)
        return PREFIX + head + "." + b64url(hmac(hmac(key, "JAGA-HANDOFF mac".toByteArray(Charsets.US_ASCII)), (PREFIX.trim() + "." + head).toByteArray(Charsets.US_ASCII)))
    }

    private fun xorStream(encKey: ByteArray, nonce: ByteArray, data: ByteArray): ByteArray {
        val out = ByteArray(data.size)
        var i = 0
        var block = 0
        while (i < data.size) {
            val ks = hmac(encKey, nonce + byteArrayOf((block ushr 24).toByte(), (block ushr 16).toByte(), (block ushr 8).toByte(), block.toByte()))
            for (j in ks.indices) { if (i + j >= data.size) break; out[i + j] = (data[i + j].toInt() xor ks[j].toInt()).toByte() }
            i += 32; block++
        }
        return out
    }

    fun keyId(key: ByteArray): String = MessageDigest.getInstance("SHA-256").digest(key)
        .joinToString("") { "%02x".format(it) }.substring(0, 8)

    /** Six digits shown on both sides while pairing. */
    fun pairCode(key: ByteArray): String {
        val d = hmac(key, "JAGA pair code".toByteArray(Charsets.US_ASCII))
        val n = ((d[0].toLong() and 0xff) shl 24) or ((d[1].toLong() and 0xff) shl 16) or ((d[2].toLong() and 0xff) shl 8) or (d[3].toLong() and 0xff)
        return (n % 1_000_000).toString().padStart(6, '0')
    }

    /** A pairing key from a jaga://pair?k=... link: exactly 32 bytes of base64url, or null. */
    fun parseKey(k: String?): ByteArray? {
        if (k == null || !Regex("[A-Za-z0-9_-]{43}").matches(k)) return null
        return runCatching { Base64.getUrlDecoder().decode(k) }.getOrNull()?.takeIf { it.size == 32 }
    }

    fun b64url(b: ByteArray): String = Base64.getUrlEncoder().withoutPadding().encodeToString(b)
    fun fromB64url(s: String): ByteArray = Base64.getUrlDecoder().decode(s)

    /** Web-app names for the apps JAGA reads (the web app accepts only names it knows). */
    fun appName(pkg: String, demo: Boolean): String = when {
        demo -> "Demo"
        pkg == "com.whatsapp" -> "WhatsApp"
        pkg == "com.whatsapp.w4b" -> "WhatsApp Business"
        pkg == "com.google.android.apps.messaging" -> "Messages"
        pkg == "com.samsung.android.messaging" -> "Samsung Messages"
        else -> "Phone app"
    }

    private fun hmac(key: ByteArray, msg: ByteArray): ByteArray =
        Mac.getInstance("HmacSHA256").apply { init(SecretKeySpec(key, "HmacSHA256")) }.doFinal(msg)
}
