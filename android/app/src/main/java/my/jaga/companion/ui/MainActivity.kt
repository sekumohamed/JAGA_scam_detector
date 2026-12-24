package my.jaga.companion.ui

import android.annotation.SuppressLint
import android.app.Activity
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.graphics.Color
import android.os.Build
import android.os.Bundle
import android.view.View
import android.view.WindowInsets
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import java.io.ByteArrayInputStream

/**
 * Phase 3 host for the on-phone React interface (REQ-PRV-11, D6).
 *
 * The interface is bundled in the APK under assets/web and served to the WebView by intercepting
 * requests to https://appassets.androidplatform.net/web/ (a name Android reserves for this). No
 * port is opened, so no other app on the phone can reach it, and every other address is refused,
 * so the page cannot make a network call. If the bundle is missing, the basic native screen opens.
 */
class MainActivity : Activity() {

    private var web: WebView? = null

    @SuppressLint("SetJavaScriptEnabled", "JavascriptInterface")
    @Suppress("DEPRECATION")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        my.jaga.companion.handoff.AutoSync.publishShortcuts(this)
        if (!bundleExists()) {
            startActivity(Intent(this, StatusActivity::class.java).putExtras(intent ?: Intent()))
            finish()
            return
        }
        WebView.setWebContentsDebuggingEnabled((applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE) != 0)
        val w = WebView(this)
        web = w
        w.setBackgroundColor(BG)
        with(w.settings) {
            javaScriptEnabled = true
            domStorageEnabled = true
            allowFileAccess = false
            allowContentAccess = false
            setSupportMultipleWindows(false)
            javaScriptCanOpenWindowsAutomatically = false
            mediaPlaybackRequiresUserGesture = true
            if (Build.VERSION.SDK_INT >= 26) safeBrowsingEnabled = false // only bundled pages load; no lookups
            textZoom = (resources.configuration.fontScale * 100).toInt().coerceIn(85, 200) // follow the phone's text size setting
        }
        w.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse =
                serve(request.url.host, request.url.path)

            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean =
                request.url.host != HOST // block every navigation away from the bundle
        }
        w.addJavascriptInterface(WebBridge(this, w), "JagaNative")
        window.statusBarColor = BG // deprecated, still needed on Android 8-14
        window.navigationBarColor = BG
        // A WebView ignores its own padding, so it sits in a frame that takes the system-bar insets
        // (status bar, 3-button or gesture navigation, cutout, keyboard). Re-applied on every change.
        val frame = android.widget.FrameLayout(this).apply { setBackgroundColor(BG); addView(w) }
        setContentView(frame)
        insets(frame)
        w.loadUrl(START + route(intent))
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        val r = route(intent)
        if (r.isNotEmpty()) web?.evaluateJavascript("location.hash = ${org.json.JSONObject.quote(r.removePrefix("#"))}", null)
    }

    override fun onResume() {
        super.onResume()
        web?.evaluateJavascript("window.jagaNative && window.jagaNative('{\"type\":\"resume\"}')", null)
    }

    @Deprecated("Activity back handling")
    override fun onBackPressed() {
        val w = web
        if (w != null && w.canGoBack()) w.goBack() else @Suppress("DEPRECATION") super.onBackPressed()
    }

    override fun onDestroy() {
        web?.destroy()
        web = null
        super.onDestroy()
    }

    /** An alert tap opens that event (EXTRA_EVENT); otherwise the home screen. */
    private fun route(intent: Intent?): String {
        if (intent?.action == ACTION_PHONE_SETTINGS || intent?.data?.host == "setup") return "#/setup"
        val id = intent?.getLongExtra(EXTRA_EVENT, -1L) ?: -1L
        if (id <= 0) return ""
        intent?.removeExtra(EXTRA_EVENT)
        return "#/event/$id"
    }

    private fun serve(host: String?, path: String?): WebResourceResponse {
        if (host != HOST || path == null || !path.startsWith("/web/") || path.contains("..")) return refused()
        val asset = path.removePrefix("/")
        return try {
            val bytes = assets.open(asset).use { it.readBytes() }
            WebResourceResponse(mime(asset), if (mime(asset).startsWith("text/") || asset.endsWith(".js") || asset.endsWith(".json")) "utf-8" else null,
                200, "OK", mapOf("Cache-Control" to "no-store", "Content-Security-Policy" to CSP), ByteArrayInputStream(bytes))
        } catch (e: Exception) {
            WebResourceResponse("text/plain", "utf-8", 404, "Not found", emptyMap(), ByteArrayInputStream(ByteArray(0)))
        }
    }

    private fun refused() = WebResourceResponse("text/plain", "utf-8", 403, "Refused", emptyMap(), ByteArrayInputStream(ByteArray(0)))

    private fun mime(p: String) = when (p.substringAfterLast('.', "")) {
        "html" -> "text/html"
        "js", "mjs" -> "text/javascript"
        "css" -> "text/css"
        "json" -> "application/json"
        "svg" -> "image/svg+xml"
        "png" -> "image/png"
        "woff2" -> "font/woff2"
        else -> "application/octet-stream"
    }

    private fun bundleExists() = try { assets.open("web/index.html").close(); true } catch (e: Exception) { false }

    /** targetSdk 35 draws edge to edge; keep the page clear of the status and navigation bars. */
    private fun insets(v: View) {
        v.setOnApplyWindowInsetsListener { view, insets ->
            if (Build.VERSION.SDK_INT >= 30) {
                val i = insets.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout() or WindowInsets.Type.ime())
                view.setPadding(i.left, i.top, i.right, i.bottom)
            } else {
                @Suppress("DEPRECATION")
                view.setPadding(insets.systemWindowInsetLeft, insets.systemWindowInsetTop, insets.systemWindowInsetRight, insets.systemWindowInsetBottom)
            }
            insets
        }
        if (Build.VERSION.SDK_INT >= 30) {
            window.insetsController?.setSystemBarsAppearance(0,
                android.view.WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS or android.view.WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS)
        }
    }

    companion object {
        const val EXTRA_EVENT = "my.jaga.companion.EVENT"
        const val ACTION_PHONE_SETTINGS = "my.jaga.companion.PHONE_SETTINGS"
        private const val HOST = "appassets.androidplatform.net"
        private const val START = "https://$HOST/web/index.html"
        private val BG = Color.rgb(0x0A, 0x0F, 0x14)
        /** The page may load only its own bundled files and may not connect anywhere. */
        private const val CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; " +
            "font-src 'self'; connect-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'"

        fun label(pkg: String) = SUPPORTED.firstOrNull { it.first == pkg }?.second ?: pkg

        /** Apps whose notification format was inspected on real phones (docs/payload-notes.md). */
        val SUPPORTED = listOf(
            "com.whatsapp" to "WhatsApp",
            "com.google.android.apps.messaging" to "Google Messages (SMS)",
            "com.samsung.android.messaging" to "Samsung Messages (SMS)",
        )
    }
}
