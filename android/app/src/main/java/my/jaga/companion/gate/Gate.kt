package my.jaga.companion.gate

/** REQ-INP-12 / CAP-08: keyed hash with the per-device key. Never a plain hash. */
fun interface Hasher {
    fun hmac(input: String): String
}

/** Storage the gate needs. [commit] must be one transaction (REQ-INP-40, D2). */
interface GateStore {
    fun protection(): Protection
    fun watermark(conversation: String): Long?
    fun isSeen(entryHmac: String): Boolean
    fun commit(
        conversation: String,
        newWatermark: Long?,
        seen: Collection<String>,
        events: List<NewEvent>,
        counters: Map<String, Int>,
    )
}

/**
 * Pure capture gate (REQ-INP-08). The service does steps 1-3 (protection, allowlist, own
 * package) before it reads any extras; this class does step 4 onward:
 *
 *  1. seen-before check on HMAC(conversation, entry time, content)            (D3)
 *  2. missing time -> AMBIGUOUS, not analysed
 *  3. time <= activation -> dropped, counted                                  (CAP-04)
 *  4. time <  watermark  -> STALE_TIME, held                                  (REQ-INP-39, D4)
 *  5. otherwise          -> state from the classifier; analysable ones PENDING
 *  6. watermark, seen HMACs and events saved in ONE transaction before analysis (REQ-INP-40)
 *
 * Step 4 uses a strict `<`: an unseen entry with the same time as the watermark is a new
 * message sent in the same second (seen on WhatsApp, 22 Dec 2026), not a late one. Duplicates
 * are already removed by step 1.
 */
class Gate(
    private val store: GateStore,
    private val hasher: Hasher,
    private val classifier: StateClassifier,
    private val staleToleranceMs: Long = STALE_TOLERANCE_MS,
    private val holdMs: Long = HOLD_MS,
) {

    fun conversationOf(packageName: String, notificationKey: String): String =
        hasher.hmac("conv|$packageName|$notificationKey")

    fun process(input: Incoming): GateResult {
        val protection = store.protection()
        val counters = HashMap<String, Int>()
        fun count(name: String, n: Int = 1) { counters[name] = (counters[name] ?: 0) + n }

        if (!protection.enabled) {
            count(Counters.DROPPED_NOT_ENABLED)
            return GateResult(emptyList(), counters).also { store.commitCounters(counters) }
        }

        val conversation = conversationOf(input.packageName, input.notificationKey)

        when (val parsed = input.parsed) {
            Parsed.Ignorable -> {
                count(Counters.IGNORED_NON_MESSAGE)
                return GateResult(emptyList(), counters).also { store.commitCounters(counters) }
            }
            is Parsed.Unsupported -> {
                // One UNSUPPORTED_FORMAT event per distinct notification update, deduped like entries.
                val h = hasher.hmac("unsupported|$conversation|${input.receiveTime / 1000}")
                if (store.isSeen(h)) {
                    count(Counters.DUPLICATE)
                    return GateResult(emptyList(), counters).also { store.commitCounters(counters) }
                }
                count(Counters.UNSUPPORTED)
                val event = NewEvent(
                    conversation, input.packageName, h, null, input.receiveTime,
                    CaptureState.UNSUPPORTED_FORMAT, EventStatus.NOT_ANALYSED,
                    SenderType.UNKNOWN, 0, null,
                )
                store.commit(conversation, null, listOf(h), listOf(event), counters)
                return GateResult(listOf(event), counters)
            }
            is Parsed.Messages -> return processMessages(input, parsed, conversation, protection, counters)
        }
    }

    private fun processMessages(
        input: Incoming,
        parsed: Parsed.Messages,
        conversation: String,
        protection: Protection,
        counters: HashMap<String, Int>,
    ): GateResult {
        fun count(name: String, n: Int = 1) { counters[name] = (counters[name] ?: 0) + n }

        val startWatermark = store.watermark(conversation)
        var watermark = startWatermark
        val seenNow = LinkedHashSet<String>()
        val events = ArrayList<NewEvent>()
        val analyse = ArrayList<Pair<NewEvent, CharSequence>>()

        // Oldest first, so the watermark moves forward in order. Stable for equal times.
        val entries = parsed.entries.sortedWith(compareBy(nullsFirst()) { it.time })

        for (entry in entries) {
            val text = entry.text?.toString() ?: ""
            val contentHash = hasher.hmac("text|$text")
            val entryHmac = hasher.hmac("entry|$conversation|${entry.time}|$contentHash")

            if (entryHmac in seenNow || store.isSeen(entryHmac)) {
                count(Counters.DUPLICATE)
                continue
            }
            seenNow += entryHmac

            val time = entry.time
            if (time == null || time <= 0L) {
                count(Counters.AMBIGUOUS)
                events += NewEvent(
                    conversation, input.packageName, entryHmac, time, input.receiveTime,
                    CaptureState.AMBIGUOUS, EventStatus.NOT_ANALYSED,
                    entry.senderType, text.length, null,
                )
                continue
            }

            if (time <= protection.activationTime) {
                // Never analysed (CAP-04). But tell a re-posted old message apart from a new one
                // stamped by a phone clock that was moved back (found 22 Dec 2026: an SMS under a
                // clock 1 h behind looked pre-activation and was skipped silently):
                //  - receive time itself not after activation -> the clock went backwards;
                //  - entry time agrees with receive time -> stamped on arrival by this phone.
                // Those are shown as AMBIGUOUS instead of vanishing into a counter.
                val clockMovedBack = input.receiveTime <= protection.activationTime
                val stampedOnArrival = input.receiveTime - time in 0..staleToleranceMs
                if (clockMovedBack || stampedOnArrival) {
                    count(Counters.CLOCK_SUSPECT)
                    events += NewEvent(
                        conversation, input.packageName, entryHmac, time, input.receiveTime,
                        CaptureState.AMBIGUOUS, EventStatus.NOT_ANALYSED,
                        entry.senderType, text.length, null,
                    )
                } else {
                    count(Counters.PRE_ACTIVATION)
                }
                continue
            }

            if (watermark != null && time < watermark) {
                count(Counters.STALE_TIME)
                // A late delivery whose time agrees with when it reached us is a real new
                // message delivered out of order: let it through. Otherwise hold it (D4).
                val verified = input.receiveTime - time in 0..staleToleranceMs
                val event = NewEvent(
                    conversation, input.packageName, entryHmac, time, input.receiveTime,
                    CaptureState.STALE_TIME,
                    if (verified) EventStatus.PENDING else EventStatus.HELD,
                    entry.senderType, text.length,
                    if (verified) null else input.receiveTime + holdMs,
                    entry.from,
                )
                events += event
                if (verified) analyse += event to text
                continue
            }

            val state = classifier.classify(input.packageName, entry.text)
            val analysable = state == CaptureState.CAPTURED || state == CaptureState.TRUNCATED
            if (analysable) count(Counters.NEW_MESSAGE) else count(Counters.NOT_ANALYSED_STATE)
            val event = NewEvent(
                conversation, input.packageName, entryHmac, time, input.receiveTime,
                state, if (analysable) EventStatus.PENDING else EventStatus.NOT_ANALYSED,
                entry.senderType, text.length, null, entry.from,
            )
            events += event
            if (analysable) analyse += event to text
            if (watermark == null || time > watermark) watermark = time
        }

        val newWatermark = if (watermark != startWatermark) watermark else null
        // Saved BEFORE anything is analysed (REQ-INP-40).
        store.commit(conversation, newWatermark, seenNow, events, counters)
        return GateResult(events, counters).also { it.toAnalyse = analyse }
    }

    /**
     * REQ-INP-05 / D3: at Enable Protection, record per-conversation watermarks and the HMACs of
     * every entry already visible, so later re-posts are recognised as seen. Nothing is analysed
     * and no event is created. Returns the number of entries recorded.
     */
    fun snapshot(visible: List<Incoming>): Int {
        var recorded = 0
        for (input in visible) {
            val parsed = input.parsed as? Parsed.Messages ?: continue
            val conversation = conversationOf(input.packageName, input.notificationKey)
            val hmacs = parsed.entries.map { e ->
                val contentHash = hasher.hmac("text|${e.text?.toString() ?: ""}")
                hasher.hmac("entry|$conversation|${e.time}|$contentHash")
            }
            val newest = parsed.entries.mapNotNull { it.time }.maxOrNull()
            val current = store.watermark(conversation)
            val wm = if (newest != null && (current == null || newest > current)) newest else null
            store.commit(conversation, wm, hmacs, emptyList(), mapOf("snapshot_entries" to hmacs.size))
            recorded += hmacs.size
        }
        return recorded
    }

    private fun GateStore.commitCounters(counters: Map<String, Int>) {
        if (counters.isNotEmpty()) commit("", null, emptyList(), emptyList(), counters)
    }

    companion object {
        /** How far an entry's own time may sit before its receive time and still count as verified. */
        const val STALE_TOLERANCE_MS = 2 * 60 * 1000L
        /** D4: how long a STALE_TIME entry is held before it closes as not analysed. */
        const val HOLD_MS = 10 * 60 * 1000L
    }
}
