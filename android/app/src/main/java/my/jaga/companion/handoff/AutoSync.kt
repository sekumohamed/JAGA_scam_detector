package my.jaga.companion.handoff

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.pm.ShortcutInfo
import android.content.pm.ShortcutManager
import android.graphics.drawable.Icon
import android.net.Uri
import my.jaga.companion.capture.JagaStore
import org.json.JSONObject

/**
 * Sends checked messages to the installed JAGA web app without the user choosing "Send" each time
 * (owner, 24 Dec 2026: "one click at the beginning"). Turned on once (at pairing, or in Settings).
 *
 * Android does not let an app bring another app to the front by itself (and doing so would
 * interrupt the user in WhatsApp), so sending happens at the next moment the user opens JAGA:
 * a tap on a JAGA alert, or "Get messages from phone" in the web app.
 * Each of those goes through [SyncActivity]: it forwards what is waiting, then shows the web app.
 * Same privacy as a manual send: masked copies with names taken out, encrypted and signed,
 * app to app on this phone, never in a link.
 */
object AutoSync {
    fun enabled(store: JagaStore) = store.setting(JagaStore.K_HANDOFF_AUTO) == "1"

    fun setEnabled(store: JagaStore, on: Boolean) = store.putSettings(mapOf(JagaStore.K_HANDOFF_AUTO to if (on) "1" else "0"))

    /**
     * The web app's address with which pairing this app has: "?pk=" and the key's public id (the
     * same 8 characters every hand-off carries in the clear), or "none". A web app that still shows
     * an older pairing ends it as soon as JAGA Protect opens it (owner, 28 Dec 2026: after a
     * reinstall the web app still said "Paired"). The key itself never leaves this app.
     */
    fun webAppLink(store: JagaStore, route: String = "history"): String =
        HandOff.WEB_APP_URL + "#/" + route + "?pk=" + (key(store)?.let { HandOff.keyId(it) } ?: "none")

    fun key(store: JagaStore): ByteArray? = store.setting(JagaStore.K_HANDOFF_KEY)?.let { HandOff.parseKey(it) }

    /** Messages stored before names were masked (TBD-10) are never handed off: only newer ones. */
    fun sentUpTo(store: JagaStore): Long {
        val from = store.longSetting(JagaStore.K_NAMEMASK_FROM) ?: store.maxEventId().also {
            store.putSettings(mapOf(JagaStore.K_NAMEMASK_FROM to it.toString()))
        }
        // Once: until 25 Dec 2026 the web app cut large batches at 4,000 characters, so a big batch could
        // be lost after it was marked sent. Send everything again once; the web app skips what it has.
        // Again on 28 Dec 2026 (handoff_resent_v3): the web app skipped messages whose number a
        // reinstalled app reused; it now matches number and time, so a resend fills the gaps.
        if (store.setting(JagaStore.K_HANDOFF_RESENT) == null)
            store.putSettings(mapOf(JagaStore.K_HANDOFF_UPTO to from.toString(), JagaStore.K_HANDOFF_RESENT to "1"))
        return maxOf(store.longSetting(JagaStore.K_HANDOFF_UPTO) ?: 0L, from)
    }

    fun pending(store: JagaStore): Int = if (key(store) != null) store.countHandoffCandidates(sentUpTo(store)) else 0

    /** Sends up to 50 waiting messages. Returns a JSON result for the bridge. */
    fun sendPending(activity: Activity, store: JagaStore): JSONObject {
        val key = key(store) ?: return JSONObject().put("ok", false).put("error", "not_paired")
        val rows = store.handoffCandidates(sentUpTo(store), HandOff.MAX_EVENTS)
        if (rows.isEmpty()) return JSONObject().put("ok", true).put("sent", 0)
        // Keep each share well under the web app's limit (400,000 characters): stop adding at ~100,000
        // characters of masked text; the rest goes at the next open.
        var size = 0
        val items = rows.map { r ->
            val ex = JSONObject(r.extracted!!)
            HandOff.Item(r.id, HandOff.appName(r.pkg, r.demo), r.receiveTime, ex.getString("m"), ex.getJSONArray("s"), r.category,
                ex.optString("d").ifEmpty { null }, ex.optString("f").ifEmpty { null })
        }.filterIndexed { i, it -> size += it.masked.length + (it.display?.length ?: 0) + 200; i == 0 || size <= 100_000 }
        val via = Sender.send(activity, HandOff.envelope(key, items, System.currentTimeMillis()))
            ?: return JSONObject().put("ok", false).put("error", "no_web_app")
        store.putSettings(mapOf(JagaStore.K_HANDOFF_UPTO to items.maxOf { it.id }.toString()))
        Sender.log(store, items.size, via)
        return JSONObject().put("ok", true).put("sent", items.size).put("via", via)
    }

    /** Opens the installed web app on its history page. The address carries no message data. */
    fun openWebApp(activity: Activity, route: String = "history"): Boolean {
        val pkg = Sender.installedWebApp(activity) ?: return false
        val view = Intent(Intent.ACTION_VIEW, Uri.parse(webAppLink(JagaStore.get(activity), route))).setPackage(pkg)
        return runCatching { activity.startActivity(view) }.isSuccess
    }

    /**
     * One icon only (owner, 24 Dec 2026): the web app is the only JAGA icon. The phone app has no
     * launcher entry, and the extra "JAGA" icon an earlier build offered is switched off with a note.
     */
    fun publishShortcuts(ctx: Context) {
        val sm = ctx.getSystemService(ShortcutManager::class.java) ?: return
        runCatching { sm.removeAllDynamicShortcuts() }
        runCatching {
            if (sm.pinnedShortcuts.any { it.id == "jaga_web_sync" })
                sm.disableShortcuts(listOf("jaga_web_sync"), "Not needed any more: open JAGA from the JAGA web app icon. You can remove this one.")
        }
    }
}
