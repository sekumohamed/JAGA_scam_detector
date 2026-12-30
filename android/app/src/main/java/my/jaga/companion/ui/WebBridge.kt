package my.jaga.companion.ui

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import android.webkit.JavascriptInterface
import android.webkit.WebView
import my.jaga.companion.alert.Alerter
import my.jaga.companion.analysis.AiCheck
import my.jaga.companion.analysis.Analysis
import my.jaga.companion.analysis.Category
import my.jaga.companion.analysis.Extracted
import my.jaga.companion.capture.JagaListenerService
import my.jaga.companion.capture.JagaStore
import my.jaga.companion.gate.CaptureState
import my.jaga.companion.gate.EventStatus
import my.jaga.companion.handoff.AutoSync
import my.jaga.companion.handoff.HandOff
import my.jaga.companion.handoff.Sender
import org.json.JSONArray
import org.json.JSONObject

/**
 * The only door between the bundled React interface and the phone (REQ-PRV-11, D6). It is added
 * to a WebView that can load nothing but JAGA's own bundled files, so no other page or app can
 * call it. Every method returns JSON text. Message text never comes back out except as the
 * stored MASKED copy; the drill's analyse() stores nothing.
 */
class WebBridge(private val activity: Activity, private val web: WebView) {
    private val store = JagaStore.get(activity)
    private val analyzer get() = JagaListenerService.sharedAnalyzer(activity)

    // ---------------- status and setup ----------------

    @JavascriptInterface
    fun status(): String {
        val p = store.protection()
        val access = JagaListenerService.accessGranted(activity)
        val connected = store.listenerConnected() && JagaListenerService.isConnected()
        val chosen = store.allowlist()
        val states = store.stateCounts()
        val counters = store.counters()
        return JSONObject()
            .put("enabled", p.enabled)
            .put("activationTime", if (p.enabled) p.activationTime else JSONObject.NULL)
            .put("access", access)
            .put("connected", connected)
            .put("canAlert", Alerter.canPost(activity))
            .put("clockChangedAt", store.longSetting(JagaStore.K_CLOCK_CHANGED) ?: JSONObject.NULL)
            .put("demoMode", store.demoMode())
            .put("lockScreenText", Alerter.LOCK_SCREEN_TEXT)
            .put("rulesVersion", analyzer.spec.version)
            .put("rulesStatus", analyzer.spec.status)
            .put("internetPermission", hasInternetPermission())
            .put("apps", JSONArray().apply {
                MainActivity.SUPPORTED.forEach { (pkg, label) ->
                    put(JSONObject().put("pkg", pkg).put("label", label)
                        .put("installed", isInstalled(pkg)).put("chosen", pkg in chosen))
                }
            })
            .put("lastConnect", store.longSetting(JagaStore.K_LAST_CONNECT) ?: JSONObject.NULL)
            .put("lastDisconnect", store.longSetting(JagaStore.K_LAST_DISCONNECT) ?: JSONObject.NULL)
            .put("lastEvent", store.longSetting(JagaStore.K_LAST_EVENT) ?: JSONObject.NULL)
            .put("pending", store.statusCount(EventStatus.PENDING))
            .put("held", store.statusCount(EventStatus.HELD))
            .put("states", JSONObject().apply { CaptureState.entries.forEach { put(it.name, states[it] ?: 0) } })
            .put("counters", JSONObject(counters as Map<*, *>))
            .put("uiLang", store.setting(JagaStore.K_UI_LANG) ?: "en")
            .put("options", JSONObject().put("threadBuffer", store.threadBuffer()).put("historyDays", store.historyDays())
                .put("screenLang", if (store.setting(JagaStore.K_SCREEN_LANG) == "ms") "ms" else "en")
                .put("secondOpinion", store.secondOpinion()))
            .toString()
    }

    @JavascriptInterface
    fun setApps(json: String): String {
        if (store.protection().enabled) return err("pause_first")
        val supported = MainActivity.SUPPORTED.map { it.first }.toSet()
        val arr = JSONArray(json)
        store.setAllowlist(List(arr.length()) { arr.getString(it) }.filter { it in supported && isInstalled(it) }.toSet())
        return ok()
    }

    /** REQ-INP-05: the result (how many existing messages were marked seen) arrives as an event. */
    @JavascriptInterface
    fun enable(): String = when {
        store.allowlist().isEmpty() -> err("no_apps")
        !JagaListenerService.accessGranted(activity) -> err("no_access")
        !JagaListenerService.enableProtection { n -> emit(JSONObject().put("type", "enabled").put("seen", n)) } -> err("connecting")
        else -> ok()
    }

    @JavascriptInterface
    fun pause(): String {
        JagaListenerService.pause(activity) { emit(JSONObject().put("type", "paused")) }
        return ok()
    }

    @JavascriptInterface
    fun wipe(): String {
        JagaListenerService.wipe(activity) { emit(JSONObject().put("type", "wiped")) }
        return ok()
    }

    @JavascriptInterface
    fun setDemoMode(on: Boolean): String { store.setDemoMode(on); return ok() }

    /** Manual delete (owner, 29 Dec 2026): one message, or the whole history. */
    @JavascriptInterface
    fun deleteEvent(id: Int): String = JSONObject().put("ok", true).put("deleted", store.deleteEvent(id.toLong())).toString()

    @JavascriptInterface
    fun deleteHistory(): String = JSONObject().put("ok", true).put("deleted", store.deleteHistory()).toString()

    /** Settings the page may change: history expiry in days (0, 7, 30, 90, 365), the thread buffer (off by default),
     *  the screen language and the English beta AI second opinion (on by default). */
    @JavascriptInterface
    fun setOption(key: String, value: String): String = when (key) {
        "historyDays" -> value.toIntOrNull()?.takeIf { it in JagaStore.HISTORY_CHOICES }?.let {
            store.putSettings(mapOf(JagaStore.K_HISTORY_DAYS to it.toString()))
            JSONObject().put("ok", true).put("deleted", store.expireOld()).toString()
        } ?: err("bad_value")
        "screenLang" -> { store.putSettings(mapOf(JagaStore.K_SCREEN_LANG to if (value == "ms") "ms" else "en")); ok() }
        "threadBuffer" -> { store.putSettings(mapOf(JagaStore.K_THREAD_BUFFER to if (value == "true") "1" else "0")); ok() }
        "secondOpinion" -> { store.putSettings(mapOf(JagaStore.K_SECOND_OPINION to if (value == "false") "0" else "1")); ok() }
        else -> err("unknown_option")
    }

    @JavascriptInterface
    fun setLanguage(lang: String): String {
        if (lang !in setOf("en", "ms")) return err("unsupported")
        store.putSettings(mapOf(JagaStore.K_UI_LANG to lang)); return ok()
    }

    /**
     * Evidence Pack: hands the masked case report (built by the page from what JAGA keeps) to Android's
     * share sheet, so the user picks where it is saved or sent. Plain text only; JAGA itself sends nothing.
     */
    @JavascriptInterface
    fun shareReport(name: String, text: String): String {
        if (text.length > 20_000 || !Regex("JAGA-case-[0-9-]{1,20}\\.txt").matches(name)) return err("bad_report")
        val send = Intent(Intent.ACTION_SEND).setType("text/plain")
            .putExtra(Intent.EXTRA_SUBJECT, name).putExtra(Intent.EXTRA_TEXT, text)
        activity.runOnUiThread { runCatching { activity.startActivity(Intent.createChooser(send, "Save or send the case report")) } }
        return ok()
    }

    /** Opens a system screen. Only these fixed targets; the page cannot open arbitrary intents. */
    @JavascriptInterface
    fun open(target: String): String {
        val pkgUri = Uri.parse("package:${activity.packageName}")
        val intent = when (target) {
            "access" -> Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)
            "appinfo" -> Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, pkgUri)
            "battery" -> Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)
            "alerts" -> Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, activity.packageName)
            "basic" -> Intent(activity, StatusActivity::class.java)
            "webapp" -> Intent(Intent.ACTION_VIEW, Uri.parse(AutoSync.webAppLink(store)))
            else -> return err("unknown")
        }
        activity.runOnUiThread { runCatching { activity.startActivity(intent) } }
        return ok()
    }

    @JavascriptInterface
    fun requestAlerts(): String {
        activity.runOnUiThread {
            if (Build.VERSION.SDK_INT >= 33) activity.requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 1)
            else runCatching { activity.startActivity(Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, activity.packageName)) }
        }
        return ok()
    }

    // ---------------- history (REQ-PRV-11, ALR-05) ----------------

    @JavascriptInterface
    fun events(limit: Int, demo: Boolean): String = JSONArray().apply {
        store.expireOld()
        store.recentEvents(limit.coerceIn(1, 500), demo).forEach { r ->
            put(JSONObject()
                .put("id", r.id).put("app", MainActivity.label(r.pkg)).put("receiveTime", r.receiveTime)
                .put("entryTime", r.entryTime ?: JSONObject.NULL)
                .put("state", r.state.name).put("status", r.status.name).put("length", r.textLength)
                .put("category", r.category ?: JSONObject.NULL)
                .put("rules", JSONArray(r.rules?.split(",")?.filter { it.isNotBlank() }.orEmpty()))
                .put("alerted", r.alerted).put("demo", r.demo))
        }
    }.toString()

    /** One event: masked text, the stored rule result, and the rules' plain reasons (ALR-04). */
    @JavascriptInterface
    fun event(id: Long): String {
        var r = store.event(id) ?: return err("not_found")
        // A message checked before the AI was part of the verdict: apply it once now (raise only).
        if (r.ai == null && r.extracted != null && r.category != null) runCatching {
            val rc = Category.valueOf(r.category!!)
            val v = if (!store.secondOpinion()) AiCheck.Result(rc, "off", "")
                else AiCheck.get(activity, analyzer.spec).apply(Extracted.fromJson(r.extracted!!).masked, rc, r.state.name)
            store.saveAi(r.id, v.category.name, rc.name, v.ai)
            r = store.event(id) ?: r
        }
        val rules = analyzer.spec.rules.associateBy { it.id }
        val fired = r.rules?.split(",")?.filter { it.isNotBlank() }.orEmpty()
        val o = JSONObject()
            .put("id", r.id).put("app", MainActivity.label(r.pkg)).put("receiveTime", r.receiveTime)
            .put("entryTime", r.entryTime ?: JSONObject.NULL)
            .put("state", r.state.name).put("status", r.status.name).put("length", r.textLength)
            .put("category", r.category ?: JSONObject.NULL).put("alerted", r.alerted).put("demo", r.demo)
            .put("rules", JSONArray().apply {
                fired.forEach { rid -> rules[rid]?.let { put(ruleJson(it.id, it.category, it.reason, it.playbook)) } }
            })
            .put("evidence", JSONArray(r.evidence ?: "[]"))
            .put("ruleCategory", r.ruleCategory ?: r.category ?: JSONObject.NULL).put("ai", r.ai ?: JSONObject.NULL)
            // ANA-09: the AI's range reaches High while the verdict is lower: suggest checking first (shown, never an alert)
            .put("aiNudge", if ((r.ai == "raised" || r.ai == "same") && r.extracted != null && store.secondOpinion()) runCatching {
                val rc = Category.valueOf(r.ruleCategory ?: r.category!!)
                AiCheck.get(activity, analyzer.spec).apply(Extracted.fromJson(r.extracted!!).masked, rc, r.state.name).nudge
            }.getOrDefault(false) else false)
        if (r.extracted != null) {
            val ex = Extracted.fromJson(r.extracted)
            o.put("masked", ex.masked).put("features", JSONArray(ex.features))
            o.put("display", ex.display ?: JSONObject.NULL).put("from", ex.from ?: JSONObject.NULL)
            // Warning-sign words are recomputed from the stored masked copy; they never change the category.
            o.put("signals", signalsJson(analyzer.evaluate(ex)))
        } else o.put("masked", JSONObject.NULL)
        return o.toString()
    }

    // ---------------- Privacy Receipt (REQ-PRV-02, ALR-06) ----------------

    @JavascriptInterface
    fun receipt(id: Long): String {
        val r = store.event(id) ?: return err("not_found")
        val days = store.historyDays()
        return receiptJson(since = r.receiveTime)
            .put("expiry", if (days > 0) r.receiveTime + days * 86_400_000L else JSONObject.NULL)
            .put("eventId", r.id).put("app", MainActivity.label(r.pkg)).put("receiveTime", r.receiveTime)
            .put("state", r.state.name).put("category", r.category ?: JSONObject.NULL).put("demo", r.demo)
            .put("maskedKept", r.extracted != null)
            .toString()
    }

    /** The receipt for the protection period as a whole, shown on the home screen (demo step 1). */
    @JavascriptInterface
    fun receiptOverall(): String {
        val p = store.protection()
        val since = if (p.enabled) p.activationTime else 0L
        return receiptJson(since).put("since", if (p.enabled) since else JSONObject.NULL).toString()
    }

    private fun receiptJson(since: Long): JSONObject {
        val calls = store.networkCallsSince(since)
        return JSONObject()
            .put("mode", "LOCAL_ONLY")
            .put("processedOn", "phone")
            .put("rulesVersion", analyzer.spec.version)
            .put("internetPermission", hasInternetPermission())
            .put("networkCalls", JSONArray().apply {
                calls.forEach { c ->
                    put(JSONObject().put("at", c.at).put("host", c.host).put("purpose", c.purpose)
                        .put("bytesOut", c.bytesOut).put("bytesIn", c.bytesIn).put("ok", c.ok))
                }
            })
            // hand-offs to the JAGA web app on this phone (masked copies only, TBD-22)
            .put("exports", JSONArray().apply {
                val log = runCatching { JSONArray(store.setting(JagaStore.K_HANDOFF_LOG) ?: "[]") }.getOrDefault(JSONArray())
                for (i in 0 until log.length()) log.optJSONObject(i)?.takeIf { it.optLong("at") >= since }?.let { put(it) }
            })
            .put("expiry", JSONObject.NULL) // per message: set by receipt(id)
            .put("expiryDays", store.historyDays())
    }

    // ---------------- hand-off to the JAGA web app (TBD-22) ----------------

    private fun handoffKey(): ByteArray? = AutoSync.key(store)

    @JavascriptInterface
    fun handoffStatus(): String {
        val key = handoffKey()
        return JSONObject()
            .put("paired", key != null)
            .put("pairedAt", store.longSetting(JagaStore.K_HANDOFF_AT) ?: JSONObject.NULL)
            .put("code", key?.let { HandOff.pairCode(it) } ?: JSONObject.NULL)
            .put("keyId", key?.let { HandOff.keyId(it) } ?: JSONObject.NULL)
            .put("unsent", AutoSync.pending(store))
            .put("auto", AutoSync.enabled(store))
            .put("webAppInstalled", Sender.installedWebApp(activity) != null)
            .put("webAppUrl", HandOff.WEB_APP_URL)
            .toString()
    }

    @JavascriptInterface
    fun handoffUnpair(): String {
        store.removeSettings(listOf(JagaStore.K_HANDOFF_KEY, JagaStore.K_HANDOFF_AT, JagaStore.K_HANDOFF_UPTO, JagaStore.K_HANDOFF_AUTO))
        return ok()
    }

    /** [what]: "new" (every checked message not sent yet, up to 50) or one event id. */
    @JavascriptInterface
    fun handoffSend(what: String): String = try { handoffSendInner(what) } catch (e: Exception) {
        android.util.Log.w("JagaHandOff", "send failed: ${e.javaClass.simpleName}")
        err("failed")
    }

    private fun handoffSendInner(what: String): String {
        val key = handoffKey() ?: return err("not_paired")
        if (what == "new") return AutoSync.sendPending(activity, store).toString()
        val rows = listOfNotNull(what.toLongOrNull()?.let { store.event(it) }
            ?.takeIf { it.extracted != null && it.id > (store.longSetting(JagaStore.K_NAMEMASK_FROM) ?: Long.MAX_VALUE) })
        if (rows.isEmpty()) return JSONObject().put("ok", true).put("sent", 0).toString()
        val items = rows.map { r ->
            val ex = JSONObject(r.extracted!!)
            HandOff.Item(r.id, HandOff.appName(r.pkg, r.demo), r.receiveTime, ex.getString("m"), ex.getJSONArray("s"), r.category,
                ex.optString("d").ifEmpty { null }, ex.optString("f").ifEmpty { null })
        }
        val via = Sender.send(activity, HandOff.envelope(key, items, System.currentTimeMillis())) ?: return err("no_web_app")
        Sender.log(store, items.size, via)
        return JSONObject().put("ok", true).put("sent", items.size).put("via", via).toString()
    }

    /** One-time switch: send automatically from now on. Turning it on sends what is waiting now. */
    @JavascriptInterface
    fun handoffAuto(on: Boolean): String {
        if (handoffKey() == null) return err("not_paired")
        AutoSync.setEnabled(store, on)
        if (!on) return ok()
        val r = if (AutoSync.pending(store) > 0) AutoSync.sendPending(activity, store) else JSONObject().put("ok", true).put("sent", 0)
        return r.toString()
    }

    // ---------------- analysis for the drill coach (REQ-DRL-03) ----------------

    /** Runs the real analyser on fictional drill text or a player's reply. Nothing is stored. */
    @JavascriptInterface
    fun analyse(text: String): String {
        if (text.length > 2000) return err("too_long")
        val a = analyzer.analyse(text)
        return analysisJson(a).toString()
    }

    private fun analysisJson(a: Analysis): JSONObject {
        val rules = analyzer.spec.rules.associateBy { it.id }
        return JSONObject()
            .put("masked", a.masked)
            .put("category", a.category.name)
            .put("rules", JSONArray().apply { a.rules.forEach { rid -> rules[rid]?.let { put(ruleJson(it.id, it.category, it.reason, it.playbook)) } } })
            .put("evidence", JSONArray().apply { a.evidence.forEach { put(JSONArray().put(it.start).put(it.end).put(it.rule)) } })
            .put("signals", signalsJson(a))
    }

    private fun signalsJson(a: Analysis) = JSONArray().apply {
        a.signals.forEach { put(JSONArray().put(it.start).put(it.end).put(it.lexicon)) }
    }

    private fun ruleJson(id: String, category: Category, reason: String, playbook: String) =
        JSONObject().put("id", id).put("category", category.name).put("reason", reason).put("playbook", playbook)

    // ---------------- drill store (DRL-13, DRL-16) ----------------

    /** DRL-09: a local limit on how many drills start per hour. */
    @JavascriptInterface
    fun drillCanStart(): String {
        val n = store.drillSessionsSince(System.currentTimeMillis() - 3_600_000L)
        return JSONObject().put("ok", n < DRILLS_PER_HOUR).put("startedLastHour", n).put("limit", DRILLS_PER_HOUR).toString()
    }

    /**
     * Saves a finished or stopped drill session. Any free-text reply is masked again here, so a
     * real-looking number, code or link a player typed is never stored as typed (DRL-10).
     */
    @JavascriptInterface
    fun drillSave(json: String): String {
        val o = JSONObject(json)
        val steps = o.optJSONArray("steps") ?: JSONArray()
        for (i in 0 until steps.length()) {
            val s = steps.getJSONObject(i)
            if (s.has("reply")) s.put("reply", analyzer.extract(s.getString("reply").take(500)).masked)
        }
        val id = store.saveDrillSession(
            started = o.getLong("started"), ended = if (o.has("ended")) o.getLong("ended") else null,
            scenario = o.getString("scenario").take(64), lang = o.getString("lang").take(8),
            outcome = o.optString("outcome").takeIf { it.isNotBlank() }?.take(16), log = o.toString(),
        )
        return JSONObject().put("ok", true).put("id", id).toString()
    }

    @JavascriptInterface
    fun drillSessions(limit: Int): String = JSONArray().apply {
        store.drillSessions(limit.coerceIn(1, 100)).forEach {
            put(JSONObject().put("id", it.id).put("started", it.started).put("ended", it.ended ?: JSONObject.NULL)
                .put("scenario", it.scenario).put("lang", it.lang).put("outcome", it.outcome ?: JSONObject.NULL))
        }
    }.toString()

    // ---------------- helpers ----------------

    private fun emit(o: JSONObject) {
        val js = "window.jagaNative && window.jagaNative(${JSONObject.quote(o.toString())})"
        activity.runOnUiThread { web.evaluateJavascript(js, null) }
    }

    private fun hasInternetPermission(): Boolean = try {
        val info = activity.packageManager.getPackageInfo(activity.packageName, PackageManager.GET_PERMISSIONS)
        info.requestedPermissions?.contains(Manifest.permission.INTERNET) == true
    } catch (e: Exception) { true } // unknown: never claim "no internet"

    private fun isInstalled(pkg: String) = try {
        activity.packageManager.getPackageInfo(pkg, 0); true
    } catch (e: PackageManager.NameNotFoundException) { false }

    private fun ok() = """{"ok":true}"""
    private fun err(code: String) = JSONObject().put("ok", false).put("error", code).toString()

    companion object {
        const val DRILLS_PER_HOUR = 12
    }
}
