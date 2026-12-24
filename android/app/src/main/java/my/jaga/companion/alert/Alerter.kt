package my.jaga.companion.alert

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import my.jaga.companion.analysis.Category
import my.jaga.companion.ui.MainActivity

/**
 * Posts JAGA's own on-phone alert (REQ-INP-29). The alert holds the category and JAGA's reason
 * only, never message text. On the lock screen it shows a content-free public version
 * (REQ-INP-30): "JAGA flagged a message. Tap to review."
 */
object Alerter {
    private const val CH_HIGH = "jaga_alert_high"
    private const val CH_STANDARD = "jaga_alert"
    const val LOCK_SCREEN_TEXT = "JAGA flagged a message. Tap to review."

    fun canPost(context: Context): Boolean {
        val nm = context.getSystemService(NotificationManager::class.java)
        if (!nm.areNotificationsEnabled()) return false
        return Build.VERSION.SDK_INT < 33 ||
            context.checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED
    }

    private fun channels(nm: NotificationManager) {
        nm.createNotificationChannel(NotificationChannel(CH_HIGH, "High-risk message alerts", NotificationManager.IMPORTANCE_HIGH).apply {
            description = "HIGH and CRITICAL. Never limited."
            lockscreenVisibility = Notification.VISIBILITY_PRIVATE
        })
        nm.createNotificationChannel(NotificationChannel(CH_STANDARD, "Message alerts", NotificationManager.IMPORTANCE_DEFAULT).apply {
            description = "ELEVATED. At most ${AlertPolicy.ELEVATED_PER_HOUR} an hour."
            lockscreenVisibility = Notification.VISIBILITY_PRIVATE
        })
    }

    fun title(category: Category) = when (category) {
        Category.CRITICAL -> "Very high risk message"
        Category.HIGH -> "High risk message"
        Category.ELEVATED -> "Check this message before you act"
        Category.CAUTION -> "Small warning sign"
        Category.INSUFFICIENT -> "No warning signs found by the rules"
    }

    /** Returns true if the alert was posted. */
    fun post(context: Context, eventId: Long, action: AlertPolicy.Action, category: Category, appLabel: String, reason: String): Boolean {
        if (action == AlertPolicy.Action.QUIET || !canPost(context)) return false
        val nm = context.getSystemService(NotificationManager::class.java)
        channels(nm)
        val channel = if (action == AlertPolicy.Action.PROMINENT) CH_HIGH else CH_STANDARD
        val open = PendingIntent.getActivity(
            context, eventId.toInt(),
            Intent(context, MainActivity::class.java).putExtra(MainActivity.EXTRA_EVENT, eventId)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
        val store = my.jaga.companion.capture.JagaStore.get(context)
        val web = if (my.jaga.companion.handoff.AutoSync.key(store) != null) PendingIntent.getActivity(
            context, 100000 + eventId.toInt(),
            Intent(context, my.jaga.companion.handoff.SyncActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        ) else null
        val public = Notification.Builder(context, channel)
            .setSmallIcon(android.R.drawable.stat_sys_warning)
            .setContentTitle("JAGA")
            .setContentText(LOCK_SCREEN_TEXT)
            .build()
        val n = Notification.Builder(context, channel)
            .setSmallIcon(android.R.drawable.stat_sys_warning)
            .setContentTitle("JAGA: ${title(category)}")
            .setContentText("$appLabel · $reason")
            .setStyle(Notification.BigTextStyle().bigText("$appLabel\n$reason\n\nTap to see the evidence. Pause before you reply, pay or share a code."))
            .setVisibility(Notification.VISIBILITY_PRIVATE)
            .setPublicVersion(public)
            .setCategory(Notification.CATEGORY_RECOMMENDATION)
            .setContentIntent(web ?: open)
            .setAutoCancel(true)
            .build()
        nm.notify(eventId.toInt(), n)
        return true
    }
}
