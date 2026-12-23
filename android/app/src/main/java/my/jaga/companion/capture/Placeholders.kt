package my.jaga.companion.capture

import my.jaga.companion.gate.CaptureState

/**
 * REQ-INP-41: placeholder strings that mean "content not available", per device and locale.
 * Keys are trimmed and lower case; prefix with "package|" to limit one to an app.
 *
 * EMPTY until verified on each demo phone. Do not add guesses: an unverified entry could mark real
 * messages as hidden. Until filled, hidden-content notifications are classified CAPTURED or
 * TRUNCATED; record what the OPPO (Android 15) shows for an OTP SMS and add it here.
 */
object Placeholders {
    fun forDevice(): Map<String, CaptureState> = emptyMap()
}
