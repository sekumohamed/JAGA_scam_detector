package my.jaga.companion.capture

import android.app.Notification
import android.app.Person
import android.os.Build
import android.os.Bundle
import android.os.Parcelable
import android.service.notification.StatusBarNotification
import my.jaga.companion.gate.Entry
import my.jaga.companion.gate.Incoming
import my.jaga.companion.gate.Parsed
import my.jaga.companion.gate.SenderType

/**
 * Turns an ALLOWLISTED notification into gate input. Must never be called for any other package
 * (REQ-INP-11): the caller checks the package first.
 *
 * Formats verified on real phones (docs/payload-notes.md): WhatsApp 2.26.49.97, Google Messages
 * 20261203, Samsung Messages 13.1.21.213 all use MessagingStyle with a per-message `time`.
 */
object NotificationParser {

    fun parse(sbn: StatusBarNotification, receiveTime: Long): Incoming =
        Incoming(sbn.packageName, sbn.key, receiveTime, classify(sbn))

    private fun classify(sbn: StatusBarNotification): Parsed {
        val n = sbn.notification
        val flags = n.flags
        // Group summaries, foreground-service status and ongoing notifications are not messages
        // (seen: WhatsApp summary flag 512, WhatsApp "checking" flag 96, Google Messages service 354).
        if (flags and Notification.FLAG_GROUP_SUMMARY != 0 ||
            flags and Notification.FLAG_FOREGROUND_SERVICE != 0 ||
            flags and Notification.FLAG_ONGOING_EVENT != 0 ||
            n.category == Notification.CATEGORY_SERVICE ||
            n.category == Notification.CATEGORY_PROGRESS
        ) return Parsed.Ignorable

        val extras = n.extras ?: return Parsed.Unsupported("no extras")
        val messages = parcelableArray(extras, Notification.EXTRA_MESSAGES)
            ?: return Parsed.Unsupported("no ${Notification.EXTRA_MESSAGES}")

        val group = extras.getBoolean(KEY_IS_GROUP, false)
        val entries = messages.mapNotNull { p ->
            val b = p as? Bundle ?: return@mapNotNull null
            val label = senderLabel(b) // read here, used for TBD-10 masking; a name is then dropped
            val type = senderType(label)
            Entry(
                time = if (b.containsKey(KEY_TIME)) b.getLong(KEY_TIME) else null,
                text = NameMask.apply(b.getCharSequence(KEY_TEXT), label, group),
                senderType = type,
                // owner, 26 Dec 2026: show the number of an unknown sender; never a contact's name
                from = if (type == SenderType.MOBILE_NUMBER || type == SenderType.SHORT_CODE) label?.trim() else null,
            )
        }
        if (entries.isEmpty()) return Parsed.Unsupported("empty message list")
        return Parsed.Messages(entries)
    }

    /** D8: keep the type of sender. A name is read here and dropped; a bare number is kept for display. */
    private fun senderLabel(b: Bundle): String? =
        (b.getCharSequence(KEY_SENDER) ?: if (Build.VERSION.SDK_INT >= 28) personName(b) else null)?.toString()

    private fun senderType(label: String?): SenderType {
        val s = label?.trim().orEmpty()
        if (s.isEmpty()) return SenderType.UNKNOWN
        val digits = s.count { it.isDigit() }
        val phoneish = s.all { it.isDigit() || it in "+-() " }
        return when {
            phoneish && digits in 3..6 -> SenderType.SHORT_CODE
            phoneish && digits >= 7 -> SenderType.MOBILE_NUMBER
            else -> SenderType.NAME
        }
    }

    private fun personName(b: Bundle): CharSequence? {
        val p: Person? = if (Build.VERSION.SDK_INT >= 33) {
            b.getParcelable(KEY_SENDER_PERSON, Person::class.java)
        } else {
            @Suppress("DEPRECATION") b.getParcelable(KEY_SENDER_PERSON)
        }
        return p?.name
    }

    private fun parcelableArray(extras: Bundle, key: String): Array<out Parcelable>? =
        if (Build.VERSION.SDK_INT >= 33) extras.getParcelableArray(key, Parcelable::class.java)
        else @Suppress("DEPRECATION") extras.getParcelableArray(key)

    // Keys inside each android.messages bundle (framework MessagingStyle.Message).
    private const val KEY_TEXT = "text"
    private const val KEY_TIME = "time"
    private const val KEY_SENDER = "sender"
    private const val KEY_SENDER_PERSON = "sender_person"
    private const val KEY_IS_GROUP = "android.isGroupConversation"
}
