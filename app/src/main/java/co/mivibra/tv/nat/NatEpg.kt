package co.mivibra.tv.nat

import android.content.Context
import android.util.Xml
import co.mivibra.tv.Net
import org.json.JSONArray
import org.xmlpull.v1.XmlPullParser
import java.io.BufferedInputStream
import java.text.SimpleDateFormat
import java.util.Locale
import java.util.zip.GZIPInputStream

/** Guía de canales (XMLTV): se lee en partes y solo se guarda lo de tus canales para las próximas 24 horas. */
object NatEpg {
    private const val MAX_AGE = 8 * 3600_000L

    fun stale(ctx: Context): Boolean = System.currentTimeMillis() - (NatDb.get(ctx).meta("epgts")?.toLongOrNull() ?: 0L) > MAX_AGE

    fun load(ctx: Context, progress: (String) -> Unit) {
        val db = NatDb.get(ctx)
        val ls = NatLoader.lists(ctx)
        val urls = LinkedHashSet<String>()
        for (i in 0 until ls.length()) {
            val l = ls.optJSONObject(i) ?: continue
            val k = l.optString("id").ifBlank { l.optString("url").ifBlank { l.optString("host") + l.optString("user") } }
            db.meta("epgurl:$k")?.takeIf { it.startsWith("http") }?.let { urls.add(it) }
        }
        if (urls.isEmpty()) return
        val want = db.channelIds(); if (want.isEmpty()) return
        val now = System.currentTimeMillis(); val from = now - 3 * 3600_000L; val to = now + 24 * 3600_000L
        // La guía anterior se queda hasta que llegue la nueva (antes, si el servidor fallaba, quedabas 8 horas sin guía)
        val mark = db.epgMark()
        val fmt = SimpleDateFormat("yyyyMMddHHmmss Z", Locale.US)
        fun time(s: String?): Long { if (s.isNullOrBlank()) return 0; return try { fmt.parse(if (s.length > 14 && s[14] != ' ') s.substring(0, 14) + " " + s.substring(14) else if (s.length == 14) "$s +0000" else s)?.time ?: 0 } catch (_: Exception) { 0 } }
        val w = db.writer(); var n = 0
        try {
            for (u in urls) {
                progress("Guía de canales…")
                val c = try { Net.open(u, timeoutMs = 60000) } catch (_: Exception) { continue }
                try {
                    if (c.responseCode >= 400) continue
                    var input: java.io.InputStream = BufferedInputStream(c.inputStream, 64 * 1024)
                    input.mark(4); val b1 = input.read(); val b2 = input.read(); input.reset()
                    if (b1 == 0x1f && b2 == 0x8b) input = GZIPInputStream(input, 64 * 1024)
                    val xp = Xml.newPullParser(); xp.setInput(input, null)
                    var ch = ""; var st = 0L; var sp = 0L; var title = ""; var desc = ""; var tag = ""; var inProg = false
                    while (true) {
                        val ev = try { xp.next() } catch (_: Exception) { break }
                        if (ev == XmlPullParser.END_DOCUMENT) break
                        when (ev) {
                            XmlPullParser.START_TAG -> {
                                tag = xp.name
                                if (tag == "programme") {
                                    ch = (xp.getAttributeValue(null, "channel") ?: "").lowercase()
                                    st = time(xp.getAttributeValue(null, "start")); sp = time(xp.getAttributeValue(null, "stop"))
                                    inProg = ch in want && sp > from && st < to; title = ""; desc = ""
                                }
                            }
                            XmlPullParser.TEXT -> if (inProg) { if (tag == "title" && title.isEmpty()) title = xp.text.trim() else if (tag == "desc" && desc.isEmpty()) desc = xp.text.trim().take(400) }
                            XmlPullParser.END_TAG -> {
                                if (xp.name == "programme" && inProg) { w.prog(ch, st, sp, title, desc); n++; inProg = false }
                                tag = ""
                            }
                        }
                    }
                } finally { c.disconnect() }
            }
            w.done()
        } catch (e: Exception) { w.fail() }
        if (n > 0) db.clearEpg(mark)
        // Si no llegó nada se intenta otra vez en 1 hora
        db.setMeta("epgts", (System.currentTimeMillis() - (if (n > 0) 0L else MAX_AGE - 3600_000L)).toString())
    }
}
