package my.jaga.companion.alert

import my.jaga.companion.analysis.Category

/**
 * REQ-INP-28/31, P3: what to do with a category.
 *  INSUFFICIENT, CAUTION -> logged quietly in the app, no interruption.
 *  ELEVATED              -> standard alert, within the alert budget.
 *  HIGH, CRITICAL        -> prominent alert, NEVER limited or suppressed.
 */
object AlertPolicy {
    enum class Action { QUIET, STANDARD, PROMINENT }

    /** At most this many ELEVATED alerts in any rolling hour; the rest are logged quietly. */
    const val ELEVATED_PER_HOUR = 3
    const val HOUR_MS = 60 * 60 * 1000L

    fun decide(category: Category, elevatedAlertsLastHour: Int): Action = when (category) {
        Category.INSUFFICIENT, Category.CAUTION -> Action.QUIET
        Category.ELEVATED -> if (elevatedAlertsLastHour < ELEVATED_PER_HOUR) Action.STANDARD else Action.QUIET
        Category.HIGH, Category.CRITICAL -> Action.PROMINENT
    }
}
