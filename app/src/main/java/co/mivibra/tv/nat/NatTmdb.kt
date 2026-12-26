package co.mivibra.tv.nat

import android.content.Context
import co.mivibra.tv.Net
import org.json.JSONObject

/** Ficha de TMDB (sinopsis, fondo, puntuación) para películas y series. Se guarda en la base: se pide una sola vez. */
object NatTmdb {
    data class Info(val title: String, val overview: String, val poster: String, val backdrop: String, val rating: Double, val year: String, val genres: String, val id: Int = 0, val tv: Boolean = false)
    data class Person(val name: String, val role: String, val photo: String)

    /** Lo más visto hoy en TMDB (título, año, fondo). Se guarda 6 horas */
    data class Trend(val title: String, val year: String, val backdrop: String, val poster: String, val orig: String = "")
    fun trending(ctx: Context, tv: Boolean): List<Trend> {
        val k = key(ctx); if (k.isBlank()) return emptyList()
        val db = NatDb.get(ctx); val ck = "trend:" + (if (tv) "tv" else "mv")
        val at = db.meta("$ck:at")?.toLongOrNull() ?: 0L
        val raw = db.meta(ck)?.takeIf { System.currentTimeMillis() - at < 6 * 3600_000L } ?: try {
            val o = get(k, if (tv) "/trending/tv/day" else "/trending/movie/day", "")
            (o.optJSONArray("results") ?: org.json.JSONArray()).toString().also { db.setMeta(ck, it); db.setMeta("$ck:at", System.currentTimeMillis().toString()) }
        } catch (_: Exception) { db.meta(ck) ?: return emptyList() }
        val a = try { org.json.JSONArray(raw) } catch (_: Exception) { return emptyList() }
        return (0 until a.length()).mapNotNull { a.optJSONObject(it) }.map { h ->
            Trend(h.optString(if (tv) "name" else "title"), h.optString(if (tv) "first_air_date" else "release_date").take(4),
                h.optString("backdrop_path").takeIf { it.isNotBlank() && it != "null" }?.let { IMG + "w780" + it }.orEmpty(),
                h.optString("poster_path").takeIf { it.isNotBlank() && it != "null" }?.let { IMG + "w342" + it }.orEmpty(),
                h.optString(if (tv) "original_name" else "original_title"))
        }
    }

    /** Actores y actrices (los 12 principales). Se guarda: se pide una sola vez */
    /** Código de IMDb (tt…) del título: con él los addons dan enlaces */
    fun imdb(ctx: Context, info: Info): String {
        val k = key(ctx); if (k.isBlank() || info.id == 0) return ""
        val db = NatDb.get(ctx); val ck = "imdb:" + (if (info.tv) "tv" else "mv") + info.id
        db.meta(ck)?.let { return it }
        val id = try { get(k, (if (info.tv) "/tv/" else "/movie/") + info.id + "/external_ids", "").optString("imdb_id").takeIf { it.startsWith("tt") }.orEmpty() } catch (_: Exception) { return "" }
        db.setMeta(ck, id); return id
    }

    /** Tráiler oficial en YouTube (id del video), o vacío */
    fun trailer(ctx: Context, info: Info): String {
        val k = key(ctx); if (k.isBlank() || info.id == 0) return ""
        val db = NatDb.get(ctx); val ck = "trailer:" + (if (info.tv) "tv" else "mv") + info.id
        db.meta(ck)?.let { return it }
        val path = (if (info.tv) "/tv/" else "/movie/") + info.id + "/videos"
        var id = ""
        for (lang in listOf("es-MX", "es-ES", "en-US")) {
            val a = try { get(k, path, "", lang).optJSONArray("results") } catch (_: Exception) { null } ?: continue
            val v = (0 until a.length()).mapNotNull { a.optJSONObject(it) }.filter { it.optString("site") == "YouTube" }.sortedBy { if (it.optString("type") == "Trailer") 0 else 1 }.firstOrNull()
            if (v != null) { id = v.optString("key"); break }
        }
        db.setMeta(ck, id); return id
    }

    fun cast(ctx: Context, info: Info): List<Person> {
        val k = key(ctx); if (k.isBlank() || info.id == 0) return emptyList()
        val db = NatDb.get(ctx); val ck = "cast:" + (if (info.tv) "tv" else "mv") + info.id
        val raw = db.meta(ck) ?: try {
            val o = get(k, (if (info.tv) "/tv/" else "/movie/") + info.id + "/credits", "")
            (o.optJSONArray("cast") ?: org.json.JSONArray()).toString().also { db.setMeta(ck, it) }
        } catch (_: Exception) { return emptyList() }
        val a = try { org.json.JSONArray(raw) } catch (_: Exception) { return emptyList() }
        return (0 until minOf(12, a.length())).mapNotNull { a.optJSONObject(it) }.map {
            Person(it.optString("name"), it.optString("character"), it.optString("profile_path").takeIf { p -> p.isNotBlank() && p != "null" }?.let { p -> IMG + "w185" + p }.orEmpty())
        }
    }
    private const val IMG = "https://image.tmdb.org/t/p/"
    /** Capítulos de una temporada en TMDB: número → (nombre, sinopsis, imagen). Se guarda: se pide una sola vez */
    /** Temporadas de una serie (sin la 0 de especiales) */
    fun seasons(ctx: Context, info: Info): List<Int> {
        val k = key(ctx); if (k.isBlank() || info.id == 0 || !info.tv) return emptyList()
        val db = NatDb.get(ctx); val ck = "seasons:${info.id}"
        val raw = db.meta(ck) ?: try { (get(k, "/tv/${info.id}", "").optJSONArray("seasons") ?: org.json.JSONArray()).toString().also { db.setMeta(ck, it) } } catch (_: Exception) { return emptyList() }
        val a = try { org.json.JSONArray(raw) } catch (_: Exception) { return emptyList() }
        return (0 until a.length()).mapNotNull { a.optJSONObject(it) }.filter { it.optInt("season_number") > 0 && it.optInt("episode_count") > 0 }.map { it.optInt("season_number") }.sorted()
    }
    data class EpInfo(val name: String, val overview: String, val still: String, val runtime: Int = 0)
    fun season(ctx: Context, info: Info, n: Int): Map<Int, EpInfo> {
        val k = key(ctx); if (k.isBlank() || info.id == 0 || !info.tv) return emptyMap()
        val db = NatDb.get(ctx); val ck = "season:${info.id}:$n"
        val raw = db.meta(ck) ?: try { (get(k, "/tv/${info.id}/season/$n", "").optJSONArray("episodes") ?: org.json.JSONArray()).toString().also { db.setMeta(ck, it) } } catch (_: Exception) { return emptyMap() }
        val a = try { org.json.JSONArray(raw) } catch (_: Exception) { return emptyMap() }
        return (0 until a.length()).mapNotNull { a.optJSONObject(it) }.associate {
            it.optInt("episode_number") to EpInfo(it.optString("name"), it.optString("overview"), it.optString("still_path").takeIf { p -> p.isNotBlank() && p != "null" }?.let { p -> IMG + "w300" + p }.orEmpty(), it.optInt("runtime"))
        }
    }
    private val GEN = mapOf(28 to "Acción", 12 to "Aventura", 16 to "Animación", 35 to "Comedia", 80 to "Crimen", 99 to "Documental", 18 to "Drama",
        10751 to "Familia", 14 to "Fantasía", 36 to "Historia", 27 to "Terror", 10402 to "Música", 9648 to "Misterio", 10749 to "Romance",
        878 to "Ciencia ficción", 53 to "Suspenso", 10752 to "Bélica", 37 to "Western", 10759 to "Acción y aventura", 10765 to "Ciencia ficción y fantasía", 10762 to "Infantil")

    fun key(ctx: Context) = ctx.getSharedPreferences("nat", 0).getString("tmdb", "").orEmpty().trim()

    /** "Matrix (1999) [4K] Latino" → "Matrix" y "1999" */
    fun clean(name: String): Pair<String, String> {
        val y = C0.find(name)?.value?.trim('(', ')').orEmpty()
        val t = name.replace(C1, " ")
            .replace(C2, " ")
            .replace(C3, "")
            .replace(C4, " ")
            .replace(C5, " ").trim(' ', '-', '|', ':', '.')
        return (t.ifBlank { name }) to y
    }

    private val C0 = Regex("\\((19|20)\\d{2}\\)")
    private val C1 = Regex("\\[[^]]*]|\\([^)]*\\)")
    private val C2 = Regex("(?i)\\b(4k|uhd|fhd|hd|sd|1080p|720p|2160p|latino|castellano|español|sub(titulado)?|dual|vose?|cam|ts)\\b")
    private val C3 = Regex("^[A-Z]{2,3}\\s*[:|-]\\s*")
    private val C4 = Regex("(?i)\\b(s\\d{1,2}(\\s?e\\d{1,3})?|temporada\\s*\\d+|season\\s*\\d+|completa|miniserie)\\b")
    private val C5 = Regex("\\s{2,}")

    fun info(ctx: Context, it: NatDb.Item): Info? {
        val k = key(ctx); if (k.isBlank() || it.kind == NatDb.LIVE) return null
        val db = NatDb.get(ctx)
        db.meta("tm:" + it.id)?.let { c ->
            // "no encontrado" se vuelve a buscar al día siguiente (antes quedaba sin ficha para siempre)
            if (c.startsWith("-")) { if (System.currentTimeMillis() - (c.drop(1).toLongOrNull() ?: 0L) < 86400_000L) return null }
            else { val o = JSONObject(c); if (fillOverview(k, o, it.kind)) db.setMeta("tm:" + it.id, o.toString()); return parse(o, it.kind) }
        }
        return try {
            val (t, y) = clean(it.name)
            val tv = it.kind == NatDb.SERIES
            val q = "&query=" + java.net.URLEncoder.encode(t, "UTF-8")
            val yq = if (y.isNotBlank()) (if (tv) "&first_air_date_year=" else "&year=") + y else ""
            // 1) con año  2) sin año  3) búsqueda general (títulos traducidos distinto)
            var hit = get(k, if (tv) "/search/tv" else "/search/movie", q + yq).optJSONArray("results")?.optJSONObject(0)
            if (hit == null && yq.isNotBlank()) hit = get(k, if (tv) "/search/tv" else "/search/movie", q).optJSONArray("results")?.optJSONObject(0)
            if (hit == null) {
                val r = get(k, "/search/multi", q).optJSONArray("results")
                if (r != null) for (i in 0 until r.length()) { val o = r.optJSONObject(i) ?: continue; if (o.optString("media_type") == (if (tv) "tv" else "movie")) { hit = o; break } }
            }
            hit?.let { h -> fillOverview(k, h, it.kind) }
            db.setMeta("tm:" + it.id, hit?.toString() ?: ("-" + System.currentTimeMillis()))
            hit?.let { h -> parse(h, it.kind) }
        } catch (_: Exception) { null }
    }

    /** Sin sinopsis en español latino (pasa mucho con series y anime): se busca en español de España y si no en inglés. true si cambió */
    private fun fillOverview(k: String, o: JSONObject, kind: Int): Boolean {
        if (o.optString("overview").isNotBlank() || o.has("_ov")) return false
        val path = (if (kind == NatDb.SERIES) "/tv/" else "/movie/") + o.optInt("id")
        for (lang in listOf("es-ES", "en-US")) {
            val ov = try { get(k, path, "", lang).optString("overview") } catch (_: Exception) { "" }
            if (ov.isNotBlank()) { o.put("overview", ov); break }
        }
        o.put("_ov", 1); return true
    }

    /** tmdb:123 → tt… (para los addons que solo entienden IMDb) */
    fun imdbOf(ctx: Context, tv: Boolean, tmdbId: String): String {
        val k = key(ctx); if (k.isBlank()) return ""
        val db = NatDb.get(ctx); val ck = "imdb:" + (if (tv) "tv" else "mv") + tmdbId
        db.meta(ck)?.let { return it }
        val id = try { get(k, (if (tv) "/tv/" else "/movie/") + tmdbId + "/external_ids", "").optString("imdb_id").takeIf { it.startsWith("tt") }.orEmpty() } catch (_: Exception) { return "" }
        db.setMeta(ck, id); return id
    }
    private fun get(key: String, path: String, params: String, lang: String = "es-MX"): JSONObject {
        val bearer = key.startsWith("eyJ")
        val url = "https://api.themoviedb.org/3$path?language=$lang$params" + (if (bearer) "" else "&api_key=" + java.net.URLEncoder.encode(key, "UTF-8"))
        val c = Net.open(url, if (bearer) mapOf("Authorization" to "Bearer $key", "Accept" to "application/json") else emptyMap(), 15000)
        try { if (c.responseCode >= 400 && c.responseCode != 404) throw Exception("TMDB respondió " + c.responseCode); return JSONObject(Net.body(c).bufferedReader().readText()) } finally { c.disconnect() }
    }

    private fun parse(h: JSONObject, kind: Int): Info {
        val g = h.optJSONArray("genre_ids"); val gs = ArrayList<String>()
        if (g != null) for (i in 0 until g.length()) GEN[g.optInt(i)]?.let { gs.add(it) }
        val date = h.optString(if (kind == NatDb.SERIES) "first_air_date" else "release_date")
        return Info(
            h.optString(if (kind == NatDb.SERIES) "name" else "title"), h.optString("overview"),
            h.optString("poster_path").takeIf { it.isNotBlank() && it != "null" }?.let { IMG + "w342" + it }.orEmpty(),
            h.optString("backdrop_path").takeIf { it.isNotBlank() && it != "null" }?.let { IMG + "w780" + it }.orEmpty(),
            h.optDouble("vote_average", 0.0), date.take(4), gs.take(3).joinToString(" · "), h.optInt("id"), kind == NatDb.SERIES)
    }
}
