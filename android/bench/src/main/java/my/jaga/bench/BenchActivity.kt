package my.jaga.bench

import ai.onnxruntime.OnnxTensor
import ai.onnxruntime.OrtEnvironment
import ai.onnxruntime.OrtSession
import android.app.Activity
import android.os.Build
import android.os.Bundle
import android.os.SystemClock
import android.util.Log
import android.widget.TextView
import org.json.JSONArray
import org.json.JSONObject
import org.tensorflow.lite.Interpreter
import java.io.File
import java.nio.LongBuffer

/**
 * Times every *.onnx and *.tflite file in this app's files folder: load time, then the median
 * and 90th percentile of 30 runs at 64 and 128 tokens, 4 threads, after 3 warm-up runs. Writes
 * results.json there and logs one line per result under the tag JAGA_BENCH. Inputs are fixed
 * token ids: no message text is involved.
 */
class BenchActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val view = TextView(this).apply { text = "Running…" }
        setContentView(view)
        Thread {
            val out = JSONArray()
            val dir = getExternalFilesDir(null)!!
            for (f in (dir.listFiles() ?: emptyArray()).sortedBy { it.name }) {
                try {
                    when (f.extension) {
                        "onnx" -> out.put(onnx(f))
                        "tflite" -> out.put(tflite(f))
                    }
                } catch (t: Throwable) {
                    out.put(JSONObject().put("file", f.name).put("error", t.toString()))
                }
            }
            val res = JSONObject().put("device", Build.MODEL).put("android", Build.VERSION.RELEASE)
                .put("soc", if (Build.VERSION.SDK_INT >= 31) Build.SOC_MODEL else "").put("results", out)
            File(dir, "results.json").writeText(res.toString(2))
            Log.i(TAG, "DONE ${res}")
            runOnUiThread { view.text = res.toString(2) }
        }.start()
    }

    private fun ids(n: Int) = LongArray(n) { if (it == 0) 0L else if (it == n - 1) 2L else 1000L + it * 37L }

    private fun stats(name: String, file: File, loadMs: Double, runtime: String, lengths: IntArray, run: (Int) -> Unit): JSONObject {
        val o = JSONObject().put("file", name).put("runtime", runtime).put("bytes", file.length()).put("load_ms", loadMs)
        for (n in lengths) {
            repeat(3) { run(n) }
            val t = DoubleArray(30) {
                val s = SystemClock.elapsedRealtimeNanos(); run(n); (SystemClock.elapsedRealtimeNanos() - s) / 1e6
            }.sorted()
            o.put("median_ms_$n", t[15]).put("p90_ms_$n", t[27])
        }
        Log.i(TAG, o.toString())
        return o
    }

    private fun onnx(f: File): JSONObject {
        val env = OrtEnvironment.getEnvironment()
        val opts = OrtSession.SessionOptions().apply { setIntraOpNumThreads(4) }
        val s0 = SystemClock.elapsedRealtimeNanos()
        val session = env.createSession(f.absolutePath, opts)
        val load = (SystemClock.elapsedRealtimeNanos() - s0) / 1e6
        return stats(f.name, f, load, "onnxruntime-android 1.32.0", intArrayOf(64, 128)) { n ->
            val shape = longArrayOf(1, n.toLong())
            OnnxTensor.createTensor(env, LongBuffer.wrap(ids(n)), shape).use { a ->
                OnnxTensor.createTensor(env, LongBuffer.wrap(LongArray(n) { 1L }), shape).use { m ->
                    session.run(mapOf("input_ids" to a, "attention_mask" to m)).close()
                }
            }
        }.also { session.close() }
    }

    private fun tflite(f: File): JSONObject {
        val s0 = SystemClock.elapsedRealtimeNanos()
        val interp = Interpreter(f, Interpreter.Options().setNumThreads(4))
        val load = (SystemClock.elapsedRealtimeNanos() - s0) / 1e6
        // TFLite models are exported with a fixed length in the file name: *_t64.tflite or *_t128.tflite
        val fixed = Regex("_t(\\d+)").find(f.name)?.groupValues?.get(1)?.toInt()
        val inputs = (0 until interp.inputTensorCount).map { interp.getInputTensor(it) }
        return stats(f.name, f, load, "litert 1.4.2", if (fixed != null) intArrayOf(fixed) else intArrayOf(64, 128)) { n ->
            val args = inputs.map { t ->
                val arr = if (t.name().contains("mask")) Array(1) { LongArray(n) { 1L } } else Array(1) { ids(n) }
                if (t.dataType().toString() == "INT32") Array(1) { IntArray(n) { i -> arr[0][i].toInt() } } else arr
            }.toTypedArray<Any>()
            val outBuf = HashMap<Int, Any>().apply { put(0, Array(1) { FloatArray(3) }) }
            interp.runForMultipleInputsOutputs(args, outBuf)
        }.also { interp.close() }
    }

    companion object { const val TAG = "JAGA_BENCH" }
}
