plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.android)
    alias(libs.plugins.compose.compiler)
}

// 每次构建从仓库里拷进 APK（都放在 build/generated/kumadeAssets/ 下，作为额外的 assets 目录）：
// - 剧本：docs/剧本/script.json（剧本会话的正式稿）→ assets/script.json；没有就用 src/placeholder/script.json
// - 模型：assets/models/<槽位>.glb（资产会话）→ assets/models/；缺的槽位用占位几何体
// - 声音：assets/sfx/<id>.(ogg|mp3|wav) → assets/sfx/；缺的静音
val generatedAssets = layout.buildDirectory.dir("generated/kumadeAssets")
val formalScript = rootProject.file("docs/剧本/script.json")
val syncKumadeAssets by tasks.registering(Sync::class) {
    into(generatedAssets)
    if (formalScript.isFile) from(formalScript) else from(file("src/placeholder")) { include("script.json") }
    val stageModels = rootProject.file("pico/cat-models")
    from(rootProject.file("assets/models")) {
        include("*.glb", "*.actions.json")
        exclude("cat.joseon-sitter.*")
        exclude { it.isDirectory.not() && stageModels.resolve(it.name).isFile }
        into("models")
    }
    from(stageModels) { include("*.glb", "*.actions.json"); into("models") }
    from(rootProject.file("assets/sfx")) { include("*.ogg", "*.mp3", "*.wav"); into("sfx") }
    // 原作图（各馆开放图像，许可见 web/public/exhibits/<id>/exhibit.json）：画框里先显示原作，再打开传送门
    from(rootProject.file("web/public/exhibits")) {
        include("*/art.jpg")
        eachFile { path = "art/${file.parentFile.name}.jpg" }
        includeEmptyDirs = false
    }
}

android {
    namespace = "com.huozhan.kumade"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.huozhan.kumade"
        minSdk = 26
        targetSdk = 35
        versionCode = 1
        versionName = "0.1.0"
        ndk { abiFilters.add("arm64-v8a") }
    }

    sourceSets["main"].assets.srcDir(generatedAssets)
    androidResources { noCompress += listOf("glb", "json", "ogg", "mp3", "wav") }

    buildTypes {
        release {
            isMinifyEnabled = false
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_11
        targetCompatibility = JavaVersion.VERSION_11
    }
    kotlinOptions { jvmTarget = "11" }
    buildFeatures { compose = true }
    testOptions { unitTests.isReturnDefaultValues = true }
}

tasks.named("preBuild") { dependsOn(syncKumadeAssets) }

dependencies {
    implementation(platform(libs.spatial.bom))
    implementation(libs.spatial.core)
    implementation(libs.spatial.foundation)
    implementation(libs.spatial.tracking)
    implementation(libs.spatial.sense)
    implementation(libs.spatial.ui.foundation)
    implementation(libs.spatial.ui.platform)
    implementation(libs.spatial.ui.design)
    debugImplementation("com.pico.spatial.ml:readback")
    debugImplementation("com.pico.spatial.ml:securemr")

    implementation(libs.androidx.core.ktx)
    implementation(libs.lifecycle.runtime.ktx)
    implementation(libs.lifecycle.runtime.compose)
    implementation(libs.activity.compose)
    implementation(libs.androidx.appcompat)
    implementation(libs.androidx.ui.tooling)

    testImplementation(libs.junit)
    testImplementation(libs.org.json)
}

// Same exclusions as the official sample: PICO ships its own Compose UI artifacts.
configurations.all {
    resolutionStrategy {
        exclude("androidx.compose.ui", "ui")
        exclude("androidx.compose.ui", "ui-graphics")
        exclude("androidx.compose.ui", "ui-text")
        exclude("androidx.compose.foundation", "foundation")
    }
}
