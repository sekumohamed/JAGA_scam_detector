package my.jaga.companion.handoff

import android.app.Activity
import android.os.Bundle
import android.widget.Toast
import my.jaga.companion.capture.JagaStore

/**
 * Invisible step between "open JAGA" and the web app (see [AutoSync]): forwards waiting messages
 * to the installed web app if automatic sending is on (or the web app asked for them with a tap),
 * otherwise just opens the web app. Opened by the home-screen shortcut, a JAGA alert, or
 * jaga://sync from the web app's "Get messages from phone" button. A link from any other page can
 * only make JAGA send to the fixed, installed JAGA web app, encrypted with the pairing key.
 */
class SyncActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val store = JagaStore.get(this)
        val asked = intent?.data?.host == "sync" // the web app asked with a tap
        val sent = try {
            if (AutoSync.key(store) != null && (asked || AutoSync.enabled(store)) && AutoSync.pending(store) > 0)
                AutoSync.sendPending(this, store).optInt("sent", 0) else 0
        } catch (e: Exception) {
            android.util.Log.w("JagaHandOff", "sync failed: ${e.javaClass.simpleName}"); 0
        }
        if (sent == 0 && !asked && !AutoSync.openWebApp(this))
            Toast.makeText(this, "Install the JAGA web app first (Chrome menu, Install app).", Toast.LENGTH_LONG).show()
        if (sent == 0 && asked) Toast.makeText(this, "No new messages on the phone.", Toast.LENGTH_SHORT).show()
        finish()
    }
}
