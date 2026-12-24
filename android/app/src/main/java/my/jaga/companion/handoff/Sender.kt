package my.jaga.companion.handoff

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import my.jaga.companion.capture.JagaStore
import org.json.JSONArray
import org.json.JSONObject

/**
 * Hands a signed, encrypted, masked hand-off to the JAGA web app INSTALLED on this phone, by
 * sharing it straight to that app (Web Share Target, explicit package, no share sheet). App to app
 * on this phone: this app makes no network request (it has no INTERNET permission), opens no port,
 * and never opens a link carrying message data, so nothing enters browser history or sync.
 * If the web app is not installed, nothing is sent and the user is asked to install it.
 */
object Sender {
    /** Package of the installed web app, or null. Chrome installs web apps as org.chromium.webapk.* */
    fun installedWebApp(ctx: Context): String? {
        val view = Intent(Intent.ACTION_VIEW, Uri.parse(HandOff.WEB_APP_URL))
        // MATCH_ALL: for web addresses Android otherwise filters the list down to the default browser
        return runCatching { ctx.packageManager.queryIntentActivities(view, PackageManager.MATCH_ALL) }.getOrDefault(emptyList())
            .map { it.activityInfo.packageName }
            .firstOrNull { it.startsWith("org.chromium.webapk.") }
    }

    /** Returns "installed web app", or null when the web app is not installed (nothing is sent). */
    fun send(activity: Activity, envelope: String): String? {
        val pkg = installedWebApp(activity) ?: return null
        val share = Intent(Intent.ACTION_SEND).setType("text/plain").setPackage(pkg).putExtra(Intent.EXTRA_TEXT, envelope)
        if (share.resolveActivity(activity.packageManager) == null) return null
        activity.runOnUiThread { runCatching { activity.startActivity(share) }.onFailure { android.util.Log.w(TAG, "share to web app failed") } }
        return "installed web app"
    }

    private const val TAG = "JagaHandOff"

    /** Listed on the Privacy Receipt under Exports. Keeps the last 100. */
    fun log(store: JagaStore, items: Int, via: String) {
        val log = runCatching { JSONArray(store.setting(JagaStore.K_HANDOFF_LOG) ?: "[]") }.getOrDefault(JSONArray())
        log.put(JSONObject().put("at", System.currentTimeMillis()).put("to", "JAGA web app on this phone")
            .put("items", items).put("what", "masked copies, names taken out, encrypted").put("via", via))
        val keep = JSONArray()
        for (i in maxOf(0, log.length() - 100) until log.length()) keep.put(log.get(i))
        store.putSettings(mapOf(JagaStore.K_HANDOFF_LOG to keep.toString()))
    }
}
