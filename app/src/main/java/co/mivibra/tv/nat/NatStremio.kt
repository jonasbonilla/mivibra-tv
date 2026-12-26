package co.mivibra.tv.nat

import android.content.Context
import android.net.Uri
import co.mivibra.tv.Net
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

/** Addons de Stremio en la versión de TV: sus catálogos se vuelven películas y series, y al reproducir se piden los enlaces directos.
 *  Solo enlaces http (los de torrent no se usan). */
object NatStremio {
    fun base(url: String) = url.trim().replace(Regex("^stremio://", RegexOption.IGNORE_CASE), "https://").replace(Regex("/manifest\\.json.*$"), "").trimEnd('/')
    private fun json(url: String, timeout: Int = 20000): JSONObject {
        val c = Net.open(url, emptyMap(), timeout)
        try { if (c.responseCode >= 400) throw Exception("el addon respondió " + c.responseCode); return JSONObject(Net.body(c).bufferedReader().readText()) } finally { c.disconnect() }
    }
    fun manifest(url: String) = json(base(url) + "/manifest.json")

    /** Catálogos → filas (hasta ~500 títulos por catálogo, 8000 en total) */
    fun load(db: NatDb, list: String, url: String, progress: (String) -> Unit, lname: String) {
        val b = base(url); val man = manifest(url)
        // Addon +18: lo dice el addon, su nombre, o la mayoría de sus catálogos son +18
        val catNames = man.optJSONArray("catalogs")?.let { a -> (0 until a.length()).map { a.optJSONObject(it)?.let { c -> c.optString("name") + " " + c.optString("id") }.orEmpty() } }.orEmpty()
        val adultAddon = isAdult(man, lname) || (catNames.isNotEmpty() && catNames.count { Rules.adult(it) } * 2 >= catNames.size)
        val cats = man.optJSONArray("catalogs") ?: JSONArray()
        val tmp = "$list~st"; db.keepTmp(list, tmp); val mark = db.epMark()
        val w = db.writer(); var ord = 0; var total = 0
        try {
            for (ci in 0 until cats.length()) {
                val c = cats.optJSONObject(ci) ?: continue
                val type = c.optString("type"); if (Regex("(?i)^(tv|channel|channels|events?|radio)$").matches(type)) continue
                // Requisitos del catálogo: búsqueda (no se puede listar) o género (se piden sus primeros géneros por separado)
                val ex = c.optJSONArray("extra"); val req = HashSet<String>(); var genres: List<String> = emptyList()
                if (ex != null) for (i in 0 until ex.length()) { val e = ex.optJSONObject(i) ?: continue
                    if (e.optBoolean("isRequired")) req.add(e.optString("name"))
                    if (e.optString("name") == "genre") genres = e.optJSONArray("options")?.let { o -> (0 until o.length()).map { o.optString(it) } }.orEmpty() }
                c.optJSONArray("extraRequired")?.let { r -> for (i in 0 until r.length()) req.add(r.optString(i)) }
                if (c.optJSONArray("genres") != null && genres.isEmpty()) genres = c.optJSONArray("genres")!!.let { o -> (0 until o.length()).map { o.optString(it) } }
                req.remove("skip")
                if (req.any { it != "genre" }) continue
                val kind = if (type == "series" || type == "anime" || type == "tv") NatDb.SERIES else NatDb.MOVIE
                val cname = c.optString("name").ifBlank { c.optString("id") }
                val passes: List<String?> = if ("genre" in req) genres.take(12) else listOf(null)
                for (g in passes) {
                val grp = (if (adultAddon && !Rules.adult(cname)) "+18 · " else "") + (if (g != null) "$cname · $g" else cname)
                progress("$lname: leyendo $grp…")
                var skip = 0; var got = 0; var lastFirst = ""
                while (got < (if (g != null) 200 else 500) && total < 8000) {
                    val extras = listOfNotNull(g?.let { "genre=" + Uri.encode(it) }, if (skip > 0) "skip=$skip" else null).joinToString("&")
                    val u = b + "/catalog/" + Uri.encode(type) + "/" + Uri.encode(c.optString("id")) + (if (extras.isNotEmpty()) "/$extras" else "") + ".json"
                    val metas = try { json(u).optJSONArray("metas") } catch (_: Exception) { null } ?: break
                    if (metas.length() == 0) break
                    val first = metas.optJSONObject(0)?.optString("id").orEmpty(); if (first == lastFirst) break; lastFirst = first
                    for (i in 0 until metas.length()) {
                        val m = metas.optJSONObject(i) ?: continue
                        val id = m.optString("id"); val name = m.optString("name"); if (id.isBlank() || name.isBlank()) continue
                        val year = Regex("(19|20)\\d{2}").find(m.optString("releaseInfo").ifBlank { m.optString("year") })?.value.orEmpty()
                        val title = if (year.isNotBlank() && !name.contains(year)) "$name ($year)" else name
                        val mt = m.optString("type").ifBlank { type }
                        val extra = JSONObject().put("st", "$mt:$id").put("b", b).toString()
                        // Título o géneros +18 dentro de un catálogo normal: va a la sección +18, no a las filas de todos
                        val adultMeta = !Rules.adult(grp) && (Rules.adultName(name) || Rules.adult(strs(m.optJSONArray("genres")).joinToString(" ")))
                        w.item("$list:st:$mt:$id", kind, title, if (adultMeta) "+18 · $grp" else grp, m.optString("poster").ifBlank { m.optString("background") }, "stremio:$mt:$id", tmp, ord++, extra)
                        got++; total++
                    }
                    skip += metas.length()
                    if (metas.length() < 20) break
                }
                }
            }
            if (total == 0) throw Exception("el addon no trae catálogos para listar (solo da enlaces al reproducir)")
            w.done()
            db.replaceList(list, tmp, mark)
        } catch (e: Exception) { w.fail(); db.keepTmp(list, tmp); throw e }
    }

    /** Addon para adultos: lo marca el propio addon (behaviorHints.adult) o su nombre/descripción */
    fun isAdult(man: JSONObject?, lname: String = ""): Boolean {
        if (man?.optJSONObject("behaviorHints")?.optBoolean("adult") == true || man?.optBoolean("adult") == true) return true
        return Rules.adult(listOf(lname, man?.optString("name").orEmpty(), man?.optString("id").orEmpty(), man?.optString("description").orEmpty().take(200)).joinToString(" "))
    }
    /** Buscar en todos tus addons (sus catálogos con búsqueda): encuentra lo que no está en las primeras páginas */
    private val manCache = java.util.concurrent.ConcurrentHashMap<String, JSONObject>()
    /** Manifiesto del addon: de la memoria, del disco (se renueva por detrás si tiene más de un día) o del servidor */
    private fun manOf(ctx: Context, b: String): JSONObject {
        manCache[b]?.let { return it }
        val f = java.io.File(java.io.File(ctx.cacheDir, "stman").also { it.mkdirs() }, Integer.toHexString(b.hashCode()) + "_" + b.length + ".json")
        fun fresh(): JSONObject { val m = json("$b/manifest.json", 7000); manCache[b] = m; try { val t = java.io.File(f.path + "." + Thread.currentThread().id); t.writeText(m.toString()); t.renameTo(f) } catch (_: Exception) {}; return m }
        if (f.exists()) try {
            val m = JSONObject(f.readText()); manCache[b] = m
            if (System.currentTimeMillis() - f.lastModified() > 86400000L) work.execute { try { fresh() } catch (_: Exception) {} }
            return m
        } catch (_: Exception) {}
        return fresh()
    }
    private val work = java.util.concurrent.ThreadPoolExecutor(12, 12, 20L, TimeUnit.SECONDS, java.util.concurrent.LinkedBlockingQueue()).also { it.allowCoreThreadTimeOut(true) }
    private val SQ = java.util.Collections.synchronizedMap(object : LinkedHashMap<String, Pair<Long, List<NatDb.Item>>>(16, .75f, true) { override fun removeEldestEntry(e: MutableMap.MutableEntry<String, Pair<Long, List<NatDb.Item>>>) = size > 30 })
    /** [onPart] recibe lo encontrado hasta el momento cada vez que un addon responde; [alive] corta la espera si ya se escribió otra cosa */
    fun search(ctx: Context, q: String, kindOnly: Int = -1, alive: () -> Boolean = { true }, onPart: ((List<NatDb.Item>) -> Unit)? = null): List<NatDb.Item> {
        val ls = try { JSONArray(ctx.getSharedPreferences("nat", 0).getString("lists", "[]")) } catch (_: Exception) { JSONArray() }
        val adds = (0 until ls.length()).mapNotNull { ls.optJSONObject(it) }.filter { it.optString("type") == "stremio" && it.optString("url").isNotBlank() }
        if (adds.isEmpty() || q.isBlank()) return emptyList()
        val ck = q.lowercase().trim() + "|" + kindOnly + "|" + adds.joinToString(",") { it.optString("url") }.hashCode()
        SQ[ck]?.let { (t, l) -> if (System.currentTimeMillis() - t < 600000L) { onPart?.invoke(l); return l } }
        val pool = Executors.newFixedThreadPool(10)
        val left = java.util.concurrent.atomic.AtomicInteger(0); val bad = java.util.concurrent.atomic.AtomicInteger(0)
        val res = java.util.concurrent.LinkedBlockingQueue<List<NatDb.Item>>()
        // Cada trabajo se cuenta antes de lanzarlo y avisa al terminar, aunque falle
        fun go(f: () -> List<NatDb.Item>) { left.incrementAndGet()
            try { pool.execute { val r = try { f() } catch (_: Exception) { bad.incrementAndGet(); emptyList() }; res.add(r) } } catch (_: Exception) { res.add(emptyList()) } }
        try {
            adds.forEach { l -> go {
                val b = base(l.optString("url")); val lid = l.optString("id").ifBlank { b }
                val man = manOf(ctx, b)
                // El buscador nunca muestra +18 (eso solo se ve en la sección +18, con su PIN)
                if (isAdult(man, l.optString("name")) || Rules.adult(l.optString("name") + " " + l.optString("url"))) return@go emptyList()
                val cats = man.optJSONArray("catalogs") ?: return@go emptyList()
                for (ci in 0 until cats.length()) {
                    val c = cats.optJSONObject(ci) ?: continue; val type = c.optString("type")
                    if (Rules.adult(c.optString("name") + " " + c.optString("id") + " " + type)) continue
                    val ex = c.optJSONArray("extra"); var canSearch = false
                    if (ex != null) for (i in 0 until ex.length()) if (ex.optJSONObject(i)?.optString("name") == "search") canSearch = true
                    c.optJSONArray("extraSupported")?.let { a -> for (i in 0 until a.length()) if (a.optString(i) == "search") canSearch = true }
                    if (!canSearch || Regex("(?i)^(tv|channel|channels|events?|radio)$").matches(type)) continue
                    val kind = if (type == "series" || type == "anime" || type == "tv") NatDb.SERIES else NatDb.MOVIE
                    if (kindOnly >= 0 && kind != kindOnly) continue
                    go {
                        val metas = json(b + "/catalog/" + Uri.encode(type) + "/" + Uri.encode(c.optString("id")) + "/search=" + Uri.encode(q) + ".json", 7000).optJSONArray("metas") ?: JSONArray()
                        (0 until minOf(40, metas.length())).mapNotNull { metas.optJSONObject(it) }.mapNotNull { m ->
                            val id = m.optString("id"); val name = m.optString("name"); if (id.isBlank() || name.isBlank()) return@mapNotNull null
                            if (Rules.adult(name) || Rules.adultCode(name) || Rules.adult(strs(m.optJSONArray("genres")).joinToString(" "))) return@mapNotNull null
                            val year = Regex("(19|20)\\d{2}").find(m.optString("releaseInfo").ifBlank { m.optString("year") })?.value.orEmpty()
                            val mt = m.optString("type").ifBlank { type }
                            NatDb.Item("$lid:st:$mt:$id", kind, if (year.isNotBlank() && !name.contains(year)) "$name ($year)" else name, c.optString("name"),
                                m.optString("poster").ifBlank { m.optString("background") }, if (kind == NatDb.SERIES) "" else "stremio:$mt:$id", lid, JSONObject().put("st", "$mt:$id").put("b", b).toString())
                        }
                    }
                }
                emptyList()
            } }
            var out: List<NatDb.Item> = emptyList()
            val end = System.currentTimeMillis() + 15000
            while (left.get() > 0 && System.currentTimeMillis() < end) {
                if (!alive()) return out
                val l = res.poll(200, TimeUnit.MILLISECONDS) ?: continue
                left.decrementAndGet(); if (l.isEmpty()) continue
                // Lo que ya se veía no cambia de lugar: lo nuevo entra al final
                val seen = out.map { NatTmdb.clean(it.name).first.lowercase() + it.kind }.toHashSet()
                out = out + l.filter { seen.add(NatTmdb.clean(it.name).first.lowercase() + it.kind) }
                if (alive()) onPart?.invoke(out)
            }
            if (left.get() == 0 && bad.get() == 0) SQ[ck] = System.currentTimeMillis() to out
            return out
        } finally { pool.shutdownNow() }
    }

    /** Capítulos de una serie del addon (meta → videos) */
    fun episodes(extra: JSONObject): List<NatDb.Ep> {
        val (type, id) = extra.optString("st").split(":", limit = 2).let { (it.getOrNull(0) ?: "series") to (it.getOrNull(1) ?: "") }
        val m = json(extra.optString("b") + "/meta/" + Uri.encode(type) + "/" + Uri.encode(id) + ".json").optJSONObject("meta") ?: return emptyList()
        val v = m.optJSONArray("videos") ?: return emptyList()
        return (0 until v.length()).mapNotNull { v.optJSONObject(it) }.map {
            NatDb.Ep(it.optInt("season", 1), it.optInt("episode", it.optInt("number", 1)), it.optString("name").ifBlank { it.optString("title") }, "stremio:$type:" + it.optString("id"), it.optString("thumbnail"))
        }.filter { it.season > 0 }.sortedWith(compareBy({ it.season }, { it.ep }))
    }

    /** Capítulos cuando el addon del título no los da: se piden a tus otros addons y, si no, se arman con TMDB
     *  (cada capítulo luego busca sus enlaces en todos tus addons al reproducir). */
    fun episodesAny(ctx: Context, ex: JSONObject, item: NatDb.Item): List<NatDb.Ep> {
        val (type, id) = ex.optString("st").split(":", limit = 2).let { (it.getOrNull(0) ?: "series") to (it.getOrNull(1) ?: "") }
        val info = try { NatTmdb.info(ctx, item) } catch (_: Exception) { null }
        val tt = when { id.startsWith("tt") -> id.substringBefore(':'); info != null -> try { NatTmdb.imdb(ctx, info) } catch (_: Exception) { "" }; else -> "" }
        val ids = listOf(id, tt).filter { it.isNotBlank() }.distinct()
        // 1) Otro addon con capítulos (meta) para este título
        val ls = try { JSONArray(ctx.getSharedPreferences("nat", 0).getString("lists", "[]")) } catch (_: Exception) { JSONArray() }
        val bases = (0 until ls.length()).mapNotNull { ls.optJSONObject(it) }.filter { it.optString("type") == "stremio" && it.optString("url").isNotBlank() }.map { base(it.optString("url")) }.distinct().filter { it != ex.optString("b") }
        for (b in bases) {
            val man = try { manOf(ctx, b) } catch (_: Exception) { continue }
            val rs = man.optJSONArray("resources") ?: continue
            var types = strs(man.optJSONArray("types")); var pre = strs(man.optJSONArray("idPrefixes")); var has = false
            for (i in 0 until rs.length()) { val r = rs.opt(i)
                if (r is String && r == "meta") has = true
                if (r is JSONObject && r.optString("name") == "meta") { has = true; strs(r.optJSONArray("types")).takeIf { it.isNotEmpty() }?.let { types = it }; if (r.has("idPrefixes")) pre = strs(r.optJSONArray("idPrefixes")) } }
            if (!has) continue
            val ty = if (types.isEmpty() || type in types) type else if ("series" in types) "series" else continue
            for (i in ids.filter { i -> pre.isEmpty() || pre.any { i.startsWith(it) } }) {
                val e = try { episodes(JSONObject().put("st", "$ty:$i").put("b", b)) } catch (_: Exception) { emptyList() }
                if (e.isNotEmpty()) return e
            }
        }
        // 2) Con TMDB: temporadas y capítulos (los enlaces se buscan en todos tus addons)
        if (info != null && info.tv) {
            val sid = if (tt.isNotBlank()) tt else "tmdb:" + info.id
            val out = ArrayList<NatDb.Ep>()
            for (n in NatTmdb.seasons(ctx, info)) {
                val eps = NatTmdb.season(ctx, info, n)
                eps.keys.sorted().forEach { e -> val ei = eps[e]; out.add(NatDb.Ep(n, e, ei?.name.orEmpty(), "stremio:series:$sid:$n:$e", ei?.still.orEmpty())) }
            }
            return out
        }
        return emptyList()
    }

    data class Src(val url: String, val title: String, val addon: String)
    /** Enlaces encontrados + qué respondió cada addon (para explicar dónde hay y dónde no) */
    class Found(val srcs: List<Src>, val diag: List<Pair<String, String>>)

    private fun strs(a: JSONArray?) = if (a == null) emptyList() else (0 until a.length()).map { a.optString(it) }.filter { it.isNotBlank() }
    /** Qué tipos y prefijos de id acepta el addon para "stream" (null = no da enlaces) */
    private fun streamRes(man: JSONObject): Pair<List<String>, List<String>>? {
        val rs = man.optJSONArray("resources") ?: return strs(man.optJSONArray("types")) to strs(man.optJSONArray("idPrefixes"))
        for (i in 0 until rs.length()) {
            val r = rs.opt(i)
            if (r is String && r == "stream") return strs(man.optJSONArray("types")) to strs(man.optJSONArray("idPrefixes"))
            if (r is JSONObject && r.optString("name") == "stream") return (strs(r.optJSONArray("types")).ifEmpty { strs(man.optJSONArray("types")) }) to (if (r.has("idPrefixes")) strs(r.optJSONArray("idPrefixes")) else strs(man.optJSONArray("idPrefixes")))
        }
        return null
    }

    /** Lo que respondió un addon */
    class Part(val addon: String, val srcs: List<Src>, val why: String)
    /** Pedido de enlaces en marcha (o ya terminado): cada addon avisa apenas responde y se comparte entre la ficha y «Reproducir» */
    class Ask(val total: Int, val names: List<String>) {
        val at = System.currentTimeMillis(); private val parts = ArrayList<Part>(); private val subs = ArrayList<(Part) -> Unit>()
        private val lock = java.util.concurrent.locks.ReentrantLock(); private val cond = lock.newCondition()
        fun add(p: Part) { val l = synchronized(this) { parts.add(p); subs.toList() }; l.forEach { try { it(p) } catch (_: Exception) {} }; lock.lock(); try { cond.signalAll() } finally { lock.unlock() } }
        fun listen(f: (Part) -> Unit) { val old = synchronized(this) { subs.add(f); parts.toList() }; old.forEach(f) }
        fun drop(f: (Part) -> Unit) { synchronized(this) { subs.remove(f) } }
        fun all(): List<Part> = synchronized(this) { parts.toList() }
        val done get() = all().size >= total
        /** Espera a todos hasta [max]; pasado [soft], si ya hay enlaces, sigue con esos */
        fun await(max: Long, soft: Long = max) { val t0 = System.currentTimeMillis(); lock.lock()
            try { while (!done) { val t = System.currentTimeMillis() - t0; if (t >= max || (t >= soft && all().any { it.srcs.isNotEmpty() })) break; cond.await(200, TimeUnit.MILLISECONDS) } } finally { lock.unlock() } }
    }
    private val asks = LinkedHashMap<String, Ask>()
    /** Pide los enlaces a todos los addons a la vez. Lo ya pedido sirve 15 minutos (si trajo algo). */
    fun ask(ctx: Context, ref: String): Ask {
        val (type, id) = ref.removePrefix("stremio:").split(":", limit = 2).let { it[0] to (it.getOrNull(1) ?: "") }
        val ls = try { JSONArray(ctx.getSharedPreferences("nat", 0).getString("lists", "[]")) } catch (_: Exception) { JSONArray() }
        val adds = (0 until ls.length()).mapNotNull { ls.optJSONObject(it) }.filter { it.optString("type") == "stremio" && it.optString("url").isNotBlank() }
            .distinctBy { base(it.optString("url")) }
        val key = ref + "|" + adds.joinToString(",") { it.optString("url") }.hashCode()
        val a = synchronized(asks) {
            asks[key]?.let { o -> val age = System.currentTimeMillis() - o.at
                if (if (o.done) o.all().any { it.srcs.isNotEmpty() } && age < (if (o.all().any { it.why.contains("No respondió") }) 180000L else 900000L) else age < 25000L) return o }
            asks.remove(key); if (asks.size > 40) asks.remove(asks.keys.first())
            Ask(adds.size, adds.map { it.optString("name").ifBlank { Uri.parse(base(it.optString("url"))).host ?: "Addon" } }).also { asks[key] = it }
        }
        // Otro id del mismo título: tmdb → IMDb (muchos addons solo entienden IMDb)
        val alt: String by lazy {
            val m = Regex("^tmdb:(\\d+)(?::(\\d+):(\\d+))?$").find(id)
            if (m == null) "" else NatTmdb.imdbOf(ctx, type != "movie", m.groupValues[1]).let { tt -> if (tt.isBlank()) "" else tt + (if (m.groupValues[2].isNotBlank()) ":" + m.groupValues[2] + ":" + m.groupValues[3] else "") }
        }
        val anime = Regex("(?i)^(kitsu|mal|anilist|anidb)[:_]").containsMatchIn(id)
        adds.forEachIndexed { i, l -> work.execute { a.add(try { askOne(ctx, l, type, id, anime) { alt } } catch (_: Exception) { Part(a.names[i], emptyList(), "✕ No respondió (caído o lento)") }) } }
        return a
    }
    /** Al abrir la ficha: así al darle Reproducir los enlaces ya están (o vienen en camino) */
    fun prefetch(ctx: Context, ref: String) { if (ref.startsWith("stremio:")) try { ask(ctx, ref) } catch (_: Exception) {} }
    fun find(ctx: Context, ref: String, soft: Long = 18000): Found {
        val a = ask(ctx, ref); if (a.total == 0) return Found(emptyList(), listOf("Addons" to "No tienes addons agregados"))
        a.await(18000, soft); val p = a.all()
        return Found(p.flatMap { it.srcs }.distinctBy { it.url }, p.map { it.addon to it.why })
    }
    private fun askOne(ctx: Context, l: JSONObject, type: String, id: String, anime: Boolean, alt: () -> String): Part {
        val b = base(l.optString("url"))
        val man = try { manOf(ctx, b) } catch (_: Exception) { null }
        val name = man?.optString("name")?.takeIf { it.isNotBlank() } ?: l.optString("name").ifBlank { Uri.parse(b).host ?: "Addon" }
        val sr = if (man != null) streamRes(man) else (emptyList<String>() to emptyList())
        if (sr == null) return Part(name, emptyList(), "— Solo da catálogos (no da enlaces)")
        val (types, pre) = sr
        val ty = when { types.isEmpty() || type in types -> type; anime && "anime" in types -> "anime"; type == "anime" && "series" in types -> "series"; else -> "" }
        if (ty.isBlank()) return Part(name, emptyList(), "— No tiene este tipo de contenido")
        val ids = listOf(id, if (pre.isEmpty() || pre.any { id.startsWith(it) }) "" else alt()).filter { it.isNotBlank() }.distinct().filter { i -> pre.isEmpty() || pre.any { i.startsWith(it) } }
        if (ids.isEmpty()) return Part(name, emptyList(), "— No reconoce este título (usa otro catálogo)")
        var err = ""; var tor = 0; val out = ArrayList<Src>()
        var k0 = 0; val seq = ids.toMutableList()
        while (k0 < seq.size) { val i = seq[k0++]
            val a = try { json("$b/stream/" + Uri.encode(ty) + "/" + Uri.encode(i) + ".json", 9000).optJSONArray("streams") ?: JSONArray() }
                catch (e: Exception) { val m = e.message.orEmpty(); err = if (m.contains("402")) "✕ Pide pago (venció el plan del addon o tu debrid)" else if (m.contains("respondió")) "✕ No respondió bien ($m)" else "✕ No respondió (caído o lento)"; null } ?: continue
            err = ""
            for (k in 0 until a.length()) { val st = a.optJSONObject(k) ?: continue
                val u = st.optString("url")
                if (!u.startsWith("http")) { if (st.has("infoHash")) tor++; continue }
                val h = st.optJSONObject("behaviorHints")?.optJSONObject("proxyHeaders")?.optJSONObject("request")
                val ua = h?.optString("User-Agent").orEmpty(); val rf = h?.optString("Referer").orEmpty()
                val full = if (ua.isBlank() && rf.isBlank()) u else u + "|" + listOfNotNull(ua.takeIf { it.isNotBlank() }?.let { "User-Agent=" + Uri.encode(it) }, rf.takeIf { it.isNotBlank() }?.let { "Referer=" + Uri.encode(it) }).joinToString("&")
                val t = listOf(st.optString("name"), st.optString("title").ifBlank { st.optString("description") }).filter { it.isNotBlank() }.joinToString(" · ").replace(Regex("\\s+"), " ").trim()
                out.add(Src(full, t, name))
            }
            if (out.isNotEmpty()) break
            // Con su propio id no hubo nada: se prueba con el de IMDb
            if (k0 == seq.size) { val x = alt(); if (x.isNotBlank() && x !in seq && (pre.isEmpty() || pre.any { x.startsWith(it) })) seq.add(x) }
        }
        val why = when { out.isNotEmpty() -> "✓ " + out.size + (if (out.size == 1) " enlace" else " enlaces"); err.isNotBlank() -> err
            tor > 0 -> "✕ Solo torrents ($tor): sin debrid no sirven"; else -> "✕ No tiene este título" }
        return Part(name, out.toList(), why)
    }

    fun streams(ctx: Context, ref: String): List<String> = find(ctx, ref, 4000).srcs.map { it.url }
}
