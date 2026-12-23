package my.jaga.companion.analysis

import org.json.JSONObject

/** The possible range shown on the phone (REQ-INT-03/04). Never a percentage (INT-25). */
data class Uncertainty(
    val set: List<String>,
    val low: String?,
    val high: String?,
    val abstain: String?,
    val cell: String?,
    val n: Int,
)

/**
 * Applies a calibration artifact written by analysis/jaga/conformal.py. Kept identical to apply()
 * there. The final category is max(rule floor, low end): a model can only raise it (INT-02).
 */
class Conformal(json: String) {
    private val o = JSONObject(json)
    val model: String = o.getString("model")
    val alpha: Double = o.getDouble("alpha")
    val alphaHigh: Double = o.getDouble("alpha_high")
    private val classes = o.getJSONArray("classes").let { a -> List(a.length()) { a.getString(it) } }
    private val cells = o.getJSONObject("cells")

    fun apply(probs: DoubleArray, langCell: String, captureState: String): Uncertainty {
        if (langCell == "unk") return abstain("UNUSUAL_LANGUAGE")
        for (key in cellKeys(langCell, captureState)) {
            if (!cells.has(key)) continue
            val c = cells.getJSONObject(key)
            val qhat = if (c.isNull("qhat")) Double.POSITIVE_INFINITY else c.getDouble("qhat")
            val hi = classes.indexOf("HIGH")
            val inSet = probs.indices.filter { 1.0 - probs[it] <= qhat }.toMutableList()
            if (probs[hi] >= c.getDouble("lambda_high") && hi !in inSet) inSet += hi
            inSet.sort()
            if (inSet.isEmpty()) inSet += classes.indices
            return Uncertainty(inSet.map { classes[it] }, classes[inSet.first()], classes[inSet.last()], null, key, c.getInt("n"))
        }
        return abstain(if (stateGroup(captureState) == "truncated") "TRUNCATED_NOT_CALIBRATED" else "CELL_TOO_SMALL")
    }

    private fun abstain(reason: String) = Uncertainty(classes, null, null, reason, null, 0)

    companion object {
        val LANG_GROUP = mapOf("en" to "latin", "ms" to "latin", "manglish" to "latin", "zh" to "zh", "ta" to "ta",
            "mixed" to "other", "unk" to "other")

        fun stateGroup(state: String) = if (state == "TRUNCATED") "truncated" else "full"

        fun cellKeys(lang: String, state: String): List<String> {
            val sg = stateGroup(state)
            return listOf("$lang|$sg", "${LANG_GROUP[lang] ?: "other"}|$sg", "*|$sg")
        }

        /** INT-02 safety floor. */
        fun finalCategory(ruleFloor: Category, u: Uncertainty): Category {
            val low = u.low?.let { Category.valueOf(it) } ?: return ruleFloor
            return if (low.ordinal > ruleFloor.ordinal) low else ruleFloor
        }

        /** INT-08: the upper end may suggest checking, never alarm. */
        fun verifyNudge(final: Category, u: Uncertainty) = u.high == "HIGH" && final.ordinal < Category.HIGH.ordinal
    }
}
