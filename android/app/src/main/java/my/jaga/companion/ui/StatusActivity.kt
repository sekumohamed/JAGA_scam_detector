package my.jaga.companion.ui

import android.app.Activity
import android.app.AlertDialog
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Typeface
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.text.SpannableString
import android.text.Spanned
import android.text.style.BackgroundColorSpan
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.view.Gravity
import android.view.ViewGroup
import android.widget.CheckBox
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast
import my.jaga.companion.alert.Alerter
import my.jaga.companion.analysis.Category
import my.jaga.companion.analysis.Extracted
import my.jaga.companion.analysis.Spec
import my.jaga.companion.capture.JagaListenerService
import my.jaga.companion.capture.JagaStore
import my.jaga.companion.gate.CaptureState
import my.jaga.companion.gate.EventStatus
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
 * Basic native status screen: the Phase 1-2 enable flow and honest status (REQ-INP-01..07, 17..19).
 * Phase 3 shows the React interface in MainActivity; this screen stays as the fallback when the
 * bundled interface is missing or the WebView cannot load, and is reachable from Settings.
 */
class StatusActivity : Activity() {

    private val store by lazy { JagaStore.get(this) }
    private val handler = Handler(Looper.getMainLooper())
    private val ticker = object : Runnable {
        override fun run() { refresh(); handler.postDelayed(this, 2000) }
    }

    private lateinit var banner: TextView
    private lateinit var bannerDetail: TextView
    private lateinit var accessValue: TextView
    private lateinit var alertValue: TextView
    private var rulesCache: Map<String, Spec.Rule>? = null
    private lateinit var enableButton: android.widget.Button
    private lateinit var diagnostics: TextView
    private lateinit var events: LinearLayout
    private val appBoxes = LinkedHashMap<String, CheckBox>()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val col = Ui.MaxWidthColumn(this, dp(640))

        col.addView(text("JAGA", 28f, bold = true), lp(bottom = 4))
        col.addView(text("Scam check for message notifications. Prototype, Phase 2: rules only. Rule word lists are not yet reviewed by fluent speakers, so treat every language as experimental.",
            14f, color = Ui.MUTED), lp(bottom = 16))

        // ---- status banner ----
        val bannerCard = card()
        banner = text("", 20f, bold = true)
        bannerDetail = text("", 14f, color = Ui.MUTED)
        bannerCard.addView(banner); bannerCard.addView(bannerDetail)
        col.addView(bannerCard, lp(bottom = 16))

        // ---- REQ-INP-01: scope, before any permission ----
        val scope = card()
        scope.addView(text("What JAGA reads", 16f, bold = true), lp(bottom = 6))
        scope.addView(text(
            "• Only new message notifications from the apps you tick below, from the moment you tap Enable.\n" +
            "• Not your inbox, not old messages, not other apps. JAGA has no SMS permission.\n" +
            "• Message text stays on this phone. Nothing is sent anywhere. One-time codes, card and account numbers are hidden and other people's names taken out before anything is saved. For an unknown number JAGA keeps the number; for a saved contact, no name.\n" +
            "• If an app hides a message (for example a one-time code), JAGA shows it as unavailable and never guesses the text.",
            14f), lp())
        col.addView(scope, lp(bottom = 16))

        // ---- step 1: apps (REQ-INP-02) ----
        val apps = card()
        apps.addView(text("1  Choose apps", 16f, bold = true), lp(bottom = 6))
        val installed = SUPPORTED.filter { isInstalled(it.first) }
        if (installed.isEmpty()) apps.addView(text("None of the supported apps is installed.", 14f, color = Ui.WARN))
        val chosen = store.allowlist()
        for ((pkg, label) in installed) {
            val box = CheckBox(this).apply {
                text = label
                textSize = 16f
                isChecked = pkg in chosen
                setOnCheckedChangeListener { _, _ -> saveAllowlist() }
            }
            appBoxes[pkg] = box
            apps.addView(box)
        }
        apps.addView(text("Verified on: WhatsApp 2.26.49.97, Google Messages Dec 2026, Samsung Messages 13.1.", 12f, color = Ui.MUTED))
        col.addView(apps, lp(bottom = 16))

        // ---- step 2: access (REQ-INP-03/04) ----
        val access = card()
        access.addView(text("2  Allow notification access", 16f, bold = true), lp(bottom = 6))
        accessValue = text("", 15f)
        access.addView(accessValue, lp(bottom = 8))
        access.addView(button("Open Notification Access settings") {
            startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))
        }, lp(bottom = 4))
        access.addView(button("Restricted setting? Open JAGA app info") {
            // REQ-INP-03: on a sideloaded build Android may grey out access until
            // "Allow restricted settings" is chosen from the app-info menu.
            startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:$packageName")))
        }, lp())
        col.addView(access, lp(bottom = 16))

        // ---- step 3: battery (REQ-INP-18) ----
        val battery = card()
        battery.addView(text("3  Keep JAGA running", 16f, bold = true), lp(bottom = 6))
        battery.addView(text("Some phones stop background apps. In JAGA's app info, allow background activity and set battery to unrestricted.", 14f), lp(bottom = 8))
        battery.addView(button("Open JAGA app info") {
            startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:$packageName")))
        }, lp(bottom = 4))
        battery.addView(button("Open battery optimisation list") {
            startActivity(Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS))
        }, lp())
        col.addView(battery, lp(bottom = 16))

        // ---- step 4: JAGA's own alerts (REQ-INP-29/30) ----
        val alerts = card()
        alerts.addView(text("4  Allow JAGA alerts", 16f, bold = true), lp(bottom = 6))
        alertValue = text("", 15f)
        alerts.addView(alertValue, lp(bottom = 8))
        alerts.addView(text("On the lock screen an alert only says: \"${Alerter.LOCK_SCREEN_TEXT}\"", 13f, color = Ui.MUTED), lp(bottom = 8))
        alerts.addView(button("Allow alerts") {
            if (Build.VERSION.SDK_INT >= 33) requestPermissions(arrayOf(android.Manifest.permission.POST_NOTIFICATIONS), 1)
            else startActivity(Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, packageName))
        }, lp())
        col.addView(alerts, lp(bottom = 16))

        // ---- step 5: enable / pause (REQ-INP-05/07) ----
        enableButton = button("Enable Protection") { toggleProtection() }
        col.addView(enableButton, lp(bottom = 8))
        col.addView(button("Delete all JAGA data") { confirmWipe() }, lp(bottom = 20))

        // ---- diagnostics (counters only, REQ-INP-11/19) ----
        val diag = card()
        diag.addView(text("Status details", 16f, bold = true), lp(bottom = 6))
        diagnostics = text("", 13f).apply { typeface = Typeface.MONOSPACE }
        diag.addView(diagnostics)
        col.addView(diag, lp(bottom = 16))

        val ev = card()
        ev.addView(text("Recent messages (tap one to see the masked text and evidence)", 16f, bold = true), lp(bottom = 6))
        events = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        ev.addView(events)
        col.addView(ev, lp())

        val frame = FrameLayout(this).apply {
            addView(col, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.CENTER_HORIZONTAL))
        }
        val scroll = ScrollView(this).apply {
            setBackgroundColor(Ui.BG); isFillViewport = true; clipToPadding = false; addView(frame)
        }
        setContentView(scroll)
        edgeToEdge(scroll)
        handleIntent(intent)
    }

    override fun onNewIntent(intent: Intent) { super.onNewIntent(intent); handleIntent(intent) }

    private fun handleIntent(intent: Intent?) {
        val id = intent?.getLongExtra(MainActivity.EXTRA_EVENT, -1L) ?: -1L
        if (id > 0) { intent?.removeExtra(MainActivity.EXTRA_EVENT); showEvent(id) }
    }

    /** The alert detail: category, reasons, and evidence highlighted in the MASKED text (REQ-INP-26). */
    private fun showEvent(id: Long) {
        val r = store.event(id) ?: return
        val body = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(20), dp(8), dp(20), 0) }
        val category = r.category ?: "Not analysed"
        body.addView(text("${label(r.pkg)} · ${fmt(r.receiveTime)} · ${r.state.name}", 13f, color = Ui.MUTED), lp(bottom = 8))
        val fired = r.rules?.split(",")?.filter { it.isNotBlank() }.orEmpty()
        val spec = specRules()
        if (fired.isEmpty()) body.addView(text("No rule matched. Rules alone cannot clear a message: if anything feels off, check with the sender another way.", 14f), lp(bottom = 8))
        fired.forEach { rid ->
            val rule = spec[rid]
            body.addView(text("• ${rule?.reason ?: rid}", 14f), lp(bottom = 4))
        }
        if (r.extracted != null) {
            val masked = Extracted.fromJson(r.extracted).masked
            val span = SpannableString(masked)
            val ev = JSONArray(r.evidence ?: "[]")
            for (i in 0 until ev.length()) {
                val e = ev.getJSONArray(i)
                val s = masked.offsetByCodePoints(0, e.getInt(0))
                val en = masked.offsetByCodePoints(0, e.getInt(1))
                span.setSpan(BackgroundColorSpan(0x55FFB300), s, en, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
            }
            body.addView(text("Masked text (numbers, links and codes replaced):", 13f, bold = true), lp(bottom = 4))
            body.addView(TextView(this).apply { text = span; textSize = 15f; setTextColor(Ui.INK) }, lp(bottom = 8))
        }
        body.addView(text("Rules only, prototype. Pause before you reply, pay or share a code. Check with the bank or person using a number you already know.", 12f, color = Ui.MUTED))
        AlertDialog.Builder(this)
            .setTitle(if (r.category != null) Alerter.title(Category.valueOf(category)) else category)
            .setView(ScrollView(this).apply { addView(body) })
            .setPositiveButton("Close", null)
            .show()
    }

    private fun specRules(): Map<String, Spec.Rule> = rulesCache ?: Spec.parse(assets.open("jaga-rules.json").bufferedReader().use { it.readText() })
        .rules.associateBy { it.id }.also { rulesCache = it }

    override fun onResume() { super.onResume(); handler.post(ticker) }
    override fun onPause() { handler.removeCallbacks(ticker); super.onPause() }

    private fun saveAllowlist() {
        store.setAllowlist(appBoxes.filterValues { it.isChecked }.keys)
        refresh()
    }

    private fun toggleProtection() {
        if (store.protection().enabled) {
            JagaListenerService.pause(this) { runOnUiThread { toast("Protection paused"); refresh() } }
            return
        }
        when {
            store.allowlist().isEmpty() -> toast("Choose at least one app first")
            !JagaListenerService.accessGranted(this) -> toast("Allow notification access first")
            !JagaListenerService.enableProtection { n ->
                runOnUiThread { toast("Protection on. $n existing messages marked as already seen."); refresh() }
            } -> toast("JAGA's listener is still connecting. Try again in a few seconds.")
        }
    }

    private fun confirmWipe() {
        AlertDialog.Builder(this)
            .setTitle("Delete all JAGA data?")
            .setMessage("This turns protection off and deletes the app list, history, counters and this phone's JAGA key. It cannot be undone.")
            .setPositiveButton("Delete") { _, _ ->
                JagaListenerService.wipe(this) { runOnUiThread {
                    appBoxes.values.forEach { it.isChecked = false }
                    toast("All JAGA data deleted"); refresh()
                } }
            }
            .setNegativeButton("Cancel", null)
            .show()
    }

    private fun refresh() {
        val p = store.protection()
        val access = JagaListenerService.accessGranted(this)
        val connected = store.listenerConnected() && JagaListenerService.isConnected()

        // REQ-INP-19: never "fully active" if access is revoked or the listener is disconnected.
        when {
            !p.enabled -> { banner.text = "Protection off"; banner.setTextColor(Ui.MUTED)
                bannerDetail.text = "Nothing is being read." }
            !access -> { banner.text = "Protection degraded"; banner.setTextColor(Ui.BAD)
                bannerDetail.text = "Notification access was turned off. Turn it back on in step 2." }
            !connected -> { banner.text = "Protection degraded"; banner.setTextColor(Ui.BAD)
                bannerDetail.text = "JAGA's listener is not connected. It is asking Android to reconnect; check step 3 if this stays." }
            store.clockChangedSinceEnable() -> { banner.text = "Protection on, check the clock"; banner.setTextColor(Ui.WARN)
                bannerDetail.text = "The phone clock was changed at ${fmt(store.longSetting(JagaStore.K_CLOCK_CHANGED))}. " +
                    "SMS times follow the phone clock, so some new messages may show as AMBIGUOUS and not be checked. " +
                    "Set Automatic date and time on, then Pause and Enable again to clear this." }
            else -> { banner.text = "Protection on"; banner.setTextColor(Ui.OK)
                bannerDetail.text = "Since ${fmt(p.activationTime)}. Apps: ${store.allowlist().joinToString { label(it) }}" }
        }
        val canAlert = Alerter.canPost(this)
        alertValue.text = if (canAlert) "Alerts: allowed" else "Alerts: not allowed. JAGA can still log, but cannot warn you."
        alertValue.setTextColor(if (canAlert) Ui.OK else Ui.WARN)
        accessValue.text = if (access) "Access: allowed" else "Access: not allowed"
        accessValue.setTextColor(if (access) Ui.OK else Ui.WARN)
        enableButton.text = if (p.enabled) "Pause protection" else "Enable Protection"
        appBoxes.values.forEach { it.isEnabled = !p.enabled } // change apps only while paused

        val states = store.stateCounts()
        val counters = store.counters()
        diagnostics.text = buildString {
            appendLine("listener      ${if (connected) "connected" else "not connected"}")
            appendLine("last connect  ${fmt(store.longSetting(JagaStore.K_LAST_CONNECT))}")
            appendLine("last drop     ${fmt(store.longSetting(JagaStore.K_LAST_DISCONNECT))}")
            appendLine("last event    ${fmt(store.longSetting(JagaStore.K_LAST_EVENT))}")
            appendLine("pending       ${store.statusCount(EventStatus.PENDING)}   held ${store.statusCount(EventStatus.HELD)}")
            appendLine()
            appendLine("capture states")
            CaptureState.entries.forEach { appendLine("  ${it.name.padEnd(19)} ${states[it] ?: 0}") }
            appendLine()
            appendLine("counters")
            if (counters.isEmpty()) appendLine("  none yet")
            counters.forEach { (k, v) -> appendLine("  ${k.padEnd(24)} $v") }
        }.trimEnd()

        events.removeAllViews()
        val rows = store.recentEvents(30)
        if (rows.isEmpty()) events.addView(text("None yet.", 14f, color = Ui.MUTED))
        rows.forEach { r ->
            val colour = when (r.category) {
                "CRITICAL", "HIGH" -> Ui.BAD
                "ELEVATED" -> Ui.WARN
                "CAUTION" -> Ui.INK
                else -> Ui.MUTED
            }
            val head = if (r.category != null) "${r.category}${if (r.alerted) " · alert shown" else ""}" else r.state.name
            val row = LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                addView(text(head, 14f, bold = true, color = colour))
                addView(text(
                    "${label(r.pkg)} · ${r.state.name} · got ${fmt(r.receiveTime)}\n${r.status.name.lowercase().replace('_', ' ')} · ${r.textLength} chars" +
                        (r.rules?.takeIf { it.isNotBlank() }?.let { "\n$it" } ?: ""),
                    13f, color = Ui.MUTED))
                setOnClickListener { showEvent(r.id) }
            }
            events.addView(row, lp(bottom = 10))
        }
    }

    private fun isInstalled(pkg: String) = try {
        packageManager.getPackageInfo(pkg, 0); true
    } catch (e: PackageManager.NameNotFoundException) { false }

    private fun label(pkg: String) = MainActivity.label(pkg)
    private fun fmt(t: Long?) = if (t == null || t <= 0 || t == Long.MAX_VALUE) "-"
        else DateFormat.getDateTimeInstance(DateFormat.SHORT, DateFormat.MEDIUM).format(Date(t))
    private fun toast(s: String) = Toast.makeText(this, s, Toast.LENGTH_LONG).show()

    private val SUPPORTED get() = MainActivity.SUPPORTED
}
