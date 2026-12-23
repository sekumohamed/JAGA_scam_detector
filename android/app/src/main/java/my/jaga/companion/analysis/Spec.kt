package my.jaga.companion.analysis

import org.json.JSONArray
import org.json.JSONObject

/** The shared rule specification, rules/spec/jaga-rules.json (REQ-ARC-01). */
class Spec(
    val version: String,
    val status: String,
    val lexicons: Map<String, List<String>>,
    val rules: List<Rule>,
    val shorteners: Set<String>,
    val urlTlds: List<String>,
    val otpKeywords: List<String>,
    val smsSpeak: Map<String, String>,
    /** Lexicons reported as warning-sign words. They never change the category. */
    val signalLexicons: List<String> = emptyList(),
) {
    sealed interface Cond {
        data class Lex(val name: String) : Cond
        data class Feature(val name: String) : Cond
        data class Any(val of: List<Cond>) : Cond
    }

    data class Near(val lex: String, val before: Int?, val after: Int?)

    data class Rule(
        val id: String,
        val category: Category,
        val reason: String,
        val playbook: String,
        val fpLimit: Double,
        val all: List<Cond>,
        val window: Int?,
        val noneNear: List<Near>,
    )

    companion object {
        fun parse(json: String): Spec {
            val o = JSONObject(json)
            val lex = o.getJSONObject("lexicons")
            val det = o.getJSONObject("detectors")
            val sms = det.getJSONObject("sms_speak")
            return Spec(
                version = o.getString("version"),
                status = o.getString("status"),
                lexicons = lex.keys().asSequence().associateWith { strings(lex.getJSONArray(it)) },
                rules = objects(o.getJSONArray("rules")).map { r ->
                    Rule(
                        id = r.getString("id"),
                        category = Category.valueOf(r.getString("category")),
                        reason = r.getString("reason"),
                        playbook = r.optString("playbook", ""),
                        fpLimit = r.getDouble("fp_limit"),
                        all = objects(r.getJSONArray("all")).map(::cond),
                        window = if (r.has("window")) r.getInt("window") else null,
                        noneNear = if (r.has("none_near")) objects(r.getJSONArray("none_near")).map {
                            Near(it.getString("lex"),
                                if (it.has("before")) it.getInt("before") else null,
                                if (it.has("after")) it.getInt("after") else null)
                        } else emptyList(),
                    )
                },
                shorteners = strings(det.getJSONArray("shorteners")).toSet(),
                urlTlds = strings(det.getJSONArray("url_tlds")),
                otpKeywords = strings(det.getJSONArray("otp_keywords")),
                smsSpeak = sms.keys().asSequence().associateWith { sms.getString(it) },
                signalLexicons = o.optJSONArray("signal_lexicons")?.let(::strings) ?: emptyList(),
            )
        }

        private fun cond(o: JSONObject): Cond = when {
            o.has("lex") -> Cond.Lex(o.getString("lex"))
            o.has("feature") -> Cond.Feature(o.getString("feature"))
            else -> Cond.Any(objects(o.getJSONArray("any")).map(::cond))
        }

        private fun strings(a: JSONArray) = List(a.length()) { a.getString(it) }
        private fun objects(a: JSONArray) = List(a.length()) { a.getJSONObject(it) }
    }
}

/** REQ-INP-28 order for max(). */
enum class Category { INSUFFICIENT, CAUTION, ELEVATED, HIGH, CRITICAL }
