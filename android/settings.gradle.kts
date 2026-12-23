pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}
dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}
rootProject.name = "jaga-companion"
include(":app")
// Phase 4 speed test only (ONNX Runtime vs TFLite). Not part of the app: build with -Pjaga.bench
if (providers.gradleProperty("jaga.bench").isPresent) include(":bench")
