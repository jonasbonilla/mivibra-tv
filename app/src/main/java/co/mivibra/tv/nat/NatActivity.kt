package co.mivibra.tv.nat

import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.itemsIndexed
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.focusProperties
import androidx.compose.foundation.focusGroup
import androidx.compose.foundation.focusable
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.foundation.border
import androidx.compose.ui.composed
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.draw.clip
import java.text.SimpleDateFormat
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.tv.material3.*
import coil.compose.AsyncImage
import coil.request.ImageRequest
import co.mivibra.tv.PlayerActivity
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject

/**
 * MiVibra TV nativa (Compose for TV): Inicio, Películas, Series, En vivo y Buscar.
 * Todo sale de la base SQLite por partes; en pantalla solo se dibuja lo que se ve.
 */
class NatActivity : ComponentActivity() {
    private val playerResult = registerForActivityResult(androidx.activity.result.contract.ActivityResultContracts.StartActivityForResult()) { r ->
        val p = NatPlay.pending ?: return@registerForActivityResult; NatPlay.pending = null
        val o = try { JSONObject(r.data?.getStringExtra("result") ?: return@registerForActivityResult) } catch (_: Exception) { return@registerForActivityResult }
        if (p.live || p.item == null) return@registerForActivityResult
        val q = p.queue.getOrNull(o.optInt("index", 0)) ?: return@registerForActivityResult
        // No abrió desde tu lista: como en el celular, se busca en tus otras listas y en tus addons
        if (o.optBoolean("failed")) { NatFallback.run(this, p.item, q); return@registerForActivityResult }
        val pos = o.optLong("position"); val dur = o.optLong("duration")
        bg {
            val db = NatDb.get(this)
            db.saveProgress(p.item, q.first, q.third, pos, dur)
            if (pos > 15_000) db.addHist(p.item, q.third)
            // Series: avance de cada capítulo (los que pasaron en cadena antes de este quedan como vistos)
            if (p.item.kind == NatDb.SERIES) { val last = o.optInt("index", 0)
                for (i in p.from.coerceAtMost(last)..last) SXE.find(p.queue.getOrNull(i)?.third.orEmpty())?.let { m ->
                    if (i < last) db.setSeen(p.item.id, m.groupValues[1].toInt(), m.groupValues[2].toInt(), 1, 1)
                    else if (pos > 15_000) db.setSeen(p.item.id, m.groupValues[1].toInt(), m.groupValues[2].toInt(), pos, dur) } }
            // También queda en el Historial y Continuar viendo del celular (mismo perfil)
            val w = JSONObject().put("url", q.first.substringBefore('|')).put("pos", pos).put("dur", dur).put("key", p.item.id.removePrefix("w:"))
            co.mivibra.tv.MainActivity.runJs("MV.natRecordPlay&&MV.natRecordPlay($w)")
            runOnUiThread { NatPlay.tick.intValue++ }
        }.start()
    }
    // Elegir carpeta de juegos con el selector de Android (queda con permiso permanente)
    private val pickTree = registerForActivityResult(androidx.activity.result.contract.ActivityResultContracts.OpenDocumentTree()) { uri ->
        if (uri != null) { try { contentResolver.takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION) } catch (_: Exception) {}
            co.mivibra.tv.MainActivity.runJs("MV.ACT&&MV.ACT.natRootAdd&&MV.ACT.natRootAdd(" + JSONObject.quote(uri.toString()) + ")") }
    }
    companion object {
        private val SXE = Regex("^T(\\d+) · E(\\d+)")
        @Volatile var pickFolder: (() -> Unit)? = null
        @Volatile var open = false
        /** La app normal está abierta solo para una sección (Música, Juegos…): no carga el catálogo y al volver regresa aquí */
        @Volatile var webLite = false
        fun isTv(c: android.content.Context) = co.mivibra.tv.BuildConfig.FLAVOR == "tv" ||
            (c.getSystemService(android.content.Context.UI_MODE_SERVICE) as android.app.UiModeManager).currentModeType == android.content.res.Configuration.UI_MODE_TYPE_TELEVISION ||
            c.packageManager.hasSystemFeature("android.software.leanback")
        /** Abrir sola al encender: en Android TV por defecto (se puede apagar), y solo si ya tiene listas */
        fun autoStart(c: android.content.Context): Boolean {
            val p = c.getSharedPreferences("nat", 0)
            val has = (p.getString("lists", "[]") ?: "[]").length > 4
            // App de TV: siempre abre la nativa (si ya tiene listas). App de celular: nunca
            return has && co.mivibra.tv.BuildConfig.FLAVOR == "tv"
        }
    }
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        open = true
        NatTheme.load(this)
        co.mivibra.tv.MainActivity.syncNative()
        NatPlay.launch = { playerResult.launch(it) }
        pickFolder = { try { pickTree.launch(null) } catch (_: Exception) { android.widget.Toast.makeText(this, "Este equipo no tiene selector de carpetas: usa la lista de unidades.", android.widget.Toast.LENGTH_LONG).show() } }
        setContent { NatApp(onClose = { finish() }) }
    }
    override fun onDestroy() { super.onDestroy(); NatPlay.launch = null; open = false }
}

/** Trabajo en segundo plano que nunca cierra la app: si algo falla (base ocupada, disco lleno, dato raro) queda el valor por defecto */
suspend fun <T> io(def: T, f: () -> T): T = withContext(Dispatchers.IO) { try { f() } catch (e: Exception) { android.util.Log.w("MiVibra", e); def } }
fun bg(f: () -> Unit) = Thread { try { f() } catch (e: Exception) { android.util.Log.w("MiVibra", e) } }

/** Dónde estaba el control antes de abrir una ficha: al cerrarla vuelve a esa misma tarjeta (antes saltaba al menú) */
object LastFocus { @Volatile var at = 0L; var cur: FocusRequester? = null; var back: FocusRequester? = null }
private fun Modifier.backHere(): Modifier = composed { val fr = remember { FocusRequester() }; focusRequester(fr).onFocusChanged { if (it.isFocused) { LastFocus.cur = fr; LastFocus.at = System.currentTimeMillis() } } }
/** La ficha tapa la pantalla: el control no se sale hacia lo que quedó detrás */
@OptIn(androidx.compose.ui.ExperimentalComposeUiApi::class)
private fun Modifier.keepFocus(): Modifier = focusProperties { exit = { FocusRequester.Cancel } }.focusGroup()

/** Lo que se está reproduciendo (para guardar «Continuar viendo» al volver del reproductor) */
object NatPlay {
    class Pending(val item: NatDb.Item?, val queue: List<Triple<String, String, String>>, val live: Boolean, val from: Int = 0)
    var pending: Pending? = null
    var launch: ((Intent) -> Unit)? = null
    val tick = mutableIntStateOf(0)
}

private val BG get() = NatTheme.base
private val ACCENT get() = NatTheme.accent
private val TABS = listOf("Inicio", "En vivo", "Películas", "Series", "Buscar", "Mi lista")
/** Menú lateral: lo de todos los días. El resto está en «Más», por grupos */
private val NAV = listOf(NavIt("0", "Inicio", Ic.home), NavIt("4", "Buscar", Ic.search), NavIt("1", "En vivo", Ic.live), NavIt("2", "Películas", Ic.movie), NavIt("3", "Series", Ic.series),
    NavIt("5", "Mi lista", Ic.heart), NavIt("more", "Más", Ic.more), NavIt("settings", "Ajustes", Ic.sliders))
private val MORE = listOf(
    "Ver" to listOf(NavIt("tag:${Cls.NOVELA}", "Novelas", Ic.novela), NavIt("tag:${Cls.ANIME}", "Anime", Ic.anime), NavIt("tag:${Cls.DORAMA}", "K-drama", Ic.dorama),
        NavIt("tag:${Cls.KIDS}", "Infantil", Ic.kids), NavIt("tag:${Cls.DOCU}", "Documentales", Ic.docu), NavIt("plat", "Plataformas", Ic.star), NavIt("adult", "+18", Ic.lock)),
    "Escuchar" to listOf(NavIt("music", "Música", Ic.music), NavIt("podcast", "Podcast", Ic.podcast), NavIt("radio", "Radio", Ic.radio)),
    "En internet" to listOf(NavIt("yt", "YouTube", Ic.playLine), NavIt("st:twitch", "Twitch", Ic.live), NavIt("st:kick", "Kick", Ic.live), NavIt("browser", "Navegador", Ic.globe)),
    "Jugar y seguir" to listOf(NavIt("games", "Juegos", Ic.games), NavIt("hist", "Historial", Ic.clock)))

/** Pantalla «Más»: las demás secciones. El control entra en la última que abriste */
@Composable
private fun MoreScreen(kids: Boolean, last: String, onPick: (String) -> Unit, onBack: () -> Unit) {
    val groups = remember(kids) { MORE.map { (t, l) -> t to l.filter { !kids || it.key != "adult" } } }
    val fr = remember { FocusRequester() }
    val start = if (groups.any { g -> g.second.any { it.key == last } }) last else groups[0].second[0].key
    BackHandler { onBack() }
    LaunchedEffect(Unit) { kotlinx.coroutines.delay(60); try { fr.requestFocus() } catch (_: Exception) {} }
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(top = 18.dp, end = 24.dp, bottom = 16.dp)) {
        Text("Más secciones", color = Color.White, fontSize = 26.sp, fontWeight = FontWeight.Black)
        groups.forEach { (t, l) ->
            Text(t, color = Color(0xFFB8B0A8), fontSize = 14.sp, fontWeight = FontWeight.Bold, modifier = Modifier.padding(top = 14.dp, bottom = 8.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) { l.forEach { n -> MoreTile(n, if (n.key == start) Modifier.focusRequester(fr) else Modifier) { onPick(n.key) } } }
        }
    }
}

/** Abre una sección de la app (Música, Juegos…) con el mismo perfil; al volver al Inicio regresa aquí */
private fun openWeb(ctx: android.content.Context, k: String, pid: String) {
    val act = k.substringBefore('|'); val arg = k.substringAfter('|', "")
    NatActivity.webLite = true
    val u = android.net.Uri.parse("mivibra://go?act=" + android.net.Uri.encode(act) + "&arg=" + android.net.Uri.encode(arg) + "&pid=" + android.net.Uri.encode(pid))
    ctx.startActivity(Intent(Intent.ACTION_VIEW, u, ctx, co.mivibra.tv.MainActivity::class.java))
}

@OptIn(ExperimentalTvMaterial3Api::class)
@Composable
private fun NatApp(onClose: () -> Unit) {
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    var tab by rememberSaveable { mutableIntStateOf(0) }
    var loading by remember { mutableStateOf("") }
    var errors by remember { mutableStateOf(listOf<String>()) }
    var ver by remember { mutableIntStateOf(0) }          // sube cuando termina de cargar: las filas se vuelven a leer
    var series by remember { mutableStateOf<NatDb.Item?>(null) }
    var detail by remember { mutableStateOf<NatDb.Item?>(null) }
    var coll by remember { mutableStateOf<String?>(null) }
    var lastMore by remember { mutableStateOf("") }
    val tick by NatPlay.tick

    val profiles = remember { Profiles.all(ctx) }
    var who by remember { mutableStateOf(if (profiles.size <= 1) profiles.firstOrNull() ?: Profiles.P("", "", false, "", "") else Profiles.recent(ctx, profiles)) }
    var adult by remember { mutableStateOf(false) }
    var afterAdult by remember { mutableStateOf<String?>(null) }
    var askAdult by remember { mutableStateOf(false) }
    var askCreate by remember { mutableStateOf(false) }
    fun reload(force: Boolean, show: Boolean = false) {
        if (NatLoader.busy) { if (force) android.widget.Toast.makeText(ctx, "Ya se están actualizando tus listas", android.widget.Toast.LENGTH_SHORT).show(); return }
        scope.launch {
            loading = "Preparando…"
            // Lo primero que llega ya se muestra (no espera a que terminen todas las listas)
            // Si ya había contenido no se redibuja nada al terminar (antes la pantalla se reiniciaba sola mientras la usabas)
            val had = io(0) { NatDb.get(ctx).let { d -> d.count(NatDb.MOVIE) + d.count(NatDb.LIVE) + d.count(NatDb.SERIES) } } > 0
            var first = !had || show; var lastPart = 0L
            // Con contenido guardado todo aparece de una vez y la actualización va por detrás, sin avisos en pantalla
            if (had && !force) loading = ""
            NatLoader.onPart = { scope.launch {
                val now = System.currentTimeMillis()
                // Lo demás entra solo si llevas un momento sin tocar el control y estás en el Inicio (no se mueve nada mientras navegas)
                if (first || (!had && now - lastPart > 10_000 && now - LastFocus.at > 5000 && tab == 0 && coll == null && detail == null && series == null)) { first = false; lastPart = now; NatLoader.gen++; NatLoader.changed(ctx); ver++ } } }
            errors = io(listOf("No se pudieron actualizar las listas")) { NatLoader.load(ctx, force) { t -> scope.launch { if (!had || force) loading = t } } }.let { e -> if (had && !force) emptyList() else e }
            NatLoader.onPart = null
            loading = ""; if (!had || force || show) ver++
            // La guía va después, sin apurar: las filas ya se pueden usar
            if (io(false) { NatEpg.stale(ctx) }) io(Unit) { NatEpg.load(ctx) { } }
        }
    }
    // Categorías automáticas: se marcan una vez por título en segundo plano; al terminar aparecen las filas
    LaunchedEffect(ver) { withContext(Dispatchers.IO) { try { NatLoader.importWebFavs(ctx) } catch (_: Exception) {} }; NatPlay.tick.intValue++
        val n = withContext(Dispatchers.IO) { try { NatDb.get(ctx).ensureGen() } catch (_: Exception) { 0 } }; if (n > 0) { NatLoader.changed(ctx); NatLoader.keyVer.intValue++ } }
    LaunchedEffect(Unit) { if (io(false) { NatLoader.needsLoad(ctx) }) reload(false) else if (io(false) { NatEpg.stale(ctx) }) io(Unit) { NatEpg.load(ctx) { } } }
    // Lista agregada, cambiada o quitada desde el celular con la TV abierta: se lee de una vez
    LaunchedEffect(NatLoader.listsVer.intValue) { if (NatLoader.listsVer.intValue > 0) { kotlinx.coroutines.delay(2500); while (NatLoader.busy) kotlinx.coroutines.delay(2000); if (io(false) { NatLoader.needsLoad(ctx) }) reload(false, true) }
        if (io(false) { NatLoader.prune(ctx) }) ver++
        kotlinx.coroutines.delay(200_000); if (io(false) { NatLoader.prune(ctx) }) ver++ }
    // Perfil elegido: qué se ve (infantil / +18) y de quién son Continuar viendo y Mi lista
    LaunchedEffect(who, adult) { val w = who ?: return@LaunchedEffect; NatDb.get(ctx).pid = w.id; NatDb.get(ctx).kidsOnly = w.kids; NatDb.get(ctx).adultOk = adult && !w.kids; ver++ }
    if (who == null) {
        MaterialTheme(colorScheme = darkColorScheme(primary = ACCENT, surface = BG, background = BG)) {
            ProfilePicker(profiles, Profiles.current(ctx), onPick = { who = it; Profiles.setCurrent(ctx, it.id); Profiles.markPicked(ctx) }, onClose = onClose)
        }
        return
    }
    val me = who!!
    // El perfil se fija antes de dibujar (así lo guardado de este perfil sale en el primer cuadro)
    NatDb.get(ctx).let { d -> d.pid = me.id; d.kidsOnly = me.kids; d.adultOk = adult && !me.kids }

    // Atrás desde una sección de «Más» vuelve a «Más»; desde una plataforma, a Plataformas
    val collBack: () -> Unit = { val c = coll; coll = if (c != null && c.startsWith("plat:")) "plat" else if (c != null && MORE.any { g -> g.second.any { it.key == c } }) "more" else null }
    // Atrás en el Inicio sale de la app (antes dejaba ver la versión normal que está detrás)
    val act = ctx as? android.app.Activity
    BackHandler(enabled = true) { if (coll != null) collBack() else if (series != null) series = null else if (detail != null) detail = null else if (tab != 0) tab = 0 else act?.moveTaskToBack(true) }
    val go: (NatDb.Item) -> Unit = { if (detail == null && series == null) LastFocus.back = LastFocus.cur; open(ctx, it, onSeries = { s -> series = s }, onMovie = { m -> detail = m }) }

    val navFirst = remember { FocusRequester() }
    LaunchedEffect(Unit) { kotlinx.coroutines.delay(80); try { navFirst.requestFocus() } catch (_: Exception) {} }
    // Al cerrar una ficha el control vuelve a la tarjeta desde donde se abrió
    LaunchedEffect(detail, series) { if (detail == null && series == null) LastFocus.back?.let { f -> LastFocus.back = null; kotlinx.coroutines.delay(60); try { f.requestFocus() } catch (_: Exception) {} } }
    MaterialTheme(colorScheme = darkColorScheme(primary = ACCENT, surface = BG, background = BG)) {
        Box(Modifier.fillMaxSize().background(BG).background(Brush.radialGradient(listOf(ACCENT.copy(alpha = .16f), Color.Transparent), center = androidx.compose.ui.geometry.Offset(200f, 0f), radius = 1100f))) {
            Row(Modifier.fillMaxSize()) {
                val pick: (String) -> Unit = { k ->
                    More.cur.value = null
                    if (MORE.any { g -> g.second.any { it.key == k } }) lastMore = k
                    when {
                        k == "browser" -> ctx.startActivity(Intent(ctx, BrowserActivity::class.java))
                        k == "adult" -> when {
                            me.kids -> {}
                            // Primero hay que crear el usuario +18 y su PIN: en los Ajustes de esta versión (no en la anterior)
                            Profiles.adultPin(ctx).isBlank() -> askCreate = true
                            adult -> coll = "adult"
                            else -> { afterAdult = "adult"; askAdult = true }
                        }
                        k.toIntOrNull() != null -> { coll = null; tab = k.toInt() }
                        else -> coll = k
                    }
                }
                LaunchedEffect(Unit) { NatUpdate.ready.value = io(false) { (NatUpdate.latest()?.n ?: 0) > co.mivibra.tv.BuildConfig.VERSION_CODE } }
                SideBar(NAV, sel = coll?.let { c -> if (c == "settings") c else "more" } ?: tab.toString(), onPick = { pick(it.key) }, first = navFirst, dot = if (NatUpdate.ready.value) "settings" else "")
                // Al abrir una sección desde «Más» el control entra en ella (la tarjeta que tocaste ya no está)
                val body = remember { FocusRequester() }
                var bodyFoc by remember { mutableStateOf(false) }
                LaunchedEffect(coll) { if (coll != null && coll != "more" && coll != "settings") for (n in 0 until 8) { kotlinx.coroutines.delay(100); if (bodyFoc) break; try { body.requestFocus() } catch (_: Exception) {} } }
                Column(Modifier.fillMaxSize().padding(start = 24.dp)) {
                    // Arriba: título de la sección, +18, actualizar, abrir así y el perfil con su foto
                    if (coll != "more") Row(Modifier.fillMaxWidth().padding(top = 18.dp, end = 30.dp, bottom = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                        if (tab == 0 && coll == null) Greeting(me.name) else Text(if (coll != null) "" else TABS.getOrElse(tab) { "" }, color = Color.White, fontSize = 26.sp, fontWeight = FontWeight.Black)
                        Spacer(Modifier.weight(1f))
                        // Con +18 abierto, este candado lo vuelve a cerrar
                        if (!me.kids && adult) RoundIc(Ic.lock, true) { adult = false; if (coll == "adult") coll = null }
                        RoundIc(Ic.refresh) { reload(true) }
                        Spacer(Modifier.width(8.dp))
                        ProfileChip(me.name, me.avatar, if (profiles.size > 1) ({ who = null; adult = false }) else null)
                    }
                    if (loading.isNotBlank()) Text(loading, color = Color(0xFFB8BCC4), fontSize = 14.sp, modifier = Modifier.padding(vertical = 2.dp))
                    // Un solo aviso corto (antes cada lista caída ocupaba una línea y tapaba todo)
                    if (errors.isNotEmpty() && loading.isBlank()) Text((if (errors.size == 1) errors[0] else "${errors.size} listas no respondieron") + " · se usa lo último guardado", color = Color(0xFFFFB13D), fontSize = 13.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    val kv = NatLoader.keyVer.intValue
                    // Solo se olvida lo leído si cambió de verdad (listas nuevas, clave, perfil); al volver de Música/Juegos sigue ahí
                    val sig = "${NatLoader.gen}|$kv|${me.id}|$adult"
                    remember(sig) { if (Mem.sig != sig) { Mem.m.clear(); Mem.sig = sig }; 0 }
                    Box(Modifier.fillMaxSize().onFocusChanged { bodyFoc = it.hasFocus }.focusRequester(body).focusGroup()) { key(ver, kv) {
                        val ck = coll
                        val more = More.cur.value
                        if (more != null) MoreGrid(more, go) { More.cur.value = null } else
                        if (ck == "more") MoreScreen(me.kids, lastMore, onPick = pick, onBack = { coll = null; try { navFirst.requestFocus() } catch (_: Exception) {} }) else
                        if (ck == "settings") SettingsScreen(me.id, onReload = { reload(true) }, onBack = collBack) else
                        if (ck == "music") MusicScreen(me.id, onBack = collBack) else if (ck == "podcast") PodcastScreen(onBack = collBack) else if (ck == "games") GamesScreen(me.id, onBack = collBack) else
                        if (ck == "yt") YouTubeScreen(onBack = collBack) else if (ck != null && ck.startsWith("st:")) StreamsScreen(ck.removePrefix("st:"), onBack = collBack) else if (ck == "adult") AdultScreen(onOpen = go, onBack = collBack) else if (ck == "radio") RadioScreen(onBack = collBack) else if (ck == "hist") HistoryScreen(onOpen = go, onBack = collBack) else if (ck != null) CollectionScreen(ck, onOpen = go, onKey = { coll = it }, onBack = collBack) else when (tab) {
                            0 -> run { HomeScreen(onOpen = go, onPlay = { m -> play(ctx, listOf(Triple(m.url, m.name, m.grp)), 0, false, m) }, onExplore = { k ->
                                when { k.startsWith("web:") -> openWeb(ctx, k.removePrefix("web:"), me.id); k.startsWith("tab:") -> { coll = null; tab = k.removePrefix("tab:").toInt() }; else -> coll = k } }) }
                            1 -> LiveScreen(onOpen = go)
                            2 -> KindScreen(NatDb.MOVIE, onOpen = go)
                            3 -> KindScreen(NatDb.SERIES, onOpen = go)
                            4 -> SearchScreen(onOpen = go)
                            else -> key(tick) { FavScreen(onOpen = go) }
                        }
                    } }
                }
            }
            detail?.let { DetailScreen(it, onClose = { detail = null }, onOpen = { x -> detail = null; go(x) }) }
            if (askCreate) AdultCreateDialog(onDone = { askCreate = false; adult = true; coll = "adult" }, onCancel = { askCreate = false })
            if (askAdult) PinDialog("PIN +18", Profiles.adultPin(ctx), onOk = { askAdult = false; adult = true; afterAdult?.let { coll = it }; afterAdult = null }, onCancel = { askAdult = false; afterAdult = null })
            series?.let { SeriesScreen(it, onClose = { series = null }) }
        }
    }
}

@OptIn(ExperimentalTvMaterial3Api::class)
@Composable
private fun Pill(text: String, selected: Boolean, modifier: Modifier = Modifier, onClick: () -> Unit) {
    var foc by remember { mutableStateOf(false) }
    Surface(
        onClick = onClick,
        modifier = modifier.padding(end = 8.dp).onFocusChanged { foc = it.isFocused },
        shape = ClickableSurfaceDefaults.shape(RoundedCornerShape(50)),
        colors = ClickableSurfaceDefaults.colors(
            containerColor = if (selected) Color(0x33FFFFFF) else Color.Transparent,
            contentColor = Color.White, focusedContainerColor = Color.White, focusedContentColor = Color.Black),
        scale = ClickableSurfaceDefaults.scale(focusedScale = 1.0f)
    ) { Text(text, color = if (foc) Color.Black else Color.White, fontSize = 15.sp, fontWeight = FontWeight.Bold, modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp)) }
}

// ---------------- Inicio: filas por categoría (cada fila se lee de la base solo cuando aparece) ----------------
@Composable
private fun HomeScreen(onOpen: (NatDb.Item) -> Unit, onPlay: (NatDb.Item) -> Unit, onExplore: (String) -> Unit) {
    val ctx = LocalContext.current
    val rows0 = memo<List<Triple<Int, String, String>>?>("home:rows", null) {
        run {
            // Orden del Inicio: lo tuyo, estrenos, recién agregado, secciones (anime, doramas…), categorías y canales
            val db = NatDb.get(ctx); val out = ArrayList<Triple<Int, String, String>>()
            if (db.favs().isNotEmpty()) out.add(Triple(-2, "", "Mi lista"))
            if (db.estrenos(NatDb.MOVIE, 1).isNotEmpty()) out.add(Triple(-3, "", "Películas de estreno"))
            if (db.estrenos(NatDb.SERIES, 1).isNotEmpty()) out.add(Triple(-4, "", "Series de estreno"))
            if (db.count(NatDb.MOVIE) > 0) out.add(Triple(NatDb.MOVIE, "", "Películas recién agregadas"))
            if (db.count(NatDb.SERIES) > 0) out.add(Triple(NatDb.SERIES, "", "Series recién agregadas"))
            listOf(Cls.ANIME to "Anime", Cls.DORAMA to "K-drama", Cls.NOVELA to "Novelas", Cls.KIDS to "Para los niños", Cls.DOCU to "Documentales").forEach { (t, n) ->
                if (db.byTag(t, 1).isNotEmpty()) out.add(Triple(-100 - t, "", n)) }
            val mg = db.groups(NatDb.MOVIE).filter { it.first != "Otros" }.take(10); val sg = db.groups(NatDb.SERIES).filter { it.first != "Otros" }.take(8)
            val n = maxOf(mg.size, sg.size)
            for (i in 0 until n) {
                mg.getOrNull(i)?.let { out.add(Triple(NatDb.MOVIE, it.first, "Películas · " + it.first)) }
                sg.getOrNull(i)?.let { out.add(Triple(NatDb.SERIES, it.first, "Series · " + it.first)) }
            }
            db.groups(NatDb.LIVE).take(6).forEach { out.add(Triple(NatDb.LIVE, it.first, "En vivo · " + it.first)) }
            out
        }
    }
    val picks = memo("home:hero", emptyList<NatDb.Item>()) { NatHero.picks(ctx) }
    val rows = rows0 ?: return            // todavía leyendo: nada de «no hay contenido»
    if (rows.isEmpty()) { Empty(); return }
    // Con el foco en el destacado la pantalla se queda arriba (antes se bajaba y cortaba la sinopsis)
    val homeList = androidx.compose.foundation.lazy.rememberLazyListState()
    val hs = rememberCoroutineScope()
    LazyColumn(state = homeList, contentPadding = PaddingValues(bottom = 60.dp)) {
        if (picks.isNotEmpty()) item(key = "hero") { Hero(picks, onOpen, onPlay, onFocus = { hs.launch { kotlinx.coroutines.delay(30); homeList.animateScrollToItem(0) } }) }
        item(key = "cont") { ContinueRow() }
        item(key = "sug") { FetchRow("Sugerido para ti", onOpen) { n -> NatDb.get(ctx).suggested(n) } }
        item(key = "t10m") { Top10Row(false, onOpen) }
        item(key = "t10s") { Top10Row(true, onOpen) }
        item(key = "live") { LiveRow(onExplore, onOpen) }
        items(rows, key = { it.first.toString() + "|" + it.second + "|" + it.third }) { (kind, grp, title) -> CatRow(kind, grp, title, onOpen) }
    }
}

@Composable
private fun Empty() {
    Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
        Text("Todavía no hay contenido. Si acabas de abrir esta versión, espera a que termine de cargar tus listas.", color = Color(0xFFB8BCC4), fontSize = 18.sp, modifier = Modifier.padding(60.dp))
    }
}

/** Fila que se lee cuando aparece. Mientras carga ocupa su sitio (antes medía cero y la pantalla pedía las 40 filas a la vez: por eso se
 *  trababa al abrir) y el control puede pasar por ella: al llegar los títulos queda en el primero, y si está vacía sigue a la de abajo. */
@Composable
private fun LoadRow(title: String, items: List<NatDb.Item>?, more: (() -> Unit)? = null, card: @Composable (NatDb.Item, Modifier) -> Unit) {
    val fm = androidx.compose.ui.platform.LocalFocusManager.current
    val first = remember { FocusRequester() }
    var here by remember { mutableStateOf(false) }
    var shown by remember { mutableStateOf(items) }
    var take by remember { mutableStateOf(false) }
    LaunchedEffect(items, here) {
        if (items == null || shown != null) return@LaunchedEffect
        if (here && items.isEmpty()) {
            // Fila vacía con el control encima: primero pasa a otra y solo entonces desaparece (si no, el control saltaba al menú)
            kotlinx.coroutines.delay(50)
            try { if (!fm.moveFocus(androidx.compose.ui.focus.FocusDirection.Down)) fm.moveFocus(androidx.compose.ui.focus.FocusDirection.Up) } catch (_: Exception) {}
            return@LaunchedEffect
        }
        take = here; shown = items
    }
    LaunchedEffect(take) { if (take) { for (n in 0 until 5) { kotlinx.coroutines.delay(30); if (try { first.requestFocus(); true } catch (_: Exception) { false }) break }; take = false } }
    val l = shown
    if (l == null) {
        Column(Modifier.padding(top = 14.dp).fillMaxWidth().height(250.dp).onFocusChanged { here = it.isFocused }.focusable()) {
            Text(title, color = Color(if (here) 0xFFFFFFFF else 0x66FFFFFF), fontSize = 19.sp, fontWeight = FontWeight.Bold, modifier = Modifier.padding(start = 2.dp)) }
        return
    }
    if (l.isEmpty()) return
    Column(Modifier.padding(top = 14.dp)) {
        Text(title, color = Color.White, fontSize = 19.sp, fontWeight = FontWeight.Bold, modifier = Modifier.padding(start = 2.dp, bottom = 8.dp))
        LazyRow(contentPadding = PaddingValues(start = 2.dp, end = 30.dp, top = 6.dp, bottom = 6.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            itemsIndexed(l, key = { _, it -> it.id }) { i, x -> card(x, if (i == 0) Modifier.focusRequester(first) else Modifier) }
            // Al final de cada fila: ver todo lo de esa categoría en cuadrícula
            if (more != null && l.size >= ROW) item(key = "all") { Pill("Ver más ›", false) { more() } }
        }
    }
}

@Composable
private fun CatRow(kind: Int, grp: String, title: String, onOpen: (NatDb.Item) -> Unit) {
    val ctx = LocalContext.current
    var got by remember { mutableStateOf<List<NatDb.Item>?>(null) }
    val t = if (kind == -1 || kind == -2) NatPlay.tick.intValue else 0   // Mi lista y Continuar viendo se actualizan solos
    LaunchedEffect(kind, grp, t) {
        got = io(emptyList()) { val db = NatDb.get(ctx); when { kind == -1 -> db.progress(30).map { it.item }; kind == -2 -> db.favs(); kind == -3 -> db.estrenos(NatDb.MOVIE, 30); kind == -4 -> db.estrenos(NatDb.SERIES, 30)
            kind <= -100 -> db.byTag(-100 - kind, 30); grp.isEmpty() -> db.latest(kind, 30); else -> db.byGroup(kind, grp, 30) } }
    }
    LoadRow(title, got) { x, m -> if (kind == -1) Poster(x, { resume(ctx, x) }, m) else Poster(x, onOpen, m) }
}

// ---------------- Tarjeta ----------------
@OptIn(ExperimentalTvMaterial3Api::class)
@Composable
private fun Poster(it: NatDb.Item, onOpen: (NatDb.Item) -> Unit, modifier: Modifier = Modifier) {
    // Como la app: carátula y abajo el nombre con «año · tipo» (canales: número y categoría)
    val live = it.kind == NatDb.LIVE
    val w = if (live) 168.dp else 112.dp; val h = if (live) 94.dp else 168.dp
    val ctx = LocalContext.current
    var img by remember(it.id) { mutableStateOf(it.logo) }
    if (img.isBlank() && !live) LaunchedEffect(it.id) { io(null) { NatTmdb.info(ctx, it) }?.poster?.takeIf { p -> p.isNotBlank() }?.let { p -> img = p } }
    // Al detenerte sobre la carátula se adelantan sus enlaces: al abrirla ya están
    var foc by remember { mutableStateOf(false) }
    if (foc && it.kind == NatDb.MOVIE && !Rules.adult(it.grp) && it.url.startsWith("stremio:")) LaunchedEffect(it.id) { kotlinx.coroutines.delay(700); io(Unit) { NatStremio.warm(ctx, it.url) } }
    val year = Regex("\\((19|20)\\d{2}\\)").find(it.name)?.value?.trim('(', ')')
    val sub = if (live) it.grp else listOfNotNull(year, if (it.kind == NatDb.SERIES) "Serie" else "Película").joinToString(" · ")
    Surface(
        onClick = { onOpen(it) },
        modifier = modifier.width(w).backHere().onFocusChanged { f -> foc = f.isFocused },
        shape = ClickableSurfaceDefaults.shape(RoundedCornerShape(14.dp)),
        colors = ClickableSurfaceDefaults.colors(containerColor = Color(0x12FFFFFF), focusedContainerColor = Color(0x26FFFFFF)),
        border = ClickableSurfaceDefaults.border(border = Border(androidx.compose.foundation.BorderStroke(1.dp, Color(0x1AFFFFFF))),
            focusedBorder = Border(androidx.compose.foundation.BorderStroke(3.dp, ACCENT))),
        scale = ClickableSurfaceDefaults.scale(focusedScale = 1.06f)
    ) {
        Column {
            Box(Modifier.fillMaxWidth().height(h).background(Color(0xFF1A1C21))) {
                Text(NatTmdb.clean(it.name).first, color = Color(0xFF8A8F98), fontSize = 11.sp, maxLines = 3, modifier = Modifier.align(Alignment.Center).padding(6.dp))
                if (img.isNotBlank()) AsyncImage(
                    model = ImageRequest.Builder(ctx).data(img).size(if (live) 300 else 220, if (live) 168 else 330).crossfade(false).build(),
                    contentDescription = it.name, contentScale = if (live) ContentScale.Fit else ContentScale.Crop,
                    modifier = Modifier.fillMaxSize().then(if (live) Modifier.padding(12.dp) else Modifier))
            }
            Column(Modifier.padding(horizontal = 8.dp, vertical = 6.dp)) {
                Text(if (live) it.name else NatTmdb.clean(it.name).first, color = Color.White, fontSize = 11.sp, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                Text(sub, color = Color(0xFFA39C94), fontSize = 10.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
        }
    }
}

// ---------------- Películas / Series / En vivo: categorías a la izquierda y cuadrícula paginada ----------------
@OptIn(ExperimentalTvMaterial3Api::class)
@Composable
private fun KindScreen(kind: Int, onOpen: (NatDb.Item) -> Unit) {
    // Como la app: una fila de carátulas por categoría (estrenos y recién agregadas primero); «Ver todo» abre la cuadrícula
    val ctx = LocalContext.current
    var all by remember(kind) { mutableStateOf<String?>(null) }
    var finding by remember(kind) { mutableStateOf(false) }
    if (finding) { SectionSearch(if (kind == NatDb.SERIES) "series" else "películas", { q -> NatDb.get(ctx).search(q, 200, kind) }, onOpen, kind = kind) { finding = false }; return }
    val a = all
    if (a != null) { BackHandler { all = null }; GroupGrid(kind, a, onOpen, onBack = { all = null }); return }
    // El buscador va siempre arriba (aunque las categorías sigan cargando)
    Column(Modifier.fillMaxSize()) {
    Row(Modifier.padding(top = 4.dp)) { Pill("🔍 Buscar en " + (if (kind == NatDb.SERIES) "series" else "películas"), false) { finding = true } }
    val g = memo<List<Pair<String, Int>>?>("groups:$kind", null) { NatDb.get(ctx).groups(kind) } ?: return@Column
    if (g.isEmpty()) { Empty(); return@Column }
    val autos = (memo<List<Pair<String, Int>>?>("autos:$kind", null) { NatDb.get(ctx).autos(kind, 0) } ?: return@Column).map { it.first }.toSet()
    LazyColumn(contentPadding = PaddingValues(bottom = 60.dp)) {
        item(key = "est") { FetchRow("De estreno", onOpen, ck = "k$kind:est") { n -> NatDb.get(ctx).estrenos(kind, n) } }
        item(key = "new") { FetchRow("Recién agregadas", onOpen, ck = "k$kind:new") { n -> NatDb.get(ctx).latest(kind, n) } }
        // Categorías automáticas (géneros y décadas) antes de las de la lista; las vacías no se muestran
        items(NatDb.AUTO.filter { it.name in autos }, key = { "auto:" + it.name }) { a -> FetchRow(a.name, onOpen, ck = "k$kind:a:${a.name}") { n -> NatDb.get(ctx).byAuto(a, kind, 0, n) } }
        items(g, key = { it.first }) { (name, n) -> FetchRow("$name · $n", onOpen, onAll = { all = name }, ck = "k$kind:g:$name") { n -> NatDb.get(ctx).byGroup(kind, name, n, 0, "year") } }
    }
    }
}

@Composable
private fun GroupGrid(kind: Int, grp: String, onOpen: (NatDb.Item) -> Unit, onBack: () -> Unit) {
    val ctx = LocalContext.current
    var items by remember(grp) { mutableStateOf<List<NatDb.Item>>(emptyList()) }
    var order by remember(grp) { mutableStateOf("year") }
    var limit by remember(grp, order) { mutableIntStateOf(120) }
    LaunchedEffect(grp, limit, order) { items = io(items) { NatDb.get(ctx).byGroup(kind, grp, limit, 0, order) } }
    Column(Modifier.fillMaxSize()) {
        Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(bottom = 8.dp)) {
            Pill("‹ Volver", false) { onBack() }
            Text(grp, color = Color.White, fontSize = 22.sp, fontWeight = FontWeight.Black, modifier = Modifier.padding(start = 8.dp, end = 16.dp))
            // Filtro de orden: lo más reciente primero (por año), recién agregadas, A-Z o como viene la lista
            if (kind != NatDb.LIVE) listOf("year" to "Más recientes", "new" to "Recién agregadas", "az" to "A-Z", "" to "Como viene").forEach { (k, t) -> Pill(t, order == k) { order = k } }
        }
        LazyVerticalGrid(GridCells.Adaptive(if (kind == NatDb.LIVE) 160.dp else 112.dp), Modifier.fillMaxSize(),
            contentPadding = PaddingValues(end = 30.dp, bottom = 60.dp, top = 4.dp), horizontalArrangement = Arrangement.spacedBy(12.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
            itemsIndexed(items, key = { _, it -> it.id }) { i, it ->
                if (i == items.size - 20 && items.size >= limit) LaunchedEffect(limit) { limit += 120 }
                Poster(it, onOpen)
            }
        }
    }
}

// ---------------- Buscar ----------------
@Composable
private fun SearchScreen(onOpen: (NatDb.Item) -> Unit) {
    val ctx = LocalContext.current
    var q by rememberSaveable { mutableStateOf(ctx.getSharedPreferences("nat", 0).getString("q", "").orEmpty()) }
    var res by remember { mutableStateOf<List<NatDb.Item>>(emptyList()) }
    var add by remember { mutableStateOf<List<NatDb.Item>?>(null) }
    LaunchedEffect(q) {
        kotlinx.coroutines.delay(120)
        ctx.getSharedPreferences("nat", 0).edit().putString("q", q).apply()
        res = if (q.trim().length < 2) emptyList() else io(emptyList()) { NatDb.get(ctx).search(q) }
        // También en tus addons (lo que no está en sus primeras páginas), un poco después para no frenar al escribir
        add = null
        if (q.trim().length >= 3) { val have = res.map { NatTmdb.clean(it.name).first.lowercase() }.toSet()
            // Cada addon aparece apenas responde
            withContext(Dispatchers.IO) { val f = { l: List<NatDb.Item> -> l.filter { NatTmdb.clean(it.name).first.lowercase() !in have } }
                // Al instante lo que tus addons ya habían encontrado; lo nuevo se suma al final
                val old = f(NatStremio.found(ctx, q.trim())); if (isActive && old.isNotEmpty()) add = old
                kotlinx.coroutines.delay(130)
                val l = try { NatStremio.search(ctx, q.trim(), -1, { isActive }) { p -> if (isActive) NatStremio.join(old, f(p)).let { x -> if (x.isNotEmpty()) add = x } } } catch (_: Exception) { emptyList() }
                if (isActive) add = NatStremio.join(old, f(l)) } }
    }
    // Con el control remoto: el cuadro recibe el foco al entrar y OK abre el teclado (antes no se podía escribir)
    val fr = remember { FocusRequester() }
    val kb = androidx.compose.ui.platform.LocalSoftwareKeyboardController.current
    val fm = androidx.compose.ui.platform.LocalFocusManager.current
    var foc by remember { mutableStateOf(false) }
    LaunchedEffect(Unit) { kotlinx.coroutines.delay(150); try { fr.requestFocus(); if (q.isEmpty()) kb?.show() } catch (_: Exception) {} }
    Column(Modifier.fillMaxSize().padding(horizontal = 40.dp, vertical = 10.dp)) {
        BasicTextField(q, { q = it }, singleLine = true, cursorBrush = SolidColor(ACCENT),
            textStyle = androidx.compose.ui.text.TextStyle(color = Color.White, fontSize = 22.sp),
            keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
            keyboardActions = androidx.compose.foundation.text.KeyboardActions(onSearch = { kb?.hide(); fm.moveFocus(androidx.compose.ui.focus.FocusDirection.Down) }),
            modifier = Modifier.fillMaxWidth().focusRequester(fr).onFocusChanged { foc = it.isFocused }
                .onPreviewKeyEvent { e ->
                    val k = e.nativeKeyEvent
                    if (k.action == android.view.KeyEvent.ACTION_UP && (k.keyCode == android.view.KeyEvent.KEYCODE_DPAD_CENTER || k.keyCode == android.view.KeyEvent.KEYCODE_ENTER || k.keyCode == android.view.KeyEvent.KEYCODE_NUMPAD_ENTER)) { kb?.show(); true }
                    else if (k.action == android.view.KeyEvent.ACTION_DOWN && k.keyCode == android.view.KeyEvent.KEYCODE_DPAD_DOWN) { kb?.hide(); fm.moveFocus(androidx.compose.ui.focus.FocusDirection.Down) }
                    else false }
                .border(2.dp, if (foc) ACCENT else Color.Transparent, RoundedCornerShape(12.dp))
                .background(Color(0xFF1A1C21), RoundedCornerShape(12.dp)).padding(16.dp),
            decorationBox = { inner -> if (q.isEmpty()) Text("Busca películas, series o canales…", color = Color(0xFF8A8F98), fontSize = 22.sp); inner() })
        Spacer(Modifier.height(14.dp))
        LazyVerticalGrid(GridCells.Adaptive(112.dp), Modifier.fillMaxSize(), contentPadding = PaddingValues(bottom = 60.dp),
            horizontalArrangement = Arrangement.spacedBy(12.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            itemsIndexed(res, key = { _, it -> it.id }) { _, it -> Poster(it, onOpen) }
            val ad = add
            if (!ad.isNullOrEmpty()) {
                item(span = { androidx.compose.foundation.lazy.grid.GridItemSpan(maxLineSpan) }) { Text("En tus addons", color = Color.White, fontSize = 19.sp, fontWeight = FontWeight.Bold, modifier = Modifier.padding(top = 10.dp)) }
                itemsIndexed(ad, key = { i, it -> "ad:" + it.id + "#" + i }) { _, it -> Poster(it, onOpen) }
            }
            if (res.isEmpty() && ad != null && ad.isEmpty() && q.trim().length >= 3)
                item(span = { androidx.compose.foundation.lazy.grid.GridItemSpan(maxLineSpan) }) { Text("Sin resultados en tus listas ni en tus addons.", color = Color(0xFFB8BCC4), fontSize = 16.sp) }
        }
    }
}

// ---------------- Ficha de película (TMDB: fondo, sinopsis, puntuación) ----------------
@Composable
private fun useInfo(it: NatDb.Item): NatTmdb.Info? {
    val ctx = LocalContext.current
    var info by remember(it.id) { mutableStateOf<NatTmdb.Info?>(null) }
    LaunchedEffect(it.id) { info = io(null) { NatTmdb.info(ctx, it) } }
    return info
}

@Composable
private fun Backdrop(info: NatTmdb.Info?) {
    val ctx = LocalContext.current
    Box(Modifier.fillMaxSize().background(BG)) {
        // Fondo de TMDB bien visible (antes quedaba casi negro); si no hay, el póster
        val img = info?.backdrop?.ifBlank { null } ?: info?.poster?.ifBlank { null }
        if (img != null) AsyncImage(ImageRequest.Builder(ctx).data(img).size(1280, 720).crossfade(true).build(), null, Modifier.fillMaxSize(), contentScale = ContentScale.Crop, alpha = 0.8f)
        Box(Modifier.fillMaxSize().background(Brush.horizontalGradient(listOf(Color(0xF00D0E11), Color(0x990D0E11), Color(0x1A0D0E11)))))
        Box(Modifier.fillMaxSize().background(Brush.verticalGradient(listOf(Color.Transparent, Color.Transparent, Color(0xE60D0E11)))))
    }
}

private fun mins(ms: Long): String { val m = (ms / 60000).coerceAtLeast(1); return if (m >= 60) "${m / 60} h ${m % 60} min" else "$m min" }

/** Título, datos y sinopsis de una ficha */
@Composable
private fun SheetHead(title: String, facts: List<String?>, info: NatTmdb.Info?) {
    Column(Modifier.widthIn(max = 480.dp)) {
        Text(title, color = Color.White, fontSize = 38.sp, lineHeight = 42.sp, fontWeight = FontWeight.Black, maxLines = 2, overflow = TextOverflow.Ellipsis)
        val f = facts.filter { !it.isNullOrBlank() }
        if (f.isNotEmpty()) Text(f.joinToString("  ·  "), color = Color(0xFFDCE0E4), fontSize = 14.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(top = 8.dp))
        if (!info?.overview.isNullOrBlank()) Text(info!!.overview, color = Color(0xFFDCE0E4), fontSize = 14.sp, lineHeight = 21.sp, maxLines = 4, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(top = 10.dp))
        else if (NatTmdb.key(LocalContext.current).isBlank()) Text("Para ver sinopsis, actores y fondos, agrega tu clave de TMDB en Ajustes.", color = Color(0xFFFFB13D), fontSize = 13.sp, modifier = Modifier.padding(top = 10.dp))
    }
}

/** Todo en una fila: el botón principal grande y las demás acciones al lado. Calificar y Fuentes abren sus opciones debajo */
@Composable
private fun SheetActions(m: NatDb.Item, info: NatTmdb.Info?, main: String, first: FocusRequester, onMain: () -> Unit, onRestart: (() -> Unit)? = null, sources: List<NatDb.Item> = emptyList()) {
    val ctx = LocalContext.current; val scope = rememberCoroutineScope()
    var fav by remember(m.id) { mutableStateOf(false) }
    var stars by remember(m.id) { mutableIntStateOf(0) }
    var open by remember(m.id) { mutableStateOf("") }
    val rate = remember { FocusRequester() }; val srcs = remember { FocusRequester() }; val sub = remember { FocusRequester() }
    LaunchedEffect(m.id) { fav = io(false) { NatDb.get(ctx).isFav(m.id) }; stars = io(0) { NatDb.get(ctx).rating(m) } }
    LaunchedEffect(open) { if (open.isNotEmpty()) { kotlinx.coroutines.delay(50); try { sub.requestFocus() } catch (_: Exception) {} } }
    fun close() { try { (if (open == "src") srcs else rate).requestFocus() } catch (_: Exception) {}; open = "" }
    if (open.isNotEmpty()) BackHandler { close() }
    Row(Modifier.padding(top = 24.dp), verticalAlignment = Alignment.Top) {
        WhiteBtn(main, Modifier.focusRequester(first)) { onMain() }
        Spacer(Modifier.width(8.dp))
        if (onRestart != null) ActBtn(Ic.restart, "Del inicio") { onRestart() }
        ActBtn(Ic.trailer, "Tráiler") { trailer(ctx, m, info) }
        ActBtn(if (fav) Ic.check else Ic.plus, "Mi lista", fav) { scope.launch { fav = io(fav) { NatDb.get(ctx).toggleFav(m) }; NatPlay.tick.intValue++
            android.widget.Toast.makeText(ctx, if (fav) "Agregado a Mi lista" else "Quitado de Mi lista", android.widget.Toast.LENGTH_SHORT).show() } }
        ActBtn(Ic.star, if (stars > 0) "★ $stars" else "Calificar", stars > 0, Modifier.focusRequester(rate)) { if (open == "rate") close() else open = "rate" }
        if (sources.isNotEmpty()) ActBtn(Ic.series, "Fuentes · ${sources.size + 1}", false, Modifier.focusRequester(srcs)) { if (open == "src") close() else open = "src" }
    }
    if (open == "rate") Row(Modifier.padding(top = 10.dp)) {
        (1..5).forEach { n -> Pill("★".repeat(n), n == stars, if (n == (if (stars > 0) stars else 5)) Modifier.focusRequester(sub) else Modifier) { stars = n; scope.launch { io(Unit) { NatDb.get(ctx).rate(m, n) } }; close() } }
    }
    if (open == "src") Row(Modifier.padding(top = 10.dp).horizontalScroll(rememberScrollState())) {
        sources.take(8).forEachIndexed { i, s -> Pill("Fuente " + (i + 2) + (s.grp.takeIf { g -> g.isNotBlank() }?.let { g -> " · " + g.take(16) } ?: ""), false, if (i == 0) Modifier.focusRequester(sub) else Modifier) { play(ctx, listOf(Triple(s.url, s.name, s.grp)), 0, false, m) } }
    }
}

/** Tráiler oficial (o la búsqueda) en la app de YouTube */
private fun trailer(ctx: android.content.Context, m: NatDb.Item, info: NatTmdb.Info?) {
    bg {
        val id = if (info != null) NatTmdb.trailer(ctx, info) else ""
        val q = (info?.title?.ifBlank { null } ?: NatTmdb.clean(m.name).first) + " tráiler " + (info?.year ?: "")
        val u = if (id.isNotBlank()) "https://www.youtube.com/watch?v=$id" else "https://www.youtube.com/results?search_query=" + java.net.URLEncoder.encode(q, "UTF-8")
        android.os.Handler(android.os.Looper.getMainLooper()).post { try { ctx.startActivity(Intent(Intent.ACTION_VIEW, android.net.Uri.parse(u))) } catch (_: Exception) { android.widget.Toast.makeText(ctx, "Este equipo no tiene YouTube ni navegador", android.widget.Toast.LENGTH_SHORT).show() } }
    }.start()
}

/** Sin imagen de fondo de TMDB: la carátula de tu lista, a la derecha */
@Composable
private fun BoxScope.SheetPoster(m: NatDb.Item, info: NatTmdb.Info?) {
    if (info?.backdrop.isNullOrBlank() && info?.poster.isNullOrBlank() && m.logo.isNotBlank())
        AsyncImage(ImageRequest.Builder(LocalContext.current).data(m.logo).size(342, 513).build(), m.name, Modifier.align(Alignment.TopEnd).padding(top = 36.dp, end = 56.dp).size(150.dp, 225.dp).clip(RoundedCornerShape(16.dp)), contentScale = ContentScale.Crop)
}

@Composable
private fun DetailScreen(m: NatDb.Item, onClose: () -> Unit, onOpen: (NatDb.Item) -> Unit) {
    val ctx = LocalContext.current
    val info = useInfo(m)
    var prog by remember(m.id) { mutableStateOf<NatDb.Prog?>(null) }
    val tick by NatPlay.tick
    LaunchedEffect(m.id, tick) { prog = io(null) { NatDb.get(ctx).progressOf(m.id) } }
    val first = remember { FocusRequester() }
    LaunchedEffect(m.id) { kotlinx.coroutines.delay(50); try { first.requestFocus() } catch (_: Exception) {} }
    // Otras fuentes del mismo título (otra lista o calidad)
    var src by remember(m.id) { mutableStateOf<List<NatDb.Item>>(emptyList()) }
    LaunchedEffect(m.id) { src = io(emptyList()) { NatDb.get(ctx).sources(m) }.filter { s -> s.id != m.id } }
    LaunchedEffect(m.id) { io(Unit) { NatStremio.prefetch(ctx, m.url) } }
    val p = prog
    fun go(at: Long) = play(ctx, listOf(Triple(m.url, m.name, m.grp)), 0, false, m, at)
    // Atrás cierra la ficha y nada más (antes, desde Anime o Novelas, cerraba la sección y dejaba la ficha encima del Inicio)
    BackHandler { onClose() }
    Box(Modifier.fillMaxSize().keepFocus()) {
        Backdrop(info)
        Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState())) {
            Box(Modifier.fillMaxWidth()) {
                SheetPoster(m, info)
                Column(Modifier.padding(start = 44.dp, top = 36.dp)) {
                    SheetHead(info?.title?.ifBlank { null } ?: m.name, listOf(info?.year, info?.rating?.takeIf { it > 0 }?.let { "★ " + String.format("%.1f", it) }, info?.genres?.ifBlank { null } ?: m.grp), info)
                    SheetActions(m, info, if (p != null) "Continuar · min ${p.pos / 60000}" else "Reproducir", first, { go(p?.pos ?: 0) }, if (p != null) ({ go(0) }) else null, src)
                    if (p != null && p.dur > 0) {
                        Box(Modifier.padding(top = 14.dp).width(225.dp).height(4.dp).clip(RoundedCornerShape(2.dp)).background(Color(0x40FFFFFF))) { Box(Modifier.fillMaxHeight().fillMaxWidth((p.pos.toFloat() / p.dur).coerceIn(0f, 1f)).background(ACCENT)) }
                        Text("Te quedan " + mins(p.dur - p.pos), color = Color(0xFFC3C9CE), fontSize = 12.sp, modifier = Modifier.padding(top = 6.dp))
                    }
                }
            }
            // Actores y actrices, y parecidos (misma categoría)
            Column(Modifier.padding(start = 44.dp, top = 8.dp, bottom = 30.dp)) {
                FetchRow("Parecidos", onOpen, ck = "sim:" + m.id) { n -> NatDb.get(ctx).similar(m, n) }
                info?.let { CastRow(it) }
            }
        }
    }
}

// ---------------- Serie: temporadas y capítulos ----------------
@OptIn(ExperimentalTvMaterial3Api::class)
@Composable
private fun SeriesScreen(s: NatDb.Item, onClose: () -> Unit) {
    val ctx = LocalContext.current
    var eps by remember(s.id) { mutableStateOf<List<NatDb.Ep>?>(null) }
    var err by remember(s.id) { mutableStateOf("") }
    var season by remember(s.id) { mutableIntStateOf(-1) }
    val tick by NatPlay.tick
    var prog by remember(s.id) { mutableStateOf<NatDb.Prog?>(null) }
    var seen by remember(s.id) { mutableStateOf<Map<Pair<Int, Int>, NatDb.Seen>>(emptyMap()) }
    suspend fun readSeen() { val sn = io(emptyMap()) { NatDb.get(ctx).seen(s.id) }; prog = io(null) { NatDb.get(ctx).progressOf(s.id) }; seen = sn }
    LaunchedEffect(tick) { readSeen() }
    LaunchedEffect(s.id) {
        readSeen()
        try { eps = withContext(Dispatchers.IO) { NatLoader.episodes(ctx, s) } } catch (e: Exception) { err = e.message ?: "No se pudieron leer los capítulos"; eps = emptyList() }
    }
    val playBtn = remember { FocusRequester() }
    val info = useInfo(s)
    var epInfo by remember(s.id, season) { mutableStateOf<Map<Int, NatTmdb.EpInfo>>(emptyMap()) }
    LaunchedEffect(info?.id, season) { val i = info ?: return@LaunchedEffect; if (season >= 0) epInfo = io(emptyMap()) { NatTmdb.season(ctx, i, season) } }
    BackHandler { onClose() }
    LaunchedEffect(Unit) { kotlinx.coroutines.delay(120); try { playBtn.requestFocus() } catch (_: Exception) {} }
    val list = eps
    val seasons = list.orEmpty().map { it.season }.distinct()
    val shown = list.orEmpty().filter { it.season == season }
    // El capítulo que sigue: el que dejaste a medias o el siguiente al último que terminaste
    val next = remember(list, seen, prog) {
        val l = list.orEmpty(); val p = prog
        val last = seen.maxByOrNull { it.value.at }
        when {
            p != null -> l.firstOrNull { p.playTitle.startsWith("T${it.season} · E${it.ep} ") } ?: l.firstOrNull { it.url == p.playUrl }
            last != null -> { val i = l.indexOfLast { it.season == last.key.first && it.ep == last.key.second }; if (i < 0) l.firstOrNull() else if (last.value.done) l.drop(i + 1).firstOrNull { seen[it.season to it.ep]?.done != true } ?: l.firstOrNull() else l[i] }
            else -> l.firstOrNull()
        }
    }
    LaunchedEffect(next?.url) { val u = next?.url ?: return@LaunchedEffect; kotlinx.coroutines.delay(500); io(Unit) { NatStremio.prefetch(ctx, u) } }
    LaunchedEffect(list) { if (list != null && season < 0) season = next?.season ?: list.firstOrNull()?.season ?: -1 }
    fun epTitle(e: NatDb.Ep) = epInfo[e.ep]?.name?.takeIf { it.isNotBlank() && !it.matches(Regex("(?i)(episodio|episode|cap[ií]tulo) ?\\d+")) } ?: e.name.ifBlank { "Episodio ${e.ep}" }
    fun playFrom(l: List<NatDb.Ep>, i: Int, at: Long = 0) = play(ctx, l.map { Triple(it.url, s.name, "T${it.season} · E${it.ep} " + epTitle(it)) }, i, false, s, at)
    val row = androidx.compose.foundation.lazy.rememberLazyListState()
    LaunchedEffect(season, shown.size) { val i = shown.indexOfFirst { it === next }; if (i > 0) try { row.scrollToItem(i) } catch (_: Exception) {} }
    var focEp by remember(season) { mutableIntStateOf(-1) }
    Box(Modifier.fillMaxSize().keepFocus()) {
        Backdrop(info)
        Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState())) {
            Box(Modifier.fillMaxWidth()) {
                SheetPoster(s, info)
                Column(Modifier.padding(start = 44.dp, top = 33.dp)) {
                    SheetHead(info?.title?.ifBlank { null } ?: s.name, listOf(info?.year, if (seasons.isNotEmpty()) "${seasons.size} " + (if (seasons.size == 1) "temporada" else "temporadas") else null,
                        info?.rating?.takeIf { it > 0 }?.let { "★ " + String.format("%.1f", it) }, info?.genres?.ifBlank { null } ?: s.grp), info)
                    val tag = next?.let { "T${it.season} E${it.ep}" }
                    SheetActions(s, info, if (prog != null) "Continuar" + (tag?.let { " · $it" } ?: "") else if (tag != null) "Reproducir · $tag" else "Reproducir", playBtn, {
                        if (prog != null) resume(ctx, s) else if (next != null) { val l = list.orEmpty().filter { it.season == next.season }; playFrom(l, l.indexOf(next).coerceAtLeast(0)) } })
                }
            }
            when {
                list == null -> Text("Cargando capítulos…", color = Color(0xFFB8BCC4), modifier = Modifier.padding(start = 44.dp, top = 24.dp))
                list.isEmpty() -> Text(err.ifBlank { "Esta serie no tiene capítulos" }, color = Color(0xFFFFB13D), modifier = Modifier.padding(start = 44.dp, top = 24.dp))
                else -> {
                    LazyRow(Modifier.padding(top = 20.dp), contentPadding = PaddingValues(horizontal = 44.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) { items(seasons) { n -> GlassBtn("Temporada $n", n == season) { season = n } } }
                    LazyRow(state = row, contentPadding = PaddingValues(start = 44.dp, end = 44.dp, top = 14.dp, bottom = 4.dp), horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                        itemsIndexed(shown, key = { i, e -> "e" + e.season + "_" + e.ep + "_" + i }) { i, e ->
                            val ti = epInfo[e.ep]; val sn = seen[e.season to e.ep]
                            Column(Modifier.width(201.dp)) {
                                Surface(onClick = { playFrom(shown, i, if (sn != null && !sn.done) sn.pos else 0) }, modifier = Modifier.size(201.dp, 113.dp).onFocusChanged { if (it.isFocused) focEp = i },
                                    shape = ClickableSurfaceDefaults.shape(RoundedCornerShape(12.dp)),
                                    colors = ClickableSurfaceDefaults.colors(containerColor = Color(0xFF22252B), focusedContainerColor = Color(0xFF22252B)),
                                    border = ClickableSurfaceDefaults.border(focusedBorder = Border(androidx.compose.foundation.BorderStroke(3.dp, ACCENT))),
                                    scale = ClickableSurfaceDefaults.scale(focusedScale = 1.04f)) {
                                    val img = ti?.still?.ifBlank { null } ?: e.logo
                                    if (img.startsWith("http")) AsyncImage(ImageRequest.Builder(ctx).data(img).size(402, 226).build(), null, Modifier.fillMaxSize(), contentScale = ContentScale.Crop)
                                    else Text("E${e.ep}", color = Color.White, fontSize = 24.sp, fontWeight = FontWeight.Black, modifier = Modifier.align(Alignment.Center))
                                    if (sn != null) Box(Modifier.align(Alignment.BottomStart).fillMaxWidth(if (sn.done) 1f else sn.part).height(4.dp).background(ACCENT))
                                }
                                Text("${e.ep}. " + epTitle(e), color = Color.White, fontSize = 13.sp, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(top = 8.dp))
                                Text(if (sn?.done == true) "Visto" else if (sn != null && sn.dur > 0) "Te quedan " + mins(sn.dur - sn.pos) else if ((ti?.runtime ?: 0) > 0) "${ti?.runtime} min" else "", color = Color(0xFFBDBACB), fontSize = 12.sp)
                            }
                        }
                    }
                    // Sinopsis del capítulo donde está el control
                    shown.getOrNull(focEp)?.let { epInfo[it.ep]?.overview }?.takeIf { it.isNotBlank() }?.let { Text(it, color = Color(0xFFD9DCE2), fontSize = 13.sp, lineHeight = 19.sp, maxLines = 2, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(start = 44.dp, top = 8.dp).widthIn(max = 720.dp)) }
                }
            }
            Column(Modifier.padding(start = 44.dp, top = 8.dp, bottom = 36.dp)) { info?.let { CastRow(it) } }
        }
    }
}

// ---------------- Abrir: películas y canales al reproductor; series a sus capítulos ----------------
private fun open(ctx: android.content.Context, it: NatDb.Item, onSeries: (NatDb.Item) -> Unit, onMovie: (NatDb.Item) -> Unit) {
    if (it.kind == NatDb.SERIES) { onSeries(it); return }
    if (it.kind == NatDb.MOVIE) { onMovie(it); return }
    if (it.kind == NatDb.LIVE) {
        // En vivo: la cola es la categoría (arriba/abajo cambia de canal en el reproductor)
        bg {
            val db = NatDb.get(ctx)
            val g = db.byGroup(NatDb.LIVE, it.grp, 400).let { l -> if (l.any { x -> x.id == it.id }) l else listOf(it) + l }
            val idx = g.indexOfFirst { x -> x.id == it.id }.coerceAtLeast(0)
            val alts = try { db.liveAlts(it.grp) } catch (_: Exception) { emptyMap() }
            android.os.Handler(android.os.Looper.getMainLooper()).post { play(ctx, g.map { x -> Triple(x.url, x.name, x.grp) }, idx, true, null, alts = g.map { x -> alts[x.id].orEmpty() }) }
        }.start()
    }
}

/** Continuar viendo: abre justo donde quedaste (series: con los capítulos siguientes en la cola) */
private fun resume(ctx: android.content.Context, it: NatDb.Item) {
    bg {
        val p = NatDb.get(ctx).progressOf(it.id) ?: return@bg
        val main = android.os.Handler(android.os.Looper.getMainLooper())
        if (it.kind == NatDb.SERIES) {
            val eps = try { NatLoader.episodes(ctx, it) } catch (_: Exception) { emptyList() }
            val q = eps.map { e -> Triple(e.url, it.name, "T${e.season} · E${e.ep} " + e.name) }
            val idx = q.indexOfFirst { x -> x.first == p.playUrl }
            main.post { if (idx >= 0) play(ctx, q, idx, false, it, p.pos) else play(ctx, listOf(Triple(p.playUrl, it.name, p.playTitle)), 0, false, it, p.pos) }
        } else main.post { play(ctx, listOf(Triple(p.playUrl, it.name, p.playTitle)), 0, false, it, p.pos) }
    }.start()
}

private fun play(ctx: android.content.Context, q: List<Triple<String, String, String>>, index: Int, live: Boolean, item: NatDb.Item?, startMs: Long = 0, alts: List<List<String>> = emptyList()) {
    // Títulos de addons de Stremio: primero se piden sus enlaces directos a los addons instalados
    val sel = q.getOrNull(index)
    if (sel != null && sel.first.startsWith("stremio:") && ctx is android.app.Activity) { SourcePicker.open(ctx, sel, live, item, startMs); return }
    if (sel != null && sel.first.startsWith("stremio:")) {
        bg {
            val s = try { NatStremio.streams(ctx, sel.first) } catch (_: Exception) { emptyList() }
            android.os.Handler(android.os.Looper.getMainLooper()).post {
                if (s.isEmpty()) android.widget.Toast.makeText(ctx, "Ningún addon dio un enlace directo para este título", android.widget.Toast.LENGTH_LONG).show()
                else playNow(ctx, listOf(Triple(s[0], sel.second, sel.third)), 0, live, item, startMs, listOf(s.drop(1)))
            }
        }.start()
        return
    }
    playNow(ctx, q, index, live, item, startMs, alts)
}
private fun playNow(ctx: android.content.Context, q: List<Triple<String, String, String>>, index: Int, live: Boolean, item: NatDb.Item?, startMs: Long = 0, alts: List<List<String>> = emptyList()) {
    val arr = JSONArray()
    q.forEachIndexed { qi, (url, title, sub) ->
        val o = JSONObject().put("title", title).put("subtitle", sub).put("id", "nat:" + url.hashCode())
        // Si no abre, el reproductor vuelve y se busca en otras fuentes (no para lo que ya viene de esa búsqueda)
        if (!live && item != null && !NatFallback.busy) o.put("fallback", true)
        // Música y pódcast: si una canción no abre, sigue con la que viene
        if (!live && item == null && q.size > 1) o.put("skip", true)
        // Mismo canal en otras listas (sin la parte |User-Agent): si este enlace no abre, el reproductor prueba esos
        alts.getOrNull(qi)?.map { a -> a.substringBefore('|') }?.filter { a -> a.startsWith("http") && a != url.substringBefore('|') }?.distinct()?.takeIf { a -> a.isNotEmpty() }?.let { a -> o.put("alts", JSONArray(a)) }
        // Portal MAC: el reproductor pide el enlace al momento (vence en minutos)
        if (url.startsWith("stk:")) { val stk = try { JSONObject(url.substring(4)) } catch (_: Exception) { null }; o.put("url", "stalker:" + url.hashCode()).put("stk", stk).put("ua", co.mivibra.tv.Stalker.UA) }
        else if (url.contains('|')) {
            // enlace|User-Agent=…&Referer=… (lo que pide el proveedor)
            o.put("url", url.substringBefore('|'))
            url.substringAfter('|').split('&').forEach { kv -> val k = kv.substringBefore('=').lowercase(); val v = try { java.net.URLDecoder.decode(kv.substringAfter('=', ""), "UTF-8") } catch (_: Exception) { kv.substringAfter('=', "") }
                if (k == "user-agent") o.put("ua", v) else if (k == "referer" || k == "referrer") o.put("ref", v) }
        } else o.put("url", url)
        arr.put(o)
    }
    PlayerActivity.pendingRequest = JSONObject().put("queue", arr).put("index", index).put("live", live).put("startMs", startMs).toString()
    NatPlay.pending = NatPlay.Pending(item, q, live, index)
    val i = Intent(ctx, PlayerActivity::class.java)
    NatPlay.launch?.invoke(i) ?: ctx.startActivity(i)
}


// ---------------- Perfiles ----------------
object Profiles {
    data class P(val id: String, val name: String, val kids: Boolean, val pin: String, val avatar: String)
    fun all(ctx: android.content.Context): List<P> = try {
        val a = JSONArray(ctx.getSharedPreferences("nat", 0).getString("profiles", "[]"))
        (0 until a.length()).mapNotNull { a.optJSONObject(it) }.map { P(it.optString("id"), it.optString("name").ifBlank { "Perfil" }, it.optBoolean("kids"), it.optString("pin"), it.optString("avatar")) }
    } catch (_: Exception) { emptyList() }
    fun current(ctx: android.content.Context) = ctx.getSharedPreferences("nat", 0).getString("pid", "").orEmpty()
    fun setCurrent(ctx: android.content.Context, id: String) { ctx.getSharedPreferences("nat", 0).edit().putString("pid", id).apply() }
    /** Si eligió perfil hace poco (volviendo de Música, Juegos…), no se pregunta otra vez */
    fun recent(ctx: android.content.Context, all: List<P>): P? {
        val p = ctx.getSharedPreferences("nat", 0); if (System.currentTimeMillis() - p.getLong("pidAt", 0) > 6 * 3600_000L) return null
        return all.firstOrNull { it.id == p.getString("pid", "") }
    }
    fun markPicked(ctx: android.content.Context) { ctx.getSharedPreferences("nat", 0).edit().putLong("pidAt", System.currentTimeMillis()).apply() }
    fun adultPin(ctx: android.content.Context) = ctx.getSharedPreferences("nat", 0).getString("adultPin", "").orEmpty()
    /** Mismo cifrado que la app: SHA-256 de "mivibra:" + PIN */
    fun hash(pin: String): String = java.security.MessageDigest.getInstance("SHA-256").digest(("mivibra:" + pin).toByteArray()).joinToString("") { "%02x".format(it) }
}

@OptIn(ExperimentalTvMaterial3Api::class)
@Composable
private fun ProfilePicker(list: List<Profiles.P>, cur: String, onPick: (Profiles.P) -> Unit, onClose: () -> Unit) {
    var pinFor by remember { mutableStateOf<Profiles.P?>(null) }
    val first = remember { FocusRequester() }
    LaunchedEffect(Unit) { kotlinx.coroutines.delay(60); try { first.requestFocus() } catch (_: Exception) {} }
    val start = list.indexOfFirst { it.id == cur }.coerceAtLeast(0)
    Box(Modifier.fillMaxSize().background(BG), contentAlignment = Alignment.Center) {
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            Text("¿Quién está viendo?", color = Color.White, fontSize = 32.sp, fontWeight = FontWeight.Black)
            Spacer(Modifier.height(30.dp))
            LazyRow(horizontalArrangement = Arrangement.spacedBy(22.dp), contentPadding = PaddingValues(horizontal = 40.dp)) {
                itemsIndexed(list) { i, p ->
                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                        Surface(onClick = { if (p.pin.isNotBlank()) pinFor = p else onPick(p) },
                            modifier = Modifier.size(132.dp).then(if (i == start) Modifier.focusRequester(first) else Modifier),
                            shape = ClickableSurfaceDefaults.shape(androidx.compose.foundation.shape.CircleShape),
                            colors = ClickableSurfaceDefaults.colors(containerColor = Color(0xFFF3EFEA), focusedContainerColor = Color(0xFFF3EFEA)),
                            border = ClickableSurfaceDefaults.border(focusedBorder = Border(androidx.compose.foundation.BorderStroke(4.dp, ACCENT))),
                            scale = ClickableSurfaceDefaults.scale(focusedScale = 1.08f)) {
                            Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { AvatarImg(p.avatar, p.name, 132) }
                        }
                        Text(p.name + (if (p.pin.isNotBlank()) " 🔒" else ""), color = Color(0xFFD6D9DC), fontSize = 16.sp, modifier = Modifier.padding(top = 10.dp))
                    }
                }
            }
            Spacer(Modifier.height(30.dp))
            Pill("Volver a la app", false) { onClose() }
        }
        pinFor?.let { p -> PinDialog("PIN de " + p.name, p.pin, onOk = { pinFor = null; onPick(p) }, onCancel = { pinFor = null }) }
    }
}
private fun hueOf(s: String): Color { val h = (s.hashCode() and 0x7fffffff) % 360; return Color.hsv(h.toFloat(), 0.55f, 0.62f) }

@Composable
private fun PinDialog(title: String, hash: String, onOk: () -> Unit, onCancel: () -> Unit) {
    var v by remember { mutableStateOf("") }
    var bad by remember { mutableStateOf(false) }
    val fr = remember { FocusRequester() }
    LaunchedEffect(Unit) { kotlinx.coroutines.delay(60); try { fr.requestFocus() } catch (_: Exception) {} }
    BackHandler { onCancel() }
    Box(Modifier.fillMaxSize().background(Color(0xE6000000)), contentAlignment = Alignment.Center) {
        Column(Modifier.background(Color(0xFF1A1C21), RoundedCornerShape(18.dp)).padding(30.dp).width(340.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            Text(title, color = Color.White, fontSize = 22.sp, fontWeight = FontWeight.Bold)
            Spacer(Modifier.height(16.dp))
            BasicTextField(v, { n -> v = n.filter { it.isDigit() }.take(8); bad = false
                    if (v.length >= 4 && Profiles.hash(v) == hash) onOk() else if (v.length >= 8) bad = true },
                singleLine = true, cursorBrush = SolidColor(ACCENT), visualTransformation = PasswordVisualTransformation(),
                textStyle = androidx.compose.ui.text.TextStyle(color = Color.White, fontSize = 30.sp, letterSpacing = 8.sp),
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword, imeAction = ImeAction.Done),
                keyboardActions = androidx.compose.foundation.text.KeyboardActions(onDone = { bad = !(v.length >= 4 && Profiles.hash(v) == hash); if (!bad) onOk() }),
                modifier = Modifier.focusRequester(fr).fillMaxWidth().background(Color(0xFF0D0E11), RoundedCornerShape(10.dp)).padding(14.dp))
            if (bad) Text("PIN incorrecto", color = Color(0xFFFF6B6B), fontSize = 14.sp, modifier = Modifier.padding(top = 8.dp))
            Spacer(Modifier.height(14.dp))
            Pill("Cancelar", false) { onCancel() }
        }
    }
}

/** Crear el usuario +18 aquí mismo (antes llevaba a Ajustes): usuario, contraseña y PIN rápido */
@Composable
private fun AdultCreateDialog(onDone: () -> Unit, onCancel: () -> Unit) {
    val ctx = LocalContext.current
    var user by remember { mutableStateOf("") }; var pass by remember { mutableStateOf("") }; var pin by remember { mutableStateOf("") }
    var err by remember { mutableStateOf("") }
    val fr = remember { FocusRequester() }
    LaunchedEffect(Unit) { kotlinx.coroutines.delay(120); try { fr.requestFocus() } catch (_: Exception) {} }
    BackHandler { onCancel() }
    Box(Modifier.fillMaxSize().background(Color(0xE6000000)), contentAlignment = Alignment.Center) {
        Column(Modifier.background(Color(0xFF1A1C21), RoundedCornerShape(18.dp)).padding(30.dp).width(520.dp)) {
            Text("Contenido +18", color = Color.White, fontSize = 22.sp, fontWeight = FontWeight.Bold)
            Text("Crea el usuario adulto. Con el PIN de 4 dígitos abres +18; los perfiles infantiles nunca lo ven.", color = Color(0xFFB8BCC4), fontSize = 14.sp, modifier = Modifier.padding(top = 6.dp, bottom = 10.dp))
            TxtField(user, { user = it; err = "" }, "Usuario", false, Modifier.focusRequester(fr))
            TxtField(pass, { pass = it; err = "" }, "Contraseña (mínimo 8)", true)
            NumField(pin, { pin = it.take(4); err = "" }, "PIN rápido (4 dígitos)")
            if (err.isNotBlank()) Text(err, color = Color(0xFFFF6B6B), fontSize = 14.sp, modifier = Modifier.padding(top = 6.dp))
            Row(Modifier.padding(top = 14.dp)) {
                Pill("Crear y entrar", false) {
                    if (user.isBlank() || pass.length < 8 || pin.length != 4) { err = "Escribe usuario, contraseña de 8 o más y PIN de 4 dígitos"; return@Pill }
                    co.mivibra.tv.MainActivity.runJs("MV.ACT.natAdultCreate(" + JSONObject.quote(JSONObject().put("user", user.trim()).put("pass", pass).put("pin", pin).toString()) + ")")
                    // Queda guardado ya aquí (la app lo sincroniza después con tu cuenta)
                    ctx.getSharedPreferences("nat", 0).edit().putString("adultPin", Profiles.hash(pin)).apply()
                    onDone()
                }
                Spacer(Modifier.width(10.dp))
                Pill("Cancelar", false) { onCancel() }
            }
        }
    }
}

// ---------------- En vivo: guía en cuadrícula (canal a la izquierda, programas por hora a la derecha) ----------------
private const val SPAN = 3 * 3600_000L   // 3 horas visibles

@OptIn(ExperimentalTvMaterial3Api::class)
@Composable
private fun LiveScreen(onOpen: (NatDb.Item) -> Unit) {
    val ctx = LocalContext.current
    var groups by remember { mutableStateOf<List<Pair<String, Int>>>(emptyList()) }
    var sel by remember { mutableStateOf("") }
    var items by remember { mutableStateOf<List<NatDb.Item>>(emptyList()) }
    var limit by remember(sel) { mutableIntStateOf(60) }
    // Buscar canal: escribe y la guía muestra solo los canales que coinciden
    var finding by remember { mutableStateOf(false) }
    var q by remember { mutableStateOf("") }
    var found by remember { mutableStateOf<List<NatDb.Item>?>(null) }
    val qf = remember { FocusRequester() }
    LaunchedEffect(q, finding) {
        if (!finding || q.trim().length < 2) { found = null; return@LaunchedEffect }
        kotlinx.coroutines.delay(250)
        found = io(emptyList()) { NatDb.get(ctx).search(q, 300, NatDb.LIVE) }
    }
    LaunchedEffect(finding) { if (finding) { kotlinx.coroutines.delay(60); try { qf.requestFocus() } catch (_: Exception) {} } }
    if (finding) BackHandler { finding = false; q = "" }
    LaunchedEffect(Unit) { groups = (Mem.m["groups:${NatDb.LIVE}"] as? List<Pair<String, Int>>) ?: io(emptyList<Pair<String, Int>>()) { NatDb.get(ctx).groups(NatDb.LIVE) }.also { Mem.m["groups:${NatDb.LIVE}"] = it }; if (sel.isEmpty()) sel = groups.firstOrNull()?.first.orEmpty() }
    LaunchedEffect(sel, limit) { if (sel.isNotEmpty()) items = io(items) { NatDb.get(ctx).byGroup(NatDb.LIVE, sel, limit) } }
    if (groups.isEmpty()) { Empty(); return }
    // Ventana: desde la media hora actual, 3 horas
    val from = remember { val n = System.currentTimeMillis(); n - n % (30 * 60_000L) }
    val tf = remember { SimpleDateFormat("h:mm a", java.util.Locale("es")) }
    Column(Modifier.fillMaxSize()) {
        // Categorías arriba (más espacio para la guía)
        LazyRow(contentPadding = PaddingValues(end = 30.dp, top = 6.dp, bottom = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            item(key = "~buscar") { Pill(if (finding) "✕ Cerrar búsqueda" else "🔍 Buscar canal", finding) { finding = !finding; if (!finding) q = "" } }
            items(groups, key = { it.first }) { (g, n) -> Pill("$g · $n", g == sel && !finding) { finding = false; q = ""; sel = g } }
        }
        if (finding) BasicTextField(q, { q = it }, singleLine = true, cursorBrush = SolidColor(ACCENT),
            textStyle = androidx.compose.ui.text.TextStyle(color = Color.White, fontSize = 20.sp),
            keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
            modifier = Modifier.padding(end = 30.dp, bottom = 8.dp).fillMaxWidth().focusRequester(qf).background(Color(0xFF1A1C21), RoundedCornerShape(12.dp)).padding(14.dp),
            decorationBox = { inner -> if (q.isEmpty()) Text("Nombre del canal (ej. Caracol, ESPN, noticias)…", color = Color(0xFF8A8F98), fontSize = 20.sp); inner() })
        val shown = if (finding) found.orEmpty() else items
        if (finding && found != null && shown.isEmpty()) Text("No hay canales con ese nombre.", color = Color(0xFFB8BCC4), fontSize = 16.sp, modifier = Modifier.padding(8.dp))
        // Horas
        Row(Modifier.padding(end = 30.dp, bottom = 6.dp)) {
            Spacer(Modifier.width(250.dp))
            BoxWithConstraints(Modifier.weight(1f)) {
                val w = maxWidth
                (0 until 6).forEach { k -> Text(tf.format(java.util.Date(from + k * 30 * 60_000L)), color = Color(0xFFA39C94), fontSize = 13.sp, modifier = Modifier.offset(x = w * (k / 6f))) }
            }
        }
        LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(end = 30.dp, bottom = 60.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            itemsIndexed(shown, key = { _, it -> it.id }) { i, it ->
                if (!finding && i == items.size - 15 && items.size >= limit) LaunchedEffect(limit) { limit += 60 }
                EpgRow(it, i + 1, from, onOpen)
            }
        }
    }
}

@OptIn(ExperimentalTvMaterial3Api::class)
@Composable
private fun EpgRow(ch: NatDb.Item, num: Int, from: Long, onOpen: (NatDb.Item) -> Unit) {
    val ctx = LocalContext.current
    var pr by remember(ch.id) { mutableStateOf<List<NatDb.Prog2>>(emptyList()) }
    LaunchedEffect(ch.id) { pr = io(emptyList()) { val db = NatDb.get(ctx); db.window(db.tvgOf(ch.id), from, from + SPAN) } }
    var foc by remember { mutableStateOf(false) }
    val now = System.currentTimeMillis()
    Surface(onClick = { onOpen(ch) }, modifier = Modifier.fillMaxWidth().height(64.dp).onFocusChanged { foc = it.isFocused },
        shape = ClickableSurfaceDefaults.shape(RoundedCornerShape(12.dp)),
        colors = ClickableSurfaceDefaults.colors(containerColor = Color(0x0DFFFFFF), focusedContainerColor = Color(0x1FFFFFFF)),
        border = ClickableSurfaceDefaults.border(focusedBorder = Border(androidx.compose.foundation.BorderStroke(2.dp, ACCENT))),
        scale = ClickableSurfaceDefaults.scale(focusedScale = 1f)) {
        Row(Modifier.fillMaxSize(), verticalAlignment = Alignment.CenterVertically) {
            // Canal: número, logo y nombre
            Row(Modifier.width(250.dp).padding(start = 10.dp, end = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                Text(num.toString(), color = Color(0xFFA39C94), fontSize = 13.sp, fontWeight = FontWeight.Bold, modifier = Modifier.width(30.dp))
                Box(Modifier.size(70.dp, 42.dp).background(Color(0xFF15161A), RoundedCornerShape(8.dp)), contentAlignment = Alignment.Center) {
                    if (ch.logo.isNotBlank()) AsyncImage(ImageRequest.Builder(ctx).data(ch.logo).size(160, 96).build(), ch.name, Modifier.fillMaxSize().padding(5.dp), contentScale = ContentScale.Fit)
                    else Text(ch.name.take(3), color = Color(0xFF8A8F98), fontSize = 12.sp)
                }
                Text(ch.name, color = Color.White, fontSize = 14.sp, fontWeight = FontWeight.Bold, maxLines = 2, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(start = 10.dp))
            }
            // Programas en el tiempo
            BoxWithConstraints(Modifier.weight(1f).fillMaxHeight().padding(vertical = 6.dp, horizontal = 4.dp)) {
                val w = maxWidth
                if (pr.isEmpty()) Box(Modifier.fillMaxSize().background(Color(0x0AFFFFFF), RoundedCornerShape(8.dp)), contentAlignment = Alignment.CenterStart) {
                    Text("Sin guía para este canal", color = Color(0xFF6F6A64), fontSize = 13.sp, modifier = Modifier.padding(start = 12.dp)) }
                pr.forEach { p ->
                    val a = ((p.start - from).coerceAtLeast(0).toFloat() / SPAN).coerceIn(0f, 1f)
                    val b = ((p.stop - from).toFloat() / SPAN).coerceIn(0f, 1f)
                    if (b > a) {
                        val live = p.start <= now && p.stop > now
                        Box(Modifier.offset(x = w * a).width(w * (b - a) - 3.dp).fillMaxHeight()
                            .background(if (live) (if (foc) ACCENT.copy(alpha = .55f) else ACCENT.copy(alpha = .28f)) else Color(0x14FFFFFF), RoundedCornerShape(8.dp)),
                            contentAlignment = Alignment.CenterStart) {
                            Text(p.title, color = Color.White, fontSize = 13.sp, fontWeight = if (live) FontWeight.Bold else FontWeight.Normal, maxLines = 2, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(horizontal = 8.dp))
                        }
                    }
                }
                // Línea de "ahora"
                val x = ((now - from).toFloat() / SPAN).coerceIn(0f, 1f)
                Box(Modifier.offset(x = w * x).width(2.dp).fillMaxHeight().background(Color.White))
            }
        }
    }
}

// ---------------- Mi lista ----------------
@Composable
private fun FavScreen(onOpen: (NatDb.Item) -> Unit) {
    val ctx = LocalContext.current
    var items by remember { mutableStateOf<List<NatDb.Item>>(emptyList()) }
    LaunchedEffect(Unit) { items = io(emptyList()) { NatDb.get(ctx).favs() } }
    if (items.isEmpty()) { Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { Text("Todavía no tienes nada en Mi lista. En la ficha de una película o serie toca «+ Mi lista».", color = Color(0xFFB8BCC4), fontSize = 18.sp) }; return }
    LazyVerticalGrid(GridCells.Adaptive(112.dp), Modifier.fillMaxSize(), contentPadding = PaddingValues(top = 10.dp, end = 30.dp, bottom = 60.dp),
        horizontalArrangement = Arrangement.spacedBy(14.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
        itemsIndexed(items, key = { _, it -> it.id }) { _, it -> Poster(it, onOpen) }
    }
}


// ---------------- Explorar: plataformas, anime, doramas, novelas, infantil, documentales ----------------
private val EXPLORE = listOf("plat" to "Plataformas", "tag:${Cls.ANIME}" to "Anime", "tag:${Cls.DORAMA}" to "K-drama", "tag:${Cls.NOVELA}" to "Novelas", "tag:${Cls.KIDS}" to "Infantil", "tag:${Cls.DOCU}" to "Documentales")
private fun exploreName(k: String): String = EXPLORE.firstOrNull { it.first == k }?.second ?: Cls.PLATS.firstOrNull { "plat:" + it.first == k }?.first?.let { PLAT_NAME[it] ?: it } ?: ""
private val PLAT_NAME = mapOf("netflix" to "Netflix", "disney" to "Disney+", "max" to "Max", "prime" to "Prime Video", "apple" to "Apple TV+", "paramount" to "Paramount+",
    "star" to "Star+", "crunchyroll" to "Crunchyroll", "vix" to "ViX", "hulu" to "Hulu", "peacock" to "Peacock", "pluto" to "Pluto TV", "discovery" to "Discovery+",
    "mubi" to "MUBI", "starz" to "Starz", "showtime" to "Showtime", "amc" to "AMC+", "viki" to "Viki")
private val PLAT_FILE = mapOf("netflix" to "netflix.svg", "disney" to "disney.svg", "max" to "max.svg", "prime" to "prime.svg", "apple" to "apple.svg", "paramount" to "paramount.svg",
    "star" to "star.png", "crunchyroll" to "crunchyroll.svg", "vix" to "vix.png", "hulu" to "hulu.svg", "peacock" to "peacock.svg", "pluto" to "pluto.png", "discovery" to "discovery.png",
    "mubi" to "mubi.svg", "starz" to "starz.svg", "showtime" to "showtime.svg", "amc" to "amc.png", "viki" to "viki.png")

@OptIn(ExperimentalTvMaterial3Api::class)
@Composable
private fun ExploreChips(onExplore: (String) -> Unit) {
    LazyRow(contentPadding = PaddingValues(start = 2.dp, end = 30.dp, top = 14.dp, bottom = 4.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        items(EXPLORE) { (k, t) ->
            var foc by remember { mutableStateOf(false) }
            Surface(onClick = { onExplore(k) }, modifier = Modifier.onFocusChanged { foc = it.isFocused },
                shape = ClickableSurfaceDefaults.shape(RoundedCornerShape(50)),
                colors = ClickableSurfaceDefaults.colors(containerColor = Color(0x14FFFFFF), focusedContainerColor = Color.White),
                border = ClickableSurfaceDefaults.border(border = Border(androidx.compose.foundation.BorderStroke(1.dp, Color(0x21FFFFFF)))),
                scale = ClickableSurfaceDefaults.scale(focusedScale = 1.04f)) {
                Text(t, color = if (foc) Color.Black else Color.White, fontWeight = FontWeight.Bold, fontSize = 15.sp, modifier = Modifier.padding(horizontal = 18.dp, vertical = 9.dp))
            }
        }
    }
}

@OptIn(ExperimentalTvMaterial3Api::class)
@Composable
private fun CollectionScreen(k: String, onOpen: (NatDb.Item) -> Unit, onKey: (String) -> Unit, onBack: () -> Unit) {
    val ctx = LocalContext.current
    val title = exploreName(k)
    Column(Modifier.fillMaxSize()) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Pill("‹ Volver", false) { onBack() }
            Text(title, color = Color.White, fontSize = 28.sp, fontWeight = FontWeight.Black, modifier = Modifier.padding(start = 10.dp))
        }
        when {
            k == "plat" -> {
                // Plataformas detectadas en tus listas, con su logo
                var plats by remember { mutableStateOf<List<Pair<String, Int>>>(emptyList()) }
                LaunchedEffect(Unit) { plats = (Mem.m["plats"] as? List<Pair<String, Int>>) ?: io(emptyList<Pair<String, Int>>()) { NatDb.get(ctx).platforms() }.also { Mem.m["plats"] = it } }
                val loader = remember { coil.ImageLoader.Builder(ctx).components { add(coil.decode.SvgDecoder.Factory()) }.build() }
                if (plats.isEmpty()) Text("Tus listas no traen categorías de plataformas (Netflix, Disney+, Max…).", color = Color(0xFFB8BCC4), fontSize = 17.sp, modifier = Modifier.padding(top = 30.dp))
                LazyVerticalGrid(GridCells.Adaptive(220.dp), Modifier.fillMaxSize(), contentPadding = PaddingValues(top = 16.dp, end = 40.dp, bottom = 60.dp),
                    horizontalArrangement = Arrangement.spacedBy(16.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
                    itemsIndexed(plats, key = { _, p -> p.first }) { _, (p, n) ->
                        Surface(onClick = { onKey("plat:$p") }, modifier = Modifier.height(124.dp),
                            shape = ClickableSurfaceDefaults.shape(RoundedCornerShape(18.dp)),
                            colors = ClickableSurfaceDefaults.colors(containerColor = Color(0x12FFFFFF), focusedContainerColor = Color(0x2EFFFFFF)),
                            border = ClickableSurfaceDefaults.border(border = Border(androidx.compose.foundation.BorderStroke(1.dp, Color(0x21FFFFFF))), focusedBorder = Border(androidx.compose.foundation.BorderStroke(3.dp, ACCENT))),
                            scale = ClickableSurfaceDefaults.scale(focusedScale = 1.05f)) {
                            Column(Modifier.fillMaxSize().padding(14.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center) {
                                PLAT_FILE[p]?.let { f -> AsyncImage(model = ImageRequest.Builder(ctx).data("file:///android_asset/www/img/brands/$f").build(), contentDescription = PLAT_NAME[p], imageLoader = loader, modifier = Modifier.height(54.dp).fillMaxWidth(), contentScale = ContentScale.Fit) }
                                Text((PLAT_NAME[p] ?: p) + " · " + n, color = Color(0xFFD6D9DC), fontSize = 13.sp, modifier = Modifier.padding(top = 8.dp))
                            }
                        }
                    }
                }
            }
            k.startsWith("plat:") -> {
                val p = k.removePrefix("plat:")
                LazyColumn(contentPadding = PaddingValues(bottom = 60.dp)) {
                    item { FetchRow("Películas", onOpen, ck = "plat:$p:m") { n -> NatDb.get(ctx).byPlat(p, NatDb.MOVIE, n) } }
                    item { FetchRow("Series", onOpen, ck = "plat:$p:s") { n -> NatDb.get(ctx).byPlat(p, NatDb.SERIES, n) } }
                }
            }
            else -> {
                val tag = k.removePrefix("tag:").toIntOrNull() ?: 0
                var finding by remember(k) { mutableStateOf(false) }
                if (finding) { SectionSearch(title.lowercase(), { q -> NatDb.get(ctx).search(q, 200, -1, tag) }, onOpen, tag = tag) { finding = false }; return@Column }
                var groups by remember(k) { mutableStateOf<List<Pair<String, Int>>?>(null) }
                LaunchedEffect(k) { groups = io(emptyList()) { NatDb.get(ctx).tagGroups(tag) } }
                val g = groups
                if (g != null && g.isEmpty()) Text("Tus listas no traen contenido de esta sección.", color = Color(0xFFB8BCC4), fontSize = 17.sp, modifier = Modifier.padding(top = 30.dp))
                val autos = memo("autosT:$tag", emptyList<Pair<String, Int>>()) { NatDb.get(ctx).autos(0, tag) }.map { it.first }.toSet()
                LazyColumn(contentPadding = PaddingValues(bottom = 60.dp)) {
                    item(key = "find") { Row(Modifier.padding(top = 6.dp)) { Pill("🔍 Buscar en " + title.lowercase(), false) { finding = true } } }
                    item(key = "all") { FetchRow("Todo", onOpen, ck = "tag:$tag:all") { n -> NatDb.get(ctx).byTag(tag, n) } }
                    item(key = "new") { FetchRow("Recién agregado", onOpen, ck = "tag:$tag:new") { n -> NatDb.get(ctx).byAuto(NatDb.Auto("new"), 0, tag, n) } }
                    items(NatDb.AUTO.filter { it.name in autos }, key = { "auto:" + it.name }) { a -> FetchRow(a.name, onOpen, ck = "tag:$tag:a:${a.name}") { n -> NatDb.get(ctx).byAuto(a, 0, tag, n) } }
                    items(g.orEmpty(), key = { it.first }) { (name, _) -> FetchRow(name, onOpen, ck = "tag:$tag:$name") { n -> NatDb.get(ctx).byTagGroup(tag, name, n) } }
                }
            }
        }
    }
}

/** Fila con título que se llena desde la base solo cuando aparece en pantalla */
@Composable
private fun FetchRow(title: String, onOpen: (NatDb.Item) -> Unit, onAll: (() -> Unit)? = null, ck: String = title, load: (Int) -> List<NatDb.Item>) {
    val items = memo<List<NatDb.Item>?>("row:$ck", null) { try { load(ROW) } catch (_: Exception) { emptyList() } }
    LoadRow(title, items, more = { if (onAll != null) onAll() else More.cur.value = MoreReq(title.substringBefore(" · "), load) }) { x, m -> Poster(x, onOpen, m) }
}
private const val ROW = 30
class MoreReq(val title: String, val load: (Int) -> List<NatDb.Item>)
object More { val cur = mutableStateOf<MoreReq?>(null) }

/** «Ver más»: todo lo de una categoría, se va cargando al bajar */
@Composable
private fun MoreGrid(r: MoreReq, onOpen: (NatDb.Item) -> Unit, onBack: () -> Unit) {
    var limit by remember(r) { mutableIntStateOf(120) }
    var items by remember(r) { mutableStateOf<List<NatDb.Item>>(emptyList()) }
    BackHandler { onBack() }
    LaunchedEffect(r, limit) { items = io(items) { r.load(limit) } }
    Column(Modifier.fillMaxSize()) {
        Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(bottom = 10.dp)) {
            Pill("‹ Volver", false) { onBack() }
            Text(r.title, color = Color.White, fontSize = 24.sp, fontWeight = FontWeight.Black, modifier = Modifier.padding(start = 10.dp))
        }
        LazyVerticalGrid(GridCells.Adaptive(112.dp), Modifier.fillMaxSize(), contentPadding = PaddingValues(end = 30.dp, bottom = 60.dp),
            horizontalArrangement = Arrangement.spacedBy(12.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            itemsIndexed(items, key = { _, it -> it.id }) { i, it ->
                if (i == items.size - 20 && items.size >= limit) LaunchedEffect(limit) { limit += 120 }
                Poster(it, onOpen)
            }
        }
    }
}




// ---------------- Memoria de pantallas: al cambiar de pestaña no se vuelve a leer nada ----------------
object Mem { val m = java.util.concurrent.ConcurrentHashMap<String, Any>(); @Volatile var sig = "" }
@Suppress("UNCHECKED_CAST")
@Composable
fun <T> memo(key: String, empty: T, load: () -> T): T {
    val ctx = LocalContext.current
    // Al abrir la app se muestra al instante lo que había la última vez (guardado en el equipo) y se actualiza por detrás
    var v by remember(key) { mutableStateOf((Mem.m[key] as T?) ?: (try { Snap.read(ctx, key)?.let { (x, fresh) -> if (fresh) Mem.m[key] = x; x } as T? } catch (_: Exception) { null }) ?: empty) }
    LaunchedEffect(key) {
        // Guardado y vigente (las listas no han cambiado desde entonces): no se vuelve a pedir nada
        if (!Mem.m.containsKey(key)) {
            val r = io(empty) { load() }
            // lo vacío no se guarda (p. ej. el Top 10 antes de tener la clave de TMDB)
            if (r != null && !(r is Collection<*> && r.isEmpty()) && !(r is String && r.isEmpty())) {
                // Mientras se leen las listas los números cambian: el contador no se guarda (quedaba en «0 canales»)
                if (!(key == "counts" && NatLoader.busy)) Mem.m[key] = r as Any
                withContext(Dispatchers.IO) { try { Snap.write(ctx, key, r) } catch (_: Exception) {} }
            // Fila vacía: se recuerda mientras la app está abierta (no se vuelve a pedir cada vez que pasa por la pantalla)
            } else if (r is Collection<*> && key.startsWith("row:") && !NatLoader.busy) Mem.m[key] = r as Any
            v = r
        }
    }
    return v
}

/** Copia en el equipo de lo último que se mostró (filas, destacado, Top 10…), por perfil: la app abre con todo ya puesto */
object Snap {
    private fun file(ctx: android.content.Context, key: String): java.io.File {
        val db = NatDb.get(ctx)
        val h = java.security.MessageDigest.getInstance("SHA-1").digest((db.pid + "|" + db.adultOk + "|" + key).toByteArray()).joinToString("") { "%02x".format(it) }
        return java.io.File(java.io.File(ctx.filesDir, "snap").apply { mkdirs() }, "$h.json")
    }
    private fun it2j(i: NatDb.Item) = JSONArray().put(i.id).put(i.kind).put(i.name).put(i.grp).put(i.logo).put(i.url).put(i.list).put(i.extra)
    private fun j2it(a: JSONArray) = NatDb.Item(a.getString(0), a.getInt(1), a.getString(2), a.getString(3), a.getString(4), a.getString(5), a.getString(6), a.getString(7))
    fun write(ctx: android.content.Context, key: String, v: Any) {
        val o = JSONObject()
        when (v) {
            is String -> o.put("t", "s").put("v", v)
            is Int -> o.put("t", "i").put("v", v)
            is List<*> -> {
                val f = v.firstOrNull() ?: return; val a = JSONArray()
                when {
                    f is NatDb.Item -> { o.put("t", "items"); v.forEach { a.put(it2j(it as NatDb.Item)) } }
                    f is Pair<*, *> && f.first is String -> { o.put("t", "si"); v.forEach { val p = it as Pair<*, *>; a.put(JSONArray().put(p.first).put(p.second)) } }
                    f is Pair<*, *> && f.first is NatDb.Item -> { o.put("t", "top"); v.forEach { val p = it as Pair<*, *>; val t = p.second as NatTmdb.Trend
                        a.put(JSONArray().put(it2j(p.first as NatDb.Item)).put(JSONArray().put(t.title).put(t.year).put(t.backdrop).put(t.poster).put(t.orig))) } }
                    f is Triple<*, *, *> -> { o.put("t", "tri"); v.forEach { val p = it as Triple<*, *, *>; a.put(JSONArray().put(p.first).put(p.second).put(p.third)) } }
                    else -> return
                }
                o.put("v", a)
            }
            else -> return
        }
        o.put("at", System.currentTimeMillis())
        val f = file(ctx, key); val tmp = java.io.File(f.path + ".tmp"); tmp.writeText(o.toString()); tmp.renameTo(f)
    }
    /** (valor, vigente): vigente si se guardó después de la última carga de listas y hace menos de 12 horas */
    fun read(ctx: android.content.Context, key: String): Pair<Any, Boolean>? {
        val f = file(ctx, key); if (!f.exists()) return null
        val o = JSONObject(f.readText())
        val at = o.optLong("at"); val dataAt = ctx.getSharedPreferences("nat", 0).getLong("dataAt", 0L)
        val fresh = at > dataAt && System.currentTimeMillis() - at < 12 * 3600_000L
        val v: Any = when (o.optString("t")) {
            "s" -> o.getString("v"); "i" -> o.getInt("v")
            "items" -> o.getJSONArray("v").let { a -> (0 until a.length()).map { j2it(a.getJSONArray(it)) } }
            "si" -> o.getJSONArray("v").let { a -> (0 until a.length()).map { a.getJSONArray(it).let { p -> p.getString(0) to p.getInt(1) } } }
            "top" -> o.getJSONArray("v").let { a -> (0 until a.length()).map { a.getJSONArray(it).let { p -> val t = p.getJSONArray(1)
                j2it(p.getJSONArray(0)) to NatTmdb.Trend(t.getString(0), t.getString(1), t.getString(2), t.getString(3), t.optString(4)) } } }
            "tri" -> o.getJSONArray("v").let { a -> (0 until a.length()).map { a.getJSONArray(it).let { p -> Triple(p.getInt(0), p.getString(1), p.getString(2)) } } }
            else -> return null
        }
        return v to fresh
    }
}

// ---------------- Actores y actrices (TMDB) ----------------
@Composable
private fun CastRow(info: NatTmdb.Info) {
    val ctx = LocalContext.current
    var people by remember(info.id) { mutableStateOf<List<NatTmdb.Person>>(emptyList()) }
    LaunchedEffect(info.id) { people = io(emptyList()) { NatTmdb.cast(ctx, info) } }
    if (people.isEmpty()) return
    Column(Modifier.padding(top = 14.dp)) {
        Text("Actores y actrices", color = Color.White, fontSize = 19.sp, fontWeight = FontWeight.Bold, modifier = Modifier.padding(bottom = 8.dp))
        LazyRow(horizontalArrangement = Arrangement.spacedBy(14.dp), contentPadding = PaddingValues(end = 30.dp)) {
            items(people) { p ->
                Column(Modifier.width(92.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                    Box(Modifier.size(76.dp).clip(androidx.compose.foundation.shape.CircleShape).background(Color(0xFF1A1C21)), contentAlignment = Alignment.Center) {
                        if (p.photo.isNotBlank()) AsyncImage(ImageRequest.Builder(ctx).data(p.photo).size(185, 185).build(), p.name, Modifier.fillMaxSize(), contentScale = ContentScale.Crop)
                        else Text(p.name.take(1), color = Color.White, fontSize = 26.sp, fontWeight = FontWeight.Black)
                    }
                    Text(p.name, color = Color.White, fontSize = 12.sp, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(top = 6.dp))
                    Text(p.role, color = Color(0xFFA39C94), fontSize = 11.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
            }
        }
    }
}


// ---------------- Saludo del Inicio (como la app): fecha, «Buenas tardes, Nombre» y cuánto hay ----------------
@Composable
private fun Greeting(name: String) {
    val now = java.util.Calendar.getInstance(); val h = now.get(java.util.Calendar.HOUR_OF_DAY)
    val saludo = if (h in 5..11) "Buenos días" else if (h in 12..18) "Buenas tardes" else "Buenas noches"
    val fecha = SimpleDateFormat("EEEE, d 'de' MMMM", java.util.Locale("es")).format(now.time).replaceFirstChar { it.uppercase() }
    Column {
        Text(if (name.isBlank()) saludo else "$saludo, $name", color = Color.White, fontSize = 26.sp, fontWeight = FontWeight.Black)
        Text(fecha, color = Color(0xFFB8B0A8), fontSize = 13.sp)
    }
}

// ---------------- Top 10 de hoy (TMDB) con lo que tienes en tus listas ----------------
@OptIn(ExperimentalTvMaterial3Api::class)
@Composable
private fun Top10Row(tv: Boolean, onOpen: (NatDb.Item) -> Unit) {
    val ctx = LocalContext.current
    val list = memo("top10:$tv", emptyList<Pair<NatDb.Item, NatTmdb.Trend>>()) { val db = NatDb.get(ctx)
        NatTmdb.trending(ctx, tv).mapNotNull { t -> NatHero.find(db, tv, t)?.let { it to t } }.distinctBy { it.first.id }.take(10) }
    if (list.isEmpty()) return
    Column(Modifier.padding(top = 16.dp)) {
        Text(if (tv) "Top 10 series de hoy" else "Top 10 películas de hoy", color = Color.White, fontSize = 19.sp, fontWeight = FontWeight.Bold, modifier = Modifier.padding(start = 2.dp, bottom = 8.dp))
        LazyRow(contentPadding = PaddingValues(start = 2.dp, end = 30.dp, top = 6.dp, bottom = 6.dp), horizontalArrangement = Arrangement.spacedBy(14.dp)) {
            itemsIndexed(list, key = { _, p -> p.first.id }) { i, (it, t) ->
                Surface(onClick = { onOpen(it) }, modifier = Modifier.size(220.dp, 124.dp).backHere(),
                    shape = ClickableSurfaceDefaults.shape(RoundedCornerShape(16.dp)),
                    colors = ClickableSurfaceDefaults.colors(containerColor = Color(0xFF1A1C21), focusedContainerColor = Color(0xFF1A1C21)),
                    border = ClickableSurfaceDefaults.border(focusedBorder = Border(androidx.compose.foundation.BorderStroke(3.dp, ACCENT))),
                    scale = ClickableSurfaceDefaults.scale(focusedScale = 1.05f)) {
                    Box(Modifier.fillMaxSize()) {
                        val img = t.backdrop.ifBlank { t.poster }
                        if (img.isNotBlank()) AsyncImage(ImageRequest.Builder(ctx).data(img).size(440, 248).build(), t.title, Modifier.fillMaxSize(), contentScale = ContentScale.Crop)
                        Box(Modifier.fillMaxSize().background(Brush.verticalGradient(listOf(Color.Transparent, Color(0xE6000000)))))
                        Row(Modifier.align(Alignment.BottomStart).padding(start = 12.dp, bottom = 8.dp), verticalAlignment = Alignment.Bottom) {
                            Text((i + 1).toString(), color = Color.White, fontSize = 46.sp, fontWeight = FontWeight.Black, modifier = Modifier.padding(end = 8.dp))
                            Column(Modifier.padding(bottom = 8.dp)) {
                                Text(t.title, color = Color.White, fontSize = 13.sp, fontWeight = FontWeight.Black, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                Text(t.year, color = Color(0xCCFFFFFF), fontSize = 12.sp)
                            }
                        }
                    }
                }
            }
        }
    }
}

// ---------------- En vivo (como la app): canales con número, logo, nombre y categoría ----------------
@Composable
private fun LiveRow(onGo: (String) -> Unit, onOpen: (NatDb.Item) -> Unit) {
    val ctx = LocalContext.current
    val items = memo("liveRow", emptyList<NatDb.Item>()) { val db = NatDb.get(ctx); db.groups(NatDb.LIVE).firstOrNull()?.let { db.byGroup(NatDb.LIVE, it.first, 20) }.orEmpty() }
    val total = memo("liveTotal", 0) { NatDb.get(ctx).count(NatDb.LIVE) }
    if (items.isEmpty()) return
    Column(Modifier.padding(top = 16.dp)) {
        Row(verticalAlignment = Alignment.Bottom, modifier = Modifier.padding(start = 2.dp, bottom = 8.dp)) {
            Text("En vivo", color = Color.White, fontSize = 19.sp, fontWeight = FontWeight.Bold)
            Text("  $total canales", color = Color(0xFFA39C94), fontSize = 14.sp)
        }
        LazyRow(contentPadding = PaddingValues(start = 2.dp, end = 30.dp, top = 6.dp, bottom = 6.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            items(items, key = { it.id }) { Poster(it, onOpen) }
            item(key = "all") { Pill("Ver todo ›", false) { onGo("tab:1") } }
        }
    }
}

// ---------------- Continuar viendo (como la app): imagen ancha, tiempo restante y barra de avance ----------------
@OptIn(ExperimentalTvMaterial3Api::class)
@Composable
private fun ContinueRow() {
    val ctx = LocalContext.current
    var list by remember { mutableStateOf<List<NatDb.Prog>>(emptyList()) }
    val tick = NatPlay.tick.intValue
    LaunchedEffect(tick) { list = io(emptyList()) { NatWebHist.continueList(ctx) } }
    if (list.isEmpty()) return
    Column(Modifier.padding(top = 16.dp)) {
        Text("Continuar viendo", color = Color.White, fontSize = 19.sp, fontWeight = FontWeight.Bold, modifier = Modifier.padding(start = 2.dp, bottom = 8.dp))
        LazyRow(contentPadding = PaddingValues(start = 2.dp, end = 30.dp, top = 6.dp, bottom = 6.dp), horizontalArrangement = Arrangement.spacedBy(14.dp)) {
            items(list, key = { it.item.id }) { p ->
                var img by remember(p.item.id) { mutableStateOf(p.item.logo) }
                LaunchedEffect(p.item.id) { io(null) { NatTmdb.info(ctx, p.item) }?.backdrop?.takeIf { b -> b.isNotBlank() }?.let { b -> img = b } }
                Surface(onClick = { if (p.item.id.startsWith("w:")) play(ctx, listOf(Triple(p.playUrl, p.item.name, p.playTitle)), 0, false, p.item, p.pos) else resume(ctx, p.item) }, modifier = Modifier.width(250.dp),
                    shape = ClickableSurfaceDefaults.shape(RoundedCornerShape(14.dp)),
                    colors = ClickableSurfaceDefaults.colors(containerColor = Color(0x12FFFFFF), focusedContainerColor = Color(0x26FFFFFF)),
                    border = ClickableSurfaceDefaults.border(focusedBorder = Border(androidx.compose.foundation.BorderStroke(3.dp, ACCENT))),
                    scale = ClickableSurfaceDefaults.scale(focusedScale = 1.05f)) {
                    Column {
                        Box(Modifier.fillMaxWidth().height(140.dp).background(Color(0xFF1A1C21))) {
                            if (img.isNotBlank()) AsyncImage(ImageRequest.Builder(ctx).data(img).size(500, 280).build(), p.item.name, Modifier.fillMaxSize(), contentScale = ContentScale.Crop)
                        }
                        Column(Modifier.padding(horizontal = 10.dp, vertical = 8.dp)) {
                            Text(NatTmdb.clean(p.item.name).first + (if (p.item.kind == NatDb.SERIES) " · " + p.playTitle.substringBefore(' ').take(14) else ""), color = Color.White, fontSize = 12.sp, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            val left = ((p.dur - p.pos) / 60000).coerceAtLeast(1)
                            Text((if (left >= 60) "${left / 60} h ${left % 60} min" else "$left min") + " restantes", color = Color(0xFFA39C94), fontSize = 11.sp)
                            Box(Modifier.padding(top = 6.dp).fillMaxWidth().height(3.dp).background(Color(0x33FFFFFF))) {
                                Box(Modifier.fillMaxHeight().fillMaxWidth(if (p.dur > 0) (p.pos.toFloat() / p.dur).coerceIn(0f, 1f) else 0f).background(ACCENT))
                            }
                        }
                    }
                }
            }
        }
    }
}

/** Destacado del Inicio: primero lo que está en tendencia y tiene sinopsis, luego lo más nuevo */
object NatHero {
    /** Busca en tus listas un título en tendencia (por su nombre en español o el original) */
    fun find(db: NatDb, tv: Boolean, t: NatTmdb.Trend): NatDb.Item? {
        val k = if (tv) NatDb.SERIES else NatDb.MOVIE
        return db.findTitle(k, t.title, t.year) ?: t.orig.takeIf { it.isNotBlank() && it != t.title }?.let { db.findTitle(k, it, t.year) }
    }
    /** Destacado: lo que está en tendencia hoy y tienes en tus listas; si no hay, lo más nuevo. Rápido: la sinopsis la pide cada diapositiva */
    fun picks(ctx: android.content.Context): List<NatDb.Item> {
        val db = NatDb.get(ctx)
        val trend = try {
            if (NatTmdb.key(ctx).isBlank()) emptyList() else
                NatTmdb.trending(ctx, false).take(15).mapNotNull { find(db, false, it) }.take(4) + NatTmdb.trending(ctx, true).take(15).mapNotNull { find(db, true, it) }.take(3)
        } catch (_: Exception) { emptyList() }
        return (trend + (db.latest(NatDb.MOVIE, 4) + db.latest(NatDb.SERIES, 3)).shuffled()).distinctBy { it.id }.take(7)
    }
}


// ---------------- Buscador de cada sección (Películas, Series, Anime, Novelas…) ----------------
@Composable
private fun SectionSearch(what: String, search: (String) -> List<NatDb.Item>, onOpen: (NatDb.Item) -> Unit, kind: Int = -1, tag: Int = 0, onClose: () -> Unit) {
    val ctx = LocalContext.current
    var q by rememberSaveable(what) { mutableStateOf("") }
    var res by remember(what) { mutableStateOf<List<NatDb.Item>?>(null) }
    // Sugerencias: lo que buscaste antes aquí, lo que es tendencia y, mientras escribes, títulos de tus listas
    var recent by remember(what) { mutableStateOf(SearchSug.recent(ctx, what)) }
    var popular by remember(what) { mutableStateOf<List<String>>(emptyList()) }
    var auto by remember(what) { mutableStateOf<List<String>>(emptyList()) }
    val fr = remember { FocusRequester() }
    BackHandler { onClose() }
    LaunchedEffect(what) { popular = io(emptyList()) { SearchSug.popular(ctx, kind, tag) } }
    var wait by remember(what) { mutableStateOf(false) }
    LaunchedEffect(q) {
        res = null; auto = emptyList(); wait = false
        val t = q.trim(); if (t.isEmpty()) return@LaunchedEffect
        kotlinx.coroutines.delay(90)
        auto = io(emptyList()) { SearchSug.auto(ctx, t, kind, tag) }
        if (t.length < 2) return@LaunchedEffect
        // Primero lo de tus listas (al instante) y luego lo de cada addon apenas responde
        kotlinx.coroutines.delay(60); val mine = io(emptyList()) { search(q) }; res = mine
        if (t.length >= 3) { wait = true
            val have = mine.map { NatTmdb.clean(it.name).first.lowercase() }.toSet()
            withContext(Dispatchers.IO) { val f = { l: List<NatDb.Item> -> mine + l.filter { NatTmdb.clean(it.name).first.lowercase() !in have } }
                val old = NatStremio.found(ctx, t, kind); if (isActive && old.isNotEmpty()) res = f(old)
                kotlinx.coroutines.delay(100)
                val l = try { NatStremio.search(ctx, t, kind, { isActive }) { p -> if (isActive) res = f(NatStremio.join(old, p)) } } catch (_: Exception) { emptyList() }
                if (isActive) res = f(NatStremio.join(old, l)) }
            wait = false }
        if (t.length >= 3 && !res.isNullOrEmpty()) { kotlinx.coroutines.delay(1500); SearchSug.remember(ctx, what, t); recent = SearchSug.recent(ctx, what) }
    }
    LaunchedEffect(Unit) { kotlinx.coroutines.delay(60); try { fr.requestFocus() } catch (_: Exception) {} }
    val open: (NatDb.Item) -> Unit = { if (q.trim().length >= 2) SearchSug.remember(ctx, what, q.trim()); onOpen(it) }
    Column(Modifier.fillMaxSize().padding(end = 30.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(top = 4.dp, bottom = 10.dp)) {
            Pill("‹ Volver", false) { onClose() }
            BasicTextField(q, { q = it }, singleLine = true, cursorBrush = SolidColor(ACCENT),
                textStyle = androidx.compose.ui.text.TextStyle(color = Color.White, fontSize = 20.sp),
                keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
                modifier = Modifier.padding(start = 10.dp).weight(1f).focusRequester(fr).background(Color(0xFF1A1C21), RoundedCornerShape(12.dp)).padding(14.dp),
                decorationBox = { inner -> if (q.isEmpty()) Text("Buscar en $what…", color = Color(0xFF8A8F98), fontSize = 20.sp); inner() })
        }
        @Composable fun chips(label: String, xs: List<String>, extra: (@Composable () -> Unit)? = null) {
            if (xs.isEmpty()) return
            Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(bottom = 8.dp)) {
                Text(label, color = Color(0xFFB8BCC4), fontSize = 14.sp, modifier = Modifier.padding(end = 10.dp))
                LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp), contentPadding = PaddingValues(end = 20.dp)) {
                    items(xs.distinct(), key = { it }) { t -> Pill(t, false) { q = t } }
                    if (extra != null) item(key = "_x") { extra() }
                }
            }
        }
        if (q.isBlank()) {
            chips("Recientes", recent) { Pill("Borrar", false) { SearchSug.clear(ctx, what); recent = emptyList() } }
            chips("Populares", popular)
        } else chips("Sugerencias", auto.filter { !it.equals(q.trim(), true) })
        val r = res
        if (r != null && r.isEmpty() && !wait) Text("Sin resultados en $what.", color = Color(0xFFB8BCC4), fontSize = 16.sp, modifier = Modifier.padding(8.dp))
        LazyVerticalGrid(GridCells.Adaptive(112.dp), Modifier.fillMaxSize(), contentPadding = PaddingValues(bottom = 60.dp),
            horizontalArrangement = Arrangement.spacedBy(12.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            itemsIndexed(r.orEmpty(), key = { i, it -> it.id + "#" + i }) { _, it -> Poster(it, open) }
        }
    }
}

/** Sugerencias de búsqueda por sección */
object SearchSug {
    private fun p(ctx: android.content.Context) = ctx.getSharedPreferences("nat", 0)
    fun recent(ctx: android.content.Context, what: String): List<String> = p(ctx).getString("srch:$what", "").orEmpty().split('\n').filter { it.isNotBlank() }
    fun remember(ctx: android.content.Context, what: String, q: String) {
        val l = (listOf(q) + recent(ctx, what).filter { !it.equals(q, true) && !q.startsWith(it, true) }).take(10)
        p(ctx).edit().putString("srch:$what", l.joinToString("\n")).apply()
    }
    fun clear(ctx: android.content.Context, what: String) { p(ctx).edit().remove("srch:$what").apply() }
    /** Tendencias de TMDB que están en tus listas (y si no hay, lo más nuevo de la sección) */
    fun popular(ctx: android.content.Context, kind: Int, tag: Int): List<String> {
        val db = NatDb.get(ctx); val out = LinkedHashSet<String>()
        if (tag == 0) {
            val tv = listOf(true, false).filter { kind == -1 || (it == (kind == NatDb.SERIES)) }
            for (t in tv) try { NatTmdb.trending(ctx, t).forEach { tr -> if (out.size < 12 && db.findTitle(if (t) NatDb.SERIES else NatDb.MOVIE, tr.title, tr.year) != null) out.add(tr.title) } } catch (_: Exception) {}
        }
        if (out.size < 8) {
            val src = if (tag != 0) (try { db.byTag(tag, 40) } catch (_: Exception) { emptyList() })
                else (if (kind == -1) listOf(NatDb.MOVIE, NatDb.SERIES) else listOf(kind)).flatMap { k -> try { db.estrenos(k, 30) } catch (_: Exception) { emptyList() } }
            src.forEach { if (out.size < 12) out.add(NatTmdb.clean(it.name).first) }
        }
        return out.toList()
    }
    /** Mientras escribes: títulos de tus listas que empiezan o contienen lo escrito */
    fun auto(ctx: android.content.Context, q: String, kind: Int, tag: Int): List<String> = try {
        NatDb.get(ctx).search(q, 40, kind, tag).map { NatTmdb.clean(it.name).first }.filter { it.isNotBlank() }
            .distinctBy { it.lowercase() }.sortedBy { if (it.startsWith(q, true)) 0 else 1 }.take(8)
    } catch (_: Exception) { emptyList() }
}

/** Historial y Continuar viendo: lo de esta TV + lo del celular (mismo perfil) */
object NatWebHist {
    class W(val key: String, val type: String, val name: String, val poster: String, val url: String, val ep: String, val pname: String, val pos: Long, val dur: Long, val ts: Long, val device: String)
    fun read(ctx: android.content.Context, k: String): List<W> {
        val p = ctx.getSharedPreferences("nat", 0)
        if (p.getString("webHistPid", "") != NatDb.get(ctx).pid) return emptyList()
        val a = try { JSONArray(p.getString(k, "[]")) } catch (_: Exception) { return emptyList() }
        return (0 until a.length()).mapNotNull { a.optJSONObject(it) }.map { o -> W(o.optString("key"), o.optString("type"), o.optString("name"), o.optString("poster"), o.optString("url"), o.optString("ep"), o.optString("pname"), o.optLong("pos"), o.optLong("dur"), o.optLong("ts"), o.optString("device")) }
            .filter { it.name.isNotBlank() && it.type != "live" && it.type != "channel" }
    }
    private fun kindOf(w: W) = if (w.type == "movie") NatDb.MOVIE else if (w.type == "series" || w.type == "episode" || w.pname.isNotBlank()) NatDb.SERIES else NatDb.MOVIE
    fun title(w: W) = if (w.pname.isNotBlank()) w.pname else w.name
    fun sub(w: W) = if (w.pname.isNotBlank()) (w.ep.ifBlank { w.name }) else w.ep
    fun asItem(w: W) = NatDb.Item("w:" + w.key, kindOf(w), title(w), "", w.poster, w.url, "", "{}")
    fun continueList(ctx: android.content.Context): List<NatDb.Prog> {
        val mine = NatDb.get(ctx).progress(20)
        val have = mine.map { NatTmdb.clean(it.item.name).first.lowercase() }.toMutableSet()
        val web = read(ctx, "webProg").filter { it.url.startsWith("http") && it.dur > 0 && have.add(NatTmdb.clean(title(it)).first.lowercase()) }
            .map { w -> NatDb.Prog(asItem(w), w.url, sub(w), w.pos, w.dur) to w.ts }
        // Orden: lo más reciente primero, sea de esta TV o del celular
        val local = mine.map { it to (NatDb.get(ctx).progressAt(it.item.id)) }
        return (local + web).sortedByDescending { it.second }.map { it.first }.take(24)
    }
}

/** Historial: todo lo que reprodujiste aquí y en tu celular */
@OptIn(ExperimentalTvMaterial3Api::class)
@Composable
private fun HistoryScreen(onOpen: (NatDb.Item) -> Unit, onBack: () -> Unit) {
    val ctx = LocalContext.current
    class H(val item: NatDb.Item, val title: String, val sub: String, val at: Long, val where: String, val w: NatWebHist.W?)
    var list by remember { mutableStateOf<List<H>?>(null) }
    var rev by remember { mutableIntStateOf(0) }
    val tick = NatPlay.tick.intValue
    BackHandler { onBack() }
    LaunchedEffect(tick, rev) { list = io(emptyList()) {
        val db = NatDb.get(ctx)
        val mine = db.history(150).map { H(it.item, NatTmdb.clean(it.item.name).first, it.title, it.at, "Esta TV", null) }
        val seen = mine.map { it.title.lowercase() + "|" + it.sub.lowercase() }.toMutableSet()
        val web = NatWebHist.read(ctx, "webHist").map { w -> H(NatWebHist.asItem(w), NatTmdb.clean(NatWebHist.title(w)).first, NatWebHist.sub(w), w.ts, w.device.ifBlank { "Celular" }, w) }
            .filter { seen.add(it.title.lowercase() + "|" + it.sub.lowercase()) }
        (mine + web).sortedByDescending { it.at }
    } }
    fun ago(t: Long): String { val m = (System.currentTimeMillis() - t) / 60000
        return when { t <= 0 -> ""; m < 1 -> "Ahora"; m < 60 -> "Hace $m min"; m < 1440 -> "Hace ${m / 60} h"; m < 2880 -> "Ayer"; else -> "Hace ${m / 1440} días" } }
    Column(Modifier.fillMaxSize().padding(end = 30.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(top = 4.dp, bottom = 12.dp)) {
            Pill("‹ Volver", false) { onBack() }
            Text("Historial", color = Color.White, fontSize = 26.sp, fontWeight = FontWeight.Bold, modifier = Modifier.padding(start = 14.dp).weight(1f))
            if (!list.isNullOrEmpty()) Pill("Borrar el de esta TV", false) { bg { NatDb.get(ctx).clearHist(); rev++ }.start() }
        }
        val l = list
        if (l == null) Text("Cargando…", color = Color(0xFFB8BCC4), fontSize = 16.sp)
        else if (l.isEmpty()) Text("Aún no has visto nada. Aquí aparece lo que reproduces en esta TV y en tu celular.", color = Color(0xFFB8BCC4), fontSize = 16.sp)
        else LazyVerticalGrid(GridCells.Adaptive(250.dp), Modifier.fillMaxSize(), contentPadding = PaddingValues(bottom = 60.dp, top = 4.dp),
            horizontalArrangement = Arrangement.spacedBy(14.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
            itemsIndexed(l, key = { i, h -> h.item.id + "|" + h.sub + "|" + i }) { _, h ->
                var img by remember(h.item.id) { mutableStateOf(h.item.logo) }
                LaunchedEffect(h.item.id) { withContext(Dispatchers.IO) { try { NatTmdb.info(ctx, h.item) } catch (_: Exception) { null } }?.backdrop?.takeIf { b -> b.isNotBlank() }?.let { b -> img = b } }
                Surface(onClick = {
                    bg {
                        // Si está en tus listas se abre su ficha; si no, se reproduce el enlace guardado
                        val db = NatDb.get(ctx)
                        val it2 = if (!h.item.id.startsWith("w:")) h.item else db.findTitle(h.item.kind, h.title, "")
                        android.os.Handler(android.os.Looper.getMainLooper()).post {
                            if (it2 != null) onOpen(it2) else if (h.w != null && h.w.url.startsWith("http")) play(ctx, listOf(Triple(h.w.url, h.title, h.sub)), 0, false, h.item, h.w.pos)
                            else android.widget.Toast.makeText(ctx, "Ya no está en tus listas", android.widget.Toast.LENGTH_SHORT).show()
                        }
                    }.start()
                }, modifier = Modifier.fillMaxWidth(),
                    shape = ClickableSurfaceDefaults.shape(RoundedCornerShape(14.dp)),
                    colors = ClickableSurfaceDefaults.colors(containerColor = Color(0x12FFFFFF), focusedContainerColor = Color(0x26FFFFFF)),
                    border = ClickableSurfaceDefaults.border(focusedBorder = Border(androidx.compose.foundation.BorderStroke(3.dp, ACCENT))),
                    scale = ClickableSurfaceDefaults.scale(focusedScale = 1.04f)) {
                    Column {
                        Box(Modifier.fillMaxWidth().height(130.dp).background(Color(0xFF1A1C21))) {
                            if (img.isNotBlank()) AsyncImage(ImageRequest.Builder(ctx).data(img).size(500, 280).build(), h.title, Modifier.fillMaxSize(), contentScale = ContentScale.Crop)
                        }
                        Column(Modifier.padding(horizontal = 10.dp, vertical = 8.dp)) {
                            Text(h.title, color = Color.White, fontSize = 13.sp, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            if (h.sub.isNotBlank()) Text(h.sub, color = Color(0xFFD0D3D8), fontSize = 11.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Text(listOf(ago(h.at), h.where).filter { it.isNotBlank() }.joinToString(" · "), color = Color(0xFFA39C94), fontSize = 11.sp)
                        }
                    }
                }
            }
        }
    }
}

// ---------------- Radio (directorio abierto radio-browser.info; cada emisora la transmite su dueño) ----------------
private data class Station(val name: String, val url: String, val logo: String, val sub: String)
private val RADIO_SCOPES = listOf("CO" to "Colombia", "MX" to "México", "AR" to "Argentina", "ES" to "España", "US" to "Estados Unidos", "VE" to "Venezuela",
    "PE" to "Perú", "CL" to "Chile", "EC" to "Ecuador", "" to "Todo el mundo", "fav" to "★ Favoritas")
private val RADIO_TAGS = listOf("" to "Todas", "news" to "Noticias", "salsa" to "Salsa", "vallenato" to "Vallenato", "reggaeton" to "Reggaetón", "tropical" to "Tropical",
    "pop" to "Pop", "rock" to "Rock", "romantic" to "Románticas", "christian" to "Cristianas", "classical" to "Clásica", "jazz" to "Jazz")
private object Radio {
    private val HOSTS = listOf("https://de1.api.radio-browser.info", "https://de2.api.radio-browser.info", "https://fi1.api.radio-browser.info", "https://nl1.api.radio-browser.info")
    fun load(scope: String, tag: String, q: String): List<Station> {
        val qs = "/json/stations/search?hidebroken=true&order=clickcount&reverse=true&limit=150" + (if (scope.isNotBlank()) "&countrycode=$scope" else "") +
            (if (tag.isNotBlank()) "&tag=" + java.net.URLEncoder.encode(tag, "UTF-8") else "") + (if (q.isNotBlank()) "&name=" + java.net.URLEncoder.encode(q, "UTF-8") else "")
        var err: Exception? = null
        for (h in HOSTS) {
            try {
                val c = co.mivibra.tv.Net.open(h + qs, emptyMap(), 12000)
                val a = try { JSONArray(co.mivibra.tv.Net.body(c).bufferedReader().readText()) } finally { c.disconnect() }
                val seen = HashSet<String>(); val out = ArrayList<Station>()
                for (i in 0 until a.length()) { val s = a.optJSONObject(i) ?: continue
                    val name = s.optString("name").trim(); val url = s.optString("url_resolved").ifBlank { s.optString("url") }
                    if (name.isBlank() || url.isBlank() || !seen.add(name.lowercase())) continue
                    out.add(Station(name, url, s.optString("favicon"), listOf(s.optString("state"), s.optString("tags").split(',').take(2).joinToString(", ")).filter { it.isNotBlank() }.joinToString(" · ")))
                }
                return out
            } catch (e: Exception) { err = e }
        }
        throw err ?: Exception("sin conexión")
    }
    fun favs(ctx: android.content.Context): List<Station> = try { val a = JSONArray(ctx.getSharedPreferences("nat", 0).getString("radioFavs", "[]"))
        (0 until a.length()).map { a.getJSONObject(it).let { o -> Station(o.optString("name"), o.optString("url"), o.optString("logo"), o.optString("sub")) } } } catch (_: Exception) { emptyList() }
    fun toggleFav(ctx: android.content.Context, s: Station) {
        val l = favs(ctx).toMutableList(); if (l.removeAll { it.url == s.url }.not()) l.add(0, s)
        val a = JSONArray(); l.forEach { a.put(JSONObject().put("name", it.name).put("url", it.url).put("logo", it.logo).put("sub", it.sub)) }
        ctx.getSharedPreferences("nat", 0).edit().putString("radioFavs", a.toString()).apply()
    }
}

@OptIn(ExperimentalTvMaterial3Api::class)
@Composable
private fun RadioScreen(onBack: () -> Unit) {
    val ctx = LocalContext.current
    var scope by rememberSaveable { mutableStateOf("CO") }
    var tag by rememberSaveable { mutableStateOf("") }
    var q by rememberSaveable { mutableStateOf("") }
    var list by remember { mutableStateOf<List<Station>?>(null) }
    var err by remember { mutableStateOf("") }
    var favTick by remember { mutableIntStateOf(0) }
    val favs = remember(favTick) { Radio.favs(ctx).map { it.url }.toSet() }
    BackHandler { onBack() }
    LaunchedEffect(scope, tag, q, favTick) {
        if (scope == "fav") { list = Radio.favs(ctx); err = ""; return@LaunchedEffect }
        if (q.isNotEmpty()) kotlinx.coroutines.delay(400)
        val ck = "radio:$scope|$tag|${q.trim()}"
        (Mem.m[ck] as? List<Station>)?.let { list = it; return@LaunchedEffect }
        list = null; err = ""
        try { val r = withContext(Dispatchers.IO) { Radio.load(scope, tag, q.trim()) }; Mem.m[ck] = r; list = r } catch (e: Exception) { list = emptyList(); err = "No se pudo conectar con el directorio de radios." }
    }
    Column(Modifier.fillMaxSize().padding(end = 30.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Pill("‹ Volver", false) { onBack() }
            Text("Radio", color = Color.White, fontSize = 28.sp, fontWeight = FontWeight.Black, modifier = Modifier.padding(start = 10.dp))
        }
        LazyRow(contentPadding = PaddingValues(top = 8.dp, bottom = 4.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            items(RADIO_SCOPES, key = { "s" + it.first }) { (k, t) -> Pill(t, scope == k) { scope = k } }
        }
        if (scope != "fav") LazyRow(contentPadding = PaddingValues(bottom = 6.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            items(RADIO_TAGS, key = { "t" + it.first }) { (k, t) -> Pill(t, tag == k) { tag = k } }
        }
        if (scope != "fav") BasicTextField(q, { q = it }, singleLine = true, cursorBrush = SolidColor(ACCENT),
            textStyle = androidx.compose.ui.text.TextStyle(color = Color.White, fontSize = 18.sp),
            keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
            modifier = Modifier.padding(bottom = 10.dp).fillMaxWidth().background(Color(0xFF1A1C21), RoundedCornerShape(12.dp)).padding(12.dp),
            decorationBox = { inner -> if (q.isEmpty()) Text("Buscar emisora (ej. Caracol, Tropicana, La Mega)…", color = Color(0xFF8A8F98), fontSize = 18.sp); inner() })
        val l = list
        when {
            l == null -> Text("Buscando emisoras…", color = Color(0xFFB8BCC4), fontSize = 16.sp, modifier = Modifier.padding(8.dp))
            l.isEmpty() -> Text(err.ifBlank { if (scope == "fav") "Aún no tienes emisoras favoritas: usa ☆ junto a cada emisora." else "No hay emisoras con ese filtro." }, color = Color(0xFFB8BCC4), fontSize = 16.sp, modifier = Modifier.padding(8.dp))
            else -> LazyVerticalGrid(GridCells.Adaptive(250.dp), Modifier.fillMaxSize(), contentPadding = PaddingValues(bottom = 60.dp),
                horizontalArrangement = Arrangement.spacedBy(10.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                itemsIndexed(l, key = { i, s -> s.url + "#" + i }) { i, s ->
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Surface(onClick = { play(ctx, l.map { x -> Triple(x.url, x.name, "Radio · " + x.sub) }, i, true, null) }, modifier = Modifier.weight(1f).height(72.dp),
                            shape = ClickableSurfaceDefaults.shape(RoundedCornerShape(14.dp)),
                            colors = ClickableSurfaceDefaults.colors(containerColor = Color(0x12FFFFFF), focusedContainerColor = Color(0x2EFFFFFF)),
                            border = ClickableSurfaceDefaults.border(focusedBorder = Border(androidx.compose.foundation.BorderStroke(3.dp, ACCENT))),
                            scale = ClickableSurfaceDefaults.scale(focusedScale = 1.03f)) {
                            Row(Modifier.fillMaxSize().padding(10.dp), verticalAlignment = Alignment.CenterVertically) {
                                Box(Modifier.size(50.dp).background(Color(0x22FFFFFF), RoundedCornerShape(10.dp)), contentAlignment = Alignment.Center) {
                                    if (s.logo.startsWith("http")) AsyncImage(ImageRequest.Builder(ctx).data(s.logo).size(100, 100).build(), s.name, Modifier.fillMaxSize(), contentScale = ContentScale.Fit)
                                    else Text(s.name.take(1).uppercase(), color = Color.White, fontSize = 22.sp, fontWeight = FontWeight.Black)
                                }
                                Column(Modifier.padding(start = 10.dp)) {
                                    Text(s.name, color = Color.White, fontSize = 15.sp, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                    if (s.sub.isNotBlank()) Text(s.sub, color = Color(0xFFA39C94), fontSize = 12.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                }
                            }
                        }
                        Pill(if (s.url in favs) "★" else "☆", s.url in favs) { Radio.toggleFav(ctx, s); favTick++ }
                    }
                }
            }
        }
    }
}


// ---------------- +18 (solo con el PIN del usuario adulto; nunca en perfiles infantiles) ----------------
@Composable
private fun AdultScreen(onOpen: (NatDb.Item) -> Unit, onBack: () -> Unit) {
    val ctx = LocalContext.current
    BackHandler { onBack() }
    var groups by remember { mutableStateOf<List<Triple<Int, String, Int>>?>(null) }
    LaunchedEffect(Unit) { groups = io(emptyList()) { NatDb.get(ctx).adultGroups() } }
    Column(Modifier.fillMaxSize()) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Pill("‹ Volver", false) { onBack() }
            Text("+18", color = Color.White, fontSize = 28.sp, fontWeight = FontWeight.Black, modifier = Modifier.padding(start = 10.dp))
        }
        val g = groups
        when {
            g == null -> Text("Cargando…", color = Color(0xFFB8BCC4), fontSize = 16.sp, modifier = Modifier.padding(12.dp))
            g.isEmpty() -> Text("Tus listas no traen categorías para adultos.", color = Color(0xFFB8BCC4), fontSize = 17.sp, modifier = Modifier.padding(top = 30.dp))
            else -> LazyColumn(contentPadding = PaddingValues(bottom = 60.dp)) {
                items(g, key = { it.first.toString() + "|" + it.second }) { (k, name, n) ->
                    val label = (when (k) { NatDb.LIVE -> "En vivo"; NatDb.SERIES -> "Series"; else -> "Películas" }) + " · " + name + " · " + n
                    FetchRow(label, onOpen, ck = "adult:$k:$name") { n -> NatDb.get(ctx).byAdult(k, name, n) }
                }
            }
        }
    }
}


// ---------------- YouTube, Twitch y Kick (reproductores oficiales) ----------------
@OptIn(ExperimentalTvMaterial3Api::class)
@Composable
private fun VidCard(v: NatStreams.Vid, live: Boolean, onClick: () -> Unit) {
    val ctx = LocalContext.current
    Surface(onClick = onClick, modifier = Modifier.width(240.dp),
        shape = ClickableSurfaceDefaults.shape(RoundedCornerShape(14.dp)),
        colors = ClickableSurfaceDefaults.colors(containerColor = Color(0x12FFFFFF), focusedContainerColor = Color(0x2EFFFFFF)),
        border = ClickableSurfaceDefaults.border(focusedBorder = Border(androidx.compose.foundation.BorderStroke(3.dp, ACCENT))),
        scale = ClickableSurfaceDefaults.scale(focusedScale = 1.04f)) {
        Column {
            Box(Modifier.fillMaxWidth().height(135.dp).background(Color(0xFF1A1C21))) {
                if (v.thumb.startsWith("http")) AsyncImage(ImageRequest.Builder(ctx).data(v.thumb).size(480, 270).build(), v.title, Modifier.fillMaxSize(), contentScale = ContentScale.Crop)
                if (live) Text("EN VIVO", color = Color.White, fontSize = 11.sp, fontWeight = FontWeight.Black, modifier = Modifier.padding(8.dp).background(Color(0xFFE11D48), RoundedCornerShape(6.dp)).padding(horizontal = 6.dp, vertical = 2.dp))
            }
            Column(Modifier.padding(10.dp)) {
                Text(v.title, color = Color.White, fontSize = 14.sp, fontWeight = FontWeight.Bold, maxLines = 2, overflow = TextOverflow.Ellipsis)
                Text(v.sub, color = Color(0xFFA39C94), fontSize = 12.sp, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(top = 2.dp))
            }
        }
    }
}

@Composable
private fun StreamsScreen(tab: String, onBack: () -> Unit) {
    val ctx = LocalContext.current
    val name = if (tab == "kick") "Kick" else "Twitch"
    BackHandler { onBack() }
    var es by rememberSaveable(tab) { mutableStateOf(true) }
    var ch by rememberSaveable(tab) { mutableStateOf("") }
    var favTick by remember { mutableIntStateOf(0) }
    val favs = remember(tab, favTick) { NatStreams.favs(ctx, tab) }
    var list by remember(tab) { mutableStateOf<List<NatStreams.Vid>?>(null) }
    var err by remember(tab) { mutableStateOf("") }
    val hasKey = remember(tab) { NatStreams.hasKey(ctx, tab) }
    LaunchedEffect(tab, es) {
        if (!hasKey) return@LaunchedEffect
        val k = "st:$tab:$es"; (Mem.m[k] as? List<NatStreams.Vid>)?.let { list = it; return@LaunchedEffect }
        list = null; err = ""
        try { val r = withContext(Dispatchers.IO) { NatStreams.live(ctx, tab, es) }; Mem.m[k] = r; list = r } catch (e: Exception) { list = emptyList(); err = "$name respondió: " + (e.message ?: "error") }
    }
    val go: (String) -> Unit = { c -> val x = NatStreams.clean(c); if (x.isNotBlank()) { NatStreams.play(ctx, tab, x); favTick++ } }
    Column(Modifier.fillMaxSize().padding(end = 30.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Pill("‹ Volver", false) { onBack() }
            Text(name, color = Color.White, fontSize = 28.sp, fontWeight = FontWeight.Black, modifier = Modifier.padding(start = 10.dp))
        }
        Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(vertical = 8.dp)) {
            BasicTextField(ch, { ch = it }, singleLine = true, cursorBrush = SolidColor(ACCENT),
                textStyle = androidx.compose.ui.text.TextStyle(color = Color.White, fontSize = 18.sp),
                keyboardOptions = KeyboardOptions(imeAction = ImeAction.Go), keyboardActions = androidx.compose.foundation.text.KeyboardActions(onGo = { go(ch) }),
                modifier = Modifier.weight(1f).background(Color(0xFF1A1C21), RoundedCornerShape(12.dp)).padding(12.dp),
                decorationBox = { inner -> if (ch.isEmpty()) Text("Escribe el nombre del canal de $name…", color = Color(0xFF8A8F98), fontSize = 18.sp); inner() })
            Pill("Abrir", false) { go(ch) }
        }
        if (favs.isNotEmpty()) LazyRow(contentPadding = PaddingValues(bottom = 6.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            item { Text("Tus canales:", color = Color(0xFFA39C94), fontSize = 14.sp, modifier = Modifier.padding(top = 10.dp)) }
            items(favs, key = { "f$it" }) { f -> Pill(f, false) { go(f) } }
        }
        if (!hasKey) { Text("Para ver los canales que están en vivo ahora, el administrador debe poner las claves gratuitas de $name en Ajustes de la app. Mientras tanto puedes abrir cualquier canal escribiendo su nombre.", color = Color(0xFFB8BCC4), fontSize = 16.sp, modifier = Modifier.padding(top = 14.dp)); return@Column }
        Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(top = 4.dp, bottom = 8.dp)) {
            Text("En vivo ahora", color = Color.White, fontSize = 19.sp, fontWeight = FontWeight.Bold, modifier = Modifier.padding(end = 12.dp))
            Pill("Español", es) { es = true }; Pill("Todos", !es) { es = false }
        }
        val l = list
        when {
            l == null -> Text("Buscando canales en vivo…", color = Color(0xFFB8BCC4), fontSize = 16.sp)
            l.isEmpty() -> Text(err.ifBlank { "No hay canales en vivo con este filtro." }, color = Color(0xFFB8BCC4), fontSize = 16.sp)
            else -> LazyVerticalGrid(GridCells.Adaptive(240.dp), Modifier.fillMaxSize(), contentPadding = PaddingValues(bottom = 60.dp),
                horizontalArrangement = Arrangement.spacedBy(12.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                itemsIndexed(l, key = { i, v -> v.id + "#" + i }) { _, v -> VidCard(v, true) { go(v.id) } }
            }
        }
    }
}

@Composable
private fun YouTubeScreen(onBack: () -> Unit) {
    val ctx = LocalContext.current
    BackHandler { onBack() }
    var q by rememberSaveable { mutableStateOf("") }
    var sent by rememberSaveable { mutableStateOf("") }
    var list by remember { mutableStateOf<List<NatStreams.Vid>?>(null) }
    var err by remember { mutableStateOf("") }
    val hasKey = remember { NatStreams.ytKey(ctx).isNotBlank() }
    LaunchedEffect(sent) {
        if (!hasKey) return@LaunchedEffect
        val k = "yt:$sent"; (Mem.m[k] as? List<NatStreams.Vid>)?.let { list = it; return@LaunchedEffect }
        list = null; err = ""
        try { val r = withContext(Dispatchers.IO) { NatStreams.youtube(ctx, sent) }; Mem.m[k] = r; list = r } catch (e: Exception) { list = emptyList(); err = "YouTube respondió: " + (e.message ?: "error") }
    }
    Column(Modifier.fillMaxSize().padding(end = 30.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Pill("‹ Volver", false) { onBack() }
            Text("YouTube", color = Color.White, fontSize = 28.sp, fontWeight = FontWeight.Black, modifier = Modifier.padding(start = 10.dp))
        }
        Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(vertical = 8.dp)) {
            BasicTextField(q, { q = it }, singleLine = true, cursorBrush = SolidColor(ACCENT),
                textStyle = androidx.compose.ui.text.TextStyle(color = Color.White, fontSize = 18.sp),
                keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search), keyboardActions = androidx.compose.foundation.text.KeyboardActions(onSearch = { sent = q.trim() }),
                modifier = Modifier.weight(1f).background(Color(0xFF1A1C21), RoundedCornerShape(12.dp)).padding(12.dp),
                decorationBox = { inner -> if (q.isEmpty()) Text("Buscar en YouTube…", color = Color(0xFF8A8F98), fontSize = 18.sp); inner() })
            Pill("Buscar", false) { sent = q.trim() }
            if (sent.isNotEmpty()) Pill("Tendencias", false) { q = ""; sent = "" }
        }
        if (!hasKey) { Text("Para ver tendencias y buscar videos aquí, el administrador debe poner la clave de YouTube en Ajustes de la app.", color = Color(0xFFB8BCC4), fontSize = 16.sp, modifier = Modifier.padding(top = 14.dp))
            Row(Modifier.padding(top = 10.dp)) { Pill("Abrir la app de YouTube", false) { try { ctx.startActivity(Intent(Intent.ACTION_VIEW, android.net.Uri.parse("https://www.youtube.com")).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) } catch (_: Exception) {} } }
            return@Column }
        Text(if (sent.isEmpty()) "Tendencias en Colombia" else "Resultados para «$sent»", color = Color.White, fontSize = 19.sp, fontWeight = FontWeight.Bold, modifier = Modifier.padding(bottom = 8.dp))
        val l = list
        when {
            l == null -> Text("Cargando videos…", color = Color(0xFFB8BCC4), fontSize = 16.sp)
            l.isEmpty() -> Text(err.ifBlank { "Sin resultados." }, color = Color(0xFFB8BCC4), fontSize = 16.sp)
            else -> LazyVerticalGrid(GridCells.Adaptive(240.dp), Modifier.fillMaxSize(), contentPadding = PaddingValues(bottom = 60.dp),
                horizontalArrangement = Arrangement.spacedBy(12.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                itemsIndexed(l, key = { i, v -> v.id + "#" + i }) { _, v -> VidCard(v, false) { NatStreams.play(ctx, "youtube", v.id) } }
            }
        }
    }
}


// ---------------- Música, Podcast y Juegos ----------------
@OptIn(ExperimentalTvMaterial3Api::class)
@Composable
private fun ArtCard(title: String, sub: String, art: String, onClick: () -> Unit) {
    val ctx = LocalContext.current
    Surface(onClick = onClick, modifier = Modifier.width(150.dp),
        shape = ClickableSurfaceDefaults.shape(RoundedCornerShape(14.dp)),
        colors = ClickableSurfaceDefaults.colors(containerColor = Color(0x12FFFFFF), focusedContainerColor = Color(0x2EFFFFFF)),
        border = ClickableSurfaceDefaults.border(focusedBorder = Border(androidx.compose.foundation.BorderStroke(3.dp, ACCENT))),
        scale = ClickableSurfaceDefaults.scale(focusedScale = 1.05f)) {
        Column {
            Box(Modifier.fillMaxWidth().height(150.dp).background(Color(0xFF1A1C21)), contentAlignment = Alignment.Center) {
                if (art.startsWith("http")) AsyncImage(ImageRequest.Builder(ctx).data(art).size(300, 300).build(), title, Modifier.fillMaxSize(), contentScale = ContentScale.Crop)
                else Text(title.take(2).uppercase(), color = Color.White, fontSize = 30.sp, fontWeight = FontWeight.Black)
            }
            Column(Modifier.padding(8.dp)) {
                Text(title, color = Color.White, fontSize = 13.sp, fontWeight = FontWeight.Bold, maxLines = 2, overflow = TextOverflow.Ellipsis)
                if (sub.isNotBlank()) Text(sub, color = Color(0xFFA39C94), fontSize = 11.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
        }
    }
}

/** Encabezado con Volver, título y buscador (Enter o «Buscar») */
@Composable
private fun SearchHead(title: String, hint: String, q: String, onQ: (String) -> Unit, onSearch: () -> Unit, onBack: () -> Unit, extra: @Composable () -> Unit = {}) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        Pill("‹ Volver", false) { onBack() }
        Text(title, color = Color.White, fontSize = 28.sp, fontWeight = FontWeight.Black, modifier = Modifier.padding(start = 10.dp, end = 12.dp))
        extra()
    }
    Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(vertical = 8.dp)) {
        BasicTextField(q, onQ, singleLine = true, cursorBrush = SolidColor(ACCENT),
            textStyle = androidx.compose.ui.text.TextStyle(color = Color.White, fontSize = 18.sp),
            keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search), keyboardActions = androidx.compose.foundation.text.KeyboardActions(onSearch = { onSearch() }),
            modifier = Modifier.weight(1f).background(Color(0xFF1A1C21), RoundedCornerShape(12.dp)).padding(12.dp),
            decorationBox = { inner -> if (q.isEmpty()) Text(hint, color = Color(0xFF8A8F98), fontSize = 18.sp); inner() })
        Pill("Buscar", false) { onSearch() }
    }
}

@Composable
private fun CardList(key: String, load: () -> List<NatMedia.Card>, empty: String, onPick: (List<NatMedia.Card>, Int) -> Unit) {
    var list by remember(key) { mutableStateOf<List<NatMedia.Card>?>(Mem.m[key] as? List<NatMedia.Card>) }
    var err by remember(key) { mutableStateOf("") }
    var again by remember(key) { mutableIntStateOf(0) }
    LaunchedEffect(key, again) {
        if (list != null) return@LaunchedEffect
        // Un corte de internet no deja la pantalla vacía: se intenta 3 veces y luego hay un botón para volver a pedir
        for (n in 0..2) {
            try { val r = withContext(Dispatchers.IO) { load() }; if (r.isNotEmpty()) Mem.m[key] = r; err = ""; list = r; return@LaunchedEffect }
            catch (e: kotlinx.coroutines.CancellationException) { throw e }
            catch (e: Exception) { err = "No se pudo cargar. Revisa el internet del TV."; if (n < 2) kotlinx.coroutines.delay(1500L * (n + 1)) }
        }
        list = emptyList()
    }
    val l = list
    when {
        l == null -> Text("Cargando…", color = Color(0xFFB8BCC4), fontSize = 16.sp)
        l.isEmpty() -> Column { Text(err.ifBlank { empty }, color = Color(0xFFB8BCC4), fontSize = 16.sp)
            if (err.isNotBlank()) Row(Modifier.padding(top = 10.dp)) { Pill("Intentar de nuevo", false) { list = null; again++ } } }
        else -> LazyVerticalGrid(GridCells.Adaptive(150.dp), Modifier.fillMaxSize(), contentPadding = PaddingValues(bottom = 60.dp),
            horizontalArrangement = Arrangement.spacedBy(12.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            itemsIndexed(l, key = { i, c -> c.id + i }) { i, c -> ArtCard(c.title, c.sub, c.art) { onPick(l, i) } }
        }
    }
}

@Composable
private fun MusicScreen(pid: String, onBack: () -> Unit) {
    val ctx = LocalContext.current
    BackHandler { onBack() }
    var q by rememberSaveable { mutableStateOf("") }
    var sent by rememberSaveable { mutableStateOf("") }
    var tab by rememberSaveable { mutableStateOf("store") }
    LaunchedEffect(Unit) { co.mivibra.tv.MainActivity.runJs("MV.ACT&&MV.ACT.natMusic&&MV.ACT.natMusic()") }
    // Mientras la app termina de leer la tienda de la nube, se vuelve a preguntar
    LaunchedEffect(Unit) {
        repeat(48) {
            kotlinx.coroutines.delay(2500)
            // Solo se mira el comienzo (con miles de canciones leer todo cada vez trababa la pantalla)
            val r = NatBus.data["music"]
            if (r != null && !r.take(200).contains("\"loading\":true")) return@LaunchedEffect
            co.mivibra.tv.MainActivity.runJs("MV.ACT&&MV.ACT.natMusic&&MV.ACT.natMusic()")
        }
    }
    // La lista se lee por detrás y queda guardada en el equipo: la próxima vez la música aparece de una, aunque la nube tarde
    var data by remember { mutableStateOf(Mem.m["musicData"] as? JSONObject) }
    val raw = NatBus.data["music"]
    LaunchedEffect(raw) {
        val f = java.io.File(ctx.filesDir, "nat_music.json")
        val o = io(null as JSONObject?) {
            if (raw != null) { val n = JSONObject(raw); if ((n.optJSONArray("store")?.length() ?: 0) > 0) { java.io.File(f.path + ".tmp").let { t -> t.writeText(raw); t.renameTo(f) }; n }
                // La nube todavía no contesta: se sigue mostrando lo último que hubo
                else if (n.optBoolean("loading") && f.isFile) JSONObject(f.readText()).also { c -> n.optJSONArray("local")?.let { c.put("local", it) }; c.put("scanning", n.optBoolean("scanning")) } else n }
            else if (data == null && f.isFile) JSONObject(f.readText()) else null
        }
        if (o != null) { Mem.m["musicData"] = o; data = o }
    }
    Column(Modifier.fillMaxSize().padding(end = 30.dp)) {
        SearchHead("Música", "Buscar canciones o artistas…", q, { q = it }, { sent = q.trim() }, onBack) {
            Pill("MiVibra Music Store", tab == "store") { tab = "store" }
            Pill("Mi música", tab == "mine") { tab = "mine" }
            Pill("Música libre", tab == "free") { tab = "free" }
            Pill("YouTube Music", false) { try { ctx.startActivity(Intent(Intent.ACTION_VIEW, android.net.Uri.parse("https://music.youtube.com")).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) } catch (_: Exception) {} }
        }
        when (tab) {
            "store" -> data.let { if (it == null) {
                var slow by remember { mutableIntStateOf(0) }
                LaunchedEffect(slow) { if (slow % 2 == 0) { kotlinx.coroutines.delay(25_000); slow++ } }
                Column { Text(if (slow % 2 == 0) "Cargando la música…" else "La tienda de música está tardando. Mientras tanto puedes oír «Mi música» o «Música libre».", color = Color(0xFFB8BCC4), fontSize = 16.sp)
                    if (slow % 2 == 1) Row(Modifier.padding(top = 10.dp)) { Pill("Intentar de nuevo", false) { slow++; co.mivibra.tv.MainActivity.runJs("MV.ACT&&MV.ACT.natMusic&&MV.ACT.natMusic()") } } }
            } else StoreMusic(it, q.trim()) }
            "mine" -> MyMusic(data ?: JSONObject(), q.trim())
            else -> {
                Text(if (sent.isEmpty()) "Lo más escuchado hoy · música libre de Audius" else "Resultados para «$sent»", color = Color.White, fontSize = 18.sp, fontWeight = FontWeight.Bold, modifier = Modifier.padding(bottom = 8.dp))
                CardList("music:$sent", { NatMedia.music(sent) }, "Sin canciones.") { l, i -> play(ctx, l.map { Triple(it.url, it.title, it.sub) }, i, false, null) }
            }
        }
    }
}

/** Enlace que el reproductor abre directo (Drive, Dropbox, enlace normal); MEGA, MediaFire y álbumes los prepara la app */
private fun songDirect(u: String, z: Boolean): String? {
    if (z || u.isBlank() || Regex("mediafire\\.com/|^mega:|mega\\.(nz|co\\.nz)/", RegexOption.IGNORE_CASE).containsMatchIn(u)) return null
    Regex("(?:drive|docs)\\.google\\.com/(?:file/d/|open\\?id=|uc\\?(?:[^#]*&)?id=)([\\w-]{10,})").find(u)?.let { return "https://drive.usercontent.google.com/download?id=" + it.groupValues[1] + "&export=download&confirm=t" }
    Regex("drive\\.usercontent\\.google\\.com/[^?]*\\?(?:[^#]*&)?id=([\\w-]{10,})").find(u)?.let { return "https://drive.usercontent.google.com/download?id=" + it.groupValues[1] + "&export=download&confirm=t" }
    if (u.contains("dropbox.com/")) return u.replace(Regex("[?&]dl=0"), "") + (if (u.contains('?')) "&" else "?") + "raw=1"
    return if (u.startsWith("http")) u else null
}
/** Archivo del equipo (la app lo pasa como enlace interno con la ruta en base64) */
private fun localMedia(u: String): String {
    val m = Regex("appassets\\.androidplatform\\.net/media/([A-Za-z0-9_-]+)\\.").find(u) ?: return u
    return try { val p = String(android.util.Base64.decode(m.groupValues[1], android.util.Base64.URL_SAFE or android.util.Base64.NO_PADDING), Charsets.UTF_8); if (p.startsWith("/")) "file://$p" else p } catch (_: Exception) { u }
}

@Composable
private fun StoreMusic(data: JSONObject, q: String) {
    val ctx = LocalContext.current
    val all = remember(data) { val a = data.optJSONArray("store") ?: JSONArray(); (0 until a.length()).map { a.getJSONObject(it) } }
    var album by rememberSaveable { mutableStateOf("") }
    var wait by remember { mutableStateOf("") }
    // Respuesta de la app con el enlace real de la canción elegida
    val reply = if (wait.isNotEmpty()) NatBus.data["song:$wait"] else null
    LaunchedEffect(reply) {
        val r = reply ?: return@LaunchedEffect
        val o = JSONObject(r); val id = wait; wait = ""; NatBus.data.remove("song:$id")
        val l = NatBus.data["queue"]?.let { JSONArray(it) } ?: return@LaunchedEffect
        if (o.optString("err").isNotBlank()) { android.widget.Toast.makeText(ctx, o.optString("err"), android.widget.Toast.LENGTH_LONG).show(); return@LaunchedEffect }
        val q2 = ArrayList<Triple<String, String, String>>(); var idx = 0
        for (k in 0 until l.length()) { val s = l.getJSONObject(k)
            val u = if (s.optString("id") == id) localMedia(o.optString("u")) else songDirect(s.optString("u"), s.optInt("z") == 1 || s.optInt("k") == 1) ?: continue
            if (s.optString("id") == id) idx = q2.size
            q2.add(Triple(u, s.optString("t"), listOf(s.optString("a"), s.optString("al")).filter { it.isNotBlank() }.joinToString(" · ")))
        }
        if (q2.isNotEmpty()) play(ctx, q2, idx, false, null)
    }
    // Si la app de atrás no contesta (Android la cerró por memoria) no se queda en «Preparando…» para siempre
    LaunchedEffect(wait) { if (wait.isNotEmpty()) { kotlinx.coroutines.delay(60_000); wait = ""; android.widget.Toast.makeText(ctx, "Esta canción no respondió. Prueba con otra o vuelve a intentar.", android.widget.Toast.LENGTH_LONG).show() } }
    if (all.isEmpty() && data.optBoolean("loading")) { Text("Cargando las canciones de MiVibra Music Store…", color = Color(0xFFB8BCC4), fontSize = 16.sp); return }
    if (all.isEmpty()) { Text(data.optString("why").ifBlank { "Todavía no hay canciones en MiVibra Music Store." }, color = Color(0xFFB8BCC4), fontSize = 16.sp); return }
    val albums = remember(all) { all.map { it.optString("al") }.filter { it.isNotBlank() }.groupingBy { it }.eachCount().entries.sortedByDescending { it.value }.map { it.key }.take(60) }
    val shown = remember(all, album, q) { val w = norm(q); all.filter { (album.isEmpty() || it.optString("al") == album) && (w.isBlank() || norm(it.optString("t") + " " + it.optString("a") + " " + it.optString("al")).contains(w)) } }
    if (wait.isNotEmpty()) Text("Preparando la canción…", color = ACCENT, fontSize = 15.sp, fontWeight = FontWeight.Bold, modifier = Modifier.padding(bottom = 6.dp))
    if (albums.isNotEmpty()) LazyRow(contentPadding = PaddingValues(bottom = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        item { Pill("Todas · ${all.size}", album.isEmpty()) { album = "" } }
        items(albums, key = { it }) { a -> Pill(a, album == a) { album = a } }
    }
    LazyVerticalGrid(GridCells.Adaptive(150.dp), Modifier.fillMaxSize(), contentPadding = PaddingValues(bottom = 60.dp),
        horizontalArrangement = Arrangement.spacedBy(12.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        items(shown.size, key = { shown[it].optString("id") + it }) { i -> val s = shown[i]
            ArtCard(s.optString("t"), s.optString("a"), s.optString("c")) {
                val id = s.optString("id")
                NatBus.data["queue"] = JSONArray(shown.drop(i).take(80)).toString()
                val direct = songDirect(s.optString("u"), s.optInt("z") == 1 || s.optInt("k") == 1)
                if (direct != null) { NatBus.data["song:$id"] = JSONObject().put("u", direct).toString(); wait = id }
                else { wait = id; co.mivibra.tv.MainActivity.runJs("MV.ACT&&MV.ACT.natSong&&MV.ACT.natSong(" + JSONObject.quote(id) + ")") }
            }
        }
    }
}

@Composable
private fun MyMusic(data: JSONObject, q: String) {
    val ctx = LocalContext.current
    val all = remember(data) { val a = data.optJSONArray("local") ?: JSONArray(); (0 until a.length()).map { a.getJSONObject(it) } }
    var folder by rememberSaveable { mutableStateOf("") }
    Row(Modifier.padding(bottom = 8.dp)) {
        Pill(if (data.optBoolean("scanning")) "Buscando canciones…" else "⟳ Buscar mi música (memoria y USB)", data.optBoolean("scanning")) { co.mivibra.tv.MainActivity.runJs("MV.ACT&&MV.ACT.natMusicScan&&MV.ACT.natMusicScan()") }
    }
    if (all.isEmpty()) { Text("No hay canciones guardadas en este equipo. Toca «Buscar mi música» para encontrar MP3, M4A, FLAC… en la memoria y las USB.", color = Color(0xFFB8BCC4), fontSize = 16.sp); return }
    val folders = remember(all) { all.map { it.optString("s") }.distinct() }
    LazyRow(contentPadding = PaddingValues(bottom = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        item { Pill("Todas · ${all.size}", folder.isEmpty()) { folder = "" } }
        items(folders, key = { it }) { f -> Pill(f, folder == f) { folder = f } }
    }
    val shown = remember(all, folder, q) { val w = norm(q); all.filter { (folder.isEmpty() || it.optString("s") == folder) && (w.isBlank() || norm(it.optString("t")).contains(w)) } }
    LazyColumn(contentPadding = PaddingValues(bottom = 60.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        items(shown.size) { i -> val t = shown[i]
            Pill("♪  " + t.optString("t") + "  ·  " + t.optString("s"), false) { play(ctx, shown.drop(i).take(200).map { x -> Triple(localMedia(x.optString("u")), x.optString("t"), x.optString("s")) }, 0, false, null) }
        }
    }
}

@Composable
private fun PodcastScreen(onBack: () -> Unit) {
    val ctx = LocalContext.current
    var q by rememberSaveable { mutableStateOf("") }
    var sent by rememberSaveable { mutableStateOf("") }
    var show by remember { mutableStateOf<NatMedia.Card?>(null) }
    BackHandler { if (show != null) show = null else onBack() }
    Column(Modifier.fillMaxSize().padding(end = 30.dp)) {
        val sh = show
        if (sh != null) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Pill("‹ Volver", false) { show = null }
                Text(sh.title, color = Color.White, fontSize = 24.sp, fontWeight = FontWeight.Black, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(start = 10.dp))
            }
            Spacer(Modifier.height(10.dp))
            CardList("pod:" + sh.id, { NatMedia.episodes(sh.id).map { it.copy(art = it.art.ifBlank { sh.art }) } }, "Este programa no tiene capítulos.") { l, i -> play(ctx, l.map { Triple(it.url, it.title, sh.title) }, i, false, null) }
            return@Column
        }
        SearchHead("Podcast", "Buscar programas…", q, { q = it }, { sent = q.trim() }, onBack)
        Text(if (sent.isEmpty()) "Los más escuchados en Colombia" else "Resultados para «$sent»", color = Color.White, fontSize = 18.sp, fontWeight = FontWeight.Bold, modifier = Modifier.padding(bottom = 8.dp))
        CardList("pods:$sent", { NatMedia.podcasts(sent) }, "Sin programas.") { l, i -> show = l[i] }
    }
}

@OptIn(ExperimentalTvMaterial3Api::class)
@Composable
private fun GamesScreen(pid: String, onBack: () -> Unit) {
    // Modo consola de la versión de TV: tus juegos con su carátula, por consola, jugados recientemente, buscador y la tienda
    val ctx = LocalContext.current
    BackHandler { onBack() }
    var ver by remember { mutableIntStateOf(0) }
    val all = remember(ver) { NatMedia.games(ctx) }
    val recentPaths = remember(ver) { NatMedia.recent(ctx) }
    var sys by rememberSaveable { mutableStateOf("") }
    var q by rememberSaveable { mutableStateOf("") }
    var scanning by remember { mutableStateOf(false) }
    // Mientras se buscan juegos, la lista se vuelve a leer sola
    LaunchedEffect(scanning) { if (scanning) repeat(24) { kotlinx.coroutines.delay(5000); ver++ }; scanning = false }
    val systems = remember(all) { all.groupBy { it.sys }.map { it.key to it.value.size }.sortedByDescending { it.second } }
    val shown = remember(all, sys, q) { all.filter { (sys.isEmpty() || it.sys == sys) && (q.isBlank() || it.name.contains(q.trim(), true)) } }
    val recent = remember(all, recentPaths) { recentPaths.mapNotNull { p -> all.firstOrNull { it.path == p } } }
    var tab by rememberSaveable { mutableStateOf(if (all.isEmpty()) "store" else "mine") }
    var prep by remember { mutableStateOf("") }
    val scope = rememberCoroutineScope()
    // Se abre aquí mismo: descarga el emulador si falta (solo la primera vez), descomprime si hace falta y arranca el juego
    val launch: (NatMedia.Game) -> Unit = launch@{ g ->
        val n = g.nat
        // Casos especiales (arcade, Neo Geo, RetroArch, PPSSPP, Drive): los prepara la app por detrás; solo aparece si hay que elegir algo
        if (n == null) { co.mivibra.tv.MainActivity.runJs("MV.ACT&&MV.ACT.natRomBg&&MV.ACT.natRomBg(" + JSONObject.quote(g.path) + ")"); NatMedia.played(ctx, g.path)
            android.widget.Toast.makeText(ctx, "Abriendo ${g.name}…", android.widget.Toast.LENGTH_SHORT).show(); return@launch }
        if (prep.isNotEmpty()) return@launch
        prep = "Preparando ${g.name}…"
        scope.launch {
            val err = withContext(Dispatchers.IO) {
                try {
                    val core = n.optString("core")
                    if (!co.mivibra.tv.Cores.installed(ctx, core)) co.mivibra.tv.Cores.download(ctx, core, n.optString("src")) { p -> prep = "Descargando el emulador de ${g.sys}… " + (if (p >= 0) "$p%" else "") }
                    var path = g.path
                    val ext = path.substringAfterLast('.', "").lowercase()
                    if (ext == "zip" || ext == "7z" || ext == "rar") {
                        val ex = n.optJSONArray("exts")?.let { a -> (0 until a.length()).map { a.optString(it).lowercase() } }.orEmpty()
                        path = co.mivibra.tv.Storage.unzipRom(ctx, co.mivibra.tv.Storage.toLocalFile(ctx, path).absolutePath, ex, onPct = { p -> prep = "Descomprimiendo… $p%" })
                    }
                    val rom = co.mivibra.tv.Storage.toLocalFile(ctx, path)
                    if (!rom.exists()) throw Exception("No se encuentra el juego (¿desconectaste la USB?)")
                    withContext(Dispatchers.Main) {
                        ctx.startActivity(Intent(ctx, co.mivibra.tv.GameActivity::class.java)
                            .putExtra("core", co.mivibra.tv.Cores.file(ctx, core).absolutePath).putExtra("rom", rom.absolutePath)
                            .putExtra("title", g.name).putExtra("shader", n.optString("shader", "default")).putExtra("sys", n.optString("sys")))
                    }
                    NatMedia.played(ctx, g.path); null
                } catch (e: OutOfMemoryError) { "El TV no tiene memoria suficiente para abrir este comprimido. Envíalo en .zip o sin comprimir." }
                catch (e: Exception) { e.message ?: "No se pudo abrir el juego" }
            }
            prep = ""
            if (err != null) android.widget.Toast.makeText(ctx, err, android.widget.Toast.LENGTH_LONG).show() else ver++
        }
    }
    var sel by remember { mutableStateOf<NatMedia.StoreGame?>(null) }
    var last by remember { mutableStateOf("") }
    sel?.let { g -> StoreDetail(g, pid) { sel = null }; return }
    Column(Modifier.fillMaxSize().padding(end = 30.dp)) {
        SearchHead("Juegos", "Buscar juego…", q, { q = it }, {}, onBack) {
            Pill("Mis juegos" + (if (all.isNotEmpty()) " · ${all.size}" else ""), tab == "mine") { tab = "mine" }
            Pill("GameStore", tab == "store") { tab = "store" }
            Pill("Mi avatar", false) { GameWebActivity.open(ctx, NatMedia.MOVE + "muneco/?q=0") }
        }
        if (tab == "store") { GameStore(q, last) { last = it.id; sel = it }; return@Column }
        if (tab == "emu") { EmuSettings(pid) { tab = "mine" }; return@Column }
        Row(Modifier.padding(bottom = 8.dp)) {
            Pill(if (scanning) "Buscando juegos…" else "⟳ Buscar juegos (memoria, USB, discos)", scanning) { if (!scanning) { co.mivibra.tv.MainActivity.runJs("MV.ACT&&MV.ACT.natScan&&MV.ACT.natScan()"); scanning = true } }
            Pill("Emuladores, BIOS y mandos", false) { tab = "emu" }
        }
        if (prep.isNotEmpty()) Text(prep, color = ACCENT, fontSize = 16.sp, fontWeight = FontWeight.Bold, modifier = Modifier.padding(bottom = 8.dp))
        if (all.isEmpty()) { Text("Aún no hay juegos. Conecta una USB o disco con tus ROMs (o cópialas a la memoria) y toca «Buscar juegos». También puedes obtener juegos gratis en GameStore.", color = Color(0xFFB8BCC4), fontSize = 16.sp, modifier = Modifier.padding(top = 10.dp)); return@Column }
        LazyRow(contentPadding = PaddingValues(bottom = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            item { Pill("Todo · " + all.size, sys.isEmpty()) { sys = "" } }
            items(systems, key = { it.first }) { (s, n) -> Pill("$s · $n", sys == s) { sys = s } }
        }
        LazyVerticalGrid(GridCells.Adaptive(150.dp), Modifier.fillMaxSize(), contentPadding = PaddingValues(bottom = 60.dp),
            horizontalArrangement = Arrangement.spacedBy(12.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            if (recent.isNotEmpty() && sys.isEmpty() && q.isBlank()) {
                item(span = { androidx.compose.foundation.lazy.grid.GridItemSpan(maxLineSpan) }) { Text("Jugados recientemente", color = Color.White, fontSize = 18.sp, fontWeight = FontWeight.Bold) }
                items(recent.size, key = { "r" + recent[it].path + "#" + it }) { i -> GameCard(recent[i]) { launch(recent[i]) } }
                item(span = { androidx.compose.foundation.lazy.grid.GridItemSpan(maxLineSpan) }) { Text("Todos tus juegos", color = Color.White, fontSize = 18.sp, fontWeight = FontWeight.Bold, modifier = Modifier.padding(top = 8.dp)) }
            }
            items(shown.size, key = { shown[it].path + "#" + it }) { i -> GameCard(shown[i]) { launch(shown[i]) } }
        }
    }
}

@OptIn(ExperimentalTvMaterial3Api::class)
@Composable
private fun GameCard(g: NatMedia.Game, onClick: () -> Unit) {
    val ctx = LocalContext.current
    val c = try { Color(android.graphics.Color.parseColor(g.color)) } catch (_: Exception) { Color(0xFF6B7280) }
    var failed by remember(g.path) { mutableStateOf(false) }
    Surface(onClick = onClick, modifier = Modifier.width(150.dp),
        shape = ClickableSurfaceDefaults.shape(RoundedCornerShape(14.dp)),
        colors = ClickableSurfaceDefaults.colors(containerColor = Color(0x12FFFFFF), focusedContainerColor = Color(0x2EFFFFFF)),
        border = ClickableSurfaceDefaults.border(focusedBorder = Border(androidx.compose.foundation.BorderStroke(3.dp, ACCENT))),
        scale = ClickableSurfaceDefaults.scale(focusedScale = 1.06f)) {
        Column {
            Box(Modifier.fillMaxWidth().height(170.dp).background(Brush.linearGradient(listOf(c.copy(alpha = 0.85f), Color(0xFF16181D)))), contentAlignment = Alignment.Center) {
                if (failed || g.thumb.isBlank()) Text(g.name.take(18), color = Color.White, fontSize = 15.sp, fontWeight = FontWeight.Black, maxLines = 3, modifier = Modifier.padding(10.dp))
                else AsyncImage(ImageRequest.Builder(ctx).data(g.thumb).size(300, 340).build(), g.name, Modifier.fillMaxSize().padding(6.dp), contentScale = ContentScale.Fit, onError = { failed = true })
            }
            Column(Modifier.padding(8.dp)) {
                Text(g.name, color = Color.White, fontSize = 13.sp, fontWeight = FontWeight.Bold, maxLines = 2, overflow = TextOverflow.Ellipsis)
                Text(g.sys, color = Color(0xFFA39C94), fontSize = 11.sp, maxLines = 1)
            }
        }
    }
}

// ---------------- GameStore: todos los juegos en un solo lugar (deportes con tu cuerpo, Turbo RC, minigolf, consolas) ----------------
private val CREMA = Color(0xFFF3EFEA)
private val TINTA = Color(0xFF14100C)
private val STORE_CATS = listOf("Con tu cuerpo", "Carreras", "Puntería", "Estadio", "Fiesta")
/** Juegos con partida en línea (los mismos de online.js) */
private val ONLINE = setOf("minigolf", "bolos", "dardos", "golf", "arco", "rc", "carrera", "tenis-cancha", "tenis", "boxeo", "futbol", "americano", "beisbol", "voley", "vallas", "planos", "salto", "esqui", "baile")
private fun storePlay(ctx: android.content.Context, g: NatMedia.StoreGame) {
    if (g.ruta.isNotBlank()) GameWebActivity.open(ctx, NatMedia.MOVE + g.ruta + "?q=0")
    else co.mivibra.tv.MainActivity.runJs("MV.ACT&&MV.ACT.natTdPlay&&MV.ACT.natTdPlay(" + JSONObject.quote(g.id) + ")")
}

/** Botón redondo de GameStore: el principal crema, los demás oscuros; con foco lleva el aro del color del tema */
@OptIn(ExperimentalTvMaterial3Api::class)
@Composable
private fun StoreBtn(text: String, main: Boolean = false, modifier: Modifier = Modifier, onClick: () -> Unit) {
    Surface(onClick = onClick, modifier = modifier.padding(end = 10.dp),
        shape = ClickableSurfaceDefaults.shape(RoundedCornerShape(50)),
        colors = ClickableSurfaceDefaults.colors(containerColor = if (main) CREMA else Color(0xFF26231F), contentColor = if (main) TINTA else CREMA,
            focusedContainerColor = if (main) CREMA else Color(0xFF3A352F), focusedContentColor = if (main) TINTA else CREMA),
        border = ClickableSurfaceDefaults.border(focusedBorder = Border(androidx.compose.foundation.BorderStroke(3.dp, ACCENT), inset = (-3).dp, shape = RoundedCornerShape(50))),
        scale = ClickableSurfaceDefaults.scale(focusedScale = 1f)) {
        Text(text, color = if (main) TINTA else CREMA, fontSize = if (main) 16.sp else 14.sp, fontWeight = FontWeight.Black, maxLines = 1, modifier = Modifier.padding(horizontal = if (main) 24.dp else 18.dp, vertical = if (main) 11.dp else 9.dp))
    }
}

/** Botón según el estado: Jugar, Descargar o el avance */
@Composable
private fun StoreMain(g: NatMedia.StoreGame, modifier: Modifier = Modifier) {
    val ctx = LocalContext.current
    val pct = NatStoreState.busy.value[g.id]
    when {
        g.ruta.isNotBlank() || (pct == null && g.id in NatStoreState.inst.value) -> StoreBtn("▶  Jugar", true, modifier) { storePlay(ctx, g) }
        pct != null -> StoreBtn(NatStoreState.label(g.id, pct), true, modifier) {}
        else -> StoreBtn("Descargar gratis", true, modifier) { co.mivibra.tv.MainActivity.runJs("MV.ACT&&MV.ACT.natTdGet&&MV.ACT.natTdGet(" + JSONObject.quote(g.id) + ")"); NatStoreState.start(g.id) }
    }
}

@Composable
private fun GameStore(q: String, last: String, onPick: (NatMedia.StoreGame) -> Unit) {
    val ctx = LocalContext.current
    var all by remember { mutableStateOf<List<NatMedia.StoreGame>?>(Mem.m["store"] as? List<NatMedia.StoreGame>) }
    var sec by rememberSaveable { mutableStateOf("Todos") }
    LaunchedEffect(Unit) { co.mivibra.tv.MainActivity.runJs("MV.ACT&&MV.ACT.natTdState&&MV.ACT.natTdState()") }
    LaunchedEffect(Unit) { if (all == null) try { val r = withContext(Dispatchers.IO) { NatMedia.store(ctx) }; Mem.m["store"] = r; all = r } catch (e: Exception) { all = emptyList() } }
    // Lo que manda la app incluye las carpetas que publicaste (no están en la lista pública)
    val fromApp = remember(NatBus.data["storeCat"]) { NatBus.data["storeCat"]?.let { r -> try { val a = JSONArray(r); (0 until a.length()).map { a.getJSONObject(it) }.map {
        NatMedia.StoreGame(it.optString("id"), it.optString("nombre"), it.optString("portada"), it.optString("sistema"), it.optString("categoria"), it.optString("corto"), it.optString("formato") == "rom",
            it.optString("desc"), it.optString("jugadores"), it.optString("video"), it.optString("dep"), it.optBoolean("destacado"), ctrl = NatMedia.ctrls(it)) } } catch (_: Exception) { null } } }
    val own = remember { NatMedia.own(ctx) }
    val l = remember(fromApp, all) { (fromApp?.takeIf { it.isNotEmpty() } ?: all ?: emptyList()) + own }
    val systems = remember(l) { l.filter { it.rom }.map { it.sys }.filter { it.isNotBlank() }.distinct() }
    val mine = remember(l) { l.filter { !it.rom } }
    val cats = remember(l) { listOf("Todos") + STORE_CATS.filter { c -> mine.any { it.cat == c } } + mine.map { it.cat }.filter { it.isNotBlank() && it !in STORE_CATS }.distinct() }
    val star = remember(l) { mine.firstOrNull { it.star } ?: mine.firstOrNull() }
    val shown = remember(l, sec, q) { l.filter { if (q.isNotBlank()) (it.name + " " + it.dep).contains(q.trim(), true) else if (sec == "Todos") !it.rom && it.id != star?.id else if (sec.startsWith("sys:")) it.rom && it.sys == sec.drop(4) else !it.rom && it.cat == sec } }
    val back = remember { FocusRequester() }
    val grid = androidx.compose.foundation.lazy.grid.rememberLazyGridState(remember { val i = shown.indexOfFirst { it.id == last }; if (last.isNotEmpty() && i > 2 && star?.id != last) i + 2 else 0 })
    // Al volver de la ficha, el foco regresa al juego que abriste
    LaunchedEffect(Unit) { if (last.isNotEmpty()) for (n in 0..5) { kotlinx.coroutines.delay(80); try { back.requestFocus(); break } catch (_: Exception) {} } }
    val full: (androidx.compose.foundation.lazy.grid.LazyGridItemSpanScope.() -> androidx.compose.foundation.lazy.grid.GridItemSpan) = { androidx.compose.foundation.lazy.grid.GridItemSpan(maxLineSpan) }
    LazyVerticalGrid(GridCells.Adaptive(190.dp), Modifier.fillMaxSize(), state = grid, contentPadding = PaddingValues(start = 4.dp, end = 4.dp, bottom = 60.dp),
        horizontalArrangement = Arrangement.spacedBy(14.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
        if (star != null && q.isBlank()) item(span = full, key = "hero") {
            Box(Modifier.fillMaxWidth().height(250.dp).clip(RoundedCornerShape(24.dp)).background(Color(0xFF0D0C0B))) {
                if (star.art.isNotBlank()) AsyncImage(ImageRequest.Builder(ctx).data(star.art).size(1100, 620).build(), star.name, Modifier.fillMaxHeight().fillMaxWidth(0.72f).align(Alignment.CenterEnd), contentScale = ContentScale.Crop)
                Box(Modifier.matchParentSize().background(Brush.horizontalGradient(0.28f to Color(0xFF0D0C0B), 0.52f to Color(0x800D0C0B), 0.78f to Color(0x000D0C0B))))
                Column(Modifier.align(Alignment.CenterStart).padding(start = 26.dp).fillMaxWidth(0.5f)) {
                    Text(star.name, color = CREMA, fontSize = 46.sp, lineHeight = 46.sp, fontWeight = FontWeight.Black, letterSpacing = (-1.5).sp, maxLines = 2)
                    Text(star.desc, color = Color(0xFFDAD3CB), fontSize = 15.sp, lineHeight = 21.sp, maxLines = 2, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(top = 8.dp))
                    if (star.players.isNotBlank()) Text(star.players.substringBefore(" · ") + " jugadores", color = Color(0xFFB8B0A8), fontSize = 13.sp, fontWeight = FontWeight.Bold, modifier = Modifier.padding(top = 6.dp))
                    Row(Modifier.padding(top = 14.dp), verticalAlignment = Alignment.CenterVertically) { StoreMain(star, if (last == star.id) Modifier.focusRequester(back) else Modifier); StoreBtn("Ver más") { onPick(star) } }
                }
            }
        }
        if (q.isBlank()) item(span = full, key = "cats") {
            LazyRow(contentPadding = PaddingValues(vertical = 4.dp, horizontal = 3.dp)) {
                items(cats, key = { it }) { c -> StoreCat(if (c == "Con tu cuerpo") "Juega con tu cuerpo" else c, sec == c) { sec = c } }
                items(systems, key = { "sys:$it" }) { s -> StoreCat(s, sec == "sys:$s") { sec = "sys:$s" } }
            }
        }
        if (shown.isEmpty()) item(span = full, key = "nada") { Text(if (q.isBlank()) "Cargando juegos…" else "No encontré «$q» en GameStore", color = Color(0xFFB8B0A8), fontSize = 16.sp) }
        itemsIndexed(shown, key = { i, x -> x.id + "#" + i }) { _, x ->
            val pct = NatStoreState.busy.value[x.id]
            StoreCard(x, if (pct != null) "Descargando $pct %" else if (x.rom) x.sys else listOf(x.dep, x.desc).filter { it.isNotBlank() }.joinToString(" · "), if (x.id == last && star?.id != last) Modifier.focusRequester(back) else Modifier) { onPick(x) }
        }
    }
}

@OptIn(ExperimentalTvMaterial3Api::class)
@Composable
private fun StoreCat(text: String, on: Boolean, onClick: () -> Unit) {
    Surface(onClick = onClick, modifier = Modifier.padding(end = 9.dp), shape = ClickableSurfaceDefaults.shape(RoundedCornerShape(50)),
        colors = ClickableSurfaceDefaults.colors(containerColor = if (on) CREMA else Color(0xFF26231F), focusedContainerColor = if (on) CREMA else Color(0xFF3A352F)),
        border = ClickableSurfaceDefaults.border(focusedBorder = Border(androidx.compose.foundation.BorderStroke(3.dp, ACCENT), inset = (-3).dp, shape = RoundedCornerShape(50))),
        scale = ClickableSurfaceDefaults.scale(focusedScale = 1f)) {
        Text(text, color = if (on) TINTA else CREMA, fontSize = 14.sp, fontWeight = FontWeight.Bold, maxLines = 1, modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp))
    }
}

@OptIn(ExperimentalTvMaterial3Api::class)
@Composable
private fun StoreCard(g: NatMedia.StoreGame, sub: String, modifier: Modifier, onClick: () -> Unit) {
    val ctx = LocalContext.current
    var foc by remember { mutableStateOf(false) }
    Surface(onClick = onClick, modifier = modifier.fillMaxWidth().onFocusChanged { foc = it.isFocused }, shape = ClickableSurfaceDefaults.shape(RoundedCornerShape(16.dp)),
        colors = ClickableSurfaceDefaults.colors(containerColor = Color.Transparent, focusedContainerColor = Color.Transparent), scale = ClickableSurfaceDefaults.scale(focusedScale = 1f)) {
        Column {
            Box(Modifier.fillMaxWidth().aspectRatio(16f / 9f).clip(RoundedCornerShape(16.dp)).background(Color(0xFF1C1916)).then(if (foc) Modifier.border(3.dp, ACCENT, RoundedCornerShape(16.dp)) else Modifier), contentAlignment = Alignment.Center) {
                if (g.art.startsWith("http")) AsyncImage(ImageRequest.Builder(ctx).data(g.art).size(420, 236).build(), g.name, Modifier.fillMaxSize().padding(if (foc) 3.dp else 0.dp).clip(RoundedCornerShape(14.dp)), contentScale = if (g.rom) ContentScale.Fit else ContentScale.Crop)
                else Text(g.name.take(2).uppercase(), color = CREMA, fontSize = 28.sp, fontWeight = FontWeight.Black)
            }
            Text(g.name, color = CREMA, fontSize = 15.sp, fontWeight = FontWeight.Black, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(top = 7.dp))
            Text(sub, color = Color(0xFFB8B0A8), fontSize = 12.sp, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(top = 1.dp, bottom = 3.dp))
        }
    }
}

/** Ficha de un juego: portada a pantalla completa, tráiler, jugar en línea y sus modos */
@Composable
private fun StoreDetail(g: NatMedia.StoreGame, pid: String, onBack: () -> Unit) {
    val ctx = LocalContext.current
    BackHandler { onBack() }
    val fr = remember { FocusRequester() }
    LaunchedEffect(g.id) { for (n in 0..5) { kotlinx.coroutines.delay(60); try { fr.requestFocus(); break } catch (_: Exception) {} } }
    val inst = g.ruta.isBlank() && g.id in NatStoreState.inst.value
    Box(Modifier.fillMaxSize().padding(end = 24.dp, bottom = 16.dp).clip(RoundedCornerShape(26.dp)).background(Color(0xFF0D0C0B))) {
        if (g.art.isNotBlank()) AsyncImage(ImageRequest.Builder(ctx).data(g.art).size(1280, 720).build(), g.name, Modifier.fillMaxHeight().fillMaxWidth(0.78f).align(Alignment.CenterEnd), contentScale = if (g.rom) ContentScale.Fit else ContentScale.Crop)
        Box(Modifier.matchParentSize().background(Brush.horizontalGradient(0.22f to Color(0xFF0D0C0B), 0.5f to Color(0x990D0C0B), 0.8f to Color(0x000D0C0B))))
        Box(Modifier.matchParentSize().background(Brush.verticalGradient(0.5f to Color(0x000D0C0B), 1f to Color(0xF20D0C0B))))
        Column(Modifier.fillMaxSize().padding(start = 28.dp, end = 28.dp, top = 24.dp, bottom = 22.dp), verticalArrangement = Arrangement.SpaceBetween) {
            Column(Modifier.fillMaxWidth(0.62f)) {
                Text(listOf(g.dep, g.sys, g.cat).firstOrNull { it.isNotBlank() } ?: "Juego de MiVibra", color = Color(0xFFFFB37A), fontSize = 14.sp, fontWeight = FontWeight.Bold)
                Text(g.name, color = CREMA, fontSize = 44.sp, lineHeight = 45.sp, fontWeight = FontWeight.Black, letterSpacing = (-1.4).sp, maxLines = 2, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(top = 4.dp))
                Text(g.full.ifBlank { g.desc }, color = Color(0xFFE3DDD6), fontSize = 15.sp, lineHeight = 21.sp, maxLines = 4, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(top = 10.dp))
                Text(listOf(if (g.players.isNotBlank()) g.players.substringBefore(" · ") + (if (g.players == "1") " jugador" else " jugadores") else "", g.ctrl).filter { it.isNotBlank() }.joinToString(" · "), color = Color(0xFFC9C2BA), fontSize = 13.sp, fontWeight = FontWeight.Bold, modifier = Modifier.padding(top = 8.dp))
                Row(Modifier.padding(top = 16.dp), verticalAlignment = Alignment.CenterVertically) {
                    StoreMain(g, Modifier.focusRequester(fr))
                    if (g.video.isNotBlank()) StoreBtn("Ver tráiler") { GameWebActivity.open(ctx, NatMedia.MOVE + "tienda/ver.html?v=" + g.video + ".mp4") }
                    if (g.id in ONLINE) StoreBtn("Jugar en línea") { openWeb(ctx, if (g.ruta.isNotBlank()) "natMv|" + g.ruta else "tdPlay|" + g.id, pid) }
                    if (inst) StoreBtn("Desinstalar") { co.mivibra.tv.MainActivity.runJs("MV.ACT&&MV.ACT.natTdDel&&MV.ACT.natTdDel(" + JSONObject.quote(g.id) + ")") }
                    StoreBtn("Volver") { onBack() }
                }
            }
            if (g.mods.isNotEmpty()) Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                g.mods.take(4).forEach { (t, d) -> Column(Modifier.weight(1f).background(Color(0xF01C1916), RoundedCornerShape(18.dp)).padding(horizontal = 16.dp, vertical = 12.dp)) {
                    Text(t, color = CREMA, fontSize = 15.sp, fontWeight = FontWeight.Black, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    Text(d, color = Color(0xFFC9C2BA), fontSize = 12.sp, lineHeight = 16.sp, maxLines = 2, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(top = 3.dp)) } }
            }
        }
    }
}

// ---------------- Ajustes de la versión de TV ----------------
@Composable
private fun SettingsScreen(pid: String, onReload: () -> Unit, onBack: () -> Unit) {
    val ctx = LocalContext.current
    val prefs = remember { ctx.getSharedPreferences("nat", 0) }
    BackHandler { onBack() }
    var key by remember { mutableStateOf(NatTmdb.key(ctx)) }
    var msg by remember { mutableStateOf("") }
    var ad by remember { mutableStateOf(prefs.getBoolean("adblock", true)) }
    val lists = remember { try { val a = JSONArray(prefs.getString("lists", "[]")); (0 until a.length()).map { a.getJSONObject(it).optString("name").ifBlank { "Lista" } } } catch (_: Exception) { emptyList() } }
    LaunchedEffect(Unit) { co.mivibra.tv.MainActivity.runJs("MV.ACT&&MV.ACT.natSettings&&MV.ACT.natSettings()") }
    @Composable fun Sec(t: String, body: @Composable () -> Unit) {
        Column(Modifier.padding(bottom = 14.dp).fillMaxWidth().widthIn(max = 900.dp).background(Color(0x14FFFFFF), RoundedCornerShape(18.dp)).padding(18.dp)) {
            Text(t, color = Color.White, fontSize = 19.sp, fontWeight = FontWeight.Bold, modifier = Modifier.padding(bottom = 8.dp)); body()
        }
    }
    LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(end = 30.dp, bottom = 60.dp)) {
        item { Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(bottom = 12.dp)) {
            Pill("‹ Volver", false) { onBack() }
            Text("Ajustes", color = Color.White, fontSize = 28.sp, fontWeight = FontWeight.Black, modifier = Modifier.padding(start = 10.dp)) } }
        item { Sec("Tus listas") {
            // Cada lista con cuántos títulos trajo, cuándo se leyó y si falló (así se ve si una no está cargando)
            // Se cuenta en segundo plano: con listas grandes contar en pantalla trababa Ajustes
            val st0 by produceState<List<NatLoader.ListState>?>(null, msg) { value = withContext(kotlinx.coroutines.Dispatchers.IO) { try { NatLoader.states(ctx) } catch (_: Exception) { emptyList() } } }
            val st = st0 ?: emptyList()
            if (st0 == null) Text("Revisando tus listas…", color = Color(0xFFC9CED6), fontSize = 15.sp)
            else if (st.isEmpty()) Text("Aún no hay listas.", color = Color(0xFFC9CED6), fontSize = 15.sp)
            val fmt = java.text.SimpleDateFormat("d MMM h:mm a", java.util.Locale("es", "CO"))
            st.forEach { s -> Row(Modifier.padding(vertical = 3.dp)) {
                Text(s.name, color = Color.White, fontSize = 15.sp, fontWeight = FontWeight.Bold, modifier = Modifier.width(260.dp), maxLines = 1, overflow = TextOverflow.Ellipsis)
                Text(s.type, color = Color(0xFFA39C94), fontSize = 13.sp, modifier = Modifier.width(90.dp))
                Text(java.text.NumberFormat.getIntegerInstance(java.util.Locale("es", "CO")).format(s.count) + " títulos", color = if (s.count > 0) Color(0xFF7BE0A0) else Color(0xFFFFB13D), fontSize = 13.sp, modifier = Modifier.width(130.dp))
                Text(if (s.err.isNotBlank()) "Error: " + s.err else if (s.at > 0) "Leída " + fmt.format(java.util.Date(s.at)) else "Sin leer todavía", color = if (s.err.isNotBlank()) Color(0xFFFF8A80) else Color(0xFFA39C94), fontSize = 13.sp, maxLines = 2) } }
            Row(Modifier.padding(top = 10.dp)) { Pill("⟳ Actualizar listas ahora", false) { onReload(); msg = "Actualizando listas…" }; Pill("Agregar o quitar listas", false) { openWeb(ctx, "nav|settings", pid) } }
        } }
        item { Sec("Sinopsis, carátulas y actores (TMDB)") {
            Text(if (key.isBlank()) "Sin clave: no se ven sinopsis, fondos ni actores." else "Clave configurada ✓", color = if (key.isBlank()) Color(0xFFFFB13D) else Color(0xFF7BE0A0), fontSize = 15.sp)
            Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(top = 10.dp)) {
                BasicTextField(key, { key = it }, singleLine = true, cursorBrush = SolidColor(ACCENT),
                    textStyle = androidx.compose.ui.text.TextStyle(color = Color.White, fontSize = 16.sp),
                    modifier = Modifier.weight(1f).background(Color(0xFF1A1C21), RoundedCornerShape(12.dp)).padding(12.dp),
                    decorationBox = { inner -> if (key.isEmpty()) Text("Clave de TMDB (API Key o token de lectura)", color = Color(0xFF8A8F98), fontSize = 16.sp); inner() })
                Pill("Guardar", false) {
                    val k = key.trim(); prefs.edit().putString("tmdb", k).apply(); NatLoader.keyVer.intValue++
                    // También en la app (se comparte con tu cuenta como siempre)
                    co.mivibra.tv.MainActivity.runJs("(function(){try{var P=MV.S.prefs;P.tmdbKey=" + JSONObject.quote(k) + ";MV.savePrefs&&MV.savePrefs();}catch(e){}})()")
                    msg = "Clave guardada"
                }
            }
        } }
        item { Sec("Navegador") {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("Bloquear anuncios y ventanas emergentes", color = Color(0xFFC9CED6), fontSize = 15.sp, modifier = Modifier.padding(end = 12.dp))
                Pill(if (ad) "Encendido" else "Apagado", ad) { ad = !ad; prefs.edit().putBoolean("adblock", ad).apply() }
            }
        } }
        item { Sec("Aplicación") {
            Row(verticalAlignment = Alignment.CenterVertically) {
                UpdateButton()
                Pill("Borrar memoria de pantallas", false) {
                    try { java.io.File(ctx.filesDir, "snap").deleteRecursively() } catch (_: Exception) {}
                    Mem.m.clear(); NatLoader.changed(ctx); NatLoader.keyVer.intValue++; msg = "Listo: todo se vuelve a leer"
                }
            }
        } }
        // Perfiles, tema, reproductor, control parental, claves y cuenta: la app describe cada opción y aquí se dibuja
        val raw = NatBus.data["settings"]
        val secs = try { JSONArray(raw ?: "[]") } catch (_: Exception) { JSONArray() }
        if (raw == null) item { Text("Cargando más ajustes…", color = Color(0xFFB8BCC4), fontSize = 15.sp) }
        for (si in 0 until secs.length()) { val sc = secs.optJSONObject(si) ?: continue
            item(key = "set" + si) { Sec(sc.optString("title")) { val rows = sc.optJSONArray("rows") ?: JSONArray(); for (ri in 0 until rows.length()) SetRow(rows.getJSONObject(ri), pid) } }
        }
        if (msg.isNotBlank()) item { Text(msg, color = Color(0xFF7BE0A0), fontSize = 15.sp) }
    }
}




/** «No abrió»: el mismo título en tus otras listas y los enlaces directos de tus addons (por su código de IMDb) */
object NatFallback {
    @Volatile var busy = false
    fun run(act: android.app.Activity, item: NatDb.Item, q: Triple<String, String, String>) {
        android.widget.Toast.makeText(act, "No abrió desde tu lista. Buscando en otras fuentes…", android.widget.Toast.LENGTH_LONG).show()
        bg {
            val out = LinkedHashSet<String>()
            try {
                val db = NatDb.get(act)
                if (item.kind == NatDb.MOVIE) db.sources(item).map { it.url }.filter { it.startsWith("http") && it != q.first }.forEach { out.add(it) }
                val info = NatTmdb.info(act, item)
                val tt = if (info != null) NatTmdb.imdb(act, info) else ""
                if (tt.isNotBlank()) {
                    val ref = if (item.kind == NatDb.SERIES) Regex("T(\\d+) · E(\\d+)").find(q.third)?.let { "series:$tt:" + it.groupValues[1] + ":" + it.groupValues[2] } else "movie:$tt"
                    if (ref != null) NatStremio.streams(act, "stremio:$ref").forEach { out.add(it) }
                }
            } catch (_: Exception) {}
            act.runOnUiThread {
                if (out.isEmpty()) { android.widget.Toast.makeText(act, "No se encontró en otras fuentes. Prueba con otro título o agrega addons que den enlaces.", android.widget.Toast.LENGTH_LONG).show(); return@runOnUiThread }
                busy = true
                try { playNowPublic(act, Triple(out.first(), q.second, q.third), item, out.drop(1)) } finally { busy = false }
            }
        }.start()
    }
}
/** «¿De dónde quieres verla?» como en el celular: lista las fuentes de tus addons (y de tus listas), prueba cada una
 *  y marca cuál funciona y cuál no; abajo dice qué respondió cada addon (sin enlaces, solo torrents, caído…). */
object SourcePicker {
    private fun dp(c: android.content.Context, v: Int) = (v * c.resources.displayMetrics.density).toInt()
    private fun bg(col: Int, r: Float, stroke: Int = 0, sc: Int = 0) = android.graphics.drawable.GradientDrawable().apply { setColor(col); cornerRadius = r; if (stroke > 0) setStroke(stroke, sc) }
    private fun quality(t: String): String {
        val x = " " + t.lowercase().replace(Regex("[._\\-\\[\\]()|]"), " ") + " "
        return when { Regex("\\b(2160p?|4k|uhd)\\b").containsMatchIn(x) -> "4K"; Regex("\\b(1440p?|2k)\\b").containsMatchIn(x) -> "2K"
            Regex("\\b(1080p?|fhd|full ?hd)\\b").containsMatchIn(x) -> "1080p"; Regex("\\b720p?\\b").containsMatchIn(x) -> "720p"
            Regex("\\b480p?\\b").containsMatchIn(x) -> "480p"; Regex("\\b(cam|hdcam|ts)\\b").containsMatchIn(x) -> "CAM"; else -> "" }
    }
    /** ¿Abre? Pide los primeros bytes (como el reproductor) */
    private fun probe(full: String): Pair<Boolean, String> {
        val url = full.substringBefore('|'); val h = HashMap<String, String>()
        if (full.contains('|')) full.substringAfter('|').split('&').forEach { kv -> val k = kv.substringBefore('='); val v = try { java.net.URLDecoder.decode(kv.substringAfter('=', ""), "UTF-8") } catch (_: Exception) { "" }
            if (k.equals("User-Agent", true)) h["User-Agent"] = v else if (k.equals("Referer", true)) h["Referer"] = v }
        h["Range"] = "bytes=0-2047"
        val t0 = System.currentTimeMillis()
        return try {
            val c = co.mivibra.tv.Net.open(url, h, 6000)
            try {
                val code = c.responseCode
                if (code >= 400) return false to ("No abre (" + (when (code) { 401, 403 -> "acceso negado $code"; 404, 410 -> "ya no existe"; 402 -> "pide pago"; 429 -> "demasiadas pruebas, espera"; else -> "error $code" }) + ")")
                val ct = c.contentType.orEmpty().lowercase()
                val buf = ByteArray(2048); val n = co.mivibra.tv.Net.body(c).use { it.read(buf) }
                val head = if (n > 0) String(buf, 0, n, Charsets.ISO_8859_1) else ""
                if (n <= 0) false to "No abre (no envía video)"
                else if (ct.contains("text/html") || head.trimStart().startsWith("<")) false to "No abre (es una página web, no un video)"
                else if ((url.contains(".m3u8", true) || head.startsWith("#EXTM3U")) && !head.contains("#EXT")) false to "No abre (lista vacía)"
                else true to String.format(java.util.Locale.US, "Funciona · %.1f s", (System.currentTimeMillis() - t0) / 1000.0)
            } finally { c.disconnect() }
        } catch (e: java.net.SocketTimeoutException) { false to "No abre (no responde)" }
        catch (e: Exception) { false to "No abre (" + (e.message?.take(60) ?: "sin conexión") + ")" }
    }

    fun open(act: android.app.Activity, sel: Triple<String, String, String>, live: Boolean, item: NatDb.Item?, startMs: Long) {
        val c = act
        val dlg = android.app.Dialog(c, android.R.style.Theme_Black_NoTitleBar_Fullscreen)
        val root = android.widget.LinearLayout(c).apply { orientation = android.widget.LinearLayout.VERTICAL; setPadding(dp(c, 48), dp(c, 28), dp(c, 48), dp(c, 20)); background = android.graphics.drawable.ColorDrawable(0xF00B0E14.toInt()) }
        fun tv(t: String, sz: Float, col: Int = 0xFFFFFFFF.toInt(), bold: Boolean = false) = android.widget.TextView(c).apply { text = t; textSize = sz; setTextColor(col); if (bold) setTypeface(typeface, android.graphics.Typeface.BOLD) }
        root.addView(tv("¿De dónde quieres verla?", 26f, bold = true))
        val sub = tv(sel.second, 15f, 0xFFB8BCC4.toInt()); root.addView(sub)
        val scroll = android.widget.ScrollView(c); val col = android.widget.LinearLayout(c).apply { orientation = android.widget.LinearLayout.VERTICAL; setPadding(0, dp(c, 12), 0, dp(c, 12)) }
        scroll.addView(col); root.addView(scroll, android.widget.LinearLayout.LayoutParams(-1, 0, 1f))
        val close = android.widget.Button(c).apply { text = "Cerrar"; isAllCaps = false; setTextColor(0xFFFFFFFF.toInt()); background = bg(0x33FFFFFF, dp(c, 22).toFloat()); setOnClickListener { dlg.dismiss() } }
        root.addView(close, android.widget.LinearLayout.LayoutParams(-2, -2).apply { gravity = android.view.Gravity.END })
        dlg.setContentView(root); dlg.show(); close.requestFocus()
        val aliveF = java.util.concurrent.atomic.AtomicBoolean(true)
        var touched = false; dlg.setOnKeyListener { _, k, _ -> if (k != android.view.KeyEvent.KEYCODE_BACK) touched = true; false }
        val ok = java.util.Collections.synchronizedList(ArrayList<String>())
        val urls = java.util.Collections.synchronizedSet(LinkedHashSet<String>())
        // Prueba de a 6 a la vez, primero las primeras de cada fuente (así no se gasta el tiempo en un solo addon)
        class Job(val pr: Int, val n: Int, val f: () -> Unit) : Runnable, Comparable<Job> { override fun run() = f(); override fun compareTo(other: Job) = if (pr != other.pr) pr - other.pr else n - other.n }
        val pool = java.util.concurrent.ThreadPoolExecutor(6, 6, 5L, java.util.concurrent.TimeUnit.SECONDS, java.util.concurrent.PriorityBlockingQueue<Runnable>()).also { it.allowCoreThreadTimeOut(true) }
        val dia = android.widget.LinearLayout(c).apply { orientation = android.widget.LinearLayout.VERTICAL }; val out = android.widget.LinearLayout(c).apply { orientation = android.widget.LinearLayout.VERTICAL }
        col.addView(out); col.addView(dia)
        var total = 0; var back = 0
        fun head() { val n = urls.size; val left = total - back
            sub.text = when {
                left > 0 && n == 0 -> sel.second
                left > 0 -> "$n fuentes hasta ahora. Elige una que diga ✓ Funciona; faltan $left de $total addons por responder."
                n == 0 -> "Ninguna fuente dio un enlace que se pueda ver aquí. Mira abajo qué respondió cada addon."
                else -> "$n fuentes para “" + sel.second + "”. Elige una que diga ✓ Funciona." } }
        fun show(srcs: List<NatStremio.Src>) = srcs.filter { urls.add(it.url) }.forEachIndexed { k, s ->
            val q = quality(s.title + " " + s.url)
            val b = android.widget.Button(c).apply {
                isAllCaps = false; gravity = android.view.Gravity.START or android.view.Gravity.CENTER_VERTICAL; textSize = 16f; setTextColor(0xFFFFFFFF.toInt())
                setPadding(dp(c, 18), dp(c, 10), dp(c, 18), dp(c, 10))
                text = (if (q.isNotBlank()) "[$q]  " else "") + s.addon + (if (s.title.isNotBlank()) " · " + s.title.take(90) else "") + "\n… Probando"
                background = android.graphics.drawable.StateListDrawable().apply {
                    addState(intArrayOf(android.R.attr.state_focused), bg(0x44FFFFFF, dp(c, 14).toFloat(), dp(c, 2), 0xFFFFFFFF.toInt()))
                    addState(intArrayOf(), bg(0x1FFFFFFF, dp(c, 14).toFloat()))
                }
                setOnClickListener {
                    dlg.dismiss()
                    val rest = (synchronized(ok) { ok.toList() } + synchronized(urls) { urls.toList() }).distinct().filter { it != s.url }
                    playNow(c, listOf(Triple(s.url, sel.second, sel.third)), 0, live, item, startMs, listOf(rest))
                }
            }
            out.addView(b, android.widget.LinearLayout.LayoutParams(-1, -2).apply { bottomMargin = dp(c, 8) })
            if (!touched && close.hasFocus()) b.requestFocus()
            try { pool.execute(Job(k, urls.size, prueba@{
                if (!aliveF.get()) return@prueba
                val (good, why) = probe(s.url)
                c.runOnUiThread {
                    if (!aliveF.get()) return@runOnUiThread
                    b.text = b.text.toString().substringBefore("\n") + "\n" + (if (good) "✓ " else "✕ ") + why
                    b.alpha = if (good) 1f else 0.6f
                    // Las que funcionan suben arriba; la primera queda lista para darle OK (si no has movido el control)
                    if (good) { ok.add(s.url); val had = b.hasFocus(); out.removeView(b); out.addView(b, minOf(ok.size - 1, out.childCount)); if (had || (ok.size == 1 && !touched)) { b.requestFocus() } }
                }
            })) } catch (_: Exception) {}
        }
        fun say(n: String, w: String) { if (dia.childCount == 0) dia.addView(tv("Tus addons", 18f, bold = true).apply { setPadding(0, dp(c, 14), 0, dp(c, 6)) })
            dia.addView(tv("$n:  $w", 15f, when { w.startsWith("✓") -> 0xFF3ECF8E.toInt(); w.startsWith("✕") -> 0xFFFF8A8A.toInt(); else -> 0xFFB8BCC4.toInt() })) }
        val onPart = { p: NatStremio.Part -> c.runOnUiThread { if (aliveF.get()) { back++; show(p.srcs); say(p.addon, p.why); head() } } }
        var ask: NatStremio.Ask? = null
        dlg.setOnDismissListener { aliveF.set(false); ask?.drop(onPart); pool.shutdownNow() }
        // Los addons se preguntan ya; las otras listas se miran aparte para no frenarlos
        bg {
            val a = NatStremio.ask(c, sel.first); ask = a
            c.runOnUiThread { if (aliveF.get()) { total = a.total; if (total == 0) say("Addons", "No tienes addons agregados"); head() } }
            a.listen(onPart)
        }.start()
        bg {
            val mine = if (item != null && item.kind == NatDb.MOVIE) NatDb.get(c).sources(item).map { it.url }.filter { it.startsWith("http") }.distinct().map { NatStremio.Src(it, "", "Tus listas") } else emptyList()
            if (mine.isNotEmpty()) c.runOnUiThread { if (aliveF.get()) { show(mine); head() } }
        }.start()
    }
}

private fun playNowPublic(ctx: android.content.Context, t: Triple<String, String, String>, item: NatDb.Item, alts: List<String>) = playNow(ctx, listOf(t), 0, false, item, 0, listOf(alts))


/** Estado de la tienda (lo cuenta la app que descarga): instalados y avance de cada descarga */
object NatStoreState {
    val inst = androidx.compose.runtime.mutableStateOf<Set<String>>(emptySet())
    val busy = androidx.compose.runtime.mutableStateOf<Map<String, Int>>(emptyMap())
    /** MB bajados y velocidad (para descargas sin tamaño conocido) */
    val got = androidx.compose.runtime.mutableStateOf<Map<String, Pair<Long, Long>>>(emptyMap())
    private val main = android.os.Handler(android.os.Looper.getMainLooper())
    fun start(id: String) { busy.value = busy.value + (id to 0); got.value = got.value - id }
    fun bytes(id: String, n: Long, ms: Long) { if (n > 0) main.post { if (busy.value.containsKey(id)) got.value = got.value + (id to (n to ms)) } }
    fun pct(id: String, p: Int) { main.post { if (busy.value.containsKey(id) && (busy.value[id] ?: 0) < p) busy.value = busy.value + (id to minOf(99, p)) } }
    fun fail(id: String) { main.post { busy.value = busy.value - id; got.value = got.value - id } }
    fun label(id: String, p: Int): String {
        val g = got.value[id]
        val mb = if (g != null) String.format(java.util.Locale.US, "%.1f MB", g.first / 1048576.0) else ""
        return when { p > 0 && mb.isNotBlank() -> "Descargando… $p% · $mb"; p > 0 -> "Descargando… $p%"; mb.isNotBlank() -> "Descargando… $mb"; else -> "Conectando…" }
    }
    fun update(json: String) {
        try {
            val o = JSONObject(json)
            val a = o.optJSONArray("inst"); inst.value = if (a == null) emptySet() else (0 until a.length()).map { a.optString(it) }.toSet()
            val b = o.optJSONObject("busy"); val m = HashMap<String, Int>()
            b?.keys()?.forEach { k -> m[k] = b.optInt(k) }
            // La app manda su avance; se queda el mayor entre el suyo y el que llega directo de la descarga
            val old = busy.value; m.keys.forEach { k -> val o2 = old[k] ?: 0; if (o2 > (m[k] ?: 0)) m[k] = o2 }
            busy.value = m; got.value = got.value.filterKeys { it in m }
        } catch (_: Exception) {}
    }
}


// ---------------- Emuladores, BIOS y mandos ----------------
@Composable
private fun EmuSettings(pid: String, onBack: () -> Unit) {
    val ctx = LocalContext.current
    BackHandler { onBack() }
    val prefs = remember { ctx.getSharedPreferences("nat", 0) }
    var tick by remember { mutableIntStateOf(0) }
    val sys = remember(tick) { try { val a = JSONArray(prefs.getString("gameSys", "[]")); (0 until a.length()).map { a.getJSONObject(it) }.map { Triple(it.optString("id"), it.optString("name"), it.optString("eng")) } } catch (_: Exception) { emptyList() } }
    val engOver = remember { mutableStateMapOf<String, String>() }
    var psp by remember { mutableStateOf(prefs.getString("pspEngine", "").orEmpty()) }
    val pads = remember(tick) { android.view.InputDevice.getDeviceIds().toList().mapNotNull { id: Int -> android.view.InputDevice.getDevice(id) }
        .filter { d: android.view.InputDevice -> (d.sources and android.view.InputDevice.SOURCE_GAMEPAD) == android.view.InputDevice.SOURCE_GAMEPAD || (d.sources and android.view.InputDevice.SOURCE_JOYSTICK) == android.view.InputDevice.SOURCE_JOYSTICK }
        .map { it.name }.distinct() }
    @Composable fun Sec(t: String, body: @Composable () -> Unit) {
        Column(Modifier.padding(bottom = 14.dp).fillMaxWidth().widthIn(max = 1000.dp).background(Color(0x14FFFFFF), RoundedCornerShape(18.dp)).padding(18.dp)) {
            Text(t, color = Color.White, fontSize = 19.sp, fontWeight = FontWeight.Bold, modifier = Modifier.padding(bottom = 8.dp)); body()
        }
    }
    LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(bottom = 60.dp)) {
        item { Row(Modifier.padding(bottom = 10.dp)) { Pill("‹ Volver a mis juegos", false) { onBack() } } }
        item { Sec("Mandos") {
            Text(if (pads.isEmpty()) "No hay mandos físicos conectados. Conecta uno por Bluetooth o USB, o usa tu celular como mando." else "Conectados: " + pads.joinToString(", "), color = Color(0xFFC9CED6), fontSize = 15.sp)
            Row(Modifier.padding(top = 10.dp)) { Pill("⟳ Revisar de nuevo", false) { tick++ } }
            Text("Celular como mando: mismo Wi-Fi, escanea el código y elige «Mando de juego». Cada celular es un jugador.", color = Color(0xFFC9CED6), fontSize = 14.sp, modifier = Modifier.padding(top = 10.dp))
            QrPanel("")
        } }
        item { Sec("BIOS") {
            Text("Algunas consolas (PlayStation, Neo Geo, Sega CD…) necesitan sus archivos BIOS. Cópialos a la memoria o a una USB y toca importar.", color = Color(0xFFC9CED6), fontSize = 15.sp)
            Row(Modifier.padding(top = 10.dp)) { Pill("Importar BIOS (memoria y USB)", false) { co.mivibra.tv.MainActivity.runJs("MV.ACT&&MV.ACT.natBios&&MV.ACT.natBios()") } }
        } }
        item { Sec("Emulador de cada consola") {
            Text("«MiVibra» usa el emulador incluido (con su menú y marco). «RetroArch» abre la app RetroArch si la tienes instalada.", color = Color(0xFFC9CED6), fontSize = 14.sp, modifier = Modifier.padding(bottom = 8.dp))
            sys.forEach { (id, name, eng0) ->
                val eng = engOver[id] ?: eng0
                Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(vertical = 3.dp)) {
                    Text(name, color = Color.White, fontSize = 15.sp, modifier = Modifier.width(220.dp))
                    Pill("MiVibra", eng != "retroarch") { engOver[id] = "interno"; co.mivibra.tv.MainActivity.runJs("MV.ACT.natEngine(" + JSONObject.quote("$id:interno") + ")") }
                    Pill("RetroArch", eng == "retroarch") { engOver[id] = "retroarch"; co.mivibra.tv.MainActivity.runJs("MV.ACT.natEngine(" + JSONObject.quote("$id:retroarch") + ")") }
                }
            }
            Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(top = 8.dp)) {
                Text("PSP", color = Color.White, fontSize = 15.sp, modifier = Modifier.width(220.dp))
                Pill("MiVibra", psp != "ppsspp") { psp = ""; co.mivibra.tv.MainActivity.runJs("MV.ACT.natPsp('')") }
                Pill("App PPSSPP", psp == "ppsspp") { psp = "ppsspp"; co.mivibra.tv.MainActivity.runJs("MV.ACT.natPsp('ppsspp')") }
            }
        } }
        item { Sec("Carpetas y unidades donde buscar juegos") { RootsPanel(pid) } }
        item { Sec("Enviar juegos desde el celular") {
            Text("Con el celular en el mismo Wi-Fi, escanea el código, elige tus ROMs (o BIOS) y toca «Enviar a la TV». Aparecen solas en Juegos.", color = Color(0xFFC9CED6), fontSize = 14.sp)
            QrPanel("roms")
        } }
        item { Sec("Descargar un juego desde un enlace") { DlPanel() } }
    }
}


/** Respuestas de la app (código QR, carpetas…) */
object NatBus { val data = androidx.compose.runtime.mutableStateMapOf<String, String>(); @Volatile var listener: ((String, String) -> Unit)? = null }

@Composable
private fun QrPanel(kind: String) {
    val ctx = LocalContext.current
    val key = "qr:" + kind.ifBlank { "pad" }
    LaunchedEffect(kind) { NatBus.data.remove(key); co.mivibra.tv.MainActivity.runJs("MV.ACT&&MV.ACT.natQr&&MV.ACT.natQr(" + JSONObject.quote(kind) + ")") }
    val raw = NatBus.data[key]
    val o = remember(raw) { try { JSONObject(raw ?: "{}") } catch (_: Exception) { JSONObject() } }
    val loader = remember { coil.ImageLoader.Builder(ctx).components { add(coil.decode.SvgDecoder.Factory()) }.build() }
    Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(top = 10.dp)) {
        val svg = o.optString("svg")
        if (raw == null) Text("Preparando el código…", color = Color(0xFFB8BCC4), fontSize = 14.sp)
        else if (svg.isNotBlank()) Box(Modifier.size(180.dp).background(Color.White, RoundedCornerShape(12.dp)).padding(8.dp)) {
            AsyncImage(ImageRequest.Builder(ctx).data(svg.toByteArray()).decoderFactory(coil.decode.SvgDecoder.Factory()).build(), "Código QR", imageLoader = loader, modifier = Modifier.fillMaxSize())
        }
        Column(Modifier.padding(start = 18.dp)) {
            if (o.optString("msg").isNotBlank()) Text(o.optString("msg"), color = Color(0xFFFFB13D), fontSize = 15.sp)
            if (o.optString("url").isNotBlank()) { Text("O abre en el navegador del celular:", color = Color(0xFFC9CED6), fontSize = 14.sp); Text(o.optString("url"), color = Color.White, fontSize = 24.sp, fontWeight = FontWeight.Black) }
            if (o.optString("key").isNotBlank()) Text("Clave: " + o.optString("key") + "  (ya va dentro del código)", color = Color(0xFFC9CED6), fontSize = 14.sp, modifier = Modifier.padding(top = 6.dp))
        }
    }
}

@Composable
private fun RootsPanel(pid: String) {
    val ctx = LocalContext.current
    LaunchedEffect(Unit) { co.mivibra.tv.MainActivity.runJs("MV.ACT&&MV.ACT.natRoots&&MV.ACT.natRoots()") }
    val o = remember(NatBus.data["roots"]) { try { JSONObject(NatBus.data["roots"] ?: "{}") } catch (_: Exception) { JSONObject() } }
    val roots = o.optJSONArray("roots") ?: JSONArray(); val sel = o.optJSONArray("sel")?.let { a -> (0 until a.length()).map { a.optString(it) }.toSet() }.orEmpty()
    Text(if (sel.isEmpty()) "Ahora se busca en todas las unidades con permiso. Marca solo las que quieras." else "Marcadas: " + sel.size, color = Color(0xFFC9CED6), fontSize = 14.sp)
    for (i in 0 until roots.length()) { val r = roots.optJSONObject(i) ?: continue; val p = r.optString("path")
        Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(top = 6.dp)) {
            Pill(if (p in sel) "✓ " + r.optString("name") else r.optString("name"), p in sel) { co.mivibra.tv.MainActivity.runJs("MV.ACT.natRootToggle(" + JSONObject.quote(p) + ")") }
            Text(p + (if (r.optBoolean("readable")) "" else " · sin permiso"), color = Color(0xFF8A8F98), fontSize = 12.sp, modifier = Modifier.padding(start = 8.dp))
        }
    }
    Row(Modifier.padding(top = 10.dp)) { Pill("Elegir otra carpeta…", false) { NatActivity.pickFolder?.invoke() } }
}

@Composable
private fun DlPanel() {
    var url by remember { mutableStateOf("") }; var name by remember { mutableStateOf("") }; var unzip by remember { mutableStateOf(true) }
    Text("Pega el enlace directo de un juego que te pertenezca o que sea libre (homebrew, dominio público, tus copias de seguridad).", color = Color(0xFFC9CED6), fontSize = 14.sp)
    @Composable fun Field(v: String, on: (String) -> Unit, hint: String) = BasicTextField(v, on, singleLine = true, cursorBrush = SolidColor(ACCENT),
        textStyle = androidx.compose.ui.text.TextStyle(color = Color.White, fontSize = 16.sp),
        modifier = Modifier.padding(top = 8.dp).fillMaxWidth().background(Color(0xFF1A1C21), RoundedCornerShape(12.dp)).padding(12.dp),
        decorationBox = { inner -> if (v.isEmpty()) Text(hint, color = Color(0xFF8A8F98), fontSize = 16.sp); inner() })
    Field(url, { url = it }, "https://…/juego.zip"); Field(name, { name = it }, "Nombre del archivo (opcional)")
    Row(Modifier.padding(top = 10.dp), verticalAlignment = Alignment.CenterVertically) {
        Pill(if (unzip) "✓ Descomprimir si es .zip" else "No descomprimir (arcade)", unzip) { unzip = !unzip }
        Pill("⬇ Descargar", false) { co.mivibra.tv.MainActivity.runJs("MV.ACT.natDl(" + JSONObject.quote(JSONObject().put("url", url.trim()).put("name", name.trim()).put("unzip", unzip).toString()) + ")") }
    }
}


private fun jsDo(act: String, arg: String = "") = co.mivibra.tv.MainActivity.runJs("MV.ACT&&MV.ACT.natDo&&MV.ACT.natDo(" + JSONObject.quote(JSONObject().put("act", act).put("arg", arg).toString()) + ")")
private fun assetImg(p: String) = if (p.startsWith("http") || p.startsWith("data:") || p.startsWith("file:")) p else "file:///android_asset/www/" + p.removePrefix("/")

/** Una opción de Ajustes descrita por la app: botones de elección, botones, campo de texto o perfiles */
@Composable
private fun SetRow(r: JSONObject, pid: String) {
    val ctx = LocalContext.current
    when (r.optString("t")) {
        "chips" -> {
            var cur by remember(r.toString()) { mutableStateOf(r.optString("value")) }
            Text(r.optString("label"), color = Color(0xFFC9CED6), fontSize = 14.sp, modifier = Modifier.padding(top = 8.dp, bottom = 4.dp))
            val o = r.optJSONArray("opts") ?: JSONArray()
            LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) { items(o.length()) { i -> val x = o.getJSONObject(i)
                Pill(x.optString("l"), cur == x.optString("v")) { cur = x.optString("v"); jsDo(x.optString("act"), x.optString("arg")) } } }
        }
        "buttons" -> {
            Text(r.optString("label"), color = Color(0xFFC9CED6), fontSize = 14.sp, modifier = Modifier.padding(top = 8.dp, bottom = 4.dp))
            val b = r.optJSONArray("btns") ?: JSONArray()
            Row { for (i in 0 until b.length()) { val x = b.getJSONObject(i)
                Pill(x.optString("l"), false) { if (x.optInt("web") == 1) openWeb(ctx, x.optString("act") + "|" + x.optString("arg"), pid) else jsDo(x.optString("act"), x.optString("arg")) } } }
        }
        "field" -> {
            var v by remember(r.optString("key")) { mutableStateOf(r.optString("value")) }
            Text(r.optString("label"), color = Color(0xFFC9CED6), fontSize = 14.sp, modifier = Modifier.padding(top = 8.dp, bottom = 4.dp))
            Row(verticalAlignment = Alignment.CenterVertically) {
                BasicTextField(v, { v = it }, singleLine = true, cursorBrush = SolidColor(ACCENT),
                    textStyle = androidx.compose.ui.text.TextStyle(color = Color.White, fontSize = 16.sp),
                    visualTransformation = if (r.optInt("secret") == 1) androidx.compose.ui.text.input.PasswordVisualTransformation() else androidx.compose.ui.text.input.VisualTransformation.None,
                    modifier = Modifier.weight(1f).background(Color(0xFF1A1C21), RoundedCornerShape(12.dp)).padding(12.dp))
                Pill("Guardar", false) { co.mivibra.tv.MainActivity.runJs("MV.ACT.natSetKey(" + JSONObject.quote(JSONObject().put("key", r.optString("key")).put("value", v).toString()) + ")") }
            }
        }
        "profiles" -> ProfilesEditor(r)
        "parentpin" -> {
            var pin by remember { mutableStateOf("") }
            Text(r.optString("label") + " · se pide para salir de un perfil infantil o darle más tiempo", color = Color(0xFFC9CED6), fontSize = 14.sp, modifier = Modifier.padding(top = 8.dp, bottom = 4.dp))
            Row(verticalAlignment = Alignment.CenterVertically) { NumField(pin, { pin = it }, "Nuevo PIN (4 dígitos o más)")
                Pill("Guardar PIN", false) { if (pin.length >= 4) { co.mivibra.tv.MainActivity.runJs("MV.ACT.natParentPin(" + JSONObject.quote(Profiles.hash(pin)) + ")"); pin = "" } } }
        }
        "kidsgroups" -> KidsGroups(r)
        "adult" -> {
            var user by remember { mutableStateOf("") }; var pass by remember { mutableStateOf("") }; var pin by remember { mutableStateOf("") }
            Text(r.optString("label"), color = Color(0xFFC9CED6), fontSize = 14.sp, modifier = Modifier.padding(top = 8.dp, bottom = 4.dp))
            if (r.optInt("has") == 1) Row(verticalAlignment = Alignment.CenterVertically) { TxtField(pass, { pass = it }, "Contraseña del usuario +18", true)
                Pill("Eliminar usuario +18", false) { co.mivibra.tv.MainActivity.runJs("MV.ACT.natAdultDel(" + JSONObject.quote(pass) + ")"); pass = "" } }
            else Column {
                TxtField(user, { user = it }, "Usuario", false); TxtField(pass, { pass = it }, "Contraseña (mínimo 8)", true)
                Row(verticalAlignment = Alignment.CenterVertically) { NumField(pin, { pin = it.take(4) }, "PIN rápido (4 dígitos)")
                    Pill("Crear usuario +18", false) { co.mivibra.tv.MainActivity.runJs("MV.ACT.natAdultCreate(" + JSONObject.quote(JSONObject().put("user", user.trim()).put("pass", pass).put("pin", pin).toString()) + ")") } }
            }
        }
        "account" -> LoginRow(r)
        "devname" -> {
            var v by remember(r.optString("value")) { mutableStateOf(r.optString("value")) }
            Text(r.optString("label") + " · se muestra en «Continúa donde lo dejaste»", color = Color(0xFFC9CED6), fontSize = 14.sp, modifier = Modifier.padding(top = 8.dp, bottom = 4.dp))
            Row(verticalAlignment = Alignment.CenterVertically) { TxtField(v, { v = it }, "Ej: TV de la sala", false); Pill("Guardar", false) { co.mivibra.tv.MainActivity.runJs("MV.ACT.natDeviceName(" + JSONObject.quote(v) + ")") } }
        }
    }
}

/** Campos de texto con control remoto: ↑ ↓ pasan al campo de arriba/abajo, OK abre el teclado y se marca el que tiene el foco */
private fun Modifier.tvField(): Modifier = composed {
    val kb = androidx.compose.ui.platform.LocalSoftwareKeyboardController.current
    val fm = androidx.compose.ui.platform.LocalFocusManager.current
    var foc by remember { mutableStateOf(false) }
    this.onFocusChanged { foc = it.isFocused }
        .onPreviewKeyEvent { e ->
            val k = e.nativeKeyEvent
            when {
                k.action == android.view.KeyEvent.ACTION_DOWN && k.keyCode == android.view.KeyEvent.KEYCODE_DPAD_DOWN -> { kb?.hide(); fm.moveFocus(androidx.compose.ui.focus.FocusDirection.Down) }
                k.action == android.view.KeyEvent.ACTION_DOWN && k.keyCode == android.view.KeyEvent.KEYCODE_DPAD_UP -> { kb?.hide(); fm.moveFocus(androidx.compose.ui.focus.FocusDirection.Up) }
                k.action == android.view.KeyEvent.ACTION_UP && (k.keyCode == android.view.KeyEvent.KEYCODE_DPAD_CENTER || k.keyCode == android.view.KeyEvent.KEYCODE_ENTER) -> { kb?.show(); true }
                else -> false
            } }
        .border(2.dp, if (foc) ACCENT else Color.Transparent, RoundedCornerShape(12.dp))
}
@Composable
private fun TxtField(v: String, on: (String) -> Unit, hint: String, secret: Boolean, mod: Modifier = Modifier) = BasicTextField(v, on, singleLine = true, cursorBrush = SolidColor(ACCENT),
    textStyle = androidx.compose.ui.text.TextStyle(color = Color.White, fontSize = 16.sp),
    visualTransformation = if (secret) androidx.compose.ui.text.input.PasswordVisualTransformation() else androidx.compose.ui.text.input.VisualTransformation.None,
    modifier = mod.padding(vertical = 4.dp).tvField().widthIn(min = 280.dp, max = 520.dp).background(Color(0xFF1A1C21), RoundedCornerShape(12.dp)).padding(12.dp),
    decorationBox = { inner -> if (v.isEmpty()) Text(hint, color = Color(0xFF8A8F98), fontSize = 16.sp); inner() })
@Composable
private fun NumField(v: String, on: (String) -> Unit, hint: String) = BasicTextField(v, { x -> on(x.filter { it.isDigit() }.take(8)) }, singleLine = true, cursorBrush = SolidColor(ACCENT),
    textStyle = androidx.compose.ui.text.TextStyle(color = Color.White, fontSize = 18.sp, letterSpacing = 6.sp),
    keyboardOptions = KeyboardOptions(keyboardType = androidx.compose.ui.text.input.KeyboardType.NumberPassword),
    visualTransformation = androidx.compose.ui.text.input.PasswordVisualTransformation(),
    modifier = Modifier.padding(vertical = 4.dp).tvField().width(260.dp).background(Color(0xFF1A1C21), RoundedCornerShape(12.dp)).padding(12.dp),
    decorationBox = { inner -> if (v.isEmpty()) Text(hint, color = Color(0xFF8A8F98), fontSize = 15.sp, letterSpacing = 0.sp); inner() })

/** Categorías de tus listas que ven los perfiles infantiles */
@Composable
private fun KidsGroups(r: JSONObject) {
    val ctx = LocalContext.current
    var open by remember { mutableStateOf(false) }
    val cur = remember(r.toString()) { val a = r.optJSONArray("value") ?: JSONArray(); mutableStateListOf<String>().apply { for (i in 0 until a.length()) add(a.optString(i)) } }
    Text("Categorías infantiles elegidas: " + (if (cur.isEmpty()) "ninguna (se detectan solas)" else cur.take(6).joinToString(" · ") + (if (cur.size > 6) " y ${cur.size - 6} más" else "")), color = Color(0xFFC9CED6), fontSize = 14.sp, modifier = Modifier.padding(top = 8.dp, bottom = 4.dp))
    if (!open) { Row { Pill("Elegir categorías", false) { open = true } }; return }
    val groups = remember { val db = NatDb.get(ctx); (db.groups(NatDb.MOVIE) + db.groups(NatDb.SERIES) + db.groups(NatDb.LIVE)).map { it.first }.distinct().sorted() }
    LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.padding(vertical = 4.dp)) { items(groups.size) { i -> val g = groups[i]
        Pill(if (g in cur) "✓ $g" else g, g in cur) { if (g in cur) cur.remove(g) else cur.add(g) } } }
    Row(Modifier.padding(top = 6.dp)) {
        Pill("Guardar categorías", false) { co.mivibra.tv.MainActivity.runJs("MV.ACT.natKidsGroups(" + JSONObject.quote(JSONArray(cur.toList()).toString()) + ")"); open = false }
        Pill("Cancelar", false) { open = false }
    }
}

/** Cuenta: iniciar sesión con el código de Google (en el celular) o cerrar sesión */
@Composable
private fun LoginRow(r: JSONObject) {
    val o = remember(NatBus.data["login"]) { try { JSONObject(NatBus.data["login"] ?: "{}") } catch (_: Exception) { JSONObject() } }
    var asking by remember { mutableStateOf(false) }
    Text(r.optString("label"), color = Color.White, fontSize = 16.sp, fontWeight = FontWeight.Bold, modifier = Modifier.padding(top = 4.dp, bottom = 6.dp))
    if (r.optInt("in") == 1) { Row { Pill("Sincronizar ahora", false) { jsDo("syncNow") }; Pill("Cerrar sesión", false) { co.mivibra.tv.MainActivity.runJs("MV.ACT.natLogout()") } }; return }
    when {
        asking && o.optString("code").isNotBlank() && o.optInt("done") == 0 -> Column {
            Text("En tu celular o computador abre:", color = Color(0xFFC9CED6), fontSize = 15.sp)
            Text(o.optString("url"), color = Color.White, fontSize = 22.sp, fontWeight = FontWeight.Black)
            Text("y escribe este código:", color = Color(0xFFC9CED6), fontSize = 15.sp, modifier = Modifier.padding(top = 6.dp))
            Text(o.optString("code"), color = ACCENT, fontSize = 34.sp, fontWeight = FontWeight.Black, letterSpacing = 4.sp)
            Row(Modifier.padding(top = 8.dp)) { Pill("Cancelar", false) { co.mivibra.tv.MainActivity.runJs("MV.ACT.natLoginStop()"); asking = false } }
        }
        asking && o.optString("err").isNotBlank() -> { Text(o.optString("err"), color = Color(0xFFFFB13D), fontSize = 15.sp); Row { Pill("Intentar de nuevo", false) { NatBus.data.remove("login"); co.mivibra.tv.MainActivity.runJs("MV.ACT.natLogin()") } } }
        asking && o.optInt("done") == 1 -> Text("¡Listo! Sesión iniciada. Cargando tus datos…", color = Color(0xFF7BE0A0), fontSize = 15.sp)
        asking -> Text("Pidiendo el código…", color = Color(0xFFB8BCC4), fontSize = 15.sp)
        else -> Row { Pill("Iniciar sesión con Google", false) { NatBus.data.remove("login"); asking = true; co.mivibra.tv.MainActivity.runJs("MV.ACT.natLogin()") } }
    }
}

@OptIn(ExperimentalTvMaterial3Api::class)
@Composable
private fun ProfilesEditor(r: JSONObject) {
    val ctx = LocalContext.current
    val list = r.optJSONArray("list") ?: JSONArray()
    val avs = r.optJSONArray("avatars")?.let { a -> (0 until a.length()).map { a.optString(it) } }.orEmpty()
    var edit by remember { mutableStateOf<JSONObject?>(null) }
    val e = edit
    if (e == null) {
        for (i in 0 until list.length()) { val p = list.getJSONObject(i)
            Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(vertical = 4.dp)) {
                AsyncImage(ImageRequest.Builder(ctx).data(avatarModel(p.optString("avatar"))).build(), null, Modifier.size(44.dp).clip(RoundedCornerShape(12.dp)).background(Color(0xFFF3EFEA)))
                Column(Modifier.padding(start = 12.dp).width(260.dp)) {
                    Text(p.optString("name"), color = Color.White, fontSize = 16.sp, fontWeight = FontWeight.Bold)
                    Text((if (p.optBoolean("kids")) "Infantil · " else "") + (if (p.optBoolean("pin")) "Con PIN" else "Sin PIN"), color = Color(0xFFA39C94), fontSize = 12.sp)
                }
                Pill("Editar", false) { edit = JSONObject(p.toString()) }
            }
        }
        Row(Modifier.padding(top = 8.dp)) { Pill("+ Nuevo perfil", false) { edit = JSONObject().put("id", "").put("name", "").put("kids", false).put("avatar", avs.firstOrNull() ?: "") } }
        return
    }
    var name by remember(e) { mutableStateOf(e.optString("name")) }
    var kids by remember(e) { mutableStateOf(e.optBoolean("kids")) }
    var av by remember(e) { mutableStateOf(e.optString("avatar")) }
    var pin by remember(e) { mutableStateOf("") }
    var pinMode by remember(e) { mutableStateOf("keep") }   // keep | set | remove
    Column(Modifier.padding(top = 6.dp)) {
        BasicTextField(name, { name = it }, singleLine = true, cursorBrush = SolidColor(ACCENT), textStyle = androidx.compose.ui.text.TextStyle(color = Color.White, fontSize = 18.sp),
            modifier = Modifier.fillMaxWidth().background(Color(0xFF1A1C21), RoundedCornerShape(12.dp)).padding(12.dp),
            decorationBox = { inner -> if (name.isEmpty()) Text("Nombre del perfil", color = Color(0xFF8A8F98), fontSize = 18.sp); inner() })
        Row(Modifier.padding(top = 8.dp)) { Pill(if (kids) "✓ Perfil infantil" else "Perfil infantil", kids) { kids = !kids } }
        Text("Foto", color = Color(0xFFC9CED6), fontSize = 14.sp, modifier = Modifier.padding(top = 8.dp, bottom = 4.dp))
        LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) { items(avs.size) { i -> val a = avs[i]
            Surface(onClick = { av = a }, modifier = Modifier.size(60.dp), shape = ClickableSurfaceDefaults.shape(RoundedCornerShape(14.dp)),
                colors = ClickableSurfaceDefaults.colors(containerColor = if (assetImg(av) == assetImg(a)) ACCENT else Color(0xFFF3EFEA), focusedContainerColor = Color.White),
                border = ClickableSurfaceDefaults.border(focusedBorder = Border(androidx.compose.foundation.BorderStroke(3.dp, ACCENT)))) {
                AsyncImage(ImageRequest.Builder(ctx).data(avatarModel(a)).build(), null, Modifier.fillMaxSize().padding(4.dp))
            } } }
        Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(top = 10.dp)) {
            Pill("PIN: " + when (pinMode) { "set" -> "nuevo"; "remove" -> "quitar"; else -> if (e.optBoolean("pin")) "se mantiene" else "sin PIN" }, false) {
                pinMode = when (pinMode) { "keep" -> "set"; "set" -> if (e.optBoolean("pin")) "remove" else "keep"; else -> "keep" } }
            if (pinMode == "set") BasicTextField(pin, { v -> pin = v.filter { it.isDigit() }.take(8) }, singleLine = true, cursorBrush = SolidColor(ACCENT),
                textStyle = androidx.compose.ui.text.TextStyle(color = Color.White, fontSize = 18.sp, letterSpacing = 6.sp),
                keyboardOptions = KeyboardOptions(keyboardType = androidx.compose.ui.text.input.KeyboardType.NumberPassword),
                visualTransformation = androidx.compose.ui.text.input.PasswordVisualTransformation(),
                modifier = Modifier.padding(start = 8.dp).width(180.dp).background(Color(0xFF1A1C21), RoundedCornerShape(12.dp)).padding(12.dp),
                decorationBox = { inner -> if (pin.isEmpty()) Text("4 dígitos o más", color = Color(0xFF8A8F98), fontSize = 16.sp); inner() })
        }
        Row(Modifier.padding(top = 12.dp)) {
            Pill("Guardar", false) {
                val o = JSONObject().put("id", e.optString("id")).put("name", name).put("kids", kids).put("avatar", av)
                when (pinMode) { "set" -> if (pin.length >= 4) o.put("pin", Profiles.hash(pin)); "remove" -> o.put("pin", "") }
                co.mivibra.tv.MainActivity.runJs("MV.ACT.natProfileSave(" + JSONObject.quote(o.toString()) + ")"); edit = null
            }
            if (e.optString("id").isNotBlank()) Pill("Eliminar perfil", false) { co.mivibra.tv.MainActivity.runJs("MV.ACT.natProfileDel(" + JSONObject.quote(e.optString("id")) + ")"); edit = null }
            Pill("Cancelar", false) { edit = null }
        }
    }
}
