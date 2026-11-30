package co.mivibra.tv

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.util.Base64
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.RandomAccessFile

/**
 * Imagen que trae el propio juego, leyendo solo los pedazos necesarios del archivo:
 *  · PSP (.iso y EBOOT .pbp): ICON0.PNG, la imagen del juego en el menú de la consola (si no, PIC1.PNG)
 *  · Nintendo DS (.nds): el ícono del juego (32×32, se agranda sin desenfocar)
 * Las demás consolas no guardan imágenes dentro del juego (se usa la carátula de la base pública).
 */
object GameArt {
    private class Src(val read: (Long, Int) -> ByteArray, val size: Long)
    private fun wrap(g: EpubMeta.GameArtSrc?) = g?.let { Src(it.read, it.size) }

    private fun open(o: JSONObject): Src? {
        val src = o.optString("url").ifBlank { o.optString("path") }
        if (src.startsWith("/")) { val f = File(src); if (!f.isFile) return null
            return Src({ off, len -> RandomAccessFile(f, "r").use { r -> r.seek(off); val b = ByteArray(len); val n = r.read(b); if (n < len) b.copyOf(maxOf(0, n)) else b } }, f.length()) }
        return wrap(EpubMeta.rangeSource(src, emptyMap()))
    }

    fun read(o: JSONObject): JSONObject {
        val name = o.optString("file").ifBlank { o.optString("url") }.lowercase().substringBefore('?')
        val out = JSONObject()
        val s = open(o) ?: return out
        val img: ByteArray? = when {
            name.endsWith(".pbp") -> pbp(s)
            name.endsWith(".iso") -> iso(s)
            name.endsWith(".nds") || name.endsWith(".dsi") -> nds(s)
            else -> null
        }
        img?.let { b -> enc(b)?.let { out.put("c", it) } }
        return out
    }

    private fun u32(b: ByteArray, i: Int) = (b[i].toLong() and 0xff) or ((b[i + 1].toLong() and 0xff) shl 8) or ((b[i + 2].toLong() and 0xff) shl 16) or ((b[i + 3].toLong() and 0xff) shl 24)
    private fun u16(b: ByteArray, i: Int) = (b[i].toInt() and 0xff) or ((b[i + 1].toInt() and 0xff) shl 8)

    private fun pbp(s: Src): ByteArray? {
        val h = s.read(0, 40)
        if (h.size < 40 || h[1] != 'P'.code.toByte() || h[2] != 'B'.code.toByte()) return null
        val offs = (0 until 8).map { u32(h, 8 + it * 4) }
        fun part(i: Int): ByteArray? { val a = offs[i]; val b = offs[i + 1]; val n = b - a; return if (n in 100..4_000_000) s.read(a, n.toInt()) else null }
        return part(1) ?: part(4)   // ICON0.PNG, si no PIC1.PNG
    }

    /** ISO 9660 (PSP): busca PSP_GAME/ICON0.PNG (o PIC1.PNG) */
    private fun iso(s: Src): ByteArray? {
        val pvd = s.read(16 * 2048L, 2048)
        if (pvd.size < 190 || String(pvd, 1, 5) != "CD001") return null
        fun dir(lba: Long, size: Long): Map<String, Pair<Long, Long>> {
            val m = HashMap<String, Pair<Long, Long>>()
            val d = s.read(lba * 2048, minOf(size, 65536L).toInt()); var p = 0
            while (p < d.size) {
                val len = d[p].toInt() and 0xff
                if (len == 0) { p = ((p / 2048) + 1) * 2048; continue }
                if (p + 33 > d.size) break
                val nl = d[p + 32].toInt() and 0xff
                val nm = String(d, p + 33, minOf(nl, d.size - p - 33), Charsets.ISO_8859_1).substringBefore(';').uppercase()
                m[nm] = u32(d, p + 2) to u32(d, p + 10)
                p += len
            }
            return m
        }
        val root = dir(u32(pvd, 156 + 2), u32(pvd, 156 + 10))
        val game = root["PSP_GAME"] ?: return null
        val g = dir(game.first, game.second)
        val f = g["ICON0.PNG"]?.takeIf { it.second in 100..4_000_000 } ?: g["PIC1.PNG"]?.takeIf { it.second in 100..4_000_000 } ?: return null
        return s.read(f.first * 2048, f.second.toInt())
    }

    /** Ícono de Nintendo DS: 32×32, 16 colores en mosaicos de 8×8 */
    private fun nds(s: Src): ByteArray? {
        val h = s.read(0x68, 4); if (h.size < 4) return null
        val off = u32(h, 0); if (off <= 0 || off >= s.size) return null
        val b = s.read(off, 0x240); if (b.size < 0x240) return null
        val pal = IntArray(16) { i -> val c = u16(b, 0x220 + i * 2); val r = (c and 31) * 255 / 31; val g = ((c shr 5) and 31) * 255 / 31; val bl = ((c shr 10) and 31) * 255 / 31
            if (i == 0) 0xFF202024.toInt() else (0xFF shl 24) or (r shl 16) or (g shl 8) or bl }
        val px = IntArray(32 * 32)
        for (ty in 0 until 4) for (tx in 0 until 4) for (y in 0 until 8) for (x in 0 until 8) {
            val idx = 0x20 + ((ty * 4 + tx) * 32) + y * 4 + x / 2
            val v = b[idx].toInt() and 0xff; val ci = if (x % 2 == 0) v and 15 else v shr 4
            px[(ty * 8 + y) * 32 + tx * 8 + x] = pal[ci]
        }
        val bm = Bitmap.createBitmap(px, 32, 32, Bitmap.Config.ARGB_8888)
        val big = Bitmap.createScaledBitmap(bm, 256, 256, false)
        val o = ByteArrayOutputStream(); big.compress(Bitmap.CompressFormat.PNG, 100, o); bm.recycle(); big.recycle()
        return o.toByteArray()
    }

    private fun enc(b: ByteArray): String? {
        val bm = BitmapFactory.decodeByteArray(b, 0, b.size) ?: return null
        if (bm.width < 24 || bm.height < 24) { bm.recycle(); return null }
        val w = minOf(480, bm.width); val h = (bm.height.toLong() * w / bm.width).toInt().coerceAtLeast(1)
        val sc = if (w != bm.width) Bitmap.createScaledBitmap(bm, w, h, true) else bm
        // fondo oscuro para las imágenes con transparencia
        val flat = Bitmap.createBitmap(sc.width, sc.height, Bitmap.Config.ARGB_8888)
        android.graphics.Canvas(flat).apply { drawColor(0xFF202024.toInt()); drawBitmap(sc, 0f, 0f, null) }
        val out = ByteArrayOutputStream(); flat.compress(Bitmap.CompressFormat.JPEG, 88, out)
        flat.recycle(); if (sc !== bm) sc.recycle(); bm.recycle()
        return Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)
    }
}
