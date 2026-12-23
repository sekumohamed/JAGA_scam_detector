package my.jaga.companion.capture

import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import my.jaga.companion.gate.Hasher
import java.security.KeyStore
import javax.crypto.KeyGenerator
import javax.crypto.Mac
import javax.crypto.SecretKey

/**
 * CAP-08 / REQ-INP-12: HMAC-SHA256 with a per-device key that lives in the Android Keystore and
 * never leaves it. Without the key, a stored hash cannot be matched against a list of known texts.
 * Disabling protection deletes the key, which makes every stored hash meaningless.
 */
class DeviceHasher private constructor(private val key: SecretKey) : Hasher {

    override fun hmac(input: String): String {
        val mac = Mac.getInstance(ALGORITHM)
        mac.init(key)
        val bytes = mac.doFinal(input.toByteArray(Charsets.UTF_8))
        return bytes.joinToString("") { "%02x".format(it) }
    }

    companion object {
        private const val ALIAS = "jaga_device_hmac_v1"
        private const val ALGORITHM = KeyProperties.KEY_ALGORITHM_HMAC_SHA256

        fun get(): DeviceHasher {
            val ks = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
            val existing = ks.getKey(ALIAS, null) as? SecretKey
            if (existing != null) return DeviceHasher(existing)
            val gen = KeyGenerator.getInstance(ALGORITHM, "AndroidKeyStore")
            gen.init(KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_SIGN).build())
            return DeviceHasher(gen.generateKey())
        }

        fun delete() {
            val ks = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
            if (ks.containsAlias(ALIAS)) ks.deleteEntry(ALIAS)
        }
    }
}
