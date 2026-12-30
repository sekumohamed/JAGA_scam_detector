plugins {
    id("com.android.application")
}

android {
    namespace = "my.jaga.companion"
    compileSdk = 35

    defaultConfig {
        applicationId = "my.jaga.companion"
        minSdk = 26
        targetSdk = 35
        versionCode = 3
        versionName = "0.3.0-phase3"
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    testOptions {
        unitTests.isReturnDefaultValues = true
    }

    // REQ-ARC-01: the app bundles the same rule spec the Python runtime reads.
    sourceSets.getByName("main").assets.directories.add("../../rules/spec")
    // One verdict per message (owner, 29 Dec 2026): the English beta model, so alerts use max(rules, AI).
    sourceSets.getByName("main").assets.directories.add("../../rules/model")
    // REQ-PRV-11, D6: the React interface, built by web/ (npm run build) into web/dist/web.
    sourceSets.getByName("main").assets.directories.add("../../web/dist")
    // The voice check (about 100 MB of model files) runs in the web app only; the phone app points there.
    androidResources.ignoreAssetsPatterns.addAll(listOf("!voice*", "!transformers*", "!*.wasm"))
}

dependencies {
    testImplementation("junit:junit:4.13.2")
    // Android's org.json is a stub in local unit tests; the real one runs the parity test.
    testImplementation("org.json:json:20240303")
}
