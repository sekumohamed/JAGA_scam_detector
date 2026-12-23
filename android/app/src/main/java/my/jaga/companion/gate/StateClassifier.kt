package my.jaga.companion.gate

/**
 * REQ-INP-41: decides CAPTURED / TRUNCATED / SENSITIVE_HIDDEN / PREVIEW_HIDDEN from a per-device,
 * per-locale table of placeholder strings. The table starts empty and is filled from what each
 * demo phone actually shows (Phase 1 payload inspection). When unsure, the cautious state wins (P6).
 */
class StateClassifier(
    /** Exact placeholder text (trimmed, lower case) -> state, e.g. an OS "sensitive content hidden" line. */
    private val placeholders: Map<String, CaptureState> = emptyMap(),
) {
    fun classify(packageName: String, text: CharSequence?): CaptureState {
        if (text == null || text.isBlank()) return CaptureState.PREVIEW_HIDDEN
        val key = text.toString().trim().lowercase()
        placeholders[key]?.let { return it }
        placeholders["$packageName|$key"]?.let { return it }
        if (ELLIPSES.any { text.endsWith(it) }) return CaptureState.TRUNCATED
        return CaptureState.CAPTURED
    }

    private companion object {
        val ELLIPSES = listOf("\u2026", "...")
    }
}
