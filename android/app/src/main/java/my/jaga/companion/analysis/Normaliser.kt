package my.jaga.companion.analysis

import java.text.Normalizer
import java.util.Locale

/**
 * Step 4: normalise masked text, keeping an offset map back to it (REQ-ML-03).
 * Every output code point carries [start, end) in the masked text, so evidence found here is
 * quoted from the masked text. Kept identical to analysis/jaga/normalise.py.
 */
class Normalised(val cps: IntArray, val starts: IntArray, val ends: IntArray) {
    val text: String get() = Text.string(cps)
}

object Normaliser {
    private class C(var cp: Int, val s: Int, val e: Int)

    fun normalise(masked: String, smsSpeak: Map<String, String>): Normalised {
        val src = Text.codePoints(masked)

        // 1. drop zero-width; NFKC per code point; homoglyphs; lower-case
        val out = ArrayList<C>(src.size)
        for ((i, c) in src.withIndex()) {
            if (c in Text.ZERO_WIDTH) continue
            val nfkc = Normalizer.normalize(String(Character.toChars(c)), Normalizer.Form.NFKC)
            for (n in Text.codePoints(nfkc)) {
                val h = Text.HOMOGLYPHS[n] ?: n
                for (low in Text.codePoints(String(Character.toChars(h)).lowercase(Locale.ROOT))) out += C(low, i, i + 1)
            }
        }

        // 2. digits and symbols used as letters, only between two letters
        val orig = IntArray(out.size) { out[it].cp }
        for (k in 1 until out.size - 1) {
            val to = Text.LEET[orig[k]]
            if (to != null && Text.isAsciiLower(orig[k - 1]) && Text.isAsciiLower(orig[k + 1])) out[k].cp = to
        }

        // 3. spaced-out letters "o t p" -> "otp" (three or more single letters)
        val cps = IntArray(out.size) { out[it].cp }
        val n = cps.size
        val drop = HashSet<Int>()
        var k = 0
        while (k < n) {
            if (Text.isAsciiLetter(cps[k]) && (k == 0 || !Text.isWord(cps[k - 1])) &&
                (k + 1 == n || !Text.isWord(cps[k + 1]))
            ) {
                var letters = 1
                var j = k
                val seps = ArrayList<Int>()
                while (j + 2 < n && cps[j + 1] in Text.SPACED_SEPARATORS && Text.isAsciiLetter(cps[j + 2]) &&
                    (j + 3 == n || !Text.isWord(cps[j + 3]))
                ) {
                    seps += j + 1; letters++; j += 2
                }
                if (letters >= 3) { drop.addAll(seps); k = j + 1; continue }
            }
            k++
        }
        val kept = out.filterIndexed { idx, _ -> idx !in drop }

        // 4. whitespace: one space, trimmed
        val spaced = ArrayList<C>(kept.size)
        for (o in kept) {
            if (o.cp in Text.WHITESPACE) {
                if (spaced.isNotEmpty() && spaced.last().cp == 32) continue
                spaced += C(32, o.s, o.e)
            } else spaced += o
        }
        while (spaced.isNotEmpty() && spaced.first().cp == 32) spaced.removeAt(0)
        while (spaced.isNotEmpty() && spaced.last().cp == 32) spaced.removeAt(spaced.size - 1)

        // 5. SMS-speak, whole ASCII words only
        val result = ArrayList<C>(spaced.size)
        val m = spaced.size
        k = 0
        while (k < m) {
            val c = spaced[k].cp
            if (Text.isAsciiLower(c) && (k == 0 || !Text.isWord(spaced[k - 1].cp))) {
                var j = k
                while (j < m && Text.isAsciiLower(spaced[j].cp)) j++
                if (j == m || !Text.isWord(spaced[j].cp)) {
                    val token = buildString { for (t in k until j) appendCodePoint(spaced[t].cp) }
                    val expansion = smsSpeak[token]
                    if (expansion != null) {
                        val s = spaced[k].s
                        val e = spaced[j - 1].e
                        for (ch in Text.codePoints(expansion)) result += C(ch, s, e)
                        k = j
                        continue
                    }
                }
                for (t in k until j) result += spaced[t]
                k = j
                continue
            }
            result += spaced[k]
            k++
        }
        return Normalised(
            IntArray(result.size) { result[it].cp },
            IntArray(result.size) { result[it].s },
            IntArray(result.size) { result[it].e },
        )
    }
}
