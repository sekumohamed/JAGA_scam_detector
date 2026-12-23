package my.jaga.companion.alert

import my.jaga.companion.alert.AlertPolicy.Action
import my.jaga.companion.analysis.Category
import org.junit.Assert.assertEquals
import org.junit.Test

class AlertPolicyTest {
    /** Gate "Alert flood" (§5.7): 50 ELEVATED, then one HIGH: the HIGH always fires (P3). */
    @Test fun highAlwaysFiresAfterAFlood() {
        var shown = 0
        repeat(50) { if (AlertPolicy.decide(Category.ELEVATED, shown) != Action.QUIET) shown++ }
        assertEquals(AlertPolicy.ELEVATED_PER_HOUR, shown)
        assertEquals(Action.PROMINENT, AlertPolicy.decide(Category.HIGH, shown))
        assertEquals(Action.PROMINENT, AlertPolicy.decide(Category.CRITICAL, 1_000))
    }

    @Test fun cautionAndInsufficientNeverInterrupt() {
        assertEquals(Action.QUIET, AlertPolicy.decide(Category.CAUTION, 0))
        assertEquals(Action.QUIET, AlertPolicy.decide(Category.INSUFFICIENT, 0))
    }
}
