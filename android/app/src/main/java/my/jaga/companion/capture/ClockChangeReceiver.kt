package my.jaga.companion.capture

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/**
 * Records that the phone's clock was changed by hand (ACTION_TIME_CHANGED, delivered to manifest
 * receivers). The status screen then warns that some messages may not be checked, because SMS
 * timestamps follow the phone clock (Phase 1 test, 22 Dec 2026).
 */
class ClockChangeReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != Intent.ACTION_TIME_CHANGED) return
        val store = JagaStore.get(context)
        if (!ClockWatch.jumped(context, store)) return // tiny automatic sync, not a real change
        if (!store.protection().enabled) return
        store.markClockChanged(System.currentTimeMillis())
        android.util.Log.w("JAGA", "phone clock was changed")
    }
}
