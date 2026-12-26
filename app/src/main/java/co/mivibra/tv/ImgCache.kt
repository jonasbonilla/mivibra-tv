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
 * Se guardan hasta ~300 MB (TV) o ~350 MB (celular); al pasarse, se borran las que hace más tiempo no se ven.
 */
object ImgCache {
    @Volatile private var dir: File? = null
    private var maxW = 720
    private var cap = 300L * 1048576
    private val writes = AtomicInteger(0)

    fun init(c: Context, tv: Boolean) {
        // Fuera de la "caché": Android y los limpiadores del celular la borraban y había que bajar todas las portadas otra vez
        val old = File(c.cacheDir, "caratulas"); val now = File(c.noBackupFilesDir, "caratulas")
        if (old.isDirectory && !now.exists()) try { old.renameTo(now) } catch (_: Throwable) {}
        dir = now.also { it.mkdirs() }
        cm = c.applicationContext.getSystemService(Context.CONNECTIVITY_SERVICE) as? android.net.ConnectivityManager
        maxW = if (tv) 720 else 1000
        cap = if (tv) 300L * 1048576 else 350L * 1048576
    }

    // Direcciones que fallaron hace poco: no se vuelven a esperar (cada una frenaba a las demás hasta 20 segundos)
    private val dead = java.util.concurrent.ConcurrentHashMap<String, Long>()
    // Direcciones que solo la página puede pedir (el servidor nos rechaza): se dejan pasar sin intentarlo
    private val direct = java.util.concurrent.ConcurrentHashMap<String, Long>()
    private val locks = Array(64) { Any() }
    private fun recent(m: java.util.concurrent.ConcurrentHashMap<String, Long>, k: String, ms: Long): Boolean {
        val t = m[k] ?: return false
        if (System.currentTimeMillis() - t < ms) return true
        m.remove(k); return false
    }
    private fun mark(m: java.util.concurrent.ConcurrentHashMap<String, Long>, k: String) { if (m.size > 4000) m.clear(); m[k] = System.currentTimeMillis() }
    private fun gone() = WebResourceResponse("image/png", null, 404, "Not Found", mapOf("Access-Control-Allow-Origin" to "*"), ByteArrayInputStream(ByteArray(0)))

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
        val k = key(r.url); val f = File(d, k)
        hit(f)?.let { return it }
        if (recent(dead, k, 10 * 60_000L)) return gone()
        if (recent(direct, k, 60 * 60_000L)) return null
        // La misma portada pedida dos veces a la vez se baja una sola vez
        return synchronized(locks[(k.hashCode() and 0x7fffffff) % locks.size]) { hit(f) ?: fetch(r, d, f, k) }
    }

    private fun hit(f: File): WebResourceResponse? = try {
        if (f.isFile && f.length() > 0) { val t = System.currentTimeMillis(); if (t - f.lastModified() > 6 * 3600_000L) f.setLastModified(t); resp(f.readBytes()) } else null
    } catch (_: Throwable) { null }

    private fun fetch(r: WebResourceRequest, d: File, f: File, k: String): WebResourceResponse? {
        if (recent(dead, k, 60_000L)) return gone()
        var c: HttpURLConnection? = null
        return try {
            c = URL(r.url.toString()).openConnection() as HttpURLConnection
            c.connectTimeout = 6000; c.readTimeout = 10000; c.instanceFollowRedirects = true
            c.setRequestProperty("User-Agent", r.requestHeaders["User-Agent"] ?: "Mozilla/5.0 (Linux; Android) MiVibraTV")
            r.requestHeaders["Referer"]?.let { c.setRequestProperty("Referer", it) }
            val code = c.responseCode
            if (code == 404 || code == 410) { mark(dead, k); return gone() }
            if (code !in 200..299) { mark(direct, k); return null }
            val raw = c.inputStream.use { it.readBytes() }
            if (raw.isEmpty() || raw.size > 15 * 1048576) { mark(direct, k); return null }
            val out = shrink(raw)
            // Solo se guarda si de verdad es una imagen (algunos servidores responden una página de error con código 200)
            val o = BitmapFactory.Options().apply { inJustDecodeBounds = true }; BitmapFactory.decodeByteArray(out, 0, out.size, o)
            if (o.outWidth <= 0) { mark(direct, k); return null }
            val tmp = File(d, f.name + ".tmp"); tmp.writeBytes(out); tmp.renameTo(f)
            if (writes.incrementAndGet() % 40 == 0) Thread { trim(d) }.start()
            resp(out)
        } catch (_: java.net.UnknownHostException) { if (online()) mark(dead, k); gone() }
        catch (_: java.net.SocketTimeoutException) { mark(dead, k); gone() }
        catch (_: java.net.ConnectException) { if (online()) mark(dead, k); gone() }
        catch (_: Throwable) { null }
        finally { try { c?.disconnect() } catch (_: Throwable) {} }
    }

    private var cm: android.net.ConnectivityManager? = null
    @Suppress("DEPRECATION") private fun online(): Boolean = try { cm?.activeNetworkInfo?.isConnected == true } catch (_: Throwable) { true }

    /** Reduce al ancho que se ve en pantalla; los GIF (pueden ser animados) quedan como vienen */
    private fun shrink(b: ByteArray): ByteArray {
        if (b.size > 3 && b[0] == 'G'.code.toByte() && b[1] == 'I'.code.toByte() && b[2] == 'F'.code.toByte()) return b
        val o = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeByteArray(b, 0, b.size, o)
        val w = o.outWidth; if (w <= 0) return b
        // Las portadas verticales nunca se ven a todo el ancho: con 600 px sobran y se pintan mucho más rápido
        val maxW = if (o.outHeight > w * 5 / 4) minOf(this.maxW, 600) else this.maxW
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
