package co.mivibra.tv.nat

import android.content.Context
import co.mivibra.tv.Net
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedReader
import java.io.InputStreamReader

/**
 * Lee las listas del usuario directo en Kotlin (M3U y Xtream) y las guarda en la base nativa.
 * Se lee línea por línea: una lista de 100.000 canales no se carga entera en memoria.
 */
object NatLoader {
    private const val MAX_AGE = 12 * 3600_000L

    /** Listas que manda la app (solo las encendidas). Se guardan para abrir la versión nativa sin la app web. */
    /** Sube cuando llega (o cambia) la clave de TMDB: la pantalla vuelve a pedir sinopsis, fondos y el Top 10 */
    val keyVer = androidx.compose.runtime.mutableIntStateOf(0)
    /** Sube cada vez que termina una carga de listas: las pantallas vuelven a leer */
    @Volatile var gen = 0
    /** Mi lista de la app (celular o web, del mismo perfil) se suma a la de la TV, una sola vez por título (si la quitas aquí no vuelve) */
    fun importWebFavs(ctx: Context) {
        val p = ctx.getSharedPreferences("nat", 0); val db = NatDb.get(ctx)
        if (p.getString("webFavsPid", "") != db.pid) return
        val a = try { JSONArray(p.getString("webFavs", "[]")) } catch (_: Exception) { return }
        val done = (db.meta("wfav:" + db.pid) ?: "").split('\n').toMutableSet(); var ch = false
        for (i in 0 until a.length()) { val o = a.optJSONObject(i) ?: continue; val k = o.optString("key"); if (k.isBlank() || k in done) continue
            val kind = if (o.optString("type") == "series") NatDb.SERIES else NatDb.MOVIE
            val it = db.findTitle(kind, o.optString("name"), o.optString("year"))
            if (it != null) { if (!db.isFav(it.id)) db.toggleFav(it); done.add(k); ch = true }
        }
        if (ch) db.setMeta("wfav:" + db.pid, done.joinToString("\n"))
    }
    /** Cambió el contenido (listas leídas o categorías marcadas): lo guardado en pantalla se vuelve a pedir */
    fun changed(ctx: Context) { ctx.getSharedPreferences("nat", 0).edit().putLong("dataAt", System.currentTimeMillis()).apply() }
    /** Sube cuando agregas, cambias o quitas una lista desde el celular o la web: la TV la lee sin tener que cerrar la app */
    val listsVer = androidx.compose.runtime.mutableIntStateOf(0)
    private fun sig(l: JSONObject) = listOf("type", "url", "host", "user", "pass", "ua").joinToString("|") { l.optString(it) }.hashCode().toString()
    private fun sigs(a: JSONArray) = (0 until a.length()).mapNotNull { a.optJSONObject(it) }.map { key(it) + "=" + sig(it) }.toSet()
    /** Títulos de listas que ya quitaste o apagaste: antes se quedaban en la TV para siempre. Se borran si la lista sigue sin estar
     *  3 minutos después (una sincronización a medias no borra nada). Devuelve true si cambió algo. */
    fun prune(ctx: Context): Boolean {
        if (busy) return false
        val db = NatDb.get(ctx); val ls = lists(ctx); if (ls.length() == 0) return false
        val on = (0 until ls.length()).mapNotNull { ls.optJSONObject(it) }.map { key(it) }.toSet(); var ch = false
        for (k in db.countByList().keys.map { it.replace(Regex("~(?:m3u|imp|st|\\d)$"), "") }.toSet()) {
            val g = db.meta("gone:$k")?.toLongOrNull() ?: 0L
            if (k in on) { if (g > 0) db.setMeta("gone:$k", "0"); continue }
            if (g == 0L) { db.setMeta("gone:$k", System.currentTimeMillis().toString()); continue }
            if (System.currentTimeMillis() - g < 3 * 60_000L) continue
            listOf("", "~m3u", "~imp", "~st", "~0", "~1", "~2").forEach { db.clearList(k + it) }
            db.setMeta("ts:$k", "0"); db.setMeta("gone:$k", "0"); ch = true
        }
        if (ch) { try { db.rebuildFts() } catch (_: Exception) {}; gen++; changed(ctx) }
        return ch
    }
    fun saveLists(ctx: Context, json: String) {
        val before = sigs(lists(ctx))
        saveLists0(ctx, json)
        val now = sigs(lists(ctx)); if (now != before && now.isNotEmpty()) android.os.Handler(android.os.Looper.getMainLooper()).post { listsVer.intValue++ }
    }
    private fun saveLists0(ctx: Context, json: String) {
        // Llega {lists:[…], tmdb:"clave"} (o solo la lista de listas, versión anterior)
        val o = try { if (json.trim().startsWith("{")) JSONObject(json) else null } catch (_: Exception) { null }
        val e = ctx.getSharedPreferences("nat", 0).edit()
        if (o != null) {
            e.putString("lists", (o.optJSONArray("lists") ?: JSONArray()).toString()); 
            // Una sincronización temprana (antes de que la cuenta traiga la clave) ya no borra la clave guardada
            val nk = o.optString("tmdb").trim(); val ok = ctx.getSharedPreferences("nat", 0).getString("tmdb", "").orEmpty()
            if (nk.isNotBlank() && nk != ok) { e.putString("tmdb", nk); keyVer.intValue++ }
            // Perfiles, categorías infantiles elegidas por el adulto y PIN +18 (los PIN llegan cifrados, igual que en la app)
            e.putString("profiles", (o.optJSONArray("profiles") ?: JSONArray()).toString()); e.putString("pid", o.optString("pid"))
            e.putString("kidsGroups", (o.optJSONArray("kidsGroups") ?: JSONArray()).toString()); e.putString("adultPin", o.optString("adultPin"))
            e.putString("parentPin", o.optString("parentPin"))
            // YouTube, Twitch y Kick: claves de la app y canales guardados (los de la app se suman a los de la TV)
            o.optJSONArray("games")?.let { e.putString("games", it.toString()) }
            o.optJSONArray("recentGames")?.let { e.putString("recentGames", it.toString()) }
            o.optJSONArray("gameSys")?.let { e.putString("gameSys", it.toString()) }
            e.putString("pspEngine", o.optString("pspEngine"))
            o.optJSONArray("favs")?.let { e.putString("webFavs", it.toString()); e.putString("webFavsPid", o.optString("pid")) }
            o.optJSONArray("hist")?.let { e.putString("webHist", it.toString()); e.putString("webHistPid", o.optString("pid")) }
            o.optJSONArray("prog")?.let { e.putString("webProg", it.toString()) }
            e.putString("ytKey", o.optString("ytKey")); e.putString("streamKeys", (o.optJSONObject("streamKeys") ?: JSONObject()).toString())
            o.optJSONObject("streamFavs")?.let { wf -> val cur = try { JSONObject(ctx.getSharedPreferences("nat", 0).getString("streamFavs", "{}") ?: "{}") } catch (_: Exception) { JSONObject() }
                for (t in listOf("twitch", "kick")) { val l = LinkedHashSet<String>(); cur.optJSONArray(t)?.let { a -> for (i in 0 until a.length()) l.add(a.optString(i)) }; wf.optJSONArray(t)?.let { a -> for (i in 0 until a.length()) l.add(a.optString(i).lowercase()) }; cur.put(t, JSONArray(l.filter { it.isNotBlank() }.take(30))) }
                e.putString("streamFavs", cur.toString()) }
            e.putString("accent", o.optString("accent")); e.putString("base", o.optString("base"))
        } else e.putString("lists", json)
        e.apply()
    }
    fun lists(ctx: Context): JSONArray = try { JSONArray(ctx.getSharedPreferences("nat", 0).getString("lists", "[]")) } catch (_: Exception) { JSONArray() }

    /** Sube cuando cambia cómo se guardan los enlaces: obliga a leer las listas otra vez */
    private const val FMT = "4"
    fun needsLoad(ctx: Context): Boolean {
        val db = NatDb.get(ctx); val ls = lists(ctx)
        if (db.meta("fmt") != FMT) return true
        for (i in 0 until ls.length()) {
            val l = ls.optJSONObject(i) ?: continue
            // Las listas que arma la app (Stremio, MAC…) no se leen aquí: antes hacían que cargara cada vez que se abría
            if (!native(l)) continue
            val ts = db.meta("ts:" + key(l))?.toLongOrNull() ?: 0L
            db.meta("sig:" + key(l))?.let { if (it != sig(l)) return true }   // le cambiaste el enlace o la cuenta
            if (System.currentTimeMillis() - ts > MAX_AGE) return true
        }
        return false
    }

    private fun native(l: JSONObject) = l.optString("type") in setOf("", "m3u", "url", "file", "xtream", "stremio")
    /** Estado de cada lista para Ajustes: nombre, tipo, títulos leídos, cuándo y el último error */
    data class ListState(val name: String, val type: String, val count: Int, val at: Long, val err: String)
    fun states(ctx: Context): List<ListState> {
        val db = NatDb.get(ctx); val ls = lists(ctx); val counts = db.countByList()
        return (0 until ls.length()).mapNotNull { ls.optJSONObject(it) }.map { l -> val k = key(l)
            ListState(l.optString("name").ifBlank { "Lista" }, l.optString("type").ifBlank { "m3u" }, counts[k] ?: 0, db.meta("ts:$k")?.toLongOrNull() ?: 0L, db.meta("err:$k").orEmpty()) }
    }
    private fun key(l: JSONObject) = l.optString("id").ifBlank { l.optString("url").ifBlank { l.optString("host") + l.optString("user") } }

    /** Carga las listas viejas o nuevas. progress(texto). Devuelve los errores por lista. */
    @Volatile var busy = false; private set
    private val lock = java.util.concurrent.locks.ReentrantLock()
    /** Una sola carga a la vez (tocar «Actualizar» mientras cargaba leía todo dos veces y revolvía las listas) */
    fun load(ctx: Context, force: Boolean, progress: (String) -> Unit): List<String> {
        if (!lock.tryLock()) return emptyList()
        busy = true
        try { return loadAll(ctx, force, progress) } finally { busy = false; lock.unlock() }
    }
    private fun loadAll(ctx: Context, force: Boolean, progress: (String) -> Unit): List<String> {
        val db = NatDb.get(ctx); val ls = lists(ctx); val errs = ArrayList<String>()
        @Suppress("NAME_SHADOWING") val force = force || db.meta("fmt") != FMT
        Rules.kidsGroups = try { val a = JSONArray(ctx.getSharedPreferences("nat", 0).getString("kidsGroups", "[]")); (0 until a.length()).map { a.optString(it) }.toSet() } catch (_: Exception) { emptySet() }
        // Addons nuevos: la primera página de todos sus catálogos se ve en segundos, antes de leer las listas pesadas
        try {
            val cnt = db.countByList()
            val fresh = (0 until ls.length()).mapNotNull { ls.optJSONObject(it) }.filter { it.optString("type") == "stremio" && native(it) && (cnt[key(it)] ?: 0) == 0 && (cnt[key(it) + "~st"] ?: 0) == 0 }
            if (fresh.isNotEmpty()) { NatStremio.quick(db, fresh.map { Triple(key(it), it.optString("url"), it.optString("name")) }) { onPart?.invoke() } }
        } catch (_: Exception) {}
        for (i in 0 until ls.length()) {
            val l = ls.optJSONObject(i) ?: continue
            if (!native(l)) continue
            val k = key(l); val name = l.optString("name").ifBlank { "Lista ${i + 1}" }
            val ts = db.meta("ts:$k")?.toLongOrNull() ?: 0L
            val sg = sig(l); val old = db.meta("sig:$k"); if (old != sg) db.setMeta("sig:$k", sg)
            if (!force && System.currentTimeMillis() - ts < MAX_AGE && (old == null || old == sg)) continue
            progress("Cargando $name…")
            partial = ""
            try {
                // Un corte de unos segundos no deja la lista sin leer: se intenta otra vez
                twice(name, progress) { when (l.optString("type")) {
                    "xtream" -> xtream(db, k, l, progress, name)
                    "", "m3u", "url", "file" -> m3u(db, k, l.optString("url"), progress, name)
                    // Addons de Stremio: la versión de TV lee sus catálogos directo (antes solo los pasaba la app y no llegaban)
                    "stremio" -> NatStremio.load(db, k, l.optString("url"), progress, name)
                    // Portales MAC, Stremio, plugins…: los arma la app y los pasa ya listos (importItems)
                    else -> {}
                } }
                // Si faltó una parte (por ejemplo las series) se vuelve a pedir en media hora, no en 12
                db.setMeta("ts:$k", (System.currentTimeMillis() - if (partial.isBlank()) 0L else MAX_AGE - 30 * 60_000L).toString()); db.setMeta("err:$k", partial)
                l.optString("epg").takeIf { it.isNotBlank() }?.let { db.setMeta("epgurl:$k", it) }   // guía elegida a mano en la app
            } catch (e: Exception) {
                errs.add(name + ": " + say(e)); db.setMeta("err:$k", say(e))
                // Un servidor caído se vuelve a intentar en 3 horas (no cada vez que se abre la app); se sigue usando lo guardado.
                // Si lo que faltó fue el internet del TV (recién encendido, sin Wi-Fi), en 5 minutos: antes quedaba 3 horas sin listas
                val wait = if (noNet(e)) 5 * 60_000L else if ((db.countByList()[k] ?: 0) == 0) 20 * 60_000L else 3 * 3600_000L
                db.setMeta("ts:$k", (System.currentTimeMillis() - MAX_AGE + wait).toString())
            }
        }
        db.setMeta("fmt", FMT)
        try { db.rebuildFts() } catch (_: Exception) {}
        // Las categorías se marcan aquí, por detrás (antes se hacía al abrir y la pantalla se reiniciaba sola mientras la usabas)
        try { db.ensureGen() } catch (_: Exception) {}
        gen++; changed(ctx)
        return errs
    }

    /** Lo que no llegó de la lista que se está leyendo (se muestra en Ajustes › Listas) */
    @Volatile private var partial = ""
    private fun noNet(e: Throwable) = e is java.net.UnknownHostException || e is java.net.NoRouteToHostException || e.message.orEmpty().contains("ENETUNREACH") || e.message.orEmpty().contains("Unable to resolve")
    /** El técnico «timeout» o «Unable to resolve host» se explica en palabras */
    private fun say(e: Throwable): String = when { noNet(e) -> "sin internet o el servidor ya no existe"; e is java.net.SocketTimeoutException -> "el servidor tardó demasiado"
        e is java.net.ConnectException -> "el servidor no acepta la conexión"; e is java.io.IOException -> "se cortó la conexión"; else -> e.message ?: "no se pudo leer" }
    private fun twice(name: String, progress: (String) -> Unit, f: () -> Unit) {
        try { f() } catch (e: java.io.IOException) { progress("$name: se cortó, intentando otra vez…"); Thread.sleep(4000); f() }
    }
    /** Lista que llega con menos de la mitad de lo que tenía: casi siempre es un corte del proveedor. Se conserva la guardada;
     *  si llega igual de corta 3 veces seguidas, el proveedor de verdad la achicó y se acepta. */
    private fun short(db: NatDb, list: String, what: String, old: Int, now: Int): Boolean {
        val m = "low:$list:$what"
        if (old < 200 || now >= old * 0.5) { if (!db.meta(m).isNullOrBlank()) db.setMeta(m, ""); return false }
        val n = (db.meta(m)?.toIntOrNull() ?: 0) + 1
        if (n >= 3) { db.setMeta(m, ""); return false }
        db.setMeta(m, n.toString()); return true
    }

    // ---------------- Listas que arma la app (MAC, Stremio, plugins…) ----------------
    private val impMark = java.util.concurrent.ConcurrentHashMap<String, Long>()
    /** La app manda los títulos de esa lista en bloques: first borra lo anterior, last marca la hora. */
    fun importItems(ctx: Context, list: String, json: String, first: Boolean, last: Boolean) {
        val db = NatDb.get(ctx)
        // Se arma aparte y al llegar el último bloque reemplaza lo anterior (si la app se cierra a la mitad no se pierde la lista)
        val tmp = "$list~imp"
        if (first) { db.clearList(tmp); impMark[list] = db.epMark() }
        val a = try { JSONArray(json) } catch (_: Exception) { return }
        val w = db.writer()
        try {
            for (i in 0 until a.length()) {
                val o = a.optJSONObject(i) ?: continue
                val kind = when (o.optString("type")) { "live" -> NatDb.LIVE; "series" -> NatDb.SERIES; "movie" -> NatDb.MOVIE; else -> continue }
                val name = o.optString("name"); if (name.isBlank()) continue
                val grp = o.optString("group").ifBlank { "Otros" }
                val logo = o.optString("poster").ifBlank { o.optString("logo") }
                val id = "$list:i:" + o.optString("key").ifBlank { name }
                // Títulos de addons (se piden los enlaces al reproducir)
                val st = o.optJSONObject("st")
                if (st != null && st.optString("id").isNotBlank()) {
                    val ref = st.optString("ty").ifBlank { st.optString("type") } + ":" + st.optString("id")
                    val b = o.optString("base")
                    w.item(id, kind, name, grp, logo, if (kind == NatDb.SERIES) "" else "stremio:$ref", tmp, o.optInt("ord", i), JSONObject().put("st", ref).put("b", b).toString(), "")
                    continue
                }
                val url = playable(o) ?: if (kind == NatDb.SERIES) "" else continue
                if (kind == NatDb.SERIES) {
                    val eps = o.optJSONArray("episodes") ?: continue
                    var any = false
                    for (j in 0 until eps.length()) { val e = eps.optJSONObject(j) ?: continue; val eu = playable(e) ?: continue
                        w.ep(id, e.optInt("season", 1), e.optInt("ep", j + 1), e.optString("title"), eu, ""); any = true }
                    if (!any) continue
                }
                w.item(id, kind, name, grp, logo, url, tmp, o.optInt("ord", i), "", o.optString("tvg"))
            }
            w.done()
        } catch (e: Exception) { w.fail() }
        if (last) { if ((db.countByList()[tmp] ?: 0) > 0) db.replaceImport(list, tmp, impMark.remove(list) ?: -1); db.setMeta("imp:$list", "1"); db.setMeta("ts:$list", System.currentTimeMillis().toString()); try { db.rebuildFts() } catch (_: Exception) {}; gen++; changed(ctx) }
    }
    /** Enlace que el reproductor sabe abrir: http… o un pedido al portal MAC ("stk:" + datos) */
    private fun playable(o: JSONObject): String? {
        o.optJSONObject("stk")?.let { return "stk:" + it.toString() }
        val u = o.optString("url")
        return if (u.startsWith("http", true) || u.startsWith("rtmp", true) || u.startsWith("rtsp", true)) u else null
    }

    // ---------------- M3U ----------------
    private val ATTR = Regex("([a-zA-Z-]+)=\"([^\"]*)\"")
    private val SXE = Regex("(?i)^(.*?)[\\s._-]*S(\\d{1,2})[\\s._-]*E(\\d{1,4})")
    // Otras formas de capítulo: 1x05, T1E05, "- E1 Título", "Capítulo 3", "Episodio 4", "Ep. 2"
    private val EPX = listOf(
        Regex("(?i)^(.*?)[\\s._-]+(\\d{1,2})x(\\d{1,3})\\b"),
        Regex("(?i)^(.*?)[\\s._-]*T(\\d{1,2})[\\s._-]*E(\\d{1,4})\\b"),
        Regex("(?i)^(.*?)[\\s._-]+(?:E|EP|Ep\\.|Cap\\.?|Cap[ií]tulo|Episodio)\\s*(\\d{1,4})\\b"))
    /** (serie, temporada, capítulo) si el nombre es de un capítulo */
    fun epOf(name: String): Triple<String, Int, Int>? {
        SXE.find(name)?.let { m -> val show = m.groupValues[1].trim(' ', '-', '|', ':', '.'); if (show.isNotBlank()) return Triple(show, m.groupValues[2].toIntOrNull() ?: 1, m.groupValues[3].toIntOrNull() ?: 1) }
        EPX.forEachIndexed { i, rx -> rx.find(name)?.let { m -> val show = m.groupValues[1].trim(' ', '-', '|', ':', '.')
            if (show.length >= 2) return if (i == 2) Triple(show, 1, m.groupValues[2].toIntOrNull() ?: 1) else Triple(show, m.groupValues[2].toIntOrNull() ?: 1, m.groupValues[3].toIntOrNull() ?: 1) } }
        return null
    }

    private val K_SER = Regex("\\b(series?|temporada|season|novelas?|anime)\\b")
    private val K_EXT = Regex("\\.(mp4|mkv|avi|mov)(\\?|$)")
    private val K_MOV = Regex("\\b(peliculas?|movies?|films?|cine|vod)\\b")
    private fun kindOf(url: String, grp: String, name: String): Int {
        val u = url.lowercase(); val g = norm(grp)
        if ("/series/" in u || epOf(name) != null || K_SER.containsMatchIn(g)) return NatDb.SERIES
        if ("/movie/" in u || K_EXT.containsMatchIn(u) || K_MOV.containsMatchIn(g)) return NatDb.MOVIE
        return NatDb.LIVE
    }

    private fun m3u(db: NatDb, list: String, url: String, progress: (String) -> Unit, lname: String) {
        if (url.isBlank()) throw Exception("la lista no tiene enlace")
        val c = Net.open(url, timeoutMs = 25000)
        val code = c.responseCode
        if (code >= 400) throw Exception("el servidor respondió $code")
        // Se escribe aparte y solo al terminar reemplaza lo anterior: si se corta, no se pierde lo que ya tenías
        val tmp = "$list~m3u"
        db.keepTmp(list, tmp)
        val mark = db.epMark(); val old = db.countByList()[list] ?: 0   // antes de escribir: los que se repiten van cambiando de sitio
        val w = db.writer(); var ord = 0
        val seriesSeen = HashMap<String, Int>()   // serie → capítulos leídos
        try {
            BufferedReader(InputStreamReader(Net.body(c), Charsets.UTF_8), 64 * 1024).use { r ->
                var inf: String? = null; var ua = ""; var ref = ""
                while (true) {
                    val line = r.readLine() ?: break
                    val t = line.trim()
                    if (t.startsWith("#EXTINF", true)) { inf = t; ua = ""; ref = ""; continue }
                    // Agente y referer que pide el proveedor (sin ellos el servidor responde 401/403)
                    if (t.startsWith("#EXTVLCOPT:", true)) { val o = t.substring(11).trim()
                        if (o.startsWith("http-user-agent=", true)) ua = o.substringAfter('=') else if (Regex("(?i)^http-referr?er=").containsMatchIn(o)) ref = o.substringAfter('='); continue }
                    if (t.startsWith("#EXTM3U", true)) { Regex("(?i)(?:x-tvg-url|url-tvg)=\"([^\"]+)\"").find(t)?.let { db.setMeta("epgurl:$list", it.groupValues[1].split(',').first().trim()) }; continue }
                    if (t.isEmpty() || t.startsWith("#")) continue
                    val head = inf ?: continue; inf = null
                    // Se guarda en formato Kodi (enlace|User-Agent=…&Referer=…) y el reproductor lo separa
                    val tu = if (t.contains('|') || (ua.isBlank() && ref.isBlank())) t else t + "|" + listOfNotNull(ua.takeIf { it.isNotBlank() }?.let { "User-Agent=" + java.net.URLEncoder.encode(it, "UTF-8") }, ref.takeIf { it.isNotBlank() }?.let { "Referer=" + java.net.URLEncoder.encode(it, "UTF-8") }).joinToString("&")
                    val attrs = HashMap<String, String>(); ATTR.findAll(head).forEach { attrs[it.groupValues[1].lowercase()] = it.groupValues[2] }
                    val name = head.substringAfterLast(',').trim().ifBlank { attrs["tvg-name"] ?: "Sin nombre" }
                    val grp = attrs["group-title"].orEmpty().ifBlank { "Otros" }
                    val logo = attrs["tvg-logo"].orEmpty()
                    val kind = kindOf(t, grp, name)
                    ord++
                    if (kind == NatDb.SERIES) {
                        val e = epOf(name)
                        val show = (e?.first ?: name).trim()
                        val sid = list + ":s:" + norm(show)
                        val nth = (seriesSeen[sid] ?: 0) + 1; seriesSeen[sid] = nth
                        if (nth == 1) w.item(sid, NatDb.SERIES, show, grp, logo, "", tmp, ord)
                        w.ep(sid, e?.second ?: 1, e?.third ?: nth, name.removePrefix(show).trim(' ', '-', '|', ':').ifBlank { name }, tu, logo)
                    } else w.item(list + ":" + t.hashCode() + ":" + ord, kind, name, grp, logo, tu, tmp, ord, "", attrs["tvg-id"].orEmpty())
                    if (ord % 5000 == 0) progress("$lname: ${"%,d".format(ord)} títulos…")
                }
            }
            w.done()
            if (ord == 0) throw Exception("la lista llegó vacía")
            val now = db.countByList()[tmp] ?: 0
            if (short(db, list, "all", old, now)) { db.dropTmp(list, tmp, mark); partial = "llegó incompleta ($now de $old): se conserva la anterior y se vuelve a intentar"; return }
            db.replaceList(list, tmp, mark)
            onPart?.invoke()
        } catch (e: Exception) { w.fail(); db.dropTmp(list, tmp, mark); throw e } finally { c.disconnect() }
    }

    // ---------------- Xtream ----------------
    private fun api(host: String, u: String, p: String, action: String, extra: String = ""): String {
        val c = Net.open(host.trimEnd('/') + "/player_api.php?username=" + enc(u) + "&password=" + enc(p) + "&action=" + action + extra, timeoutMs = 45000)
        try { if (c.responseCode >= 400) throw Exception("el servidor respondió " + c.responseCode); return Net.body(c).bufferedReader().readText() } finally { c.disconnect() }
    }
    private fun enc(s: String) = java.net.URLEncoder.encode(s, "UTF-8")

    private fun cats(host: String, u: String, p: String, action: String): Map<String, String> = try {
        val a = JSONArray(api(host, u, p, action)); val m = HashMap<String, String>()
        for (i in 0 until a.length()) a.optJSONObject(i)?.let { m[it.optString("category_id")] = it.optString("category_name") }; m
    } catch (_: Exception) { emptyMap() }

    /** Para que la pantalla muestre lo que ya llegó mientras se lee el resto */
    @Volatile var onPart: (() -> Unit)? = null

    private fun xtream(db: NatDb, list: String, l: JSONObject, progress: (String) -> Unit, lname: String) {
        val host = l.optString("host").trimEnd('/'); val u = l.optString("user"); val p = l.optString("pass")
        if (host.isBlank() || u.isBlank()) throw Exception("faltan servidor o usuario")
        val sfx = l.optString("ua").takeIf { it.isNotBlank() }?.let { "|User-Agent=" + enc(it) }.orEmpty()
        db.setMeta("epgurl:$list", "$host/xmltv.php?username=" + enc(u) + "&password=" + enc(p))
        val parts = listOf(
            Triple("get_live_categories", "get_live_streams", NatDb.LIVE),
            Triple("get_vod_categories", "get_vod_streams", NatDb.MOVIE),
            Triple("get_series_categories", "get_series", NatDb.SERIES))
        var ord = 0; var failed = 0; val miss = ArrayList<String>(); var netErr: Exception? = null
        for ((ca, st, kind) in parts) {
            val what = when (kind) { 0 -> "canales"; 1 -> "películas"; else -> "series" }
            progress("$lname: leyendo $what…")
            val cm = cats(host, u, p, ca)
            val bad = { failed++; miss.add(what); Unit }
            // Se lee título por título (sin cargar la respuesta entera en memoria: hay servidores con 100.000 títulos)
            val c = try { Net.open(host + "/player_api.php?username=" + enc(u) + "&password=" + enc(p) + "&action=" + st, timeoutMs = 30000) } catch (e: Exception) { netErr = e; bad(); continue }
            try {
                if (c.responseCode >= 400) { bad(); continue }
                val tmp = "$list~$kind"
                db.keepTmp(list, tmp)
                val old = db.countKind(list, kind)
                val w = db.writer(); var n = 0
                try {
                    val r = android.util.JsonReader(java.io.InputStreamReader(Net.body(c), Charsets.UTF_8))
                    r.isLenient = true
                    if (r.peek() != android.util.JsonToken.BEGIN_ARRAY) { r.close(); w.done(); bad(); continue }
                    r.beginArray()
                    while (r.hasNext()) {
                        val o = readObj(r) ?: continue
                        val grp = cm[o["category_id"]] ?: "Otros"
                        ord++; n++
                        when (kind) {
                            NatDb.LIVE -> { val id = o["stream_id"].orEmpty(); w.item("$list:l:$id", kind, o["name"].orEmpty(), grp, o["stream_icon"].orEmpty(), "$host/live/" + enc(u) + "/" + enc(p) + "/$id.m3u8$sfx", tmp, ord, "", o["epg_channel_id"]?.takeIf { it != "null" }.orEmpty()) }
                            NatDb.MOVIE -> { val id = o["stream_id"].orEmpty(); val ext = o["container_extension"].orEmpty().ifBlank { "mp4" }
                                w.item("$list:m:$id", kind, o["name"].orEmpty(), grp, o["stream_icon"].orEmpty(), "$host/movie/" + enc(u) + "/" + enc(p) + "/$id.$ext$sfx", tmp, ord) }
                            else -> { val id = o["series_id"].orEmpty(); w.item("$list:x:$id", kind, o["name"].orEmpty(), grp, o["cover"].orEmpty(), "", tmp, ord, JSONObject().put("xt", id).toString()) }
                        }
                        if (n % 5000 == 0) progress("$lname: ${"%,d".format(n)} $what…")
                    }
                    w.done()
                } catch (e: Exception) { w.fail(); db.keepTmp(list, tmp); netErr = e; bad(); continue }
                // Vacía o a medias (cuenta vencida, servidor lleno…): no se borra lo que ya tenías
                if (n == 0 && old > 0 || short(db, list, "k$kind", old, n)) { db.dropTmp(list, tmp, -1); miss.add(what); continue }
                // Llegó completa: reemplaza lo anterior de ese tipo y se ve de una vez
                db.replaceKind(list, tmp, kind)
                onPart?.invoke()
            } finally { c.disconnect() }
        }
        if (failed == parts.size) throw netErr ?: Exception("el servidor no respondió")
        if (miss.isNotEmpty()) partial = "no llegaron completos: " + miss.joinToString(", ") + ". Se reintenta en media hora"
    }

    /** Un objeto del JSON como texto plano (números y textos), sin armar árboles en memoria */
    private fun readObj(r: android.util.JsonReader): Map<String, String>? {
        if (r.peek() != android.util.JsonToken.BEGIN_OBJECT) { r.skipValue(); return null }
        val m = HashMap<String, String>(16)
        r.beginObject()
        while (r.hasNext()) {
            val k = r.nextName()
            when (r.peek()) {
                android.util.JsonToken.STRING, android.util.JsonToken.NUMBER -> m[k] = r.nextString()
                android.util.JsonToken.BOOLEAN -> m[k] = r.nextBoolean().toString()
                android.util.JsonToken.NULL -> { r.nextNull() }
                else -> r.skipValue()
            }
        }
        r.endObject()
        return m
    }

    /** Capítulos de una serie: de la base (M3U) o del servidor (Xtream). */
    fun episodes(ctx: Context, item: NatDb.Item): List<NatDb.Ep> {
        val db = NatDb.get(ctx)
        val ex = try { JSONObject(item.extra) } catch (_: Exception) { JSONObject() }
        if (ex.optString("st").isNotBlank()) {
            val e = try { NatStremio.episodes(ex) } catch (_: Exception) { emptyList() }
            return if (e.isNotEmpty()) e else NatStremio.episodesAny(ctx, ex, item)
        }
        val xt = ex.optString("xt")
        if (xt.isBlank()) return db.episodes(item.id)
        val ls = lists(ctx); var l: JSONObject? = null
        for (i in 0 until ls.length()) { val o = ls.optJSONObject(i) ?: continue; if (key(o) == item.list) { l = o; break } }
        l ?: return emptyList()
        val host = l.optString("host").trimEnd('/'); val u = l.optString("user"); val p = l.optString("pass")
        val txt = try { api(host, u, p, "get_series_info", "&series_id=$xt") } catch (e: java.io.IOException) { Thread.sleep(1500); api(host, u, p, "get_series_info", "&series_id=$xt") }
        val o = JSONObject(txt)
        // Algunos servidores mandan las temporadas como lista de listas en vez de «1», «2»…
        val eps = o.optJSONObject("episodes") ?: o.optJSONArray("episodes")?.let { arr -> JSONObject().also { m -> for (i in 0 until arr.length()) arr.optJSONArray(i)?.let { x -> m.put((x.optJSONObject(0)?.optInt("season", i + 1) ?: (i + 1)).toString(), x) } } } ?: return emptyList()
        val out = ArrayList<NatDb.Ep>()
        eps.keys().forEach { s ->
            val arr = eps.optJSONArray(s) ?: return@forEach
            for (i in 0 until arr.length()) {
                val e = arr.optJSONObject(i) ?: continue
                val ext = e.optString("container_extension").ifBlank { "mp4" }
                out.add(NatDb.Ep(s.toIntOrNull() ?: 1, e.optInt("episode_num", i + 1), e.optString("title"), "$host/series/" + enc(u) + "/" + enc(p) + "/" + e.optString("id") + ".$ext" + (l.optString("ua").takeIf { it.isNotBlank() }?.let { "|User-Agent=" + enc(it) }.orEmpty()),
                    e.optJSONObject("info")?.optString("movie_image").orEmpty()))
            }
        }
        return out.sortedWith(compareBy({ it.season }, { it.ep }))
    }
}
