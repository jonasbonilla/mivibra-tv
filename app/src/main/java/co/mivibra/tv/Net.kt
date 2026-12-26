package co.mivibra.tv

import java.io.BufferedInputStream
import java.io.ByteArrayInputStream
import java.io.File
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.URL
import java.util.zip.GZIPInputStream

/** Descargas HTTP sin las restricciones de CORS del navegador. */
object Net {
    const val UA = "Mozilla/5.0 (Linux; Android 12) MiVibraTV/1.0"

    fun open(url: String, headers: Map<String, String> = emptyMap(), timeoutMs: Int = 20000): HttpURLConnection {
        var current = url
        var redirects = 0
        while (true) {
            val c = URL(current).openConnection() as HttpURLConnection
            c.connectTimeout = timeoutMs
            c.readTimeout = timeoutMs * 2
            c.instanceFollowRedirects = false
            c.setRequestProperty("User-Agent", UA)
            c.setRequestProperty("Accept-Encoding", "gzip")
            for ((k, v) in headers) {
                if (v.isNotBlank()) c.setRequestProperty(k, v)
            }
            val code = c.responseCode
            if (code in 300..399 && redirects < 8) {
                val location = c.getHeaderField("Location")
                c.disconnect()
                if (location.isNullOrBlank()) throw IllegalStateException("Redirección sin destino")
                current = URL(URL(current), location).toString()
                redirects++
                continue
            }
            return c
        }
    }

    /** Devuelve el contenido ya descomprimido si viene en gzip (por cabecera o por extensión .gz). */
    fun body(c: HttpURLConnection): InputStream {
        val raw: InputStream = if (c.responseCode >= 400) {
            c.errorStream ?: ByteArrayInputStream(ByteArray(0))
        } else {
            c.inputStream
        }
        return ungzip(raw)
    }

    fun ungzip(raw: InputStream): InputStream {
        val bis = BufferedInputStream(raw, 64 * 1024)
        bis.mark(4)
        val b1 = bis.read()
        val b2 = bis.read()
        bis.reset()
        return if (b1 == 0x1f && b2 == 0x8b) GZIPInputStream(bis, 64 * 1024) else bis
    }

    fun text(url: String, headers: Map<String, String> = emptyMap(), timeoutMs: Int = 20000): Pair<Int, String> {
        val c = open(url, headers, timeoutMs)
        try {
            val code = c.responseCode
            val txt = body(c).use { it.readBytes().toString(Charsets.UTF_8) }
            return code to txt
        } finally {
            c.disconnect()
        }
    }

    private val locks = java.util.concurrent.ConcurrentHashMap<String, Any>()

    /** Descarga a un archivo con progreso (0..100, o -1 si no se conoce el tamaño).
     *  Si la conexión se corta, sigue desde donde iba (hasta 6 veces seguidas sin avanzar); antes un corte de un
     *  segundo botaba todo lo bajado. Dos descargas al mismo archivo van una tras otra (se dañaban entre ellas). */
    fun download(
        url: String,
        dest: File,
        headers: Map<String, String> = emptyMap(),
        decompress: Boolean = false,
        tries: Int = 2,
        progress: (Int) -> Unit = {},
    ): Int = synchronized(locks.getOrPut(dest.path) { Any() }) { downloadLocked(url, dest, headers, decompress, tries, progress) }

    private fun downloadLocked(url: String, dest: File, headers: Map<String, String>, decompress: Boolean, tries: Int, progress: (Int) -> Unit): Int {
        dest.parentFile?.mkdirs()
        val tmp = File(dest.parentFile, dest.name + ".part")
        tmp.delete()
        var total = -1L; var done = 0L; var fails = 0; var mark = 0L; var canResume = false; var lastPct = -2
        while (true) {
            var c: HttpURLConnection? = null
            try {
                val h = HashMap(headers)
                if (!decompress) h["Accept-Encoding"] = "identity"
                val resume = canResume && done > 0
                if (resume) h["Range"] = "bytes=$done-"
                c = open(url, h, 30000)
                val code = c.responseCode
                if (code >= 400) {
                    if ((code == 429 || code in 500..504) && fails < tries || resume && fails < 6) { if (resume && fails >= 2) canResume = false; throw java.io.IOException("El servidor respondió $code") }
                    tmp.delete(); return code
                }
                val go = resume && code == 206 && c.getHeaderField("Content-Range").orEmpty().let { r ->
                    r.contains("$done-") && (total <= 0 || r.substringAfterLast('/').toLongOrNull().let { it == null || it == total }) }
                if (!go) {
                    done = 0; mark = 0
                    val enc = c.contentEncoding.orEmpty()
                    total = if (code == 206) -1 else c.contentLengthLong
                    canResume = enc.isBlank() || enc.equals("identity", true)
                }
                val raw = if (decompress && !go) { val b = body(c); if (b is GZIPInputStream) canResume = false; b }
                    else if (!decompress && c.contentEncoding.orEmpty().contains("gzip", true)) ungzip(c.inputStream) else c.inputStream
                raw.use { ins ->
                    java.io.FileOutputStream(tmp, go).use { out ->
                        val buf = ByteArray(128 * 1024)
                        while (true) {
                            val n = ins.read(buf)
                            if (n < 0) break
                            out.write(buf, 0, n)
                            done += n
                            if (done - mark > 512 * 1024) { mark = done; fails = 0 }
                            val pct = if (total > 0) ((done * 100) / total).toInt().coerceAtMost(100) else -1
                            if (pct != lastPct) { lastPct = pct; progress(pct) }
                        }
                    }
                }
                // Llegó menos de lo anunciado: el servidor cortó sin avisar
                if (canResume && total > 0 && done < total) throw java.io.IOException("Se cortó la descarga")
                if (dest.exists()) dest.delete()
                if (!tmp.renameTo(dest)) { tmp.copyTo(dest, true); tmp.delete() }
                return code
            } catch (e: java.io.IOException) {
                if (e.message.orEmpty().contains("ENOSPC") || e.message.orEmpty().contains("No space")) { tmp.delete(); throw IllegalStateException("El equipo no tiene espacio libre para esta descarga") }
                fails++
                // Si nunca respondió se insiste una sola vez (un servidor caído no puede dejar esperando varios minutos)
                val max = if (done > 0) 6 else if (e is java.net.SocketTimeoutException) 0 else tries
                if (fails > max) { tmp.delete(); throw e }
                Thread.sleep(minOf(8000L, 1000L * fails * fails))
            } finally { try { c?.disconnect() } catch (_: Exception) {} }
        }
    }
}
