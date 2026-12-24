package my.jaga.companion.capture

import org.junit.Assert.assertEquals
import org.junit.Test

class NameMaskTest {
    private fun m(t: String, label: String?, group: Boolean) = NameMask.apply(t, label, group).toString()

    @Test fun groupPrefixAndNameRemoved() {
        assertEquals("Transfer RM500 now, (name) will explain", m("Aisyah Rahman: Transfer RM500 now, Aisyah will explain", "Aisyah Rahman", true))
        assertEquals("ok see you", m("Ravi: ok see you", null, true))          // no label: prefix still removed in groups
        assertEquals("call (name) at 5", m("call ravi at 5", "Ravi @ Family", true))
    }

    @Test fun oneToOneKeepsBusinessNames() {
        assertEquals("Your Maybank account is locked", m("Maybank: Your Maybank account is locked", "Maybank", false))
        assertEquals("Reminder: pay by Friday", m("Reminder: pay by Friday", "Ali", false)) // not the sender: kept
    }

    @Test fun shortOrCommonWordsAreNotNames() {
        assertEquals("you there?", m("You: you there?", "You", true))
        assertEquals("hi", m("Al: hi", "Al", true))
    }
}
