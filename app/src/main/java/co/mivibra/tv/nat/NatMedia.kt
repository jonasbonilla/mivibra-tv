package co.mivibra.tv.nat

import android.content.Context
import android.net.Uri
import co.mivibra.tv.Net
import org.json.JSONArray
import org.json.JSONObject

/** Música, Podcast y Juegos de la versión de TV */
object NatMedia {
    data class Card(val id: String, val title: String, val sub: String, val art: String, val url: String = "")

    private fun text(url: String): String { val c = Net.open(url, emptyMap(), 15000); try { if (c.responseCode >= 400) throw Exception("respondió " + c.responseCode); return Net.body(c).bufferedReader().readText() } finally { c.disconnect() } }

    // ---- Música libre: Audius (artistas que suben su música para escucharla gratis) ----
    @Volatile private var host = ""
    private fun audius(): String {
        if (host.isNotBlank()) return host
        host = try { JSONObject(text("https://api.audius.co")).optJSONArray("data")?.optString(0)?.ifBlank { null } ?: "https://api.audius.co" } catch (_: Exception) { "https://api.audius.co" }
        return host
    }
    fun music(q: String): List<Card> = try { music0(q) } catch (e: Exception) { host = ""; music0(q) }   // ese servidor falló: se prueba otro
    private fun music0(q: String): List<Card> {
        val h = audius()
        val u = if (q.isBlank()) "$h/v1/tracks/trending?app_name=MiVibraTV&limit=60" else "$h/v1/tracks/search?app_name=MiVibraTV&query=" + Uri.encode(q)
        val a = JSONObject(text(u)).optJSONArray("data") ?: JSONArray()
        return (0 until a.length()).mapNotNull { a.optJSONObject(it) }.map { t ->
            Card(t.optString("id"), t.optString("title"), t.optJSONObject("user")?.optString("name").orEmpty(),
                t.optJSONObject("artwork")?.let { it.optString("480x480").ifBlank { it.optString("150x150") } }.orEmpty(), "$h/v1/tracks/" + t.optString("id") + "/stream?app_name=MiVibraTV")
        }
    }

    // ---- Podcast: directorio de Apple Podcasts (cada programa lo publica su autor en su propio feed) ----
    fun podcasts(q: String): List<Card> {
        if (q.isBlank()) {
            val a = JSONObject(text("https://rss.applemarketingtools.com/api/v2/co/podcasts/top/50/podcasts.json")).optJSONObject("feed")?.optJSONArray("results") ?: JSONArray()
            return (0 until a.length()).mapNotNull { a.optJSONObject(it) }.map { Card("id:" + it.optString("id"), it.optString("name"), it.optString("artistName"), it.optString("artworkUrl100").replace("100x100", "400x400")) }
        }
        val a = JSONObject(text("https://itunes.apple.com/search?media=podcast&limit=40&country=co&term=" + Uri.encode(q))).optJSONArray("results") ?: JSONArray()
        return (0 until a.length()).mapNotNull { a.optJSONObject(it) }.filter { it.optString("feedUrl").isNotBlank() }
            .map { Card(it.optString("feedUrl"), it.optString("collectionName"), it.optString("artistName"), it.optString("artworkUrl600").ifBlank { it.optString("artworkUrl100") }) }
    }
    /** Capítulos del programa (los más nuevos primero) */
    fun episodes(feedOrId: String): List<Card> {
        val feed = if (feedOrId.startsWith("id:")) JSONObject(text("https://itunes.apple.com/lookup?id=" + feedOrId.removePrefix("id:"))).optJSONArray("results")?.optJSONObject(0)?.optString("feedUrl").orEmpty() else feedOrId
        if (feed.isBlank()) throw Exception("este programa no tiene capítulos públicos")
        val p = android.util.Xml.newPullParser(); p.setFeature(org.xmlpull.v1.XmlPullParser.FEATURE_PROCESS_NAMESPACES, false)
        p.setInput(java.io.StringReader(text(feed)))
        val out = ArrayList<Card>(); var inItem = false; var title = ""; var enc = ""; var date = ""; var img = ""; var chanImg = ""; var tag = ""
        var ev = p.eventType
        while (ev != org.xmlpull.v1.XmlPullParser.END_DOCUMENT && out.size < 200) {
            when (ev) {
                org.xmlpull.v1.XmlPullParser.START_TAG -> { tag = p.name
                    when (tag) {
                        "item" -> { inItem = true; title = ""; enc = ""; date = ""; img = "" }
                        "enclosure" -> if (inItem) enc = p.getAttributeValue(null, "url").orEmpty()
                        "itunes:image" -> { val h = p.getAttributeValue(null, "href").orEmpty(); if (inItem) img = h else if (chanImg.isBlank()) chanImg = h }
                    } }
                org.xmlpull.v1.XmlPullParser.TEXT -> if (inItem) when (tag) { "title" -> title += p.text; "pubDate" -> date += p.text }
                org.xmlpull.v1.XmlPullParser.END_TAG -> { if (p.name == "item") { inItem = false; if (enc.isNotBlank()) out.add(Card(enc, title.trim(), date.trim().take(16), img.ifBlank { chanImg }, enc)) }; tag = "" }
            }
            ev = p.next()
        }
        return out
    }

    // ---- MiVibra Games Store: la lista vive en la web (movimiento/tienda.json) ----
    data class StoreGame(val id: String, val name: String, val art: String, val sys: String, val cat: String, val desc: String, val rom: Boolean,
        val full: String = "", val players: String = "", val video: String = "", val dep: String = "", val star: Boolean = false, val ruta: String = "", val mods: List<Pair<String, String>> = emptyList(), val ctrl: String = "")
    const val MOVE = "https://simank19.github.io/mivibra-tv/movimiento/"
    private val CTRL = mapOf("cel" to "Celular", "bt" to "Control Bluetooth", "rem" to "Control remoto", "tac" to "Táctil", "cam" to "Tu cuerpo")
    fun ctrls(o: JSONObject): String = o.optJSONArray("controles")?.let { a -> (0 until a.length()).mapNotNull { CTRL[a.optString(it)] }.joinToString(", ") } ?: ""
    /** Juegos de MiVibra que se abren sin descargar (deportes con tu cuerpo): la misma lista de la app (juegosmv.js) */
    @Volatile private var ownC: List<StoreGame>? = null
    fun own(ctx: Context): List<StoreGame> = ownC ?: try {
        val t = ctx.assets.open("www/juegosmv.js").bufferedReader().use { it.readText() }
        val i = t.indexOf("JUEGOS = ["); val a = JSONArray(t.substring(i + 9, t.lastIndexOf(']') + 1))
        (0 until a.length()).map { a.getJSONObject(it) }.map { o ->
            val m = o.optJSONArray("mod") ?: JSONArray()
            StoreGame(o.getString("id"), o.getString("t"), MOVE + "tienda/m/" + o.getString("id") + ".jpg", "", o.optString("cat"), o.optString("c"), false, o.optString("d"), o.optString("j"),
                "m/" + o.getString("id"), o.optString("dep"), false, o.getString("ruta"), (0 until m.length()).map { m.getJSONArray(it).optString(0) to m.getJSONArray(it).optString(1) }, "Tu cuerpo, celular o control")
        }.also { ownC = it }
    } catch (e: Exception) { emptyList() }
    private fun driveImg(p: String): String {
        val m = Regex("drive\\.google\\.com/(?:file/d/|open\\?id=|uc\\?(?:export=download&)?id=)([\\w-]{10,})").find(p)
        return if (m != null) "https://drive.google.com/thumbnail?id=" + m.groupValues[1] + "&sz=w400" else if (p.startsWith("http")) p else if (p.startsWith("tienda/")) MOVE + p else ""
    }
    fun store(ctx: Context): List<StoreGame> {
        val raw = try { text("https://simank19.github.io/mivibra-tv/movimiento/tienda.json?t=" + System.currentTimeMillis() / 600000).also { ctx.getSharedPreferences("nat", 0).edit().putString("storeCat", it).apply() } }
            catch (e: Exception) { ctx.getSharedPreferences("nat", 0).getString("storeCat", null) ?: throw e }
        val a = JSONObject(raw).optJSONArray("juegos") ?: JSONArray()
        return (0 until a.length()).mapNotNull { a.optJSONObject(it) }.filter { it.optString("tipo") != "dlc" && it.optString("id").isNotBlank() }.map {
            StoreGame(it.optString("id"), it.optString("nombre"), driveImg(it.optString("portada")), it.optString("sistema"), it.optString("categoria"),
                it.optString("corto").ifBlank { it.optString("descripcion") }, it.optString("formato") == "rom",
                it.optString("descripcion"), it.optString("jugadores"), it.optString("video").removePrefix("tienda/").removeSuffix(".mp4"), it.optString("dep"), it.optBoolean("destacado"), ctrl = ctrls(it))
        }
    }

    // ---- Juegos: los que la app encontró en tus memorias y discos ----
    data class Game(val path: String, val name: String, val sys: String, val color: String, val thumb: String = "", val nat: JSONObject? = null)
    fun games(ctx: Context): List<Game> = try { val a = JSONArray(ctx.getSharedPreferences("nat", 0).getString("games", "[]"))
        (0 until a.length()).mapNotNull { a.optJSONObject(it) }.map { Game(it.optString("path"), it.optString("name"), it.optString("sys"), it.optString("color"), it.optString("thumb"), it.optJSONObject("nat")) } } catch (_: Exception) { emptyList() }
    /** Jugado: va primero en «Jugados recientemente» */
    fun played(ctx: Context, path: String) {
        val l = listOf(path) + recent(ctx).filter { it != path }
        ctx.getSharedPreferences("nat", 0).edit().putString("recentGames", JSONArray(l.take(20)).toString()).apply()
    }
    fun recent(ctx: Context): List<String> = try { val a = JSONArray(ctx.getSharedPreferences("nat", 0).getString("recentGames", "[]")); (0 until a.length()).map { a.optString(it) } } catch (_: Exception) { emptyList() }
}
