package my.jaga.companion.handoff

import android.app.Activity
import android.app.AlertDialog
import android.os.Bundle
import android.widget.Toast
import my.jaga.companion.capture.JagaStore

/**
 * Accepts a pairing key from the JAGA web app (jaga://pair?k=..., opened by the web app's
 * "Open the JAGA phone app" button). Nothing is stored until the user compares the six digits and
 * taps Pair. Then the phone sends an empty signed hand-off back, which completes the pairing on
 * the web side. Where hand-offs go is fixed in the app ([HandOff.WEB_APP_URL]), not in the link.
 */
class PairActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val key = HandOff.parseKey(intent?.data?.getQueryParameter("k"))
        if (key == null) {
            Toast.makeText(this, "This pairing link is not valid.", Toast.LENGTH_LONG).show()
            finish(); return
        }
        if (Sender.installedWebApp(this) == null) {
            // hand-offs go only to the installed web app (never as a link), so pairing needs it too
            AlertDialog.Builder(this).setTitle("Install the JAGA web app first")
                .setMessage("In Chrome, open the JAGA web app, choose menu \u22ee \u2192 Install app, then open it from your home screen and pair again.")
                .setPositiveButton("OK") { _, _ -> finish() }.setOnCancelListener { finish() }.show()
            return
        }
        val store = JagaStore.get(this)
        val replacing = store.setting(JagaStore.K_HANDOFF_KEY) != null
        AlertDialog.Builder(this)
            .setTitle("Pair with the JAGA web app?")
            .setMessage(
                "Code: ${HandOff.pairCode(key)}\n\n" +
                    "Pair only if the web app shows these same six digits and you just tapped \"Open the JAGA phone app\" there.\n\n" +
"After pairing, JAGA sends masked copies of the messages it checked (links, numbers, codes and other people's names taken out), " +
                    "encrypted, to the JAGA web app on this phone, by itself, whenever you open JAGA. No need to tap Send. Nothing goes through a server. " +
                    "You can turn automatic sending off in the phone app's Settings." +
                    (if (replacing) "\n\nThis replaces the current pairing." else "")
            )
            .setPositiveButton("Pair") { _, _ ->
                store.putSettings(mapOf(
                    JagaStore.K_HANDOFF_KEY to HandOff.b64url(key),
                    JagaStore.K_HANDOFF_AT to System.currentTimeMillis().toString(),
                    JagaStore.K_HANDOFF_UPTO to "0",
                    JagaStore.K_HANDOFF_AUTO to "1",
                ))
                // empty signed hello: the web app marks the pairing confirmed
                Sender.send(this, HandOff.envelope(key, emptyList(), System.currentTimeMillis()))
                finish()
            }
            .setNegativeButton("Cancel") { _, _ -> finish() }
            .setOnCancelListener { finish() }
            .show()
    }
}
