package my.jaga.companion.analysis

import org.json.JSONObject
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.security.MessageDigest

/**
 * The compact on-device classifier (REQ-INT-01 Tier 1): hashed character n-grams and whole words
 * over the NORMALISED MASKED text, then multinomial logistic regression. Kept identical to
 * analysis/jaga/classifier.py, adding the same doubles in the same order.
 */
class HashedClassifier(metaJson: String, weightBytes: ByteArray) {
    val meta = JSONObject(metaJson)
    val classes: List<String> = meta.getJSONArray("classes").let { a -> List(a.length()) { a.getString(it) } }
    private val ngrams: IntArray = meta.getJSONArray("ngrams").let { a -> IntArray(a.length()) { a.getInt(it) } }
    private val buckets: Int = meta.getInt("buckets")
    private val k = classes.size
    private val bias: DoubleArray
    private val w: FloatArray
    val sha256: String = meta.getString("sha256")

    init {
        val digest = MessageDigest.getInstance("SHA-256").digest(weightBytes).joinToString("") { "%02x".format(it) }
        require(digest == sha256) { "weights do not match their hash" }
        val fb = ByteBuffer.wrap(weightBytes).order(ByteOrder.LITTLE_ENDIAN).asFloatBuffer()
        val all = FloatArray(fb.remaining()).also { fb.get(it) }
        bias = DoubleArray(k) { all[it].toDouble() }
        w = all.copyOfRange(k, all.size)
    }

    fun probabilities(cps: IntArray): DoubleArray {
        val logits = DoubleArray(k) { bias[it] }
        for ((bucket, v) in features(cps, ngrams, buckets)) {
            val base = bucket * k
            for (c in 0 until k) logits[c] += w[base + c].toDouble() * v
        }
        val top = logits.max()
        val exps = DoubleArray(k) { StrictMath.exp(logits[it] - top) }
        var total = 0.0
        for (e in exps) total += e
        return DoubleArray(k) { exps[it] / total }
    }

    companion object {
        private const val FNV_OFFSET = 0x811C9DC5L
        private const val FNV_PRIME = 0x01000193L

        fun fnv1a(values: IntArray, from: Int, to: Int, tag: Int): Long {
            var h = FNV_OFFSET
            fun mix(v: Int) {
                for (shift in intArrayOf(0, 8, 16, 24)) {
                    h = h xor ((v ushr shift) and 0xFF).toLong()
                    h = (h * FNV_PRIME) and 0xFFFFFFFFL
                }
            }
            mix(tag)
            for (i in from until to) mix(values[i])
            return h
        }

        /** Sorted (bucket, weight) pairs, L2-normalised counts. */
        fun features(cps: IntArray, ngrams: IntArray, buckets: Int): List<Pair<Int, Double>> {
            val seq = ArrayList<Int>(cps.size + 2).apply { add(0x20) }
            for (c0 in cps) {
                val c = if (Text.isWord(c0) || c0 == 0x5B || c0 == 0x5D) c0 else 0x20
                if (!(c == 0x20 && seq.last() == 0x20)) seq += c
            }
            if (seq.last() != 0x20) seq += 0x20
            val arr = seq.toIntArray()
            val counts = HashMap<Int, Int>()
            for (n in ngrams) for (i in 0..arr.size - n) {
                val b = (fnv1a(arr, i, i + n, n) % buckets).toInt()
                counts[b] = (counts[b] ?: 0) + 1
            }
            var i = 0
            while (i < arr.size) {
                if (arr[i] == 0x20) { i++; continue }
                val s = i
                while (i < arr.size && arr[i] != 0x20) i++
                val b = (fnv1a(arr, s, i, 0x57) % buckets).toInt()
                counts[b] = (counts[b] ?: 0) + 1
            }
            // Counts are small integers, so the sum of squares is exact in any order.
            var sq = 0.0
            for (v in counts.values) sq += v.toDouble() * v
            val norm = if (sq == 0.0) 1.0 else Math.sqrt(sq)
            return counts.keys.sorted().map { it to counts.getValue(it) / norm }
        }
    }
}
