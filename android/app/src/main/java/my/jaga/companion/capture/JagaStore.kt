package my.jaga.companion.capture

import android.content.ContentValues
import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper
import my.jaga.companion.gate.CaptureState
import my.jaga.companion.gate.EventStatus
import my.jaga.companion.gate.GateStore
import my.jaga.companion.gate.NewEvent
import my.jaga.companion.gate.Protection

/**
 * On-phone state. Holds no raw message text: HMACs, times, states, lengths, counters and, for
 * analysed messages, the MASKED text with typed features and the rule result (REQ-INP-22/23). The watermark, seen-HMACs, events and counters of one gate call are written in a
 * single SQLite transaction (REQ-INP-40, D2).
 */
class JagaStore private constructor(context: Context) :
    SQLiteOpenHelper(context, "jaga.db", null, 4), GateStore {

    override fun onCreate(db: SQLiteDatabase) {
        db.execSQL("CREATE TABLE settings (k TEXT PRIMARY KEY, v TEXT NOT NULL)")
        db.execSQL("CREATE TABLE allowlist (pkg TEXT PRIMARY KEY)")
        db.execSQL("CREATE TABLE watermark (conv TEXT PRIMARY KEY, time INTEGER NOT NULL)")
        db.execSQL("CREATE TABLE seen (hmac TEXT PRIMARY KEY, at INTEGER NOT NULL)")
        db.execSQL("""CREATE TABLE events (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            conv TEXT NOT NULL, pkg TEXT NOT NULL, hmac TEXT NOT NULL,
            entry_time INTEGER, receive_time INTEGER NOT NULL,
            state TEXT NOT NULL, status TEXT NOT NULL, sender_type TEXT NOT NULL,
            text_len INTEGER NOT NULL, hold_until INTEGER,
            extracted TEXT, category TEXT, rules TEXT, evidence TEXT, alerted INTEGER NOT NULL DEFAULT 0,
            demo INTEGER NOT NULL DEFAULT 0, rule_category TEXT, ai TEXT)""")
        db.execSQL("CREATE INDEX events_status ON events(status)")
        db.execSQL("CREATE TABLE counters (name TEXT PRIMARY KEY, n INTEGER NOT NULL)")
        createV3(db)
    }

    /** Phase 3: network-call log for the Privacy Receipt (REQ-PRV-02) and the separate drill store (DRL-16). */
    private fun createV3(db: SQLiteDatabase) {
        db.execSQL("""CREATE TABLE netlog (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL,
            host TEXT NOT NULL, purpose TEXT NOT NULL, bytes_out INTEGER NOT NULL, bytes_in INTEGER NOT NULL, ok INTEGER NOT NULL)""")
        db.execSQL("""CREATE TABLE drill_sessions (id INTEGER PRIMARY KEY AUTOINCREMENT, started INTEGER NOT NULL,
            ended INTEGER, scenario TEXT NOT NULL, lang TEXT NOT NULL, outcome TEXT, log TEXT NOT NULL)""")
    }

    override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) {
        if (oldVersion < 2) {
            // Phase 2: masked text + typed features (no raw text) and the rule result.
            for (col in listOf("extracted TEXT", "category TEXT", "rules TEXT", "evidence TEXT", "alerted INTEGER NOT NULL DEFAULT 0"))
                db.execSQL("ALTER TABLE events ADD COLUMN $col")
        }
        if (oldVersion < 3) {
            db.execSQL("ALTER TABLE events ADD COLUMN demo INTEGER NOT NULL DEFAULT 0")
            createV3(db)
        }
        if (oldVersion < 4) {
            // One verdict per message (owner, 29 Dec 2026): what the rules alone found, and what the AI did.
            db.execSQL("ALTER TABLE events ADD COLUMN rule_category TEXT")
            db.execSQL("ALTER TABLE events ADD COLUMN ai TEXT")
        }
    }

    // ---------------- GateStore ----------------

    override fun protection(): Protection = Protection(
        enabled = setting(K_ENABLED) == "1",
        activationTime = setting(K_ACTIVATION)?.toLongOrNull() ?: Long.MAX_VALUE,
    )

    override fun watermark(conversation: String): Long? =
        readableDatabase.rawQuery("SELECT time FROM watermark WHERE conv=?", arrayOf(conversation)).use {
            if (it.moveToFirst()) it.getLong(0) else null
        }

    override fun isSeen(entryHmac: String): Boolean =
        readableDatabase.rawQuery("SELECT 1 FROM seen WHERE hmac=?", arrayOf(entryHmac)).use { it.moveToFirst() }

    override fun commit(
        conversation: String,
        newWatermark: Long?,
        seen: Collection<String>,
        events: List<NewEvent>,
        counters: Map<String, Int>,
    ) {
        val db = writableDatabase
        val now = System.currentTimeMillis()
        val demo = setting(K_DEMO) == "1" // D5: Demo mode alone decides where results are stored
        db.beginTransaction()
        try {
            if (newWatermark != null) {
                db.insertWithOnConflict("watermark", null, ContentValues().apply {
                    put("conv", conversation); put("time", newWatermark)
                }, SQLiteDatabase.CONFLICT_REPLACE)
            }
            for (h in seen) {
                db.insertWithOnConflict("seen", null, ContentValues().apply {
                    put("hmac", h); put("at", now)
                }, SQLiteDatabase.CONFLICT_IGNORE)
            }
            for (e in events) {
                db.insert("events", null, ContentValues().apply {
                    put("conv", e.conversation); put("pkg", e.packageName); put("hmac", e.entryHmac)
                    if (e.entryTime != null) put("entry_time", e.entryTime) else putNull("entry_time")
                    put("receive_time", e.receiveTime); put("state", e.state.name)
                    put("status", e.status.name); put("sender_type", e.senderType.name)
                    put("text_len", e.textLength)
                    if (e.holdUntil != null) put("hold_until", e.holdUntil) else putNull("hold_until")
                    put("demo", if (demo) 1 else 0)
                })
            }
            addCounters(db, counters)
            if (events.isNotEmpty()) putSetting(db, K_LAST_EVENT, now.toString())
            db.setTransactionSuccessful()
        } finally {
            db.endTransaction()
        }
    }

    // ---------------- protection state ----------------

    fun enable(activationTime: Long) {
        val db = writableDatabase
        db.beginTransaction()
        try {
            putSetting(db, K_ACTIVATION, activationTime.toString())
            putSetting(db, K_ENABLED, "1")
            db.delete("settings", "k=?", arrayOf(K_CLOCK_CHANGED))
            db.setTransactionSuccessful()
        } finally { db.endTransaction() }
    }

    /** REQ-INP-07: stop at once. Nothing raw is queued in Phase 1; pending work is closed. */
    fun pause() {
        val db = writableDatabase
        db.beginTransaction()
        try {
            putSetting(db, K_ENABLED, "0")
            db.execSQL("UPDATE events SET status=? WHERE status IN (?,?)",
                arrayOf(EventStatus.NOT_ANALYSED.name, EventStatus.PENDING.name, EventStatus.HELD.name))
            db.setTransactionSuccessful()
        } finally { db.endTransaction() }
    }

    /** Delete everything JAGA holds. The caller also deletes the Keystore key. */
    fun wipe() {
        val db = writableDatabase
        db.beginTransaction()
        try {
            for (t in listOf("settings", "allowlist", "watermark", "seen", "events", "counters", "netlog", "drill_sessions")) db.delete(t, null, null)
            db.setTransactionSuccessful()
        } finally { db.endTransaction() }
    }

    fun allowlist(): Set<String> =
        readableDatabase.rawQuery("SELECT pkg FROM allowlist", null).use { c ->
            buildSet { while (c.moveToNext()) add(c.getString(0)) }
        }

    fun setAllowlist(packages: Set<String>) {
        val db = writableDatabase
        db.beginTransaction()
        try {
            db.delete("allowlist", null, null)
            packages.forEach { p -> db.insert("allowlist", null, ContentValues().apply { put("pkg", p) }) }
            db.setTransactionSuccessful()
        } finally { db.endTransaction() }
    }

    // ---------------- heartbeat (REQ-INP-17) ----------------

    fun markListener(connected: Boolean, at: Long) {
        val db = writableDatabase
        db.beginTransaction()
        try {
            putSetting(db, K_CONNECTED, if (connected) "1" else "0")
            putSetting(db, if (connected) K_LAST_CONNECT else K_LAST_DISCONNECT, at.toString())
            addCounters(db, mapOf((if (connected) "listener_connected" else "listener_disconnected") to 1))
            db.setTransactionSuccessful()
        } finally { db.endTransaction() }
    }

    /** The clock was changed by hand while protection was on; cleared on the next Enable. */
    fun markClockChanged(at: Long) {
        val db = writableDatabase
        db.beginTransaction()
        try {
            putSetting(db, K_CLOCK_CHANGED, at.toString())
            addCounters(db, mapOf("clock_changed" to 1))
            db.setTransactionSuccessful()
        } finally { db.endTransaction() }
    }

    fun clockChangedSinceEnable() = setting(K_CLOCK_CHANGED) != null

    fun listenerConnected() = setting(K_CONNECTED) == "1"
    fun longSetting(k: String) = setting(k)?.toLongOrNull()

    // ---------------- held and pending events ----------------

    /** D4: close STALE_TIME holds whose time is up, as NOT_ANALYSED. They stay visible. */
    fun closeExpiredHolds(now: Long): Int = writableDatabase.compileStatement(
        "UPDATE events SET status='${EventStatus.NOT_ANALYSED.name}' " +
            "WHERE status='${EventStatus.HELD.name}' AND hold_until <= ?"
    ).use { it.bindLong(1, now); it.executeUpdateDelete() }

    /**
     * D2: events saved as PENDING whose analysis never finished (process killed). Phase 1 has no
     * analyser, so they are marked DONE; Phase 2 re-runs analysis on their masked text.
     */
    fun finishPending(ids: List<Long>? = null): Int {
        val db = writableDatabase
        return if (ids == null) {
            db.compileStatement("UPDATE events SET status='${EventStatus.DONE.name}' WHERE status='${EventStatus.PENDING.name}'")
                .use { it.executeUpdateDelete() }
        } else {
            var n = 0
            ids.forEach { id ->
                n += db.compileStatement("UPDATE events SET status='${EventStatus.DONE.name}' WHERE id=? AND status='${EventStatus.PENDING.name}'")
                    .use { it.bindLong(1, id); it.executeUpdateDelete() }
            }
            n
        }
    }

    fun pendingIdsFor(hmacs: Collection<String>): List<Long> =
        hmacs.flatMap { h ->
            readableDatabase.rawQuery("SELECT id FROM events WHERE hmac=? AND status=?",
                arrayOf(h, EventStatus.PENDING.name)).use { c -> buildList { while (c.moveToNext()) add(c.getLong(0)) } }
        }

    // ---------------- analysis results (Phase 2) ----------------

    /** D2: the masked form is saved before rules run, so a crash can be recovered without raw text. */
    fun saveExtracted(id: Long, extractedJson: String) {
        writableDatabase.compileStatement("UPDATE events SET extracted=? WHERE id=?").use {
            it.bindString(1, extractedJson); it.bindLong(2, id); it.executeUpdateDelete()
        }
    }

    /** [category] is the verdict shown, max(rules, AI); [ruleCategory] what the rules alone found; [ai] what the AI did. */
    fun saveAnalysis(id: Long, category: String, rules: String, evidenceJson: String, alerted: Boolean,
                     ruleCategory: String = category, ai: String? = null) {
        writableDatabase.compileStatement(
            "UPDATE events SET category=?, rules=?, evidence=?, alerted=?, rule_category=?, ai=?, status='${EventStatus.DONE.name}' WHERE id=?"
        ).use {
            it.bindString(1, category); it.bindString(2, rules); it.bindString(3, evidenceJson)
            it.bindLong(4, if (alerted) 1 else 0); it.bindString(5, ruleCategory)
            if (ai == null) it.bindNull(6) else it.bindString(6, ai)
            it.bindLong(7, id); it.executeUpdateDelete()
        }
    }

    /** Applies the AI to a message checked before it was used (raise only); sets the verdict and what the AI did. */
    fun saveAi(id: Long, category: String, ruleCategory: String, ai: String) {
        writableDatabase.compileStatement("UPDATE events SET category=?, rule_category=?, ai=? WHERE id=?").use {
            it.bindString(1, category); it.bindString(2, ruleCategory); it.bindString(3, ai); it.bindLong(4, id); it.executeUpdateDelete()
        }
    }

    /** PENDING events left by a killed process: (id, package, masked form or null). */
    fun pendingForRecovery(): List<Triple<Long, String, String?>> =
        readableDatabase.rawQuery("SELECT id, pkg, extracted FROM events WHERE status=?", arrayOf(EventStatus.PENDING.name)).use { c ->
            buildList { while (c.moveToNext()) add(Triple(c.getLong(0), c.getString(1), if (c.isNull(2)) null else c.getString(2))) }
        }

    fun markNotAnalysed(id: Long) {
        writableDatabase.compileStatement("UPDATE events SET status='${EventStatus.NOT_ANALYSED.name}' WHERE id=? AND status='${EventStatus.PENDING.name}'")
            .use { it.bindLong(1, id); it.executeUpdateDelete() }
    }

    /** Alert budget input (REQ-INP-31): ELEVATED alerts actually shown since [since]. */
    fun elevatedAlertsSince(since: Long): Int =
        readableDatabase.rawQuery("SELECT COUNT(*) FROM events WHERE category='ELEVATED' AND alerted=1 AND demo=0 AND receive_time>=?",
            arrayOf(since.toString())).use { it.moveToFirst(); it.getInt(0) }

    // ---------------- status screen ----------------

    data class EventRow(
        val id: Long, val pkg: String, val entryTime: Long?, val receiveTime: Long,
        val state: CaptureState, val status: EventStatus, val textLength: Int,
        val category: String?, val rules: String?, val extracted: String?, val evidence: String?, val alerted: Boolean,
        val demo: Boolean = false,
        val ruleCategory: String? = null, val ai: String? = null,
    )

    private val eventCols = "id,pkg,entry_time,receive_time,state,status,text_len,category,rules,extracted,evidence,alerted,demo,rule_category,ai"

    private fun row(c: android.database.Cursor) = EventRow(
        c.getLong(0), c.getString(1), if (c.isNull(2)) null else c.getLong(2), c.getLong(3),
        CaptureState.valueOf(c.getString(4)), EventStatus.valueOf(c.getString(5)), c.getInt(6),
        c.getString(7), c.getString(8), c.getString(9), c.getString(10), c.getInt(11) == 1, c.getInt(12) == 1,
        c.getString(13), c.getString(14),
    )

    fun event(id: Long): EventRow? =
        readableDatabase.rawQuery("SELECT $eventCols FROM events WHERE id=?", arrayOf(id.toString())).use { c ->
            if (c.moveToFirst()) row(c) else null
        }

    /** [demo] null: all events; false: real history only; true: the demo store (DRL-16). */
    fun recentEvents(limit: Int, demo: Boolean? = null): List<EventRow> =
        readableDatabase.rawQuery(
            "SELECT $eventCols FROM events" + (if (demo == null) "" else " WHERE demo=" + (if (demo) 1 else 0)) + " ORDER BY id DESC LIMIT ?",
            arrayOf(limit.toString())
        ).use { c -> buildList { while (c.moveToNext()) add(row(c)) } }

    fun counters(): Map<String, Int> =
        readableDatabase.rawQuery("SELECT name,n FROM counters ORDER BY name", null).use { c ->
            buildMap { while (c.moveToNext()) put(c.getString(0), c.getInt(1)) }
        }

    fun stateCounts(): Map<CaptureState, Int> =
        readableDatabase.rawQuery("SELECT state, COUNT(*) FROM events GROUP BY state", null).use { c ->
            buildMap { while (c.moveToNext()) put(CaptureState.valueOf(c.getString(0)), c.getInt(1)) }
        }

    fun statusCount(status: EventStatus): Int =
        readableDatabase.rawQuery("SELECT COUNT(*) FROM events WHERE status=?", arrayOf(status.name)).use {
            it.moveToFirst(); it.getInt(0)
        }

    // ---------------- Demo mode (D5) ----------------

    fun demoMode() = setting(K_DEMO) == "1"

    // ---------------- options: history expiry (TBD-13) and thread buffer (CAP-12) ----------------

    /** Days a message is kept; 0 means until the user deletes it. Default 7 (owner, 29 Dec 2026; was 90). */
    fun historyDays(): Int = setting(K_HISTORY_DAYS)?.toIntOrNull()?.takeIf { it in HISTORY_CHOICES } ?: DEFAULT_HISTORY_DAYS
    fun threadBuffer() = setting(K_THREAD_BUFFER) == "1"
    /** English beta AI second opinion: on unless the person turned it off (owner, 29 Dec 2026). */
    fun secondOpinion() = setting(K_SECOND_OPINION) != "0"

    /** Deletes messages (and their duplicate-check hashes) older than the chosen period. Returns how many messages. */
    fun expireOld(now: Long = System.currentTimeMillis()): Int {
        val days = historyDays()
        if (days <= 0) return 0
        val cutoff = (now - days * 86_400_000L).toString()
        val db = writableDatabase
        val n = db.delete("events", "receive_time<?", arrayOf(cutoff))
        db.delete("seen", "at<?", arrayOf(cutoff))
        return n
    }
    /** The person deletes one message, or all of them (owner, 29 Dec 2026). Settings, pairing and drills stay. */
    fun deleteEvent(id: Long): Int = writableDatabase.delete("events", "id=?", arrayOf(id.toString()))
    fun deleteHistory(): Int = writableDatabase.delete("events", null, null)

    fun setDemoMode(on: Boolean) = putSettings(mapOf(K_DEMO to if (on) "1" else "0"))

    // ---------------- network-call log (REQ-PRV-02) ----------------

    data class NetCall(val at: Long, val host: String, val purpose: String, val bytesOut: Long, val bytesIn: Long, val ok: Boolean)

    /**
     * Every network call JAGA makes must be recorded here before it is made public in a receipt.
     * This build has no INTERNET permission, so nothing can call this yet; Phase 6 code must.
     */
    fun recordNetworkCall(c: NetCall) {
        writableDatabase.insert("netlog", null, ContentValues().apply {
            put("at", c.at); put("host", c.host); put("purpose", c.purpose)
            put("bytes_out", c.bytesOut); put("bytes_in", c.bytesIn); put("ok", if (c.ok) 1 else 0)
        })
    }

    fun networkCallsSince(since: Long): List<NetCall> =
        readableDatabase.rawQuery("SELECT at,host,purpose,bytes_out,bytes_in,ok FROM netlog WHERE at>=? ORDER BY at", arrayOf(since.toString())).use { c ->
            buildList { while (c.moveToNext()) add(NetCall(c.getLong(0), c.getString(1), c.getString(2), c.getLong(3), c.getLong(4), c.getInt(5) == 1)) }
        }

    // ---------------- drill store (DRL-13, DRL-16): separate from alert history ----------------

    fun saveDrillSession(started: Long, ended: Long?, scenario: String, lang: String, outcome: String?, log: String): Long =
        writableDatabase.insert("drill_sessions", null, ContentValues().apply {
            put("started", started); if (ended != null) put("ended", ended) else putNull("ended")
            put("scenario", scenario); put("lang", lang)
            if (outcome != null) put("outcome", outcome) else putNull("outcome")
            put("log", log)
        })

    fun drillSessionsSince(since: Long): Int =
        readableDatabase.rawQuery("SELECT COUNT(*) FROM drill_sessions WHERE started>=?", arrayOf(since.toString())).use { it.moveToFirst(); it.getInt(0) }

    data class DrillRow(val id: Long, val started: Long, val ended: Long?, val scenario: String, val lang: String, val outcome: String?, val log: String)

    fun drillSessions(limit: Int): List<DrillRow> =
        readableDatabase.rawQuery("SELECT id,started,ended,scenario,lang,outcome,log FROM drill_sessions ORDER BY id DESC LIMIT ?", arrayOf(limit.toString())).use { c ->
            buildList { while (c.moveToNext()) add(DrillRow(c.getLong(0), c.getLong(1), if (c.isNull(2)) null else c.getLong(2), c.getString(3), c.getString(4), c.getString(5), c.getString(6))) }
        }

    // ---------------- helpers ----------------

    fun putSettings(values: Map<String, String>) {
        val db = writableDatabase
        db.beginTransaction()
        try { values.forEach { (k, v) -> putSetting(db, k, v) }; db.setTransactionSuccessful() }
        finally { db.endTransaction() }
    }

    fun removeSettings(keys: Collection<String>) {
        val db = writableDatabase
        keys.forEach { db.delete("settings", "k=?", arrayOf(it)) }
    }

    /** Checked events (with a masked copy) after [afterId], oldest first: what a hand-off may send. */
    fun handoffCandidates(afterId: Long, limit: Int): List<EventRow> =
        readableDatabase.rawQuery("SELECT $eventCols FROM events WHERE extracted IS NOT NULL AND id>? ORDER BY id ASC LIMIT ?",
            arrayOf(afterId.toString(), limit.toString())).use { c -> buildList { while (c.moveToNext()) add(row(c)) } }

    fun maxEventId(): Long =
        readableDatabase.rawQuery("SELECT COALESCE(MAX(id), 0) FROM events", null).use { it.moveToFirst(); it.getLong(0) }

    fun countHandoffCandidates(afterId: Long): Int =
        readableDatabase.rawQuery("SELECT COUNT(*) FROM events WHERE extracted IS NOT NULL AND id>?", arrayOf(afterId.toString()))
            .use { it.moveToFirst(); it.getInt(0) }

    fun setting(k: String): String? =
        readableDatabase.rawQuery("SELECT v FROM settings WHERE k=?", arrayOf(k)).use {
            if (it.moveToFirst()) it.getString(0) else null
        }

    private fun putSetting(db: SQLiteDatabase, k: String, v: String) {
        db.insertWithOnConflict("settings", null, ContentValues().apply { put("k", k); put("v", v) },
            SQLiteDatabase.CONFLICT_REPLACE)
    }

    private fun addCounters(db: SQLiteDatabase, counters: Map<String, Int>) {
        // No UPSERT: Android 8-10 ship SQLite older than 3.24.
        counters.forEach { (name, n) ->
            val updated = db.compileStatement("UPDATE counters SET n = n + ? WHERE name = ?").use {
                it.bindLong(1, n.toLong()); it.bindString(2, name); it.executeUpdateDelete()
            }
            if (updated == 0) db.insert("counters", null, ContentValues().apply { put("name", name); put("n", n) })
        }
    }

    companion object {
        const val K_ENABLED = "enabled"
        const val K_ACTIVATION = "activation_time"
        const val K_CONNECTED = "listener_connected"
        const val K_LAST_CONNECT = "last_connect"
        const val K_LAST_DISCONNECT = "last_disconnect"
        const val K_LAST_EVENT = "last_event"
        const val K_CLOCK_CHANGED = "clock_changed_at"
        const val K_DEMO = "demo_mode"
        const val K_UI_LANG = "ui_lang"
        const val K_HANDOFF_KEY = "handoff_key"
        const val K_HANDOFF_AT = "handoff_paired_at"
        const val K_HANDOFF_UPTO = "handoff_sent_upto"
        const val K_HANDOFF_LOG = "handoff_log"
        const val K_NAMEMASK_FROM = "namemask_from_id"
        const val K_HANDOFF_AUTO = "handoff_auto"
        const val K_HANDOFF_RESENT = "handoff_resent_v3"
        const val K_HISTORY_DAYS = "history_days"
        const val K_THREAD_BUFFER = "thread_buffer"
        const val K_SCREEN_LANG = "screen_lang"
        const val K_SECOND_OPINION = "second_opinion"
        const val DEFAULT_HISTORY_DAYS = 7
        val HISTORY_CHOICES = setOf(0, 7, 30, 90, 365)

        @Volatile private var instance: JagaStore? = null
        fun get(context: Context): JagaStore =
            instance ?: synchronized(this) {
                instance ?: JagaStore(context.applicationContext).also { instance = it }
            }
    }
}
