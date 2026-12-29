package my.jaga.companion.analysis

import org.json.JSONArray
import org.json.JSONObject
import java.net.IDN
import java.util.regex.Pattern

/**
 * Steps 2 and 3: read typed features from raw text, then mask (REQ-INP-42, REQ-INP-22).
 * Raw text never leaves [Detector.extract]: the result holds masked text and typed feature names.
 * Hostnames are used in memory and dropped. Kept identical to analysis/jaga/features.py.
 */
class MaskedSpan(val mStart: Int, val mEnd: Int, val features: List<String>)

/**
 * [masked]: every link, number and code replaced; the rules read this. [display]: the copy shown to the
 * user (owner, 26 Dec 2026): only codes, card and account numbers replaced, links and phone numbers kept.
 * Names were already taken out before either was made (NameMask). [from]: an unknown sender's number.
 */
class Extracted(val masked: String, val features: List<String>, val spans: List<MaskedSpan>,
                val display: String? = null, val from: String? = null) {
    fun withFrom(f: String?) = Extracted(masked, features, spans, display, f)

    fun featureHits(name: String): List<Pair<Int, Int>> =
        spans.filter { name in it.features }.map { it.mStart to it.mEnd }

    /** Stored with a PENDING event so analysis can be re-run after a crash (D2). No raw text. */
    fun toJson(): String = JSONObject().apply {
        put("m", masked)
        if (display != null) put("d", display)
        if (from != null) put("f", from)
        put("s", JSONArray().apply {
            spans.forEach { s -> put(JSONArray().put(s.mStart).put(s.mEnd).put(JSONArray(s.features))) }
        })
    }.toString()

    companion object {
        fun fromJson(json: String): Extracted {
            val o = JSONObject(json)
            val a = o.getJSONArray("s")
            val spans = List(a.length()) { i ->
                val s = a.getJSONArray(i)
                val f = s.getJSONArray(2)
                MaskedSpan(s.getInt(0), s.getInt(1), List(f.length()) { f.getString(it) })
            }
            return Extracted(o.getString("m"), spans.flatMap { it.features }.toSortedSet().toList(), spans,
                o.optString("d").ifEmpty { null }, o.optString("f").ifEmpty { null })
        }
    }
}

class Detector(spec: Spec) {
    private val shorteners = spec.shorteners
    private val otpKeywords = spec.otpKeywords
    private val ci = Pattern.CASE_INSENSITIVE // ASCII-only, like Python re.ASCII | re.IGNORECASE

    private val email = Pattern.compile("[A-Za-z0-9._%+\\-]+@[A-Za-z0-9.\\-]+\\.[A-Za-z]{2,}")
    private val url: Pattern
    private val amount = Pattern.compile("(?<![A-Za-z])(?:RM|MYR) ?[0-9][0-9,]*(?:\\.[0-9]{1,2})?(?![0-9])", ci)
    private val card = Pattern.compile("(?<![0-9])[0-9]{4}[ \\-]?[0-9]{4}[ \\-]?[0-9]{4}[ \\-]?[0-9]{1,7}(?![0-9])")
    private val phones = listOf(
        "phone_mobile" to Pattern.compile("(?<![0-9+])(?:\\+?60[ \\-]?|0)1[0-9][ \\-]?[0-9]{3,4}[ \\-]?[0-9]{4}(?![0-9])"),
        "phone_toll_free" to Pattern.compile("(?<![0-9+])1[ \\-]?[38]00[ \\-]?[0-9]{2}[ \\-]?[0-9]{4}(?![0-9])"),
        "phone_landline" to Pattern.compile("(?<![0-9+])(?:\\+?60[ \\-]?|0)[3-9][ \\-]?[0-9]{3,4}[ \\-]?[0-9]{4}(?![0-9])"),
        "phone_international" to Pattern.compile("(?<![0-9+])\\+(?!60)[1-9][0-9 \\-]{6,15}[0-9](?![0-9])"),
    )
    private val accountPlain = Pattern.compile("(?<![0-9])[0-9]{10,19}(?![0-9])")
    private val accountDashed = Pattern.compile("(?<![0-9])[0-9]{2,6}(?:[ \\-][0-9]{2,8}){1,4}(?![0-9])")
    private val otpLong = Pattern.compile("(?<![0-9])(?<![0-9][.,:/])[0-9]{6,8}(?![0-9])(?![.,:/][0-9])(?![A-Za-z])")
    private val otpShort = Pattern.compile("(?<![0-9])(?<![0-9][.,:/])[0-9]{4,5}(?![0-9])(?![.,:/][0-9])(?![A-Za-z])")
    private val ipHost = Pattern.compile("[0-9]{1,3}(?:\\.[0-9]{1,3}){3}")
    // links with a scheme are read before e-mail addresses (TBD-24)
    private val urlScheme = Pattern.compile("https?://[^\\s<>\"']+", ci)
    // digits split by spaces, dots or dashes: "1 2 3 4 5 6" (TBD-24)
    private val digitsSpaced = Pattern.compile("(?<![0-9])[0-9]{1,4}(?:[ .\\-_*]{1,3}[0-9]{1,4}){2,}(?![0-9])")

    init {
        val tlds = spec.urlTlds.sortedWith(compareBy<String>({ -it.length }, { it })).joinToString("|")
        url = Pattern.compile(
            "(?:https?://|www\\.)[^\\s<>\"']+" +
                "|(?<![A-Za-z0-9@.\\-])(?:[A-Za-z0-9\\-]+\\.)+(?:$tlds)(?:[/?#][^\\s<>\"']*)?(?![A-Za-z0-9\\-])", ci)
    }

    /** Raw span in code points, while extracting. */
    private class Claim(val kind: String, val start: Int, val end: Int, val features: List<String>)

    fun extract(raw: String): Extracted {
        val cps = Text.codePoints(raw)
        fun cp(utf16: Int) = raw.codePointCount(0, utf16)
        val claimed = ArrayList<Claim>()
        fun free(s: Int, e: Int) = claimed.all { e <= it.start || s >= it.end }
        fun claim(kind: String, s: Int, e: Int, f: List<String>) {
            if (s < e && free(s, e)) claimed += Claim(kind, s, e, f)
        }
        fun each(p: Pattern, block: (Int, Int, String) -> Unit) {
            val m = p.matcher(raw)
            while (m.find()) block(cp(m.start()), cp(m.end()), m.group())
        }

        fun addUrl(s0: Int, e0: Int) {
            var e = e0
            while (e > s0 && cps[e - 1].toChar() in ".,!?;:)]}'\"" && cps[e - 1] < 128) e--
            if (s0 >= e || !free(s0, e)) return
            val u = Text.string(cps, s0, e)
            val host = toAsciiHost(host(u))
            val f = arrayListOf("url")
            if (host in shorteners) f += "url_shortener"
            if (ipHost.matcher(host).matches()) f += "url_ip"
            if (host.split('.').any { it.startsWith("xn--") }) f += "url_punycode"
            if ('@' in authority(u)) f += "url_userinfo"
            var low = Text.asciiLower(u)
            for (sep in "?#") { val i = low.indexOf(sep); if (i >= 0) low = low.substring(0, i) }
            if (low.endsWith(".apk")) f += "url_apk"
            if (Text.asciiLower(u).startsWith("http://")) f += "url_http"
            claim("url", s0, e, f)
        }

        each(urlScheme) { s, e, _ -> addUrl(s, e) }
        each(email) { s, e, _ -> claim("email", s, e, listOf("email")) }
        each(url) { s, e, _ -> addUrl(s, e) }

        each(amount) { s, e, _ -> claim("amount", s, e, listOf("amount")) }

        each(card) { s, e, g ->
            val digits = g.filter { it in '0'..'9' }
            if (digits.length in 13..19 && luhn(digits)) claim("card", s, e, listOf("card_number"))
        }

        for ((name, p) in phones) each(p) { s, e, _ -> claim("phone", s, e, listOf(name)) }

        each(accountPlain) { s, e, _ -> claim("account", s, e, listOf("account_number")) }
        each(accountDashed) { s, e, g ->
            if (g.count { it in '0'..'9' } >= 10) claim("account", s, e, listOf("account_number"))
        }

        each(otpLong) { s, e, _ -> claim("otp", s, e, listOf("otp_code")) }
        val low = Text.codePoints(Text.asciiLower(raw))
        each(otpShort) { s, e, _ ->
            val before = Text.string(low, maxOf(0, s - 25), s)
            if (otpKeywords.any { it in before }) claim("otp", s, e, listOf("otp_code"))
        }
        each(digitsSpaced) { s, e, g ->
            val digits = g.filter { it in '0'..'9' }
            if (digits.length < 5) return@each
            val before = Text.string(low, maxOf(0, s - 25), s)
            when {
                otpKeywords.any { it in before } -> claim("otp", s, e, listOf("otp_code"))
                (digits.startsWith("01") && digits.length in 10..11) || (digits.startsWith("601") && digits.length in 11..12) ->
                    claim("phone", s, e, listOf("phone_mobile"))
                else -> claim("number", s, e, listOf("number_spaced"))
            }
        }

        claimed.sortBy { it.start }
        val out = StringBuilder()
        val disp = StringBuilder()
        val spans = ArrayList<MaskedSpan>()
        var pos = 0
        var mpos = 0
        for (c in claimed) {
            out.append(Text.string(cps, pos, c.start))
            disp.append(Text.string(cps, pos, c.start))
            disp.append(if (c.kind in DISPLAY_MASKED) PLACEHOLDER[c.kind] else Text.string(cps, c.start, c.end))
            mpos += c.start - pos
            val piece = PLACEHOLDER[c.kind] ?: Text.string(cps, c.start, c.end)
            val len = piece.codePointCount(0, piece.length)
            spans += MaskedSpan(mpos, mpos + len, c.features)
            out.append(piece)
            mpos += len
            pos = c.end
        }
        out.append(Text.string(cps, pos, cps.size))
        disp.append(Text.string(cps, pos, cps.size))
        // Bracketed tags typed by the sender get full-width brackets, so only JAGA's own
        // placeholders use ASCII brackets (TBD-24).
        val ours = spans.filterIndexed { i, _ -> PLACEHOLDER.containsKey(claimed[i].kind) }.map { it.mStart to it.mEnd }.toSet()
        val maskedStr = out.toString()
        val labels = ArrayList<MaskedSpan>()
        val lm = LABEL.matcher(maskedStr)
        while (lm.find()) {
            val ms = maskedStr.codePointCount(0, lm.start())
            val me = ms + maskedStr.codePointCount(lm.start(), lm.end())
            if ((ms to me) in ours) continue
            val f = arrayListOf("bracket_label")
            if ("jaga" in Text.asciiLower(lm.group(1))) f += "fake_jaga_label"
            labels += MaskedSpan(ms, me, f)
            out.setCharAt(lm.start(), '\uFF3B')
            out.setCharAt(lm.end() - 1, '\uFF3D')
        }
        val all = (spans + labels).sortedBy { it.mStart }
        return Extracted(out.toString(), all.flatMap { it.features }.toSortedSet().toList(), all, disp.toString())
    }

    private fun host(url: String): String {
        var u = url
        val low = Text.asciiLower(u)
        for (p in listOf("https://", "http://")) if (low.startsWith(p)) { u = u.substring(p.length); break }
        for (sep in "/?#") { val i = u.indexOf(sep); if (i >= 0) u = u.substring(0, i) }
        if ('@' in u) u = u.substring(u.lastIndexOf('@') + 1)
        if (':' in u) u = u.substring(0, u.indexOf(':'))
        return u
    }

    /** user:pass@host:port part of a link, without the scheme and path. */
    private fun authority(url: String): String {
        var u = url
        val low = Text.asciiLower(u)
        for (p in listOf("https://", "http://")) if (low.startsWith(p)) { u = u.substring(p.length); break }
        for (sep in "/?#") { val i = u.indexOf(sep); if (i >= 0) u = u.substring(0, i) }
        return u
    }

    private fun toAsciiHost(host: String): String = host.split('.').joinToString(".") { label ->
        if (label.all { it.code < 128 }) Text.asciiLower(label)
        else try { IDN.toASCII(label) } catch (e: IllegalArgumentException) { "xn--invalid" }
    }

    private fun luhn(digits: String): Boolean {
        var total = 0
        for ((i, ch) in digits.reversed().withIndex()) {
            var d = ch - '0'
            if (i % 2 == 1) { d *= 2; if (d > 9) d -= 9 }
            total += d
        }
        return total % 10 == 0
    }

    companion object {
        val PLACEHOLDER = mapOf(
            "email" to "[EMAIL]", "url" to "[URL]", "card" to "[CARD]", "phone" to "[PHONE]",
            "account" to "[ACCOUNT]", "otp" to "[OTP]", "number" to "[NUMBER]",
        )
        /** What stays hidden in the copy shown to the user: codes, card and account numbers. */
        val DISPLAY_MASKED = setOf("otp", "card", "account")
        /** A short bracketed tag, e.g. "[OTP]" or "[JAGA VERIFIED SAFE]". */
        private val LABEL = Pattern.compile("\\[([A-Za-z][A-Za-z0-9 _\\-]{0,30})\\]")
    }
}
