package my.jaga.companion.ui

import android.app.Activity
import android.content.Context
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.view.View
import android.view.ViewGroup
import android.view.WindowInsets
import android.view.WindowInsetsController
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView

/** Small view helpers shared by the screens. Plain framework views; the React interface is Phase 3. */
object Ui {
    val BG = Color.rgb(0xF6, 0xF6, 0xF4)
    val INK = Color.rgb(0x1F, 0x1F, 0x1F)
    val MUTED = Color.rgb(0x6B, 0x6B, 0x6B)
    val LINE = Color.rgb(0xE2, 0xE2, 0xDE)
    val OK = Color.rgb(0x1B, 0x7F, 0x3B)
    val WARN = Color.rgb(0xB4, 0x4A, 0x00)
    val BAD = Color.rgb(0xB0, 0x1E, 0x1E)

    fun Context.dp(v: Int) = (v * resources.displayMetrics.density).toInt()

    fun Context.text(s: String, sp: Float, bold: Boolean = false, color: Int = INK) = TextView(this).apply {
        text = s
        textSize = sp
        setTextColor(color)
        if (bold) setTypeface(typeface, Typeface.BOLD)
    }

    fun Context.lp(bottom: Int = 0) = LinearLayout.LayoutParams(
        ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT
    ).apply { bottomMargin = dp(bottom) }

    fun Context.card(): LinearLayout = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        setPadding(dp(16), dp(16), dp(16), dp(16))
        background = GradientDrawable().apply {
            setColor(Color.WHITE)
            cornerRadius = dp(12).toFloat()
            setStroke(dp(1), LINE)
        }
    }

    fun Context.button(label: String, onClick: () -> Unit) = Button(this).apply {
        text = label
        isAllCaps = false
        textSize = 16f
        minHeight = dp(48)
        setOnClickListener { onClick() }
    }

    /** Call AFTER setContentView: the decor view exists only then. */
    fun Activity.edgeToEdge(root: View) {
        @Suppress("DEPRECATION")
        window.statusBarColor = Color.TRANSPARENT
        @Suppress("DEPRECATION")
        window.navigationBarColor = Color.TRANSPARENT
        if (Build.VERSION.SDK_INT >= 30) {
            @Suppress("DEPRECATION")
            window.setDecorFitsSystemWindows(false)
            val light = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS or
                WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS
            window.insetsController?.setSystemBarsAppearance(light, light)
        } else {
            @Suppress("DEPRECATION")
            window.decorView.systemUiVisibility = View.SYSTEM_UI_FLAG_LAYOUT_STABLE or
                View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN or
                View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION or
                View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR or
                View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR
        }
        val base = dp(20)
        root.setOnApplyWindowInsetsListener { v, insets ->
            val (l, t, r, b) = if (Build.VERSION.SDK_INT >= 30) {
                val i = insets.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout())
                listOf(i.left, i.top, i.right, i.bottom)
            } else {
                @Suppress("DEPRECATION")
                listOf(insets.systemWindowInsetLeft, insets.systemWindowInsetTop,
                    insets.systemWindowInsetRight, insets.systemWindowInsetBottom)
            }
            v.setPadding(base + l, base + t, base + r, base + b)
            insets
        }
        root.requestApplyInsets()
    }

    /** Vertical column that never grows wider than [maxWidth] px, so it reads well on tablets. */
    class MaxWidthColumn(ctx: Context, private val maxWidth: Int) : LinearLayout(ctx) {
        init { orientation = VERTICAL }
        override fun onMeasure(widthSpec: Int, heightSpec: Int) {
            val w = MeasureSpec.getSize(widthSpec)
            super.onMeasure(
                if (w > maxWidth) MeasureSpec.makeMeasureSpec(maxWidth, MeasureSpec.EXACTLY) else widthSpec,
                heightSpec,
            )
        }
    }
}
