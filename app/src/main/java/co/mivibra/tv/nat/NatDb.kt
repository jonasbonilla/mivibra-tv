package co.mivibra.tv.nat

import android.content.ContentValues
import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper

/**
 * Catálogo nativo en SQLite: en memoria solo vive lo que está en pantalla (antes la app web guardaba
 * el catálogo entero en memoria y en TV con poca RAM el sistema la cerraba).
 * kind: 0 canal en vivo, 1 película, 2 serie (una fila por serie; los capítulos se piden al abrirla).
 */
class NatDb private constructor(private val appCtx: Context) : SQLiteOpenHelper(appCtx, "nativo.db", null, 6) {
    // Lectura y escritura a la vez (antes, mientras cargaba una lista, las pantallas esperaban y se sentía lento)
    init { setWriteAheadLoggingEnabled(true) }
    companion object {
        val AUTO = listOf(
            Auto("Acción", listOf("accion", "action")), Auto("Comedia", listOf("comedi", "comedy")), Auto("Terror", listOf("terror", "horror", "miedo")),
            Auto("Drama", listOf("drama")), Auto("Suspenso", listOf("suspens", "thriller", "misterio")), Auto("Ciencia ficción", listOf("ficcion", "sci-fi", "scifi")),
            Auto("Romance", listOf("romanc", "romant", "amor")), Auto("Animación", listOf("animac", "animad", "animation")), Auto("Familia", listOf("famil")),
            Auto("Aventura", listOf("aventur", "adventure")), Auto("Fantasía", listOf("fantas")), Auto("Crimen y policiacas", listOf("crimen", "crime", "policia", "mafia")),
            Auto("Bélicas", listOf("belic", "guerra", "war ")), Auto("Cristianas", listOf("cristian", "christian", "biblic", "jesus", "religio", "evangel")), Auto("Infantiles", listOf("infantil", "kids", "ninos", "disney", "pixar", "dreamworks")), Auto("Navidad", listOf("navid", "christmas", "xmas")), Auto("Superhéroes", listOf("marvel", "dc comics", "superhero", "superheroe")),
            Auto("Musicales y conciertos", listOf("musical", "concierto", "concert")), Auto("Deportes", listOf("deport", "sport", "futbol", "boxeo")),
            Auto("En 4K", listOf("4k", "uhd", "2160")), Auto("Clásicos", listOf("clasic", "classic")), Auto("Latino", listOf("latino")),
            Auto("Lo de este año", from = java.util.Calendar.getInstance().get(java.util.Calendar.YEAR), to = java.util.Calendar.getInstance().get(java.util.Calendar.YEAR)),
            Auto("Años 2010", from = 2010, to = 2019), Auto("Años 2000", from = 2000, to = 2009), Auto("Años 90", from = 1990, to = 1999), Auto("Años 80", from = 1980, to = 1989), Auto("Antes de los 80", from = 1900, to = 1979))

        @Volatile private var inst: NatDb? = null
        fun get(ctx: Context): NatDb = inst ?: synchronized(this) { inst ?: NatDb(ctx.applicationContext).also { inst = it } }
        const val LIVE = 0; const val MOVIE = 1; const val SERIES = 2
    }

    override fun onCreate(db: SQLiteDatabase) {
        db.execSQL("CREATE TABLE items(id TEXT PRIMARY KEY, kind INTEGER, name TEXT, norm TEXT, grp TEXT, logo TEXT, url TEXT, list TEXT, ord INTEGER, extra TEXT, tvg TEXT, kids INTEGER, adult INTEGER, dk TEXT, tags INTEGER, plat TEXT, gen INTEGER DEFAULT -1)")
        // dk: mismo título (y año) = una sola tarjeta aunque venga de varias listas o calidades
        db.execSQL("CREATE INDEX ix_kind_dk ON items(kind, dk)")
        db.execSQL("CREATE INDEX ix_tags ON items(kind, tags)")
        db.execSQL("CREATE INDEX ix_plat ON items(plat, kind)")
        // Buscador por palabras (índice de texto completo: instantáneo con 100.000 títulos)
        db.execSQL("CREATE VIRTUAL TABLE fts USING fts4(norm)")
        // Guía de canales (XMLTV): solo lo de las próximas 24 horas de tus canales
        db.execSQL("CREATE TABLE epg(ch TEXT, start INTEGER, stop INTEGER, title TEXT, descr TEXT)")
        db.execSQL("CREATE INDEX ix_epg ON epg(ch, stop)")
        db.execSQL("CREATE INDEX ix_kind_grp ON items(kind, grp, ord)")
        db.execSQL("CREATE INDEX ix_norm ON items(norm)")
        // Capítulos de series de listas M3U (las de Xtream se piden al servidor al abrir la serie)
        db.execSQL("CREATE TABLE eps(sid TEXT, season INTEGER, ep INTEGER, name TEXT, url TEXT, logo TEXT)")
        db.execSQL("CREATE INDEX ix_eps ON eps(sid, season, ep)")
        db.execSQL("CREATE TABLE meta(k TEXT PRIMARY KEY, v TEXT)")
        mine(db)
    }
    /** Lo tuyo (no se borra al recargar las listas): continuar viendo y Mi lista */
    private fun mine(db: SQLiteDatabase) {
        db.execSQL("CREATE TABLE IF NOT EXISTS progress(pid TEXT, id TEXT, kind INTEGER, name TEXT, grp TEXT, logo TEXT, url TEXT, list TEXT, extra TEXT, playUrl TEXT, playTitle TEXT, pos INTEGER, dur INTEGER, at INTEGER, PRIMARY KEY(pid, id))")
        db.execSQL("CREATE TABLE IF NOT EXISTS favs(pid TEXT, id TEXT, kind INTEGER, name TEXT, grp TEXT, logo TEXT, url TEXT, list TEXT, extra TEXT, at INTEGER, PRIMARY KEY(pid, id))")
    }

    override fun onOpen(db: SQLiteDatabase) {
        super.onOpen(db)
        try { db.execSQL("CREATE TABLE IF NOT EXISTS hist(pid TEXT, id TEXT, kind INTEGER, name TEXT, grp TEXT, logo TEXT, url TEXT, list TEXT, extra TEXT, title TEXT, at INTEGER, PRIMARY KEY(pid, id))") } catch (_: Exception) {}
        try { db.execSQL("CREATE TABLE IF NOT EXISTS seen(pid TEXT, sid TEXT, s INTEGER, e INTEGER, pos INTEGER, dur INTEGER, at INTEGER, PRIMARY KEY(pid, sid, s, e))") } catch (_: Exception) {}
    }
    // ---------- Capítulos vistos (avance de cada capítulo, por perfil) ----------
    data class Seen(val pos: Long, val dur: Long, val at: Long) { val done get() = dur > 0 && pos > dur * 0.93; val part get() = if (dur > 0) (pos.toFloat() / dur).coerceIn(0f, 1f) else 0f }
    fun setSeen(sid: String, s: Int, e: Int, pos: Long, dur: Long) {
        writableDatabase.execSQL("INSERT OR REPLACE INTO seen(pid,sid,s,e,pos,dur,at) VALUES(?,?,?,?,?,?,?)", arrayOf<Any>(pid, sid, s, e, pos, dur, System.currentTimeMillis())) }
    fun seen(sid: String): Map<Pair<Int, Int>, Seen> = readableDatabase.rawQuery("SELECT s,e,pos,dur,at FROM seen WHERE pid=? AND sid=?", arrayOf(pid, sid)).use { c ->
        val m = HashMap<Pair<Int, Int>, Seen>(); while (c.moveToNext()) m[c.getInt(0) to c.getInt(1)] = Seen(c.getLong(2), c.getLong(3), c.getLong(4)); m }
    // ---------- Historial (todo lo que reprodujiste, por perfil) ----------
    data class Hist(val item: Item, val title: String, val at: Long)
    fun addHist(it: Item, title: String) {
        writableDatabase.insertWithOnConflict("hist", null, ContentValues().apply {
            put("pid", pid); put("id", it.id); put("kind", it.kind); put("name", it.name); put("grp", it.grp); put("logo", it.logo); put("url", it.url); put("list", it.list); put("extra", it.extra)
            put("title", title); put("at", System.currentTimeMillis())
        }, SQLiteDatabase.CONFLICT_REPLACE)
        writableDatabase.execSQL("DELETE FROM hist WHERE pid=? AND id NOT IN (SELECT id FROM hist WHERE pid=? ORDER BY at DESC LIMIT 200)", arrayOf(pid, pid))
    }
    fun history(limit: Int = 150): List<Hist> = readableDatabase.rawQuery("SELECT id,kind,name,grp,logo,url,list,extra,title,at FROM hist WHERE pid=? ORDER BY at DESC LIMIT $limit", arrayOf(pid)).use { c ->
        val out = ArrayList<Hist>(); while (c.moveToNext()) out.add(Hist(Item(c.getString(0), c.getInt(1), c.getString(2), c.getString(3), c.getString(4), c.getString(5), c.getString(6), c.getString(7)), c.getString(8), c.getLong(9))); out
    }
    fun clearHist() { writableDatabase.delete("hist", "pid=?", arrayOf(pid)) }

    override fun onUpgrade(db: SQLiteDatabase, o: Int, n: Int) {
        // 5 → 6: solo se agrega la columna de categorías automáticas (no se vuelve a leer nada)
        if (o == 5 && n == 6) { db.execSQL("ALTER TABLE items ADD COLUMN gen INTEGER DEFAULT -1"); return }
        // Cambió la forma del catálogo: se vuelve a leer de las listas (continuar viendo y Mi lista se rehacen por perfil)
        listOf("items", "eps", "meta", "epg", "progress", "favs", "fts").forEach { db.execSQL("DROP TABLE IF EXISTS $it") }
        onCreate(db)
    }

    // ---------- Continuar viendo ----------
    data class Prog(val item: Item, val playUrl: String, val playTitle: String, val pos: Long, val dur: Long)
    fun saveProgress(it: Item, playUrl: String, playTitle: String, pos: Long, dur: Long) {
        val db = writableDatabase
        // Casi terminado (o menos de 1 min visto): sale de Continuar viendo
        if (dur > 0 && pos > dur * 0.93 || pos < 60_000) { db.delete("progress", "pid=? AND id=?", arrayOf(pid, it.id)); return }
        db.insertWithOnConflict("progress", null, ContentValues().apply {
            put("pid", pid); put("id", it.id); put("kind", it.kind); put("name", it.name); put("grp", it.grp); put("logo", it.logo); put("url", it.url); put("list", it.list); put("extra", it.extra)
            put("playUrl", playUrl); put("playTitle", playTitle); put("pos", pos); put("dur", dur); put("at", System.currentTimeMillis())
        }, SQLiteDatabase.CONFLICT_REPLACE)
    }
    fun progress(limit: Int = 30): List<Prog> = readableDatabase.rawQuery("SELECT id,kind,name,grp,logo,url,list,extra,playUrl,playTitle,pos,dur FROM progress WHERE pid=? ORDER BY at DESC LIMIT $limit", arrayOf(pid)).use { c ->
        val out = ArrayList<Prog>(); while (c.moveToNext()) out.add(Prog(Item(c.getString(0), c.getInt(1), c.getString(2), c.getString(3), c.getString(4), c.getString(5), c.getString(6), c.getString(7)), c.getString(8), c.getString(9), c.getLong(10), c.getLong(11))); out
    }
    fun progressAt(id: String): Long = readableDatabase.rawQuery("SELECT at FROM progress WHERE pid=? AND id=?", arrayOf(pid, id)).use { c -> if (c.moveToFirst()) c.getLong(0) else 0L }
    fun progressOf(id: String): Prog? = progress(200).firstOrNull { it.item.id == id }

    // ---------- Calificación (1 a 5 estrellas, por perfil) ----------
    fun rating(it: Item): Int = meta("rate:$pid:" + dkOf(it.id))?.toIntOrNull() ?: 0
    fun rate(it: Item, stars: Int) = setMeta("rate:$pid:" + dkOf(it.id), stars.toString())
    private fun dkOf(id: String): String = readableDatabase.rawQuery("SELECT dk FROM items WHERE id=?", arrayOf(id)).use { if (it.moveToFirst()) it.getString(0) ?: id else id }

    // ---------- Mi lista ----------
    fun isFav(id: String): Boolean = readableDatabase.rawQuery("SELECT 1 FROM favs WHERE pid=? AND id=?", arrayOf(pid, id)).use { it.moveToFirst() }
    fun toggleFav(it: Item): Boolean {
        val db = writableDatabase
        if (isFav(it.id)) { db.delete("favs", "pid=? AND id=?", arrayOf(pid, it.id)); return false }
        db.insertWithOnConflict("favs", null, ContentValues().apply {
            put("pid", pid); put("id", it.id); put("kind", it.kind); put("name", it.name); put("grp", it.grp); put("logo", it.logo); put("url", it.url); put("list", it.list); put("extra", it.extra); put("at", System.currentTimeMillis())
        }, SQLiteDatabase.CONFLICT_REPLACE)
        return true
    }
    fun favs(): List<Item> = cur("SELECT id,kind,name,grp,logo,url,list,extra FROM favs WHERE pid=? ORDER BY at DESC", arrayOf(pid))

    /** Perfil actual: qué se puede ver (infantil, +18) y de quién son Continuar viendo y Mi lista */
    @Volatile var pid = ""
    @Volatile var kidsOnly = false
    @Volatile var adultOk = false
    // Lo +18 nunca sale en las secciones normales (como en la app): solo en la sección +18, con el PIN
    private val F get() = (if (kidsOnly) " AND kids=1" else "") + " AND adult=0"
    /** Sección +18: categorías para adultos de tus listas (canales, películas y series) */
    fun adultGroups(): List<Triple<Int, String, Int>> {
        if (!adultOk || kidsOnly) return emptyList()
        // Películas y series primero, luego canales (antes los canales llenaban la lista y no se veían las películas)
        val out = ArrayList<Triple<Int, String, Int>>()
        for (k in listOf(MOVIE, SERIES, LIVE)) readableDatabase.rawQuery("SELECT grp, COUNT(DISTINCT dk) n FROM items WHERE adult=1 AND kind=$k GROUP BY grp ORDER BY n DESC LIMIT 40", null).use { c ->
            while (c.moveToNext()) out.add(Triple(k, c.getString(0) ?: "", c.getInt(1))) }
        return out
    }
    fun byAdult(kind: Int, grp: String, limit: Int): List<Item> =
        if (!adultOk || kidsOnly) emptyList() else cur("SELECT $COLS, MIN(ord) o FROM items WHERE adult=1 AND kind=? AND grp=? GROUP BY dk ORDER BY o LIMIT $limit", arrayOf(kind.toString(), grp))

    data class Item(val id: String, val kind: Int, val name: String, val grp: String, val logo: String, val url: String, val list: String, val extra: String)

    fun meta(k: String): String? = readableDatabase.rawQuery("SELECT v FROM meta WHERE k=?", arrayOf(k)).use { if (it.moveToFirst()) it.getString(0) else null }
    fun setMeta(k: String, v: String) { writableDatabase.insertWithOnConflict("meta", null, ContentValues().apply { put("k", k); put("v", v) }, SQLiteDatabase.CONFLICT_REPLACE) }

    fun clearList(list: String) {
        val db = writableDatabase
        db.beginTransaction()
        try {
            db.rawQuery("SELECT id FROM items WHERE list=? AND kind=2", arrayOf(list)).use { c -> while (c.moveToNext()) db.delete("eps", "sid=?", arrayOf(c.getString(0))) }
            db.delete("items", "list=?", arrayOf(list))
            db.setTransactionSuccessful()
        } finally { db.endTransaction() }
    }

    /** Cambia toda una lista por lo recién leído (de una sola vez). mark: capítulos anteriores a esta lectura se borran */
    fun replaceList(list: String, tmp: String, mark: Long) {
        val db = writableDatabase
        db.beginTransaction()
        try {
            db.execSQL("DELETE FROM eps WHERE rowid<=? AND sid LIKE ?", arrayOf<Any>(mark, "$list:s:%"))
            db.delete("items", "list=?", arrayOf(list))
            db.execSQL("UPDATE items SET list=? WHERE list=?", arrayOf(list, tmp))
            db.setTransactionSuccessful()
        } finally { db.endTransaction() }
        try { adultByContent(list); adultLists() } catch (_: Exception) {}
    }
    fun adultLists(): Int {
        var n = 0
        try {
            val ls = org.json.JSONArray(appCtx.getSharedPreferences("nat", 0).getString("lists", "[]"))
            for (i in 0 until ls.length()) { val l = ls.optJSONObject(i) ?: continue
                if (!Rules.adult(l.optString("name") + " " + l.optString("url"))) continue
                // Mismo código de lista que usa el cargador (id, o la dirección si no tiene id)
                val k = l.optString("id").ifBlank { l.optString("url").ifBlank { l.optString("host") + l.optString("user") } }
                n += writableDatabase.compileStatement("UPDATE items SET adult=1, kids=0 WHERE (list=? OR list=?) AND adult=0").apply { bindString(1, k); bindString(2, "$k~st") }.executeUpdateDelete() }
        } catch (_: Exception) {}
        return n
    }
    /** Categorías +18 que no lo dicen en el nombre (p. ej. «Japón», «Asia»): si buena parte de sus títulos
     *  son códigos tipo SIRO-5347, solo números largos o títulos +18, la categoría completa pasa a +18 */
    fun adultByContent(list: String? = null) {
        val db = writableDatabase
        val tot = HashMap<String, IntArray>()
        db.rawQuery("SELECT grp, name FROM items WHERE kind IN (1,2) AND adult=0" + (if (list != null) " AND list=?" else ""), if (list != null) arrayOf(list) else null).use { c ->
            while (c.moveToNext()) { val g = c.getString(0) ?: ""; val n = c.getString(1) ?: ""
                val a = tot.getOrPut(g) { IntArray(2) }; a[0]++; if (Rules.adultCode(n)) a[1]++ } }
        val bad = tot.filter { (_, a) -> a[1] >= 3 && a[1] * 4 >= a[0] }.keys
        if (bad.isEmpty()) return
        db.beginTransaction()
        try { bad.forEach { g -> db.execSQL("UPDATE items SET adult=1, kids=0 WHERE grp=?", arrayOf<Any>(g)) }; db.setTransactionSuccessful() } finally { db.endTransaction() }
    }
    /** Si la lectura se corta: lo ya leído vuelve a la lista (nada se borra) */
    fun keepTmp(list: String, tmp: String) { writableDatabase.execSQL("UPDATE items SET list=? WHERE list=?", arrayOf(list, tmp)) }
    fun epMark(): Long = readableDatabase.rawQuery("SELECT IFNULL(MAX(rowid),0) FROM eps", null).use { if (it.moveToFirst()) it.getLong(0) else 0L }

    fun countKind(list: String, kind: Int): Int = readableDatabase.rawQuery("SELECT COUNT(*) FROM items WHERE list=? AND kind=?", arrayOf(list, kind.toString())).use { if (it.moveToFirst()) it.getInt(0) else 0 }
    /** Lectura que no sirvió: se quita sin tocar lo guardado. Los títulos con el mismo código ya habían cambiado de lista: vuelven */
    fun dropTmp(list: String, tmp: String, mark: Long) {
        // Capítulos leídos a medias de series que ya los tenían: se quitan (antes quedaban repetidos)
        if (mark >= 0) writableDatabase.execSQL("DELETE FROM eps WHERE rowid>? AND sid LIKE ? AND sid IN (SELECT DISTINCT sid FROM eps WHERE rowid<=?)", arrayOf<Any>(mark, "$list:s:%", mark))
        keepTmp(list, tmp)
    }
    /** Lista que armó la app: lo recién llegado reemplaza lo anterior */
    fun replaceImport(list: String, tmp: String, mark: Long) {
        val db = writableDatabase
        db.beginTransaction()
        try {
            if (mark >= 0) db.execSQL("DELETE FROM eps WHERE rowid<=? AND sid IN (SELECT id FROM items WHERE list IN (?,?) AND kind=2)", arrayOf<Any>(mark, list, tmp))
            db.delete("items", "list=?", arrayOf(list))
            db.execSQL("UPDATE items SET list=? WHERE list=?", arrayOf(list, tmp))
            db.setTransactionSuccessful()
        } finally { db.endTransaction() }
    }

    /** Cambia lo de un tipo (canales, películas o series) de una lista por lo recién leído */
    fun replaceKind(list: String, tmp: String, kind: Int) {
        val db = writableDatabase
        db.beginTransaction()
        try {
            db.delete("items", "list=? AND kind=?", arrayOf(list, kind.toString()))
            db.execSQL("UPDATE items SET list=? WHERE list=?", arrayOf(list, tmp))
            db.setTransactionSuccessful()
        } finally { db.endTransaction() }
    }

    /** Guarda en bloques. Las filas se juntan en memoria y cada bloque se escribe en una transacción corta: antes la base quedaba
     *  ocupada mientras se bajaba la lista de internet y todo lo demás (Mi lista, avance, historial) esperaba y la TV se trababa. */
    class Writer(private val db: SQLiteDatabase) {
        private val item = db.compileStatement("INSERT OR REPLACE INTO items(id,kind,name,norm,grp,logo,url,list,ord,extra,tvg,kids,adult,dk,tags,plat) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
        private val epg = db.compileStatement("INSERT INTO epg(ch,start,stop,title,descr) VALUES(?,?,?,?,?)")
        private val ep = db.compileStatement("INSERT INTO eps(sid,season,ep,name,url,logo) VALUES(?,?,?,?,?,?)")
        private val buf = ArrayList<Pair<android.database.sqlite.SQLiteStatement, Array<Any>>>(BLOCK)
        private fun add(st: android.database.sqlite.SQLiteStatement, vararg v: Any) { buf.add(st to arrayOf(*v)); if (buf.size >= BLOCK) flush() }
        private fun flush() {
            if (buf.isEmpty()) return
            db.beginTransaction()
            try {
                for ((st, v) in buf) {
                    st.clearBindings()
                    v.forEachIndexed { i, x -> if (x is Long) st.bindLong(i + 1, x) else st.bindString(i + 1, x.toString()) }
                    st.executeInsert()
                }
                db.setTransactionSuccessful()
            } finally { db.endTransaction(); buf.clear() }
        }
        fun item(id: String, kind: Int, name: String, grp: String, logo: String, url: String, list: String, ord: Int, extra: String = "", tvg: String = "") {
            add(item, id, kind.toLong(), name, norm(name), Cls.group(grp), logo, url, list, ord.toLong(), extra, tvg.lowercase(),
                if (Rules.kids(kind, grp, name)) 1L else 0L, if (Rules.adult(grp) || Rules.adultName(name)) 1L else 0L,
                if (kind == LIVE) id else Cls.dk(name), Cls.tags(kind, grp, name).toLong(), Cls.plat(grp, name))
        }
        fun prog(ch: String, start: Long, stop: Long, title: String, descr: String) = add(epg, ch, start, stop, title, descr)
        fun ep(sid: String, season: Int, e: Int, name: String, url: String, logo: String) = add(ep, sid, season.toLong(), e.toLong(), name, url, logo)
        private fun close() { listOf(item, epg, ep).forEach { try { it.close() } catch (_: Exception) {} } }
        fun done() { flush(); close() }
        fun fail() { buf.clear(); close() }
        private companion object { const val BLOCK = 500 }
    }
    fun writer() = Writer(writableDatabase)

    private fun cur(sql: String, args: Array<String>): List<Item> = readableDatabase.rawQuery(sql, args).use { c ->
        val out = ArrayList<Item>(c.count)
        while (c.moveToNext()) out.add(Item(c.getString(0), c.getInt(1), c.getString(2), c.getString(3), c.getString(4), c.getString(5), c.getString(6), c.getString(7)))
        out
    }
    private val COLS = "id,kind,name,grp,logo,url,list,extra"

    /** Categorías de un tipo, con cuántos títulos tiene cada una (las más grandes primero). */
    fun groups(kind: Int): List<Pair<String, Int>> = readableDatabase.rawQuery(
        "SELECT grp, COUNT(DISTINCT dk) n FROM items WHERE kind=?$F GROUP BY grp ORDER BY CASE WHEN grp='Otros' THEN 1 ELSE 0 END, n DESC", arrayOf(kind.toString())).use { c ->
        val out = ArrayList<Pair<String, Int>>(); while (c.moveToNext()) out.add((c.getString(0) ?: "") to c.getInt(1)); out
    }
    // Una tarjeta por título (GROUP BY dk): queda la primera fuente; las demás se ofrecen en la ficha
    fun byGroup(kind: Int, grp: String, limit: Int, offset: Int = 0, order: String = "") = cur("SELECT $COLS, MIN(ord + CASE WHEN logo='' THEN 100000000 ELSE 0 END) o, MAX(ord) n FROM items WHERE kind=? AND grp=?$F GROUP BY dk ORDER BY " + orderBy(order) + " LIMIT $limit OFFSET $offset", arrayOf(kind.toString(), grp))
    /** Orden de la cuadrícula: lista, más recientes (año), recién agregadas, A-Z */
    private fun orderBy(o: String) = when (o) { "year" -> "substr(dk, -4) DESC, n DESC"; "new" -> "n DESC"; "az" -> "name COLLATE NOCASE"; else -> "o" }
    fun latest(kind: Int, limit: Int) = cur("SELECT $COLS, MAX(ord) o FROM items WHERE kind=? AND logo<>''$F GROUP BY dk ORDER BY o DESC LIMIT $limit", arrayOf(kind.toString()))
    fun count(kind: Int): Int = readableDatabase.rawQuery("SELECT COUNT(*) FROM items WHERE kind=?$F", arrayOf(kind.toString())).use { if (it.moveToFirst()) it.getInt(0) else 0 }
    /** Sugerido: títulos con carátula al azar (cambia cada vez) */
    fun suggested(limit: Int) = cur("SELECT $COLS, MIN(ord) o FROM items WHERE kind IN (1,2) AND logo<>''$F GROUP BY dk ORDER BY RANDOM() LIMIT $limit", arrayOf())
    /** Busca un título del catálogo por su nombre (para el Top 10 de TMDB) */
    fun findTitle(kind: Int, title: String, year: String): Item? {
        val t = norm(NatTmdb.clean(title).first); if (t.isBlank()) return null
        return cur("SELECT $COLS FROM items WHERE kind=? AND dk>=? AND dk<?$F ORDER BY CASE WHEN dk=? THEN 0 ELSE 1 END, ord LIMIT 1", arrayOf(kind.toString(), "$t|", "$t}", "$t|$year")).firstOrNull()
    }
    /** Estrenos: títulos de este año y el anterior */
    fun estrenos(kind: Int, limit: Int): List<Item> {
        val y = java.util.Calendar.getInstance().get(java.util.Calendar.YEAR)
        return cur("SELECT $COLS, MAX(ord) o FROM items WHERE kind=? AND (dk LIKE ? OR dk LIKE ?)$F GROUP BY dk ORDER BY o DESC LIMIT $limit", arrayOf(kind.toString(), "%|$y", "%|" + (y - 1)))
    }
    /** Parecidos: misma categoría (y mismo tipo), sin el propio título */
    fun similar(it: Item, limit: Int = 20) = cur("SELECT $COLS, MIN(ord) o FROM items WHERE kind=? AND grp=? AND dk<>(SELECT dk FROM items WHERE id=?)$F GROUP BY dk ORDER BY RANDOM() LIMIT $limit", arrayOf(it.kind.toString(), it.grp, it.id))
    /** Anime, novelas, doramas, documentales, infantil… (películas y series juntas) */
    fun byTag(tag: Int, limit: Int, offset: Int = 0) = cur("SELECT $COLS, MIN(ord) o FROM items WHERE kind IN (1,2) AND (tags & $tag)<>0$F GROUP BY dk ORDER BY o LIMIT $limit OFFSET $offset", arrayOf())
    fun tagGroups(tag: Int): List<Pair<String, Int>> = readableDatabase.rawQuery("SELECT grp, COUNT(DISTINCT dk) n FROM items WHERE kind IN (1,2) AND (tags & $tag)<>0$F GROUP BY grp ORDER BY n DESC LIMIT 30", null).use { c ->
        val out = ArrayList<Pair<String, Int>>(); while (c.moveToNext()) out.add((c.getString(0) ?: "") to c.getInt(1)); out }
    /** Categorías automáticas: por palabras en el nombre o la categoría de la lista, o por década del año */
    data class Auto(val name: String, val pats: List<String> = emptyList(), val from: Int = 0, val to: Int = 0) { val bit: Int get() = AUTO.indexOf(this).let { if (it < 0) 0 else 1 shl it } }
    /** kind (1 películas, 2 series) o tag (anime, doramas…): uno de los dos */
    fun byAuto(a: Auto, kind: Int, tag: Int, limit: Int): List<Item> {
        val where = StringBuilder(if (tag > 0) "kind IN (1,2) AND (tags & $tag)<>0" else "kind=$kind")
        if (a.bit != 0) where.append(" AND gen>0 AND (gen & ${a.bit})<>0")
        return cur("SELECT $COLS, MAX(ord) o FROM items WHERE $where AND logo<>''$F GROUP BY dk ORDER BY o DESC LIMIT $limit", arrayOf())
    }
    /** Categorías automáticas que sí tienen títulos (una sola consulta en vez de una por categoría) */
    fun autos(kind: Int, tag: Int): List<Pair<String, Int>> {
        val where = if (tag > 0) "kind IN (1,2) AND (tags & $tag)<>0" else "kind=$kind"
        val cols = AUTO.joinToString(",") { "SUM((gen & ${it.bit})<>0)" }
        return readableDatabase.rawQuery("SELECT $cols FROM items WHERE $where AND gen>0 AND logo<>''$F", null).use { c ->
            if (!c.moveToFirst()) emptyList() else AUTO.mapIndexedNotNull { i, a -> val n = c.getInt(i); if (n > 0) a.name to n else null } }
    }
    /** Marca una sola vez cada título con sus categorías automáticas (antes cada fila revisaba 100.000 nombres y tardaba). Devuelve cuántos marcó */
    fun ensureGen(): Int {
        val db = writableDatabase
        // Categorías +18 con la regla actual (se revisa una vez por categoría, no por título)
        // K-drama y novelas turcas con la regla nueva (una vez por categoría)
        var extra = 0
        if (meta("tagv") != "2") {
            extra = 1
            val gs = db.rawQuery("SELECT DISTINCT grp FROM items WHERE kind IN (1,2)", null).use { c -> val l = ArrayList<String>(); while (c.moveToNext()) l.add(c.getString(0) ?: ""); l }
            db.beginTransaction()
            try { gs.forEach { g -> val t = Cls.tags(NatDb.SERIES, g, "") and (Cls.DORAMA or Cls.NOVELA)
                db.execSQL("UPDATE items SET tags=((tags | 6) - 6) | ? WHERE grp=? AND kind IN (1,2)", arrayOf<Any>(t, g)) }; db.setTransactionSuccessful() } finally { db.endTransaction() }
            setMeta("tagv", "2")
        }
        if (meta("adultv") != "3") {
            val gs = db.rawQuery("SELECT DISTINCT grp FROM items", null).use { c -> val l = ArrayList<String>(); while (c.moveToNext()) l.add(c.getString(0) ?: ""); l }
            // Además de la categoría, títulos claramente +18 que venían en categorías normales
            val ids = db.rawQuery("SELECT rowid, name FROM items", null).use { c -> val l = ArrayList<Long>(); while (c.moveToNext()) if (Rules.adultName(c.getString(1) ?: "")) l.add(c.getLong(0)); l }
            db.beginTransaction()
            try { gs.forEach { g -> db.execSQL("UPDATE items SET adult=? WHERE grp=?", arrayOf<Any>(if (Rules.adult(g)) 1 else 0, g)) }
                ids.forEach { db.execSQL("UPDATE items SET adult=1, kids=0 WHERE rowid=?", arrayOf<Any>(it)) }
                db.setTransactionSuccessful() } finally { db.endTransaction() }
            setMeta("adultv", "3"); extra = 1
        }
        if (meta("adultc") != "1") { adultByContent(); setMeta("adultc", "1"); extra = 1 }
        // Listas o addons +18 por su nombre (p. ej. «Adult Video HD»): todo lo suyo va solo a la sección +18
        if (adultLists() > 0) extra = 1
        val y = java.util.Calendar.getInstance().get(java.util.Calendar.YEAR)
        val ver = "2|$y"
        if (meta("genv") != ver) { db.execSQL("UPDATE items SET gen=-1 WHERE kind IN (1,2)"); setMeta("genv", ver) }
        val yr = "CAST(substr(dk, -4) AS INTEGER)"; val hasY = "substr(dk, -4) GLOB '[12][0-9][0-9][0-9]'"
        val expr = AUTO.mapIndexed { i, a ->
            val cond = if (a.pats.isNotEmpty()) a.pats.joinToString(" OR ") { "lower(grp) LIKE '%$it%' OR norm LIKE '%$it%'" } else "$hasY AND $yr BETWEEN ${a.from} AND ${a.to}"
            "(CASE WHEN $cond THEN ${1 shl i} ELSE 0 END)"
        }.joinToString(" | ")
        var total = 0
        while (true) {
            val n = db.compileStatement("UPDATE items SET gen=($expr) | 0 WHERE rowid IN (SELECT rowid FROM items WHERE gen=-1 AND kind IN (1,2) LIMIT 4000)").executeUpdateDelete()
            total += n; if (n == 0) break
        }
        db.execSQL("UPDATE items SET gen=0 WHERE gen IS NULL OR gen=-1")
        return total + extra
    }
    fun byTagGroup(tag: Int, grp: String, limit: Int) = cur("SELECT $COLS, MIN(ord) o FROM items WHERE kind IN (1,2) AND (tags & $tag)<>0 AND grp=?$F GROUP BY dk ORDER BY o LIMIT $limit", arrayOf(grp))
    fun platforms(): List<Pair<String, Int>> = readableDatabase.rawQuery("SELECT plat, COUNT(DISTINCT dk) n FROM items WHERE kind IN (1,2) AND plat<>''$F GROUP BY plat ORDER BY n DESC", null).use { c ->
        val out = ArrayList<Pair<String, Int>>(); while (c.moveToNext()) out.add(c.getString(0) to c.getInt(1)); out }
    fun byPlat(plat: String, kind: Int, limit: Int) = cur("SELECT $COLS, MAX(ord) o FROM items WHERE kind=? AND plat=?$F GROUP BY dk ORDER BY o DESC LIMIT $limit", arrayOf(kind.toString(), plat))
    /** Otras fuentes del mismo título (otra lista u otra calidad) */
    /** Para cada canal de una categoría, los enlaces de los demás canales con el mismo nombre (otras listas): el reproductor los prueba si el primero no abre */
    fun liveAlts(grp: String): Map<String, List<String>> {
        val out = HashMap<String, ArrayList<String>>()
        readableDatabase.rawQuery("SELECT a.id, b.url FROM items a JOIN items b ON b.kind=0 AND b.dk=a.dk AND b.id<>a.id WHERE a.kind=0 AND a.grp=? ORDER BY (b.logo='') , b.ord LIMIT 6000", arrayOf(grp)).use { c ->
            while (c.moveToNext()) { val l = out.getOrPut(c.getString(0)) { ArrayList() }; if (l.size < 6) l.add(c.getString(1) ?: "") }
        }
        return out
    }
    fun countByList(): Map<String, Int> = readableDatabase.rawQuery("SELECT list, COUNT(*) FROM items GROUP BY list", null).use { c -> val m = HashMap<String, Int>(); while (c.moveToNext()) m[c.getString(0) ?: ""] = c.getInt(1); m }
    fun sources(it: Item): List<Item> = cur("SELECT $COLS FROM items WHERE kind=? AND dk=(SELECT dk FROM items WHERE id=?) ORDER BY ord LIMIT 12", arrayOf(it.kind.toString(), it.id))
    /** Índice del buscador: se rehace al terminar de cargar las listas */
    fun rebuildFts() {
        val db = writableDatabase
        db.beginTransaction()
        try { db.execSQL("DELETE FROM fts"); db.execSQL("INSERT INTO fts(docid, norm) SELECT rowid, norm FROM items"); db.setTransactionSuccessful() } finally { db.endTransaction() }
    }
    fun search(q: String, limit: Int = 120, kind: Int = -1, tag: Int = 0): List<Item> {
        val words = norm(q).split(' ').filter { it.isNotBlank() }.take(4)
        if (words.isEmpty()) return emptyList()
        // Cada palabra como comienzo de palabra ("bat" encuentra "Batman"); una tarjeta por título
        val match = words.joinToString(" ") { it.replace("\"", "") + "*" }
        return cur("SELECT $COLS, MIN(ord) o FROM items WHERE rowid IN (SELECT docid FROM fts WHERE fts MATCH ?)$F" + (if (kind >= 0) " AND kind=$kind" else "") + (if (tag > 0) " AND kind IN (1,2) AND (tags & $tag)<>0" else "") + " GROUP BY dk ORDER BY CASE WHEN norm LIKE ? THEN 0 ELSE 1 END, kind DESC, length(name) LIMIT $limit",
            arrayOf(match, words.first() + "%"))
    }
    // ---------- Guía ----------
    data class Prog2(val start: Long, val stop: Long, val title: String, val descr: String)
    fun tvgOf(id: String): String = readableDatabase.rawQuery("SELECT tvg FROM items WHERE id=?", arrayOf(id)).use { if (it.moveToFirst()) it.getString(0) ?: "" else "" }
    fun nowNext(ch: String): List<Prog2> {
        if (ch.isBlank()) return emptyList()
        return readableDatabase.rawQuery("SELECT start,stop,title,descr FROM epg WHERE ch=? AND stop>? ORDER BY start LIMIT 2", arrayOf(ch, System.currentTimeMillis().toString())).use { c ->
            val out = ArrayList<Prog2>(); while (c.moveToNext()) out.add(Prog2(c.getLong(0), c.getLong(1), c.getString(2), c.getString(3) ?: "")); out
        }
    }
    /** Programas de un canal dentro de una ventana de tiempo (guía en cuadrícula) */
    fun window(ch: String, from: Long, to: Long): List<Prog2> {
        if (ch.isBlank()) return emptyList()
        return readableDatabase.rawQuery("SELECT start,stop,title,descr FROM epg WHERE ch=? AND stop>? AND start<? ORDER BY start LIMIT 12", arrayOf(ch, from.toString(), to.toString())).use { c ->
            val out = ArrayList<Prog2>(); while (c.moveToNext()) out.add(Prog2(c.getLong(0), c.getLong(1), c.getString(2), c.getString(3) ?: "")); out }
    }
    fun channelIds(): Set<String> = readableDatabase.rawQuery("SELECT DISTINCT tvg FROM items WHERE kind=0 AND tvg<>''", null).use { c -> val s = HashSet<String>(); while (c.moveToNext()) s.add(c.getString(0)); s }
    fun epgMark(): Long = readableDatabase.rawQuery("SELECT IFNULL(MAX(rowid),0) FROM epg", null).use { if (it.moveToFirst()) it.getLong(0) else 0L }
    /** Borra la guía anterior (lo guardado hasta esa marca), cuando la nueva ya llegó */
    fun clearEpg(mark: Long) { writableDatabase.execSQL("DELETE FROM epg WHERE rowid<=?", arrayOf<Any>(mark)) }

    data class Ep(val season: Int, val ep: Int, val name: String, val url: String, val logo: String)
    fun episodes(sid: String): List<Ep> = readableDatabase.rawQuery("SELECT season,ep,name,url,logo FROM eps WHERE sid=? ORDER BY season,ep", arrayOf(sid)).use { c ->
        val out = ArrayList<Ep>(); while (c.moveToNext()) out.add(Ep(c.getInt(0), c.getInt(1), c.getString(2), c.getString(3), c.getString(4))); out
    }
}

private val ACC = Regex("\\p{Mn}+")
private val NOALNUM = Regex("[^a-z0-9ñ ]+")
private val SPACES = Regex("\\s+")
fun norm(s: String): String = java.text.Normalizer.normalize(s.lowercase(), java.text.Normalizer.Form.NFD).replace(ACC, "").replace(NOALNUM, " ").replace(SPACES, " ").trim()

/** Reglas iguales a las de la app: qué es infantil y qué es +18 */
object Rules {
    private val KIDS = Regex("(?i)(\\bkids?\\b|infantil(es)?|\\bniñ[oa]s\\b|niñez|\\bchildren|cartoons?|caricaturas|dibujos|animad[ao]s|animaci[oó]n|\\banimation|\\bfamiliar(es)?\\b|\\bfamily\\b|disney ?(junior|jr|channel)|nick ?jr|nickelodeon|discovery ?kids|baby ?tv|boomerang|tooncast|pbs ?kids|zoomoo)")
    private val KIDS_NAME = Regex("(?i)(disney ?(junior|jr)|cartoon ?network|cartoonito|nick ?jr|nickelodeon|discovery ?kids|baby ?tv|babyfirst|boomerang|tooncast|pbs ?kids|zoomoo|duck ?tv|baby ?shark|peppa|paw patrol|patrulla canina|bluey|cocomelon|plim ?plim|mundo bita|pocoyo|barney|pinkfong|super ?wings|masha)")
    private val NOT_KIDS = Regex("(?i)(terror|horror|miedo|thriller|suspenso|crimen|crime|asesin|narco|mafia|guerra|\\bwar\\b|er[oó]tic|adult|\\+18|18\\+|xxx|gore|zombi|violen|polic[ií]ac|noticias|news|\\barmas?\\b|guns?\\b|docu|documental)")
    private val ADULT = Regex("(?i)(xxx|\\+ ?18|18 ?\\+|\\badult|porn|er[oó]tic|hentai|playboy|sexy|sensual|para mayores|solo mayores|\\bx-?rated|brazzers|onlyfans|nsfw|\\bsexo?\\b|\\bmilf|hardcore|bdsm|fetish|venus|sextreme|hustler|penthouse|dorcel|redlight|private ?(tv|spice)|xvideos|xhamster|spankbang|redtube|youporn|eporner|chaturbate|stripchat|bongacams|camsoda|\\bcam4\\b|\\bjav\\b)")
    /** Títulos claramente para adultos (más estricto que la categoría: «Sex Education» no cuenta) */
    private val ADULT_NAME = Regex("(?i)(xxx|porn|hentai|brazzers|onlyfans|nsfw|\\bmilf\\b|xvideos|xhamster|spankbang|redtube|youporn|eporner|chaturbate|stripchat|bongacams|camsoda|\\bx-?rated|playboy tv|venus tv|sextreme|private spice|hustler tv|penthouse tv|dorcel tv|redlight)")
    @Volatile var kidsGroups: Set<String> = emptySet()
    fun adult(grp: String) = ADULT.containsMatchIn(grp)
    fun adultName(name: String) = ADULT_NAME.containsMatchIn(name)
    /** Códigos de videos para adultos japoneses (SIRO-5347, ABP-123, FC2-PPV-1234567) o títulos que son solo un número largo */
    private val ADULT_CODE = Regex("(?i)^\\s*(fc2[- ]?ppv[- ]?\\d+|[a-z]{2,6}-\\d{3,5}|\\d{6,})(\\s|\\(|$)")
    fun adultCode(name: String) = adultName(name) || ADULT_CODE.containsMatchIn(name)
    fun kids(kind: Int, grp: String, name: String): Boolean {
        if (adult(grp)) return false
        if (grp in kidsGroups) return true
        if (NOT_KIDS.containsMatchIn(grp)) return false
        return KIDS.containsMatchIn(grp) || KIDS_NAME.containsMatchIn(name)
    }
}

/** Ordena el catálogo como la app: categorías limpias, sin repetidos, anime, novelas, doramas, plataformas… */
object Cls {
    const val ANIME = 1; const val NOVELA = 2; const val DORAMA = 4; const val DOCU = 8; const val KIDS = 16
    private val TR = mapOf("movies" to "Películas", "movie" to "Películas", "films" to "Películas", "documentary" to "Documentales", "documentaries" to "Documentales",
        "comedy" to "Comedia", "family" to "Familia", "animation" to "Animación", "action" to "Acción", "adventure" to "Aventura", "horror" to "Terror", "thriller" to "Suspenso",
        "classic" to "Clásicas", "religious" to "Religiosas", "culture" to "Cultura", "kids" to "Infantil", "children" to "Infantil", "romance" to "Romance", "crime" to "Crimen",
        "science fiction" to "Ciencia ficción", "sci-fi" to "Ciencia ficción", "fantasy" to "Fantasía", "music" to "Música", "history" to "Historia", "war" to "Bélicas", "western" to "Western",
        "sports" to "Deportes", "news" to "Noticias", "series" to "Series", "tv shows" to "Series", "anime" to "Anime", "drama" to "Drama", "mystery" to "Misterio")
    private val SKIP = setOf("movies", "movie", "films", "general", "entertainment", "vod", "series", "tv shows", "")
    /** "Películas | Acción" → "Acción"; "Comedy;Family;Movies" → "Comedia"; "VOD - Drama" → "Drama" */
    fun group(g0: String): String {
        var g = g0.trim()
        if ('|' in g) g = g.substringAfterLast('|').trim()
        val parts = g.split(';', ',').map { it.trim() }.filter { it.isNotBlank() }
        if (parts.size > 1) g = parts.firstOrNull { it.lowercase() !in SKIP } ?: parts.first()
        g = g.replace(G0, "").trim()
        // "DRAMA (DUAL AUDIO)" y "Drama" son la misma categoría; "*(2024) ENGLISH RELEASE*" → "Estrenos 2024 (inglés)"
        G1.find(g)?.let { return "Estrenos " + it.groupValues[1] + " (inglés)" }
        g = g.replace(G2, "")
            .replace(G3, "").replace(G4, " ").trim(' ', '-', '|', ':')
        // TODO EN MAYÚSCULAS → Primera en mayúscula
        if (g.length > 3 && g == g.uppercase() && g.any { it.isLetter() }) g = g.lowercase().replaceFirstChar { it.uppercase() }
        TR[g.lowercase()]?.let { return it }
        return g.ifBlank { "Otros" }
    }
    private val G0 = Regex("^(?i)(vod|pel[ií]culas?|movies?|series)\\s*[-:»>]+\\s*")
    private val G1 = Regex("(?i)\\(?(\\d{4})\\)?\\s*english release")
    private val G2 = Regex("(?i)\\((dual audio|dual|latino|castellano|subtitulad[ao]s?|sub|esp|español|multi ?audio|hd|fhd|4k|1080p?|720p?)\\)")
    private val G3 = Regex("[*★☆•]+")
    private val G4 = Regex("\\s{2,}")
    /** Clave para juntar repetidos: título limpio + año */
    fun dk(name: String): String { val (t, y) = NatTmdb.clean(name); return norm(t) + "|" + y }
    private val ANI = Regex("(?i)\\b(anime|animes|crunchyroll|shonen|shounen|isekai|manga)\\b")
    private val NOV = Regex("(?i)(novela|telenovela|culebr|turca|turkish)")
    // K-drama: solo series asiáticas (Corea, China, Japón, Taiwán, Tailandia); las turcas van a Novelas
    val DOR = Regex("(?i)(dorama|k-?drama|c-?drama|j-?drama|t-?drama|thai-?drama|asi[aá]tic|asian ?drama|corean|korean|\\bk-?(series|show)|china|chinese|japon|japanese|taiw[aá]n|tailand|thai\\b)")
    private val DOC = Regex("(?i)(documental|documentar|docu|national geographic|nat geo|discovery|history)")
    fun tags(kind: Int, grp: String, name: String): Int {
        if (kind == NatDb.LIVE) return 0
        var t = 0
        if (ANI.containsMatchIn(grp)) t = t or ANIME
        if (NOV.containsMatchIn(grp)) t = t or NOVELA
        if (DOR.containsMatchIn(grp) && !ANI.containsMatchIn(grp)) t = t or DORAMA
        if (DOC.containsMatchIn(grp)) t = t or DOCU
        if (Rules.kids(kind, grp, name)) t = t or KIDS
        return t
    }
    /** Plataforma (por la categoría o el nombre que trae la lista) */
    val PLATS = listOf(
        "netflix" to Regex("(?i)netflix"), "disney" to Regex("(?i)disney"), "max" to Regex("(?i)\\bhbo\\b|\\bmax\\b"),
        "prime" to Regex("(?i)prime ?video|amazon"), "apple" to Regex("(?i)apple ?tv"), "paramount" to Regex("(?i)paramount"),
        "star" to Regex("(?i)star ?\\+|star plus"), "crunchyroll" to Regex("(?i)crunchyroll"), "vix" to Regex("(?i)\\bvix\\b"),
        "hulu" to Regex("(?i)\\bhulu\\b"), "peacock" to Regex("(?i)peacock"), "pluto" to Regex("(?i)pluto"), "discovery" to Regex("(?i)discovery ?\\+"),
        "mubi" to Regex("(?i)\\bmubi\\b"), "starz" to Regex("(?i)\\bstarz\\b"), "showtime" to Regex("(?i)showtime"), "amc" to Regex("(?i)\\bamc\\b"), "viki" to Regex("(?i)\\bviki\\b"))
    fun plat(grp: String, name: String): String = PLATS.firstOrNull { it.second.containsMatchIn(grp) }?.first.orEmpty()
}
