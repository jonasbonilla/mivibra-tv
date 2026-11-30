package co.mivibra.tv

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.util.Base64
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.File
import java.util.zip.Inflater
import java.util.zip.ZipFile

/**
 * Portada y datos que trae el propio EPUB (título, autor, sinopsis, idioma, temas, editorial y año).
 * Para no bajar el libro entero, cuando el servidor lo permite se leen solo los pedazos necesarios
 * (el índice del .epub, su ficha .opf y la imagen de portada). Si no, se baja el archivo a un temporal.
 * La portada vuelve reducida (máx. 360 px de ancho) en JPEG base64, lista para guardarla en la nube.
 */
object EpubMeta {
    interface Z { val names: List<String>; fun bytes(name: String): ByteArray? }

    private class LocalZ(f: File) : Z {
        private val z = ZipFile(f)
        override val names: List<String> = z.entries().asSequence().map { it.name }.toList()
        override fun bytes(name: String): ByteArray? = z.getEntry(name)?.let { e -> z.getInputStream(e).use { it.readBytes() } }
        fun close() { try { z.close() } catch (_: Exception) {} }
    }

    /** Lee pedazos del archivo en internet (Range). En MEGA además se descifra cada pedazo. */
    class RemoteZ(private val read: (Long, Int) -> ByteArray, size: Long) : Z {
        private class E(val method: Int, val csize: Long, val off: Long, val usize: Long)
        private val map = LinkedHashMap<String, E>()
        override val names: List<String> get() = map.keys.toList()
        init {
            val tailLen = minOf(size, 66_000L).toInt()
            val tail = read(size - tailLen, tailLen)
            var p = tail.size - 22
            while (p >= 0 && !(tail[p] == 0x50.toByte() && tail[p + 1] == 0x4b.toByte() && tail[p + 2] == 5.toByte() && tail[p + 3] == 6.toByte())) p--
            if (p < 0) throw IllegalStateException("no zip")
            val cdSize = u32(tail, p + 12); val cdOff = u32(tail, p + 16)
            if (cdOff == 0xFFFFFFFFL || cdSize > 8_000_000) throw IllegalStateException("zip64")
            val tailStart = size - tailLen
            val cd = if (cdOff >= tailStart) tail.copyOfRange((cdOff - tailStart).toInt(), (cdOff - tailStart + cdSize).toInt()) else read(cdOff, cdSize.toInt())
            var q = 0
            while (q + 46 <= cd.size && u32(cd, q) == 0x02014b50L) {
                val method = u16(cd, q + 10); val csize = u32(cd, q + 20); val usize = u32(cd, q + 24)
                val nl = u16(cd, q + 28); val el = u16(cd, q + 30); val cl = u16(cd, q + 32)
                val off = u32(cd, q + 42)
                map[String(cd, q + 46, nl, Charsets.UTF_8)] = E(method, csize, off, usize)
                q += 46 + nl + el + cl
            }
        }
        fun size(name: String): Long = map[name]?.usize ?: 0L
        /** Guarda un archivo del .zip en el equipo leyendo por pedazos de 1 MB (sin cargarlo entero en memoria). */
        fun save(name: String, dest: File, tick: (Int) -> Unit): Boolean {
            val e = map[name] ?: return false
            if (e.method != 0 && e.method != 8) return false
            val h = read(e.off, 30)
            val start = e.off + 30 + u16(h, 26) + u16(h, 28)
            val inf = if (e.method == 8) Inflater(true) else null
            val buf = ByteArray(65536)
            try {
                dest.outputStream().buffered().use { out ->
                    var done = 0L
                    while (done < e.csize) {
                        val n = minOf(1_048_576L, e.csize - done).toInt()
                        val chunk = read(start + done, n)
                        if (chunk.isEmpty()) throw IllegalStateException("Se cortó la descarga")
                        if (inf == null) out.write(chunk) else {
                            inf.setInput(chunk)
                            while (!inf.needsInput() && !inf.finished()) { val k = inf.inflate(buf); if (k == 0 && inf.needsDictionary()) break; out.write(buf, 0, k) }
                        }
                        done += chunk.size
                        if (e.csize > 0) tick((done * 100 / e.csize).toInt())
                    }
                }
            } finally { inf?.end() }
            return true
        }
        override fun bytes(name: String): ByteArray? {
            val e = map[name] ?: return null
            if (e.csize > 15_000_000) return null
            val h = read(e.off, 30)
            val start = e.off + 30 + u16(h, 26) + u16(h, 28)
            val data = read(start, e.csize.toInt())
            return when (e.method) {
                0 -> data
                8 -> { val inf = Inflater(true); inf.setInput(data); val out = ByteArrayOutputStream(); val buf = ByteArray(65536)
                       try { while (!inf.finished()) { val n = inf.inflate(buf); if (n == 0 && (inf.needsInput() || inf.needsDictionary())) break; out.write(buf, 0, n) } } finally { inf.end() }
                       out.toByteArray() }
                else -> null
            }
        }
        private fun u16(b: ByteArray, i: Int) = (b[i].toInt() and 0xff) or ((b[i + 1].toInt() and 0xff) shl 8)
        private fun u32(b: ByteArray, i: Int) = (b[i].toLong() and 0xff) or ((b[i + 1].toLong() and 0xff) shl 8) or ((b[i + 2].toLong() and 0xff) shl 16) or ((b[i + 3].toLong() and 0xff) shl 24)
    }

    private fun rangeGet(url: String, headers: Map<String, String>, off: Long, len: Int): Pair<ByteArray, String?> {
        val h = HashMap(headers); h["Range"] = "bytes=$off-${off + len - 1}"; h["Accept-Encoding"] = "identity"
        val c = Net.open(url, h)
        try {
            if (c.responseCode == 509) throw Quota()
            if (c.responseCode != 206) throw IllegalStateException("sin range")
            val b = c.inputStream.use { s -> val out = ByteArray(len); var n = 0; while (n < len) { val r = s.read(out, n, len - n); if (r < 0) break; n += r }; if (n < len) out.copyOf(n) else out }
            return b to c.getHeaderField("Content-Range")
        } finally { c.disconnect() }
    }

    /** Lector por pedazos de cualquier archivo (http con Range o MEGA). null si el servidor no lo permite. */
    fun rangeSource(src: String, headers: Map<String, String>): GameArtSrc? {
        return try {
            if (src.startsWith("mega:") || Mega.parse(src) != null) {
                val i = Mega.info(src); if (i.size <= 0) return null
                GameArtSrc({ off, len ->
                    val a = off - off % 16
                    val (raw, _) = rangeGet(i.url, emptyMap(), a, len + (off - a).toInt())
                    val plain = Mega.cipherAt(i.key, a / 16).update(raw) ?: ByteArray(0)
                    plain.copyOfRange(minOf(plain.size, (off - a).toInt()), minOf(plain.size, (off - a).toInt() + len))
                }, i.size)
            } else {
                val u = Fetch.direct(src)
                val (_, cr) = rangeGet(u, headers, 0, 2)
                val size = cr?.substringAfter('/')?.trim()?.toLongOrNull() ?: return null
                GameArtSrc({ off, len -> rangeGet(u, headers, off, len).first }, size)
            }
        } catch (e: Quota) { throw e } catch (_: Exception) { null }
    }
    class GameArtSrc(val read: (Long, Int) -> ByteArray, val size: Long)

    /** Intenta leer por pedazos; null si el servidor no lo permite. */
    fun remote(src: String, headers: Map<String, String>): Z? {
        return try {
            if (src.startsWith("mega:") || Mega.parse(src) != null) {
                val i = Mega.info(src)
                if (i.size <= 0) return null
                RemoteZ({ off, len ->
                    val a = off - off % 16
                    val (raw, _) = rangeGet(i.url, emptyMap(), a, len + (off - a).toInt())
                    val plain = Mega.cipherAt(i.key, a / 16).update(raw) ?: ByteArray(0)
                    plain.copyOfRange((off - a).toInt(), minOf(plain.size, (off - a).toInt() + len))
                }, i.size)
            } else {
                val u = Fetch.direct(Fetch.iaFile(src, "libro.epub"))
                val (first, cr) = rangeGet(u, headers, 0, 4)
                if (first.size < 2 || first[0] != 'P'.code.toByte() || first[1] != 'K'.code.toByte()) throw NotEpub()
                val size = cr?.substringAfter('/')?.trim()?.toLongOrNull() ?: return null
                RemoteZ({ off, len -> rangeGet(u, headers, off, len).first }, size)
            }
        } catch (e: NotEpub) { throw e } catch (e: Quota) { throw e } catch (_: Exception) { null }
    }
    private class NotEpub : Exception("No es un EPUB")
    class Quota : Exception(Mega.QUOTA)

    fun read(ctx: Context, o: JSONObject, tick: (Int) -> Unit): JSONObject {
        val src = o.optString("url").ifBlank { o.optString("path") }
        if (src.isBlank()) throw IllegalArgumentException("Falta el archivo")
        val h = HashMap<String, String>()
        o.optString("ua").takeIf { it.isNotBlank() }?.let { h["User-Agent"] = it }
        o.optString("ref").takeIf { it.isNotBlank() }?.let { h["Referer"] = it }
        o.optString("auth").takeIf { it.isNotBlank() }?.let { h["Authorization"] = it }
        var tmp: File? = null; var local: LocalZ? = null
        try {
            val z: Z = when {
                // Libro dentro de un comprimido (colección): se saca solo ese libro
                // Si el comprimido no está bajado y es .zip, solo se trae ese libro por partes
                o.optString("entry").isNotBlank() -> {
                    val inner = if (Books.packCached(ctx, o) || src.startsWith("/")) null else try { remote(src, h)?.bytes(o.optString("entry")) } catch (e: Quota) { throw e } catch (_: Exception) { null }
                    if (inner != null) {
                        val f = File(ctx.cacheDir, "epubmeta-" + System.nanoTime() + ".epub"); tmp = f; f.writeBytes(inner)
                        LocalZ(f).also { local = it }
                    } else LocalZ(File(Books.packEntry(ctx, o, tick).getString("path"))).also { local = it }
                }
                !src.startsWith("http") && !src.startsWith("mega:") -> LocalZ(File(src)).also { local = it }
                // Si no se sabe si es EPUB y el servidor no deja leer por partes, no se baja (podría ser un PDF enorme)
                else -> remote(src, h) ?: if (!o.optBoolean("sure")) throw IllegalStateException("No se pudo leer por partes") else run {
                    val f = File(ctx.cacheDir, "epubmeta-" + System.nanoTime() + ".epub"); tmp = f
                    Fetch.get(src, f, h, decompress = false, tick = tick)
                    LocalZ(f).also { local = it }
                }
            }
            return parse(z)
        } finally { local?.close(); tmp?.delete() }
    }

    private fun parse(z: Z): JSONObject {
        val out = JSONObject()
        val container = z.bytes("META-INF/container.xml")?.toString(Charsets.UTF_8) ?: ""
        val opfPath = Regex("full-path\\s*=\\s*\"([^\"]+)\"").find(container)?.groupValues?.get(1)
            ?: z.names.firstOrNull { it.endsWith(".opf", true) } ?: throw IllegalStateException("No es un EPUB")
        val opf = z.bytes(opfPath)?.toString(Charsets.UTF_8) ?: throw IllegalStateException("EPUB sin ficha")
        val base = opfPath.substringBeforeLast('/', "")
        fun dc(tag: String) = Regex("<dc:$tag\\b[^>]*>([\\s\\S]*?)</dc:$tag>", RegexOption.IGNORE_CASE).findAll(opf).map { clean(it.groupValues[1]) }.filter { it.isNotBlank() }.toList()
        dc("title").firstOrNull()?.let { out.put("t", it) }
        dc("creator").takeIf { it.isNotEmpty() }?.let { out.put("a", it.take(3).joinToString("; ")) }
        dc("description").firstOrNull()?.let { out.put("d", it.take(1200)) }
        dc("language").firstOrNull()?.let { out.put("lang", it) }
        dc("publisher").firstOrNull()?.let { out.put("pub", it) }
        dc("date").firstOrNull()?.let { Regex("\\d{4}").find(it)?.let { y -> out.put("y", y.value) } }
        dc("subject").takeIf { it.isNotEmpty() }?.let { out.put("g", JSONArray(it.take(5))) }

        // Portada: EPUB 3 (properties="cover-image"), EPUB 2 (<meta name="cover">), la página de portada o un archivo "cover"
        val items = Regex("<(?:opf:)?item\\b[^>]*>", RegexOption.IGNORE_CASE).findAll(opf).map { it.value }.toList()
        fun attr(tag: String, a: String) = Regex("\\b$a\\s*=\\s*[\"']([^\"']*)[\"']", RegexOption.IGNORE_CASE).find(tag)?.groupValues?.get(1)
        fun resolve(dir: String, href: String): String {
            val parts = ArrayList<String>(); if (dir.isNotBlank()) parts.addAll(dir.split('/'))
            for (s in java.net.URLDecoder.decode(href.substringBefore('#').replace("+", "%2B"), "UTF-8").split('/')) when (s) { "", "." -> {}; ".." -> if (parts.isNotEmpty()) parts.removeAt(parts.size - 1); else -> parts.add(s) }
            return parts.joinToString("/")
        }
        val isImg = Regex("\\.(jpe?g|png|gif|webp)$", RegexOption.IGNORE_CASE)
        var cover: String? = items.firstOrNull { (attr(it, "properties") ?: "").contains("cover-image") }?.let { attr(it, "href") }
        if (cover == null) {
            val id = Regex("<meta\\b[^>]*name\\s*=\\s*[\"']cover[\"'][^>]*>", RegexOption.IGNORE_CASE).find(opf)?.value?.let { attr(it, "content") }
            if (id != null) cover = items.firstOrNull { attr(it, "id") == id }?.let { attr(it, "href") }?.takeIf { isImg.containsMatchIn(it) }
        }
        var coverPath = cover?.let { resolve(base, it) }
        if (coverPath == null) {
            // Página de portada (guía) y la imagen que muestra
            val page = Regex("<reference\\b[^>]*type\\s*=\\s*[\"']cover[\"'][^>]*>", RegexOption.IGNORE_CASE).find(opf)?.value?.let { attr(it, "href") }
                ?: items.firstOrNull { (attr(it, "id") ?: "").contains("cover", true) && (attr(it, "media-type") ?: "").contains("html") }?.let { attr(it, "href") }
            if (page != null) {
                val pp = resolve(base, page)
                val html = z.bytes(pp)?.toString(Charsets.UTF_8) ?: ""
                Regex("(?:<img\\b[^>]*\\bsrc|<image\\b[^>]*\\b(?:xlink:)?href)\\s*=\\s*[\"']([^\"']+)[\"']", RegexOption.IGNORE_CASE).find(html)?.groupValues?.get(1)?.let { coverPath = resolve(pp.substringBeforeLast('/', ""), it) }
            }
        }
        if (coverPath == null) coverPath = items.mapNotNull { attr(it, "href") }.firstOrNull { isImg.containsMatchIn(it) && it.contains("cover", true) }?.let { resolve(base, it) }
        if (coverPath == null) coverPath = z.names.firstOrNull { isImg.containsMatchIn(it) && it.substringAfterLast('/').contains("cover", true) }
        coverPath?.let { p -> (z.bytes(p) ?: z.names.firstOrNull { it.equals(p, true) }?.let { z.bytes(it) })?.let { shrink(it) }?.let { out.put("c", it) } }
        return out
    }

    /** Imagen reducida a 360 px de ancho, JPEG, en base64. */
    private fun shrink(b: ByteArray): String? {
        val o = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeByteArray(b, 0, b.size, o)
        if (o.outWidth < 80 || o.outHeight < 80) return null
        var s = 1; while (o.outWidth / (s * 2) >= 360) s *= 2
        val bm = BitmapFactory.decodeByteArray(b, 0, b.size, BitmapFactory.Options().apply { inSampleSize = s }) ?: return null
        val w = minOf(360, bm.width); val h = (bm.height.toLong() * w / bm.width).toInt().coerceAtLeast(1)
        val sc = if (w != bm.width) Bitmap.createScaledBitmap(bm, w, h, true) else bm
        val out = ByteArrayOutputStream(); sc.compress(Bitmap.CompressFormat.JPEG, 78, out)
        if (sc !== bm) sc.recycle(); bm.recycle()
        return Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)
    }

    private fun clean(s: String): String {
        var t = s.replace(Regex("<!\\[CDATA\\[|]]>"), "").replace(Regex("<br\\s*/?>|</p>", RegexOption.IGNORE_CASE), "\n").replace(Regex("<[^>]+>"), "")
        t = t.replace("&lt;", "<").replace("&gt;", ">").replace("&quot;", "\"").replace("&#39;", "'").replace("&apos;", "'").replace("&nbsp;", " ")
        t = Regex("&#(x?)([0-9a-fA-F]+);").replace(t) { m -> try { String(Character.toChars(m.groupValues[2].toInt(if (m.groupValues[1].isNotEmpty()) 16 else 10))) } catch (_: Exception) { "" } }
        t = t.replace("&amp;", "&")
        // Si la sinopsis venía con etiquetas escapadas (&lt;p&gt;), se limpian también
        t = t.replace(Regex("<[^>]+>"), " ")
        return t.replace(Regex("[ \\t\\u00a0]+"), " ").replace(Regex("\\s*\\n\\s*"), "\n").trim()
    }
}
