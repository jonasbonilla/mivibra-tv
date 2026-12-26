package co.mivibra.tv

import android.app.Application
import coil.ImageLoader
import coil.ImageLoaderFactory
import coil.disk.DiskCache
import coil.memory.MemoryCache
import java.io.File

/** Lo común a todas las pantallas: carátulas con tope de memoria y registro de errores (también si falla la versión nativa de TV) */
class App : Application(), ImageLoaderFactory {
    override fun onCreate() {
        super.onCreate()
        // Si la app se cierra por un error, se guarda qué pasó para mostrarlo al abrirla de nuevo (y poder arreglarlo)
        val prev = Thread.getDefaultUncaughtExceptionHandler()
        Thread.setDefaultUncaughtExceptionHandler { t, e ->
            try {
                val sw = java.io.StringWriter(); e.printStackTrace(java.io.PrintWriter(sw))
                val mem = Runtime.getRuntime().let { r -> "memoria " + (r.totalMemory() - r.freeMemory()) / 1048576 + "/" + r.maxMemory() / 1048576 + " MB" }
                File(filesDir, "crash.txt").writeText("Versión " + BuildConfig.VERSION_NAME + " · " + android.os.Build.MODEL + " · Android " + android.os.Build.VERSION.RELEASE + " · " + mem + " · hilo " + t.name + "\n" + sw.toString().take(3500))
            } catch (_: Throwable) {}
            prev?.uncaughtException(t, e)
        }
    }

    /** En TV las carátulas usan la mitad de memoria por imagen y un tope bajo: así queda memoria para el video */
    override fun newImageLoader(): ImageLoader {
        val tv = try { co.mivibra.tv.nat.NatActivity.isTv(this) } catch (_: Throwable) { false }
        return ImageLoader.Builder(this)
            .memoryCache { MemoryCache.Builder(this).maxSizePercent(if (tv) 0.10 else 0.20).build() }
            .diskCache { DiskCache.Builder().directory(File(cacheDir, "caratulas_nat")).maxSizeBytes(200L * 1048576).build() }
            .allowRgb565(tv).bitmapFactoryMaxParallelism(if (tv) 2 else 4).respectCacheHeaders(false)
            .build()
    }
}
