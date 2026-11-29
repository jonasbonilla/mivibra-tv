package co.mivibra.tv

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.os.Build
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import java.util.concurrent.atomic.AtomicInteger

/**
 * Carátulas e imágenes guardadas en el equipo: cada póster se descarga una sola vez, se reduce al tamaño que de verdad
 * se ve en pantalla y se guarda en el disco. La próxima vez aparece al instante, sin internet, y ocupa mucha menos
 * memoria (en los televisores, los pósters a tamaño completo eran lo que más llenaba la memoria y cerraba la app).
 * Se guardan hasta ~300 MB (TV) o ~200 MB (celular); al pasarse, se borran las que hace más tiempo no se ven.
 */
object ImgCache {
    @Volatile private var dir: File? = null
    private var maxW = 720
    private var cap = 300L * 1048576
    private val writes = AtomicInteger(0)

    fun init(c: Context, tv: Boolean) {
        dir = File(c.cacheDir, "caratulas").also { it.mkdirs() }
        maxW = if (tv) 720 else 1000
        cap = if (tv) 300L * 1048576 else 200L * 1048576
    }

    private fun isImage(r: WebResourceRequest): Boolean {
        if (r.method != "GET" || r.isForMainFrame) return false
        val u = r.url; val s = u.scheme ?: return false
        if (s != "http" && s != "https") return false
        if (u.host == "appassets.androidplatform.net" || u.host == "127.0.0.1" || u.host == "localhost") return false
        val acc = r.requestHeaders["Accept"] ?: r.requestHeaders["accept"] ?: ""
        val path = (u.path ?: "").lowercase()
        if (acc.startsWith("image/")) return true
        return Regex("\\.(jpe?g|png|webp|gif|bmp|avif)$").containsMatchIn(path) && !acc.contains("text/html")
    }

    private fun key(u: Uri): String {
        val d = MessageDigest.getInstance("MD5").digest(u.toString().toByteArray())
        return d.joinToString("") { "%02x".format(it) }
    }

    /** Devuelve la imagen guardada (o la descarga, reduce y guarda). null = que la página la pida normal. */
    fun serve(r: WebResourceRequest): WebResourceResponse? {
        val d = dir ?: return null
        if (!isImage(r)) return null
        return try {
            val f = File(d, key(r.url))
            if (f.isFile && f.length() > 0) {
                f.setLastModified(System.currentTimeMillis())
                return resp(f.readBytes())
            }
            val c = URL(r.url.toString()).openConnection() as HttpURLConnection
            c.connectTimeout = 12000; c.readTimeout = 20000; c.instanceFollowRedirects = true
            c.setRequestProperty("User-Agent", r.requestHeaders["User-Agent"] ?: "Mozilla/5.0 (Linux; Android) MiVibraTV")
            r.requestHeaders["Referer"]?.let { c.setRequestProperty("Referer", it) }
            if (c.responseCode !in 200..299) { c.disconnect(); return null }
            val raw = c.inputStream.use { it.readBytes() }; c.disconnect()
            if (raw.isEmpty() || raw.size > 15 * 1048576) return null
            val out = shrink(raw)
            val tmp = File(d, f.name + ".tmp"); tmp.writeBytes(out); tmp.renameTo(f)
            if (writes.incrementAndGet() % 40 == 0) Thread { trim(d) }.start()
            resp(out)
        } catch (_: Throwable) { null }
    }

    /** Reduce al ancho que se ve en pantalla; los GIF (pueden ser animados) quedan como vienen */
    private fun shrink(b: ByteArray): ByteArray {
        if (b.size > 3 && b[0] == 'G'.code.toByte() && b[1] == 'I'.code.toByte() && b[2] == 'F'.code.toByte()) return b
        val o = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeByteArray(b, 0, b.size, o)
        val w = o.outWidth; if (w <= 0) return b
        if (w <= maxW && b.size < 250_000) return b
        var ss = 1; while (w / (ss * 2) >= maxW) ss *= 2
        val bm = BitmapFactory.decodeByteArray(b, 0, b.size, BitmapFactory.Options().apply { inSampleSize = ss; inPreferredConfig = Bitmap.Config.ARGB_8888 }) ?: return b
        val sc = if (bm.width > maxW) Bitmap.createScaledBitmap(bm, maxW, (bm.height.toLong() * maxW / bm.width).toInt().coerceAtLeast(1), true) else bm
        val bo = ByteArrayOutputStream()
        @Suppress("DEPRECATION")
        val fmt = if (Build.VERSION.SDK_INT >= 30) Bitmap.CompressFormat.WEBP_LOSSY else Bitmap.CompressFormat.WEBP
        sc.compress(fmt, 80, bo)
        if (sc !== bm) sc.recycle(); bm.recycle()
        val r = bo.toByteArray()
        return if (r.isNotEmpty() && r.size < b.size) r else b
    }

    private fun resp(b: ByteArray): WebResourceResponse {
        val mime = when {
            b.size > 12 && b[8] == 'W'.code.toByte() && b[9] == 'E'.code.toByte() -> "image/webp"
            b.size > 3 && b[0] == 0x89.toByte() && b[1] == 'P'.code.toByte() -> "image/png"
            b.size > 3 && b[0] == 'G'.code.toByte() && b[1] == 'I'.code.toByte() -> "image/gif"
            else -> "image/jpeg"
        }
        return WebResourceResponse(mime, null, 200, "OK", mapOf("Access-Control-Allow-Origin" to "*", "Cache-Control" to "max-age=31536000"), ByteArrayInputStream(b))
    }

    /** Si se pasa del tope, borra las que hace más tiempo no se ven */
    private fun trim(d: File) {
        try {
            val fs = d.listFiles()?.filter { it.isFile } ?: return
            var total = fs.sumOf { it.length() }
            if (total <= cap) return
            for (f in fs.sortedBy { it.lastModified() }) { total -= f.length(); f.delete(); if (total <= cap * 85 / 100) break }
        } catch (_: Throwable) {}
    }

    fun clear() { dir?.listFiles()?.forEach { it.delete() } }
    fun size(): Long = dir?.listFiles()?.sumOf { it.length() } ?: 0
}
