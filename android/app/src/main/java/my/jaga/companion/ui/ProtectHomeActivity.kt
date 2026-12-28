package my.jaga.companion.ui

import android.app.Activity
import android.content.Intent
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Bundle
import android.view.Gravity
import android.view.ViewGroup
import android.widget.Button
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast
import my.jaga.companion.capture.JagaListenerService
import my.jaga.companion.capture.JagaStore
import my.jaga.companion.handoff.AutoSync
import my.jaga.companion.handoff.Sender
import my.jaga.companion.handoff.SyncActivity
import my.jaga.companion.ui.Ui.button
import my.jaga.companion.ui.Ui.card
import my.jaga.companion.ui.Ui.dp
import my.jaga.companion.ui.Ui.edgeToEdge
import my.jaga.companion.ui.Ui.lp
import my.jaga.companion.ui.Ui.text
import org.json.JSONArray
import java.text.DateFormat
import java.util.Date

/**
 * What the JAGA Protect icon opens (owner, 25 Dec 2026: "give Protect its own screen"). A small,
 * plain status page, so it is clear this is the background helper and not a second copy of the
 * JAGA web app: is protection on, is it paired, how many masked messages wait, and two buttons.
 * Shows counts and times only, never message text.
 */
class ProtectHomeActivity : Activity() {

    private val store by lazy { JagaStore.get(this) }

    private lateinit var protTitle: TextView
    private lateinit var protDetail: TextView
    private lateinit var protFix: Button
    private lateinit var pairTitle: TextView
    private lateinit var pairDetail: TextView
    private lateinit var waitTitle: TextView
    private lateinit var waitDetail: TextView
    private lateinit var sendNow: Button
    private lateinit var openJaga: Button

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val col = Ui.MaxWidthColumn(this, dp(560))

        col.addView(text("JAGA Protect", 26f, bold = true), lp(bottom = 4))
        col.addView(text("The helper that works in the background. It reads new WhatsApp and SMS notifications, " +
            "takes out names, hides one-time codes and card or account numbers, and passes the message to the JAGA web app. " +
            "You use JAGA itself to check messages and see results.", 14f, color = Ui.MUTED), lp(bottom = 16))

        // 1. protection
        val prot = card()
        prot.addView(text("Protection", 13f, bold = true, color = Ui.MUTED), lp(bottom = 4))
        protTitle = text("", 20f, bold = true); prot.addView(protTitle, lp(bottom = 4))
        protDetail = text("", 14f); prot.addView(protDetail, lp(bottom = 8))
        protFix = button("Fix in phone setup") { openSetup() }; prot.addView(protFix, lp())
        col.addView(prot, lp(bottom = 12))

        // 2. pairing with the web app
        val pair = card()
        pair.addView(text("Link to the JAGA web app", 13f, bold = true, color = Ui.MUTED), lp(bottom = 4))
        pairTitle = text("", 20f, bold = true); pair.addView(pairTitle, lp(bottom = 4))
        pairDetail = text("", 14f); pair.addView(pairDetail, lp())
        col.addView(pair, lp(bottom = 12))

        // 3. waiting messages
        val wait = card()
        wait.addView(text("Messages for JAGA", 13f, bold = true, color = Ui.MUTED), lp(bottom = 4))
        waitTitle = text("", 20f, bold = true); wait.addView(waitTitle, lp(bottom = 4))
        waitDetail = text("", 14f); wait.addView(waitDetail, lp(bottom = 8))
        sendNow = primary("Send now") {
            // the same step as "Get messages from phone" in the web app: forwards, then shows the web app
            startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("jaga://sync"), this, SyncActivity::class.java))
        }
        wait.addView(sendNow, lp())
        col.addView(wait, lp(bottom = 16))

        openJaga = button("Open JAGA") {
            if (!AutoSync.openWebApp(this)) {
                toast("Install the JAGA web app first (Chrome menu, Install app).")
                openSetup()
            }
        }
        col.addView(openJaga, lp(bottom = 8))
        col.addView(button("Phone setup") { openSetup() }, lp(bottom = 12))
        col.addView(text("Counts and times only. JAGA Protect has no internet permission: nothing leaves this phone.",
            12f, color = Ui.MUTED), lp())

        val frame = FrameLayout(this).apply {
            addView(col, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.CENTER_HORIZONTAL))
        }
        val scroll = ScrollView(this).apply {
            setBackgroundColor(Ui.BG); isFillViewport = true; clipToPadding = false; addView(frame)
        }
        setContentView(scroll)
        edgeToEdge(scroll)
    }

    override fun onResume() { super.onResume(); refresh() }

    private fun refresh() {
        val p = store.protection()
        val access = JagaListenerService.accessGranted(this)
        val connected = store.listenerConnected() && JagaListenerService.isConnected()
        when {
            !p.enabled -> show(protTitle, "Off", Ui.MUTED, protDetail, "Nothing is being read. Turn it on in phone setup.", fix = true)
            !access -> show(protTitle, "Needs attention", Ui.BAD, protDetail, "Notification access was turned off, so new messages are not checked.", fix = true)
            !connected -> show(protTitle, "Needs attention", Ui.BAD, protDetail, "The listener is not connected. Android usually reconnects it; if this stays, check battery settings in phone setup.", fix = true)
            else -> show(protTitle, "On", Ui.OK, protDetail, "Checking new messages from ${store.allowlist().joinToString { MainActivity.label(it) }.ifEmpty { "no apps" }}.", fix = false)
        }

        val paired = AutoSync.key(store) != null
        val webApp = Sender.installedWebApp(this) != null
        when {
            !webApp -> { pairTitle.text = "Web app not installed"; pairTitle.setTextColor(Ui.WARN)
                pairDetail.text = "Open the JAGA site in Chrome and choose Install app. Then link it from the JAGA web app." }
            !paired -> { pairTitle.text = "Not linked yet"; pairTitle.setTextColor(Ui.WARN)
                pairDetail.text = "Open JAGA, tap \"Settings and your data\" at the bottom of Home, then \"Pair with the phone app\". You do this once." }
            else -> { pairTitle.text = "Linked"; pairTitle.setTextColor(Ui.OK)
                val at = store.longSetting(JagaStore.K_HANDOFF_AT)
                pairDetail.text = "Linked to the JAGA web app on this phone${if (at != null && at > 0) " since ${fmt(at)}" else ""}." +
                    if (AutoSync.enabled(store)) " Messages are sent each time you open JAGA." else "" }
        }

        val waiting = if (paired) AutoSync.pending(store) else 0
        waitTitle.text = if (!paired) "-" else if (waiting == 0) "Nothing waiting" else if (waiting == 1) "1 message waiting" else "$waiting messages waiting"
        waitTitle.setTextColor(if (waiting > 0) Ui.INK else Ui.MUTED)
        waitDetail.text = lastSent()?.let { (at, n) -> "Last sent ${fmt(at)}: $n message${if (n == 1) "" else "s"}." } ?: "Nothing sent yet."
        sendNow.isEnabled = paired && webApp && waiting > 0
        sendNow.alpha = if (sendNow.isEnabled) 1f else 0.45f
        openJaga.isEnabled = true
    }

    private fun show(title: TextView, t: String, colour: Int, detail: TextView, d: String, fix: Boolean) {
        title.text = t; title.setTextColor(colour); detail.text = d
        protFix.visibility = if (fix) android.view.View.VISIBLE else android.view.View.GONE
    }

    private fun lastSent(): Pair<Long, Int>? = runCatching {
        val log = JSONArray(store.setting(JagaStore.K_HANDOFF_LOG) ?: "[]")
        if (log.length() == 0) null else log.getJSONObject(log.length() - 1).let { it.getLong("at") to it.optInt("items", 0) }
    }.getOrNull()

    private fun primary(label: String, onClick: () -> Unit) = button(label, onClick).apply {
        setTextColor(Color.WHITE)
        background = GradientDrawable().apply { setColor(Ui.OK); cornerRadius = dp(10).toFloat() }
    }

    private fun openSetup() {
        runCatching { startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("jaga://setup")).setPackage(packageName)) }
    }

    private fun fmt(t: Long) = DateFormat.getDateTimeInstance(DateFormat.MEDIUM, DateFormat.SHORT).format(Date(t))
    private fun toast(s: String) = Toast.makeText(this, s, Toast.LENGTH_LONG).show()
}
