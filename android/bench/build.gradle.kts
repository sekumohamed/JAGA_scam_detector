plugins {
    id("com.android.application")
}

// Phase 4 runtime speed test: ONNX Runtime vs TFLite (LiteRT) on the demo phone.
// A separate throwaway app (my.jaga.bench). It has no INTERNET permission and reads model
// files that adb pushed into its own files folder. Never shipped.
android {
    namespace = "my.jaga.bench"
    compileSdk = 35
    defaultConfig {
        applicationId = "my.jaga.bench"
        minSdk = 26
        targetSdk = 35
        versionCode = 1
        versionName = "bench"
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

dependencies {
    implementation("com.microsoft.onnxruntime:onnxruntime-android:1.32.0")   // Maven Central, Microsoft
    implementation("com.google.ai.edge.litert:litert:1.4.2")                 // Google Maven, LiteRT (TFLite)
}
