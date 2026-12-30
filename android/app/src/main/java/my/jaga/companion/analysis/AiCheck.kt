package my.jaga.companion.analysis

import android.content.Context
import org.json.JSONObject

/**
 * One verdict per message (owner, 29 Dec 2026; REQ-INT-02): final = max(rules, lower end of the AI's
 * calibrated range). The AI is the English beta model bundled from rules/model; it can only raise the
 * rules' result, never lower it. Same arithmetic as the web app (web/src/secondOpinion.ts), checked by
 * ModelParityTest against the Python reference.
 */
class AiCheck(context: Context, private val spec: Spec) {
    private val assets = context.applicationContext.assets
    private fun text(name: String) = assets.open(name).bufferedReader().use { it.readText() }

    private val clf by lazy {
        val meta = text("jaga-clf.json")
        HashedClassifier(meta, assets.open(JSONObject(meta).getString("weights")).use { it.readBytes() })
    }
    private val conformal by lazy { Conformal(text("conformal.json")) }
    private val langId by lazy { LangId(text("langid.json")) }

    /** raised: the AI made it higher; same: it agreed or found less; other: not English, rules only. */
    data class Result(val category: Category, val ai: String, val cell: String, val nudge: Boolean = false)

    fun apply(masked: String, rules: Category, captureState: String): Result {
        val norm = Normaliser.normalise(masked, spec.smsSpeak)
        val cell = langId.identify(norm).first
        if (cell !in LANGUAGES) return Result(rules, "other", cell)
        val u = conformal.apply(clf.probabilities(norm.cps), cell, captureState)
        val final = Conformal.finalCategory(rules, u)
        return Result(final, if (final != rules) "raised" else "same", cell, Conformal.verifyNudge(final, u))
    }

    companion object {
        /** The model is an English beta (web: MODEL_GATE.languages). */
        val LANGUAGES = setOf("en")
        @Volatile private var shared: AiCheck? = null
        fun get(context: Context, spec: Spec): AiCheck = shared ?: AiCheck(context, spec).also { shared = it }
    }
}
