package my.jaga.companion.capture

import android.content.ComponentName
import android.content.Context
import android.provider.Settings
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import android.util.Log
import my.jaga.companion.alert.AlertPolicy
import my.jaga.companion.alert.Alerter
import my.jaga.companion.analysis.AiCheck
import my.jaga.companion.analysis.Analyzer
import my.jaga.companion.analysis.Extracted
import my.jaga.companion.analysis.RulePack
import my.jaga.companion.analysis.Spec
import my.jaga.companion.gate.CaptureState
import my.jaga.companion.gate.Counters
import my.jaga.companion.ui.MainActivity
import org.json.JSONArray
import my.jaga.companion.gate.Gate
import my.jaga.companion.gate.StateClassifier
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors

/**
 * The capture service. Everything runs on one background thread, so Enable Protection and
 * incoming notifications are handled strictly in order.
 *
 * Gate steps 1-3 happen here, before any extras are read (REQ-INP-08, REQ-INP-11):
 *   1 protection enabled   2 package on the allowlist   3 not JAGA itself
 * Logs carry counts and states only, never text, senders or keys (REQ-INP-24).
 */
class JagaListenerService : NotificationListenerService() {

    private val store by lazy { JagaStore.get(this) }

    override fun onListenerConnected() {
        instance = this
        val now = System.currentTimeMillis()
        worker.execute {
            store.markListener(true, now)
            // D2: finish events saved as PENDING by a process that was killed mid-analysis.
            val recovered = recoverPending()
            if (recovered > 0) store.commit("", null, emptyList(), emptyList(), mapOf("recovered_pending" to recovered))
            store.closeExpiredHolds(now)
        }
        Log.i(TAG, "listener connected")
    }

    override fun onListenerDisconnected() {
        if (instance === this) instance = null
        val now = System.currentTimeMillis()
        worker.execute { store.markListener(false, now) }
        Log.w(TAG, "listener disconnected, requesting rebind")
        // REQ-INP-17: ask to be bound again at once; the status screen shows "degraded" meanwhile.
        requestRebind(ComponentName(this, JagaListenerService::class.java))
    }

    override fun onNotificationPosted(sbn: StatusBarNotification) {
        val receiveTime = System.currentTimeMillis()
        val pkg = sbn.packageName
        worker.execute {
            if (ClockWatch.jumped(this, store) && store.protection().enabled) {
                store.markClockChanged(receiveTime)
                Log.w(TAG, "phone clock moved since last check")
            }
            handle(sbn, pkg, receiveTime)
        }
    }

    private fun handle(sbn: StatusBarNotification, pkg: String, receiveTime: Long) {
        try {
            val p = store.protection()
            if (!p.enabled) return // not counted per post: nothing is read and nothing is enabled
            if (pkg !in store.allowlist()) {
                store.commit("", null, emptyList(), emptyList(), mapOf(Counters.DROPPED_NOT_ALLOWLISTED to 1))
                return // extras never read
            }
            if (pkg == packageName) {
                store.commit("", null, emptyList(), emptyList(), mapOf(Counters.DROPPED_OWN_PACKAGE to 1))
                return
            }
            val incoming = NotificationParser.parse(sbn, receiveTime)
            val result = gate().process(incoming)
            // Phase 2: features -> mask -> rules -> alert, on the text in memory only.
            for ((event, text) in result.toAnalyse) {
                val id = store.pendingIdsFor(listOf(event.entryHmac)).firstOrNull() ?: continue
                val extracted = analyzer().extract(text).withFrom(event.from) // raw text is not used after this line
                store.saveExtracted(id, extracted.toJson())
                finish(id, pkg, extracted, event.state == CaptureState.TRUNCATED)
            }
            store.closeExpiredHolds(receiveTime)
            Log.i(TAG, "posted: states=${result.events.map { it.state }} counters=${result.counters}")
        } catch (e: Exception) {
            Log.e(TAG, "capture failed: ${e.javaClass.simpleName}") // no message, it could hold content
        }
    }

    /** Rules, then the AI (raise only), then the alert decision. Logs carry category and rule ids only (REQ-INP-24). */
    private fun finish(id: Long, pkg: String, extracted: Extracted, truncated: Boolean) {
        val a = analyzer().evaluate(extracted)
        // One verdict per message (owner, 29 Dec 2026): max(rules, lower end of the AI's range), English beta
        val v = if (!store.secondOpinion()) AiCheck.Result(a.category, "off", "")
            else runCatching { AiCheck.get(this, analyzer().spec).apply(a.masked, a.category, if (truncated) "TRUNCATED" else "NEW") }
                .getOrElse { AiCheck.Result(a.category, "pending", "") }
        val category = v.category
        val action = AlertPolicy.decide(category, store.elevatedAlertsSince(System.currentTimeMillis() - AlertPolicy.HOUR_MS))
        val top = analyzer().spec.rules.filter { it.id in a.rules }.maxByOrNull { it.category }
        val reason = (top?.reason ?: if (v.ai == "raised") "JAGA's on-device AI model rated this message ${category.name.lowercase()}." else "") + if (truncated) " Only part of the message was visible." else ""
        val evidence = JSONArray().apply { a.evidence.forEach { put(JSONArray().put(it.start).put(it.end).put(it.rule)) } }
        val alerted = Alerter.post(this, id, action, category, MainActivity.label(pkg), reason)
        store.saveAnalysis(id, category.name, a.rules.joinToString(","), evidence.toString(), alerted, a.category.name, v.ai)
        // DRL-16: Demo-mode events stay out of the analysed and alert metrics.
        val demo = store.event(id)?.demo == true
        store.commit("", null, emptyList(), emptyList(),
            if (demo) mapOf("demo_analysed" to 1)
            else mapOf("analysed_${category.name.lowercase()}" to 1) + (if (alerted) mapOf("alert_posted" to 1) else emptyMap()))
        Log.i(TAG, "analysed: category=$category ruleCategory=${a.category} ai=${v.ai} rules=${a.rules} action=$action posted=$alerted demo=$demo")
    }

    private fun recoverPending(): Int {
        var n = 0
        for ((id, pkg, json) in store.pendingForRecovery()) {
            if (json == null) store.markNotAnalysed(id) // killed before masking: raw text is gone, never guessed
            else finish(id, pkg, Extracted.fromJson(json), truncated = false)
            n++
        }
        return n
    }

    /** REQ-INP-05: record activation time and snapshot visible conversations, never analysing them. */
    private fun enableNow(done: (Int) -> Unit) {
        worker.execute {
            val activation = System.currentTimeMillis()
            val allow = store.allowlist()
            val visible = try {
                activeNotifications.orEmpty()
                    .filter { it.packageName in allow && it.packageName != packageName }
                    .map { NotificationParser.parse(it, activation) }
            } catch (e: SecurityException) { emptyList() }
            val recorded = gate().snapshot(visible)
            store.enable(activation)
            Log.i(TAG, "protection enabled, snapshot entries=$recorded")
            done(recorded)
        }
    }

    companion object {
        private const val TAG = "JAGA"
        private val worker: ExecutorService = Executors.newSingleThreadExecutor()
        @Volatile private var instance: JagaListenerService? = null
        @Volatile private var cachedGate: Gate? = null
        @Volatile private var cachedAnalyzer: Analyzer? = null

        private fun Context.analyzer(): Analyzer = cachedAnalyzer
            ?: Analyzer(Spec.parse(RulePack.load(assets).second)) // SEC-01: signed pack checked first
                .also { cachedAnalyzer = it }

        private fun Context.gate(): Gate =
            cachedGate ?: Gate(JagaStore.get(this), DeviceHasher.get(), StateClassifier(Placeholders.forDevice()))
                .also { cachedGate = it }

        /** The one analyser instance, shared with the interface (drill coach and event detail). */
        fun sharedAnalyzer(context: Context): Analyzer = context.applicationContext.analyzer()

        fun isConnected() = instance != null

        /** Returns false when the listener is not bound yet (access not granted, or still connecting). */
        fun enableProtection(done: (Int) -> Unit): Boolean {
            val svc = instance ?: return false
            svc.enableNow(done)
            return true
        }

        fun pause(context: Context, done: () -> Unit) {
            worker.execute { JagaStore.get(context).pause(); done() }
        }

        /** Delete all JAGA data and the device HMAC key. */
        fun wipe(context: Context, done: () -> Unit) {
            worker.execute {
                JagaStore.get(context).wipe()
                DeviceHasher.delete()
                cachedGate = null
                done()
            }
        }

        fun accessGranted(context: Context): Boolean {
            val me = ComponentName(context, JagaListenerService::class.java).flattenToString()
            return Settings.Secure.getString(context.contentResolver, "enabled_notification_listeners")
                ?.split(':')?.contains(me) == true
        }
    }
}
