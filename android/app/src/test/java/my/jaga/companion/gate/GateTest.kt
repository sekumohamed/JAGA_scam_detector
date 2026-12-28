package my.jaga.companion.gate

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

class GateTest {

    private class FakeStore : GateStore {
        var protection = Protection(enabled = true, activationTime = 1_000_000L)
        val watermarks = HashMap<String, Long>()
        val seen = HashSet<String>()
        val events = ArrayList<NewEvent>()
        val counters = HashMap<String, Int>()
        var commits = 0
        override fun protection() = protection
        override fun watermark(conversation: String) = watermarks[conversation]
        override fun isSeen(entryHmac: String) = entryHmac in seen
        override fun commit(
            conversation: String, newWatermark: Long?, seen: Collection<String>,
            events: List<NewEvent>, counters: Map<String, Int>,
        ) {
            commits++
            if (newWatermark != null) watermarks[conversation] = newWatermark
            this.seen += seen
            this.events += events
            counters.forEach { (k, v) -> this.counters[k] = (this.counters[k] ?: 0) + v }
        }
    }

    private lateinit var store: FakeStore
    private lateinit var gate: Gate
    private val hasher = Hasher { "h(" + it + ")" } // deterministic stand-in for the device HMAC

    @Before fun setUp() {
        store = FakeStore()
        gate = Gate(store, hasher, StateClassifier(
            mapOf("sensitive notification content hidden" to CaptureState.SENSITIVE_HIDDEN)))
    }

    private fun msg(vararg e: Pair<Long?, String>, receive: Long = 2_000_000L, key: String = "chat-1") =
        Incoming("com.whatsapp", key, receive,
            Parsed.Messages(e.map { Entry(it.first, it.second, SenderType.NAME) }))

    private fun analysedCount() = store.events.count { it.status == EventStatus.PENDING }

    @Test fun unknownSendersNumberIsCarriedForDisplay() {
        val r = gate.process(Incoming("com.samsung.android.messaging", "sms-1", 2_000_000L,
            Parsed.Messages(listOf(Entry(1_500_000L, "pay now", SenderType.MOBILE_NUMBER, "+60 12-345 6789")))))
        assertEquals("+60 12-345 6789", r.toAnalyse.single().first.from)
        val named = gate.process(msg(1_600_000L to "hi"))
        assertEquals(null, named.toAnalyse.single().first.from)
    }

    @Test fun newMessageAfterActivationIsAnalysedOnce() {
        val r = gate.process(msg(1_500_000L to "hello"))
        assertEquals(1, r.toAnalyse.size)
        assertEquals(CaptureState.CAPTURED, r.events.single().state)
        // Same notification posted again: nothing new.
        val again = gate.process(msg(1_500_000L to "hello"))
        assertEquals(0, again.toAnalyse.size)
        assertEquals(1, store.counters[Counters.DUPLICATE])
    }

    @Test fun cumulativeListOnlyAnalysesTheNewEntry() {
        gate.process(msg(1_500_000L to "a"))
        gate.process(msg(1_500_000L to "a", 1_600_000L to "b"))
        val r = gate.process(msg(1_500_000L to "a", 1_600_000L to "b", 1_700_000L to "c"))
        assertEquals(listOf("c"), r.toAnalyse.map { it.second.toString() })
        assertEquals(3, analysedCount())
    }

    @Test fun preActivationMessagesAreNeverAnalysed() {
        val r = gate.process(msg(999_000L to "old", 1_000_000L to "at activation"))
        assertTrue(r.toAnalyse.isEmpty())
        assertEquals(2, store.counters[Counters.PRE_ACTIVATION])
        // Re-posted later (e.g. after reboot): still not analysed, now a duplicate.
        val again = gate.process(msg(999_000L to "old", receive = 9_000_000L))
        assertTrue(again.toAnalyse.isEmpty())
    }

    @Test fun newSmsUnderClockMovedBackIsShownAsAmbiguousNotSilentlyDropped() {
        // Activation at 1_000_000. Clock set 1 h back: the SMS is stamped AND received at 400_000.
        val r = gate.process(msg(400_000L to "new sms", receive = 400_500L, key = "sms-1"))
        val e = r.events.single()
        assertEquals(CaptureState.AMBIGUOUS, e.state)
        assertEquals(EventStatus.NOT_ANALYSED, e.status)
        assertTrue(r.toAnalyse.isEmpty())
        assertEquals(1, store.counters[Counters.CLOCK_SUSPECT])
        assertEquals(null, store.counters[Counters.PRE_ACTIVATION])
    }

    @Test fun oldMessageRepostedLaterStaysSilentPreActivation() {
        // Real old message (time 500_000) re-posted long after activation with a correct clock.
        val r = gate.process(msg(500_000L to "old", receive = 5_000_000L))
        assertTrue(r.events.isEmpty())
        assertEquals(1, store.counters[Counters.PRE_ACTIVATION])
        assertEquals(null, store.counters[Counters.CLOCK_SUSPECT])
    }

    @Test fun snapshotEntriesAreNeverAnalysedEvenIfRepostedAfterActivation() {
        store.protection = Protection(true, 1_000_000L)
        // Visible at activation, but timed AFTER activation (clock skew between apps).
        gate.snapshot(listOf(msg(1_200_000L to "visible at enable")))
        val r = gate.process(msg(1_200_000L to "visible at enable"))
        assertTrue(r.toAnalyse.isEmpty())
        assertEquals(1, store.counters[Counters.DUPLICATE])
        assertTrue(store.events.isEmpty())
    }

    @Test fun sameSecondMessagesAreBothNew() {
        val r = gate.process(msg(1_500_000L to "first", 1_500_000L to "second"))
        assertEquals(2, r.toAnalyse.size)
        // A third in the same second, delivered in a later update, is new, not STALE.
        val r2 = gate.process(msg(1_500_000L to "first", 1_500_000L to "second", 1_500_000L to "third"))
        assertEquals(1, r2.toAnalyse.size)
        assertEquals(0, store.counters[Counters.STALE_TIME] ?: 0)
    }

    @Test fun lateMessageIsStaleAndHeldNotDropped() {
        gate.process(msg(1_800_000L to "newer"))
        val r = gate.process(msg(1_800_000L to "newer", 1_300_000L to "late", receive = 2_000_000L))
        val late = r.events.single()
        assertEquals(CaptureState.STALE_TIME, late.state)
        assertEquals(EventStatus.HELD, late.status)
        assertEquals(2_000_000L + Gate.HOLD_MS, late.holdUntil)
        assertTrue(r.toAnalyse.isEmpty())
    }

    @Test fun staleButVerifiedAgainstReceiveTimeIsAnalysed() {
        gate.process(msg(1_800_000L to "newer"))
        // Entry time is within tolerance of when it reached us: out-of-order delivery.
        val r = gate.process(msg(1_800_000L to "newer", 1_790_000L to "slightly older", receive = 1_850_000L))
        assertEquals(EventStatus.PENDING, r.events.single().status)
        assertEquals(1, r.toAnalyse.size)
    }

    @Test fun missingTimeIsAmbiguousAndNotAnalysed() {
        val r = gate.process(msg(null to "no time"))
        assertEquals(CaptureState.AMBIGUOUS, r.events.single().state)
        assertTrue(r.toAnalyse.isEmpty())
    }

    @Test fun hiddenContentIsNotAnalysedAndTextIsNotKept() {
        val r = gate.process(msg(1_500_000L to "Sensitive notification content hidden"))
        val e = r.events.single()
        assertEquals(CaptureState.SENSITIVE_HIDDEN, e.state)
        assertEquals(EventStatus.NOT_ANALYSED, e.status)
        assertTrue(r.toAnalyse.isEmpty())
    }

    @Test fun ellipsisIsTruncatedButStillAnalysed() {
        val r = gate.process(msg(1_500_000L to "Your parcel is held, pay at\u2026"))
        assertEquals(CaptureState.TRUNCATED, r.events.single().state)
        assertEquals(1, r.toAnalyse.size)
    }

    @Test fun disabledProtectionDropsEverything() {
        store.protection = Protection(false, 1_000_000L)
        val r = gate.process(msg(1_500_000L to "hello"))
        assertTrue(r.events.isEmpty())
        assertEquals(1, store.counters[Counters.DROPPED_NOT_ENABLED])
    }

    @Test fun ignorableAndUnsupportedNotifications() {
        gate.process(Incoming("com.whatsapp", "summary", 2_000_000L, Parsed.Ignorable))
        assertEquals(1, store.counters[Counters.IGNORED_NON_MESSAGE])
        val r = gate.process(Incoming("com.example.sms", "k", 2_000_000L, Parsed.Unsupported("no list")))
        assertEquals(CaptureState.UNSUPPORTED_FORMAT, r.events.single().state)
        assertEquals(EventStatus.NOT_ANALYSED, r.events.single().status)
    }

    @Test fun watermarkSavedInSameCommitAsEvents() {
        val before = store.commits
        gate.process(msg(1_500_000L to "a", 1_600_000L to "b"))
        assertEquals(before + 1, store.commits)
        assertEquals(1_600_000L, store.watermarks.values.single())
    }

    @Test fun differentChatsHaveSeparateWatermarks() {
        gate.process(msg(1_800_000L to "chat one", key = "chat-1"))
        val r = gate.process(msg(1_300_000L to "chat two", key = "chat-2"))
        assertEquals(CaptureState.CAPTURED, r.events.single().state)
        assertFalse(r.toAnalyse.isEmpty())
    }
}
