package co.mivibra.tv

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.security.MessageDigest

/**
 * Música que viene dentro de un comprimido (.zip, .rar, .7z), por ejemplo un álbum en MEGA.
 * Si es .zip y el servidor deja leer por partes, se lista y se saca solo la canción que se va a escuchar;
 * si no, se baja el comprimido una vez (quedan los últimos 3) y se saca de ahí.
 */
object AudioPack {
    private val AUDIO = Regex("\\.(mp3|m4a|aac|flac|ogg|opus|wav)$", RegexOption.IGNORE_CASE)
    private fun md5(s: String) = MessageDigest.getInstance("MD5").digest(s.toByteArray()).joinToString("") { "%02x".format(it) }.take(16)

    fun list(ctx: Context, o: JSONObject, tick: (Int) -> Unit): JSONObject {
        val src = o.optString("url")
        val arr = JSONArray()
        val rz = if (Books.packCached(ctx, o)) null else try { EpubMeta.remote(src, emptyMap()) as? EpubMeta.RemoteZ } catch (e: EpubMeta.Quota) { throw e } catch (_: Exception) { null }
        val names: List<Pair<String, Long>> = rz?.names?.map { it to rz.size(it) } ?: Books.packNames(ctx, o, tick)
        for ((n, size) in names) if (AUDIO.containsMatchIn(n) && !n.contains("__MACOSX") && !n.substringAfterLast('/').startsWith("._")) arr.put(JSONObject().put("name", n).put("size", size))
        return JSONObject().put("entries", arr)
    }

    /** Deja la canción en el equipo y devuelve su ruta. keep = clave para guardarla sin internet (si no, va a la caché). */
    fun get(ctx: Context, o: JSONObject, tick: (Int) -> Unit): String {
        val src = o.optString("url"); val entry = o.optString("entry")
        val ext = Regex("\\.(\\w{2,4})$").find(entry)?.groupValues?.get(1)?.lowercase()?.takeIf { AUDIO.containsMatchIn(".$it") } ?: "mp3"
        val keep = o.optString("keep")
        val f = if (keep.isNotBlank()) File(File(ctx.filesDir, "musica").apply { mkdirs() }, keep.replace(Regex("[^\\w-]"), "_").take(80) + "." + ext)
                else File(File(ctx.cacheDir, "music").apply { mkdirs() }, md5(src + "|" + entry) + "." + ext)
        if (f.isFile && f.length() > 1000) { f.setLastModified(System.currentTimeMillis()); return f.absolutePath }
        val tmp = File(f.parentFile, f.name + ".part")
        var ok = false
        if (!Books.packCached(ctx, o)) {
            val rz = try { EpubMeta.remote(src, emptyMap()) as? EpubMeta.RemoteZ } catch (e: EpubMeta.Quota) { throw e } catch (_: Exception) { null }
            if (rz != null) ok = try { rz.save(entry, tmp, tick) } catch (e: EpubMeta.Quota) { throw e } catch (_: Exception) { false }
        }
        if (!ok) File(Books.packEntry(ctx, JSONObject().put("url", src).put("entry", entry), tick).getString("path")).copyTo(tmp, true)
        if (!tmp.renameTo(f)) { tmp.copyTo(f, true); tmp.delete() }
        if (keep.isBlank()) f.parentFile?.listFiles()?.filter { it.isFile && !it.name.endsWith(".part") }?.sortedByDescending { it.lastModified() }?.drop(40)?.forEach { it.delete() }
        return f.absolutePath
    }
}
