package my.jaga.companion.capture

import android.content.Context
import android.os.SystemClock
import android.provider.Settings

/**
 * Detects real jumps of the phone's wall clock. Wall clock minus the monotonic clock stays constant
 * unless the wall clock is moved. Android also sends TIME_SET for tiny automatic network syncs
 * (seen on the M31: a TIME_SET 1.5 min after automatic time was switched back on), so only a
 * change over [JUMP_MS] counts. The baseline is kept in the store with the boot count, because the
 * monotonic clock restarts at every boot.
 */
object ClockWatch {
    const val JUMP_MS = 2 * 60_000L

    /** Returns true when the clock jumped since the last check; always updates the baseline. */
    @Synchronized
    fun jumped(context: Context, store: JagaStore, wallNow: Long = System.currentTimeMillis()): Boolean {
        val offset = wallNow - SystemClock.elapsedRealtime()
        val boot = Settings.Global.getInt(context.contentResolver, Settings.Global.BOOT_COUNT, -1).toString()
        val prevBoot = store.setting(K_BOOT)
        val prevOffset = store.setting(K_OFFSET)?.toLongOrNull()
        store.putSettings(mapOf(K_BOOT to boot, K_OFFSET to offset.toString()))
        if (prevBoot != boot || prevOffset == null) return false // new boot: no baseline to compare
        return kotlin.math.abs(offset - prevOffset) > JUMP_MS
    }

    private const val K_BOOT = "clock_boot"
    private const val K_OFFSET = "clock_offset"
}
