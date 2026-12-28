package my.jaga.companion.gate

/** REQ-INP-13: the seven capture states, exactly. */
enum class CaptureState {
    CAPTURED,
    TRUNCATED,
    SENSITIVE_HIDDEN,
    PREVIEW_HIDDEN,
    UNSUPPORTED_FORMAT,
    AMBIGUOUS,
    STALE_TIME,
}

/** Where an event is in its life. Only PENDING events go on to analysis (Phase 2). */
enum class EventStatus {
    /** Saved with its watermark in one transaction; analysis not finished yet (D2). */
    PENDING,
    /** STALE_TIME entry waiting for its hold to end (D4). */
    HELD,
    /** Analysis finished. */
    DONE,
    /** Kept visible, never analysed. */
    NOT_ANALYSED,
}

/** D8: sender type only, never the sender label or number. */
enum class SenderType { SHORT_CODE, MOBILE_NUMBER, NAME, UNKNOWN }

/** What the parser found in one notification. Built only for allowlisted packages. */
sealed interface Parsed {
    /** A messaging-style notification: one conversation, one or more entries. */
    data class Messages(val entries: List<Entry>) : Parsed

    /** Group summary, foreground-service or ongoing status notification: not a message, skip silently. */
    data object Ignorable : Parsed

    /** From an allowlisted app, but no per-message list: cannot tell new from update (REQ-INP-09). */
    data class Unsupported(val reason: String) : Parsed
}

/**
 * One message entry. [text] lives only in memory and is never written anywhere by the gate;
 * only its HMAC and length are kept.
 */
data class Entry(
    val time: Long?,
    val text: CharSequence?,
    val senderType: SenderType,
    /** The sender's number, kept only when the sender is a bare phone number (not a saved contact). */
    val from: String? = null,
)

/** One notification after the package checks, ready for the gate. */
data class Incoming(
    val packageName: String,
    /** The notification key (per conversation for supported apps). Hashed before storage. */
    val notificationKey: String,
    val receiveTime: Long,
    val parsed: Parsed,
)

/** A row the gate asks the store to save. Holds no message text. */
data class NewEvent(
    val conversation: String,
    val packageName: String,
    val entryHmac: String,
    val entryTime: Long?,
    val receiveTime: Long,
    val state: CaptureState,
    val status: EventStatus,
    val senderType: SenderType,
    val textLength: Int,
    /** For HELD events: when the hold ends and the event closes as NOT_ANALYSED. */
    val holdUntil: Long?,
    /** Unknown sender's number, for display only (see [Entry.from]). Not a database column. */
    val from: String? = null,
)

data class Protection(val enabled: Boolean, val activationTime: Long)

/** What one call to the gate did, for counters and tests. */
data class GateResult(
    val events: List<NewEvent>,
    val counters: Map<String, Int>,
) {
    /** Events that may go on to analysis, with their text, in memory only. */
    var toAnalyse: List<Pair<NewEvent, CharSequence>> = emptyList()
        internal set
}

object Counters {
    const val DROPPED_NOT_ENABLED = "dropped_not_enabled"
    const val DROPPED_NOT_ALLOWLISTED = "dropped_not_allowlisted"
    const val DROPPED_OWN_PACKAGE = "dropped_own_package"
    const val IGNORED_NON_MESSAGE = "ignored_non_message"
    const val DUPLICATE = "duplicate"
    const val PRE_ACTIVATION = "pre_activation"
    /** Looks pre-activation only because the phone clock disagrees: shown as AMBIGUOUS. */
    const val CLOCK_SUSPECT = "clock_suspect"
    const val AMBIGUOUS = "ambiguous"
    const val STALE_TIME = "stale_time"
    const val UNSUPPORTED = "unsupported_format"
    const val NEW_MESSAGE = "new_message"
    const val NOT_ANALYSED_STATE = "not_analysed_state"
}
