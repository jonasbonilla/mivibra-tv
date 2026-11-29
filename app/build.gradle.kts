plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "co.mivibra.tv"
    compileSdk = 35

    defaultConfig {
        applicationId = "co.mivibra.tv"
        minSdk = 23
        targetSdk = 34
        versionCode = (System.getenv("GITHUB_RUN_NUMBER") ?: "1").toInt()
        versionName = "1.0." + (System.getenv("GITHUB_RUN_NUMBER") ?: "0")
        ndk {
            abiFilters += listOf("arm64-v8a", "armeabi-v7a")
        }
    }

    // Llave fija para que cada APK nueva se instale encima de la anterior.
    // TODO Brandon: si algún día publicas la app, crea una llave privada y no la subas al repositorio.
    signingConfigs {
        create("mivibra") {
            storeFile = file("mivibra.keystore")
            storePassword = "mivibratv"
            keyAlias = "mivibra"
            keyPassword = "mivibratv"
        }
    }

    // Dos apps con el mismo identificador (se actualizan una encima de la otra, sin desinstalar):
    // "movil" para celular y tableta, "tv" para Android TV / Google TV (más liviana, modo televisor siempre)
    flavorDimensions += "equipo"
    productFlavors {
        create("movil") { dimension = "equipo" }
        create("tv") { dimension = "equipo" }
    }

    buildTypes {
        getByName("debug") {
            signingConfig = signingConfigs.getByName("mivibra")
        }
        getByName("release") {
            isMinifyEnabled = false
            signingConfig = signingConfigs.getByName("mivibra")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
    buildFeatures {
        buildConfig = true
    }
    packaging {
        jniLibs {
            useLegacyPackaging = true
        }
        resources {
            excludes += setOf("META-INF/*.kotlin_module", "META-INF/AL2.0", "META-INF/LGPL2.1")
        }
    }
    lint {
        checkReleaseBuilds = false
        abortOnError = false
    }
    androidResources {
        // Los avatares y la interfaz web viven en assets; no comprimir los PNG otra vez.
        noCompress += listOf("png")
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.annotation:annotation:1.8.2")   // TDLib (Telegram)
    implementation("androidx.activity:activity-ktx:1.9.3")
    implementation("androidx.lifecycle:lifecycle-runtime-ktx:2.8.7")
    implementation("androidx.webkit:webkit:1.12.1")
    implementation("androidx.documentfile:documentfile:1.0.1")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.8.1")

    // Reproductor de video (HLS, DASH, MPEG-TS, MP4), subtítulos y pistas de audio
    implementation("androidx.media3:media3-exoplayer:1.6.1")
    implementation("androidx.media3:media3-exoplayer-hls:1.6.1")
    implementation("androidx.media3:media3-exoplayer-dash:1.6.1")
    implementation("androidx.media3:media3-ui:1.6.1")
    // Fila "Continuar viendo" en la pantalla de inicio de Android TV
    implementation("androidx.tvprovider:tvprovider:1.0.0")
    // Título del video en la ventana flotante y controles del sistema
    implementation("androidx.media3:media3-session:1.6.1")
    // Decodificador FFmpeg (Jellyfin): audio AC3/E-AC3/MP2/DTS que muchos equipos no traen
    implementation("org.jellyfin.media3:media3-ffmpeg-decoder:1.6.1+2")

    // Inicio de sesión con Google
    implementation("androidx.credentials:credentials:1.3.0")
    implementation("androidx.credentials:credentials-play-services-auth:1.3.0")
    implementation("com.google.android.libraries.identity.googleid:googleid:1.1.1")
    // Google Drive (juegos y partidas en la nube del usuario)
    implementation("com.google.android.gms:play-services-auth:21.2.0")
    // Leer el código QR de la TV desde la app del celular (lo hace Google Play, sin pedir permiso de cámara)
    implementation("com.google.android.gms:play-services-code-scanner:16.1.0")

    // Leer listas desde una foto o captura (reconocimiento de texto en el equipo, sin internet)
    implementation("com.google.mlkit:text-recognition:16.0.1")

    // Servidor local para usar el celular como mando
    implementation("org.nanohttpd:nanohttpd-websocket:2.3.1")
    // Carpetas de red (SMB / NAS), FTP y WebDAV: se leen por partes para reproducir sin bajar el archivo
    implementation("eu.agno3.jcifs:jcifs-ng:2.1.10")
    implementation("commons-net:commons-net:3.11.1")
    implementation("com.squareup.okhttp3:okhttp:4.12.0")

    // Emulación de consolas (núcleos libretro)
    implementation("com.github.Swordfish90:LibretroDroid:0.14.0")
    // ROMs comprimidas en .7z
    implementation("org.apache.commons:commons-compress:1.21")
    implementation("org.tukaani:xz:1.9")
    implementation("com.github.junrar:junrar:7.5.5")
    // RAR 5 (junrar solo lee RAR 4): libarchive para Android
    implementation("me.zhanghai.android.libarchive:library:1.1.6")
}
