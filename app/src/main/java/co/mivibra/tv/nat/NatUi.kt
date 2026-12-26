package co.mivibra.tv.nat

import android.content.Context
import android.util.Base64
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.graphics.vector.rememberVectorPainter
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.tv.material3.*
import coil.compose.AsyncImage
import coil.request.ImageRequest
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/** Colores del tema elegido en la app (naranja MiVibra por defecto) */
object NatTheme {
    var accent = Color(0xFFFF6900)
    var base = Color(0xFF0D0C0B)
    val text = Color(0xFFF3EFEA)
    val muted = Color(0xFFA39C94)
    val glass = Color(0x12FFFFFF)
    val glassStrong = Color(0x1FFFFFFF)
    val line = Color(0x21FFFFFF)
    fun load(ctx: Context) {
        val p = ctx.getSharedPreferences("nat", 0)
        parse(p.getString("accent", ""))?.let { accent = it }
        parse(p.getString("base", ""))?.let { base = it }
    }
    private fun parse(s: String?): Color? = try { if (s.isNullOrBlank()) null else Color(android.graphics.Color.parseColor(s.trim())) } catch (_: Exception) { null }
}

/** Íconos de la app (mismos trazos que la versión web) */
object Ic {
    private fun v(d: String, fill: Boolean = false, vp: Float = 24f): ImageVector = ImageVector.Builder(defaultWidth = 24.dp, defaultHeight = 24.dp, viewportWidth = vp, viewportHeight = vp).apply {
        addPath(PathParser().parsePathString(d).toNodes(), fill = if (fill) SolidColor(Color.White) else null, stroke = if (fill) null else SolidColor(Color.White),
            strokeLineWidth = if (vp > 24f) 2.6f else 1.8f, strokeLineCap = StrokeCap.Round, strokeLineJoin = StrokeJoin.Round)
    }.build()
    val home = v("M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z")
    val live = v("M5 7h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2z M8 3l4 4 4-4")
    val movie = v("M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z M7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4")
    val series = v("M12 3l9 5-9 5-9-5z M3 13l9 5 9-5")
    val search = v("M18 11a7 7 0 1 1-14 0a7 7 0 1 1 14 0z M20 20l-4-4")
    val clock = v("M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18z M12 7v5l3 2")
    val heart = v("M12 20s-7-4.4-9.3-9A5 5 0 0 1 12 5.4 5 5 0 0 1 21.3 11C19 15.6 12 20 12 20z")
    val globe = v("M21 12a9 9 0 1 1-18 0a9 9 0 1 1 18 0z M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18")
    val plus = v("M12 5v14M5 12h14")
    val check = v("M5 12.5l4.5 4.5L19 7")
    val info = v("M21 12a9 9 0 1 1-18 0a9 9 0 1 1 18 0z M12 11v6 M12 7.6v.2")
    val play = v("M7 4l13 8-13 8z", fill = true)
    val refresh = v("M20 11a8 8 0 1 0-2.3 5.7 M20 4v7h-7")
    val music = v("M9 18V5l12-2v13 M9 18a3 3 0 1 1-6 0a3 3 0 1 1 6 0z M21 16a3 3 0 1 1-6 0a3 3 0 1 1 6 0z")
    val games = v("M6 11h4M8 9v4M15 12h.01M18 10h.01 M17.3 5H6.7a4 4 0 0 0-3.96 3.44l-.8 5.6A3 3 0 0 0 4.9 17.5c.9 0 1.7-.5 2.1-1.3L8 14h8l1 2.2c.4.8 1.2 1.3 2.1 1.3a3 3 0 0 0 2.96-3.46l-.8-5.6A4 4 0 0 0 17.3 5z")
    val anime = v("M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z")
    val novela = v("M4 5h16v10H8l-4 4z M8 9h8M8 12h5")
    val dorama = v("M15 12a3 3 0 1 1-6 0a3 3 0 1 1 6 0z M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1")
    val kids = v("M21 12a9 9 0 1 1-18 0a9 9 0 1 1 18 0z M8 14s1.5 2 4 2 4-2 4-2 M9 9h.01M15 9h.01")
    val docu = v("M4 4h12a4 4 0 0 1 4 4v12H8a4 4 0 0 1-4-4z M8 4v16")
    val radio = v("M4 9h16v11H4z M8 9l9-5 M8 14h.01M8 17h.01 M17 15.5a2 2 0 1 1-4 0a2 2 0 1 1 4 0z")
    val manga = v("M4 5h7v14H4z M13 5h7v14h-7z")
    val podcast = v("M12 2a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3z M19 10v1a7 7 0 0 1-14 0v-1 M12 18v4")
    val gear = v("M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z M19.4 13a7.5 7.5 0 0 0 0-2l2-1.6-2-3.4-2.4 1a7 7 0 0 0-1.7-1L15 3.5h-4L10.7 6a7 7 0 0 0-1.7 1l-2.4-1-2 3.4L6.6 11a7.5 7.5 0 0 0 0 2l-2 1.6 2 3.4 2.4-1a7 7 0 0 0 1.7 1l.3 2.5h4l.3-2.5a7 7 0 0 0 1.7-1l2.4 1 2-3.4z")
    val more = v("M4 4h6v6H4z M14 4h6v6h-6z M4 14h6v6H4z M14 14h6v6h-6z")
    val sliders = v("M4 7h10M18 7h2M4 17h2M10 17h10 M16 5v4 M8 15v4")
    val trailer = v("M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z M10 9l5 3-5 3z")
    val restart = v("M4 12a8 8 0 1 0 2.3-5.7 M4 3v5h5")
    val playLine = v("M8 5l11 7-11 7z")
    val prev = v("M15 5l-7 7 7 7")
    val next = v("M9 5l7 7-7 7")
    val star = v("M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.6 6.6 19.5l1.2-6L3.3 9.3l6.1-.7z")
    val lock = v("M7 11V8a5 5 0 0 1 10 0v3 M6 11h12v9H6z")
    val logo = v("M24 3L42.19 13.5V34.5L24 45L5.81 34.5V13.5Z M24 17.8V10.8 M29.37 20.9L35.43 17.4 M29.37 27.1L35.43 30.6 M24 30.2V37.2 M18.63 27.1L12.57 30.6 M18.63 20.9L12.57 17.4", vp = 48f)
}

@Composable
fun Icon2(v: ImageVector, tint: Color, size: Int = 24) {
    Image(rememberVectorPainter(v), null, Modifier.size(size.dp), colorFilter = androidx.compose.ui.graphics.ColorFilter.tint(tint))
}

/** Avatar del perfil: imagen de la app (assets), de internet o creada en el estudio de avatares (data:) */
fun avatarModel(a: String): Any? = when {
    a.isBlank() -> null
    a.startsWith("data:") -> try { Base64.decode(a.substringAfter(","), Base64.DEFAULT) } catch (_: Exception) { null }
    a.startsWith("http") -> a
    else -> "file:///android_asset/www/" + a.trimStart('/')
}

// ---------------- Barra lateral (igual que la app: ícono por sección) ----------------
/** Botón de la barra lateral: ícono, nombre y a dónde lleva */
class NavIt(val key: String, val label: String, val ic: ImageVector)

/** Menú corto: 8 opciones que caben sin bajar; lo demás está en «Más». dot: sección con un aviso (p. ej. versión nueva) */
@Composable
fun SideBar(items: List<NavIt>, sel: String, onPick: (NavIt) -> Unit, first: androidx.compose.ui.focus.FocusRequester, dot: String = "") {
    Column(Modifier.padding(start = 14.dp, top = 16.dp, bottom = 16.dp).width(82.dp).fillMaxHeight()
        .clip(RoundedCornerShape(26.dp)).background(NatTheme.glass).border(1.dp, NatTheme.line, RoundedCornerShape(26.dp))
        .verticalScroll(androidx.compose.foundation.rememberScrollState()),
        horizontalAlignment = Alignment.CenterHorizontally) {
        Spacer(Modifier.height(14.dp))
        Icon2(Ic.logo, NatTheme.accent, 28)
        Spacer(Modifier.height(8.dp))
        items.forEachIndexed { i, it -> SideItem(it, sel == it.key, it.key == dot, if (i == 0) Modifier.focusRequester(first) else Modifier) { onPick(it) } }
    }
}

@OptIn(ExperimentalTvMaterial3Api::class)
@Composable
private fun SideItem(it: NavIt, on: Boolean, dot: Boolean, modifier: Modifier, onClick: () -> Unit) {
    var foc by remember { mutableStateOf(false) }
    Surface(onClick = onClick, modifier = modifier.padding(vertical = 1.dp).size(66.dp, 52.dp).onFocusChanged { f -> foc = f.isFocused },
        shape = ClickableSurfaceDefaults.shape(RoundedCornerShape(15.dp)),
        colors = ClickableSurfaceDefaults.colors(containerColor = if (on) NatTheme.accent.copy(alpha = .22f) else Color.Transparent, focusedContainerColor = NatTheme.accent),
        scale = ClickableSurfaceDefaults.scale(focusedScale = 1.04f)) {
        Box(Modifier.fillMaxSize()) {
            Column(Modifier.align(Alignment.Center), horizontalAlignment = Alignment.CenterHorizontally) {
                Icon2(it.ic, if (foc) Color.Black else if (on) NatTheme.accent else NatTheme.text, 21)
                Text(it.label, color = if (foc) Color.Black else if (on) NatTheme.accent else Color(0xE6FFFFFF), fontSize = 11.sp, fontWeight = FontWeight.Bold, maxLines = 1, modifier = Modifier.padding(top = 3.dp))
            }
            if (dot) Box(Modifier.align(Alignment.TopEnd).padding(top = 6.dp, end = 14.dp).size(9.dp).clip(CircleShape).background(if (foc) Color.Black else NatTheme.accent))
        }
    }
}

/** Botón redondo con su nombre debajo (fila de acciones de las fichas) */
@OptIn(ExperimentalTvMaterial3Api::class)
@Composable
fun ActBtn(ic: ImageVector, label: String, on: Boolean = false, modifier: Modifier = Modifier, onClick: () -> Unit) {
    var foc by remember { mutableStateOf(false) }
    Column(Modifier.width(74.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        Surface(onClick = onClick, modifier = modifier.size(46.dp).onFocusChanged { foc = it.isFocused },
            shape = ClickableSurfaceDefaults.shape(CircleShape),
            colors = ClickableSurfaceDefaults.colors(containerColor = if (on) NatTheme.accent else Color(0x40FFFFFF), focusedContainerColor = Color.White),
            border = ClickableSurfaceDefaults.border(focusedBorder = Border(BorderStroke(3.dp, NatTheme.accent))),
            scale = ClickableSurfaceDefaults.scale(focusedScale = 1.08f)) {
            Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { Icon2(ic, if (foc || on) Color.Black else Color.White, 20) }
        }
        Text(label, color = Color.White, fontSize = 11.sp, fontWeight = if (foc) FontWeight.Bold else FontWeight.SemiBold, maxLines = 1, modifier = Modifier.padding(top = 6.dp))
    }
}

/** Sección de la pantalla «Más» */
@OptIn(ExperimentalTvMaterial3Api::class)
@Composable
fun MoreTile(it: NavIt, modifier: Modifier, onClick: () -> Unit) {
    var foc by remember { mutableStateOf(false) }
    Surface(onClick = onClick, modifier = modifier.size(105.dp, 70.dp).onFocusChanged { f -> foc = f.isFocused },
        shape = ClickableSurfaceDefaults.shape(RoundedCornerShape(15.dp)),
        colors = ClickableSurfaceDefaults.colors(containerColor = Color(0x1AFFFFFF), focusedContainerColor = NatTheme.accent),
        scale = ClickableSurfaceDefaults.scale(focusedScale = 1.05f)) {
        Column(Modifier.fillMaxSize().padding(horizontal = 9.dp, vertical = 10.dp), verticalArrangement = Arrangement.SpaceBetween) {
            Icon2(it.ic, if (foc) Color.Black else NatTheme.accent, 21)
            Text(it.label, color = if (foc) Color.Black else Color.White, fontSize = 11.5.sp, fontWeight = FontWeight.Bold, maxLines = 1, softWrap = false)
        }
    }
}

@OptIn(ExperimentalTvMaterial3Api::class)
@Composable
fun SideBtn(ic: ImageVector, on: Boolean, modifier: Modifier = Modifier, onClick: () -> Unit) {
    var foc by remember { mutableStateOf(false) }
    Surface(onClick = onClick, modifier = modifier.padding(vertical = 5.dp).size(46.dp).onFocusChanged { foc = it.isFocused },
        shape = ClickableSurfaceDefaults.shape(CircleShape),
        colors = ClickableSurfaceDefaults.colors(containerColor = if (on) NatTheme.accent.copy(alpha = .22f) else Color.Transparent, focusedContainerColor = NatTheme.accent),
        scale = ClickableSurfaceDefaults.scale(focusedScale = 1.08f)) {
        Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { Icon2(ic, if (foc) Color.Black else if (on) NatTheme.accent else NatTheme.text, 22) }
    }
}

// ---------------- Botones del estilo de la app ----------------
@OptIn(ExperimentalTvMaterial3Api::class)
@Composable
fun WhiteBtn(text: String, modifier: Modifier = Modifier, onClick: () -> Unit) {
    var foc by remember { mutableStateOf(false) }
    Surface(onClick = onClick, modifier = modifier.height(46.dp).onFocusChanged { foc = it.isFocused },
        shape = ClickableSurfaceDefaults.shape(RoundedCornerShape(50)),
        colors = ClickableSurfaceDefaults.colors(containerColor = Color.White, focusedContainerColor = Color.White),
        border = ClickableSurfaceDefaults.border(focusedBorder = Border(BorderStroke(3.dp, NatTheme.accent))),
        scale = ClickableSurfaceDefaults.scale(focusedScale = 1.04f)) {
        Row(Modifier.padding(horizontal = 24.dp).fillMaxHeight(), verticalAlignment = Alignment.CenterVertically) {
            Icon2(Ic.play, Color(0xFF111111), 18); Spacer(Modifier.width(8.dp))
            Text(text, color = Color(0xFF111111), fontWeight = FontWeight.Bold, fontSize = 15.sp)
        }
    }
}

@OptIn(ExperimentalTvMaterial3Api::class)
@Composable
fun GlassBtn(text: String, on: Boolean = false, modifier: Modifier = Modifier, onClick: () -> Unit) {
    var foc by remember { mutableStateOf(false) }
    Surface(onClick = onClick, modifier = modifier.height(46.dp).onFocusChanged { foc = it.isFocused },
        shape = ClickableSurfaceDefaults.shape(RoundedCornerShape(50)),
        colors = ClickableSurfaceDefaults.colors(containerColor = if (on) NatTheme.text else Color(0x33FFFFFF), focusedContainerColor = NatTheme.accent),
        scale = ClickableSurfaceDefaults.scale(focusedScale = 1.04f)) {
        Row(Modifier.padding(horizontal = 20.dp).fillMaxHeight(), verticalAlignment = Alignment.CenterVertically) {
            Text(text, color = if (foc || on) Color.Black else Color.White, fontWeight = FontWeight.Bold, fontSize = 15.sp) }
    }
}

@OptIn(ExperimentalTvMaterial3Api::class)
@Composable
fun RoundIc(ic: ImageVector, on: Boolean = false, onClick: () -> Unit) {
    var foc by remember { mutableStateOf(false) }
    Surface(onClick = onClick, modifier = Modifier.padding(start = 8.dp).size(44.dp).onFocusChanged { foc = it.isFocused },
        shape = ClickableSurfaceDefaults.shape(CircleShape),
        colors = ClickableSurfaceDefaults.colors(containerColor = NatTheme.glassStrong, focusedContainerColor = NatTheme.accent),
        scale = ClickableSurfaceDefaults.scale(focusedScale = 1.08f)) {
        Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { Icon2(ic, if (foc) Color.Black else if (on) NatTheme.accent else Color.White, 20) }
    }
}

// ---------------- Destacado del Inicio (como la app: fondo, logo, puntuación, sinopsis, Reproducir, + e i) ----------------
@OptIn(ExperimentalTvMaterial3Api::class)
@Composable
fun Hero(picks: List<NatDb.Item>, onOpen: (NatDb.Item) -> Unit, onPlay: (NatDb.Item) -> Unit, onFocus: () -> Unit = {}) {
    if (picks.isEmpty()) return
    val ctx = LocalContext.current
    var i by remember { mutableIntStateOf(0) }
    var hold by remember { mutableStateOf(false) }
    val hs = rememberCoroutineScope()
    LaunchedEffect(picks, hold) { while (!hold) { delay(9000); i = (i + 1) % picks.size } }
    val it = picks[i % picks.size]
    var info by remember(it.id) { mutableStateOf<NatTmdb.Info?>(null) }
    LaunchedEffect(it.id) { info = io(null) { NatTmdb.info(ctx, it) } }
    val inf = info
    Box(Modifier.padding(end = 30.dp, top = 6.dp).fillMaxWidth().height(264.dp).clip(RoundedCornerShape(26.dp))
        .background(Color(0xFF121317)).border(1.dp, NatTheme.line, RoundedCornerShape(26.dp)).onFocusChanged { f -> hold = f.hasFocus; if (f.hasFocus) { LastFocus.cur = null; onFocus() } }) {
        if (inf != null && inf.backdrop.isNotBlank()) AsyncImage(ImageRequest.Builder(ctx).data(inf.backdrop).size(1280, 720).build(), null, Modifier.fillMaxSize(), contentScale = ContentScale.Crop, alpha = .6f)
        // Sin fondo de TMDB: degradado de color propio de cada título (como la app)
        else Box(Modifier.fillMaxSize().background(Brush.linearGradient(listOf(Color.hsv(((it.name.hashCode() and 0x7fffffff) % 360).toFloat(), .65f, .62f), Color(0xFF121317)))))
        Box(Modifier.fillMaxSize().background(Brush.horizontalGradient(listOf(Color(0xF20E0F12), Color(0xB30E0F12), Color(0x400E0F12)))))
        Row(Modifier.fillMaxSize().padding(start = 30.dp, end = 26.dp, top = 22.dp, bottom = 32.dp)) {
            Column(Modifier.weight(1f).widthIn(max = 640.dp)) {
                Text(inf?.title?.ifBlank { null } ?: it.name, color = Color.White, fontSize = 34.sp, fontWeight = FontWeight.Black, maxLines = 2, overflow = TextOverflow.Ellipsis)
                Row(Modifier.padding(top = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                    if ((inf?.rating ?: 0.0) > 0) Text("★ " + String.format("%.1f", inf!!.rating), color = Color(0xFFFFB020), fontWeight = FontWeight.Bold, fontSize = 14.sp, modifier = Modifier.padding(end = 12.dp))
                    inf?.year?.takeIf { y -> y.isNotBlank() }?.let { y -> Text(y, color = Color(0xCCFFFFFF), fontSize = 14.sp, fontWeight = FontWeight.Bold, modifier = Modifier.padding(end = 12.dp)) }
                    Text(if (it.kind == NatDb.SERIES) "Serie" else "Película", color = Color.White, fontSize = 12.sp, modifier = Modifier.border(1.dp, Color(0x80FFFFFF), RoundedCornerShape(6.dp)).padding(horizontal = 8.dp, vertical = 1.dp))
                    inf?.genres?.takeIf { g -> g.isNotBlank() }?.let { g -> Text(g, color = Color(0xCCFFFFFF), fontSize = 14.sp, fontWeight = FontWeight.Bold, modifier = Modifier.padding(start = 12.dp)) }
                }
                if (!inf?.overview.isNullOrBlank()) Text(inf!!.overview, color = Color(0xCCFFFFFF), fontSize = 14.sp, maxLines = 2, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(top = 8.dp))
                Spacer(Modifier.weight(1f))
                Row(verticalAlignment = Alignment.CenterVertically) {
                    WhiteBtn(if (it.kind == NatDb.SERIES) "Ver episodios" else "Reproducir") { if (it.kind == NatDb.SERIES) onOpen(it) else onPlay(it) }
                    if (it.kind != NatDb.SERIES) { Spacer(Modifier.width(10.dp)); GlassBtn("Ver ficha") { onOpen(it) } }
                    Spacer(Modifier.width(4.dp))
                    // Mi lista: el botón cambia a ✓ y avisa
                    var fav by remember(it.id) { mutableStateOf(false) }
                    LaunchedEffect(it.id) { fav = io(false) { NatDb.get(ctx).isFav(it.id) } }
                    RoundIc(if (fav) Ic.check else Ic.plus, fav) { hs.launch { fav = io(fav) { NatDb.get(ctx).toggleFav(it) }; NatPlay.tick.intValue++
                        android.widget.Toast.makeText(ctx, if (fav) "Agregado a Mi lista" else "Quitado de Mi lista", android.widget.Toast.LENGTH_SHORT).show() } }
                    // Cambiar de destacado con el control (izquierda/derecha llevan a estos botones)
                    if (picks.size > 1) { Spacer(Modifier.width(14.dp)); RoundIc(Ic.prev) { i = (i - 1 + picks.size) % picks.size }; RoundIc(Ic.next) { i = (i + 1) % picks.size } }
                }
            }
            val poster = inf?.poster?.ifBlank { null } ?: it.logo
            if (poster.isNotBlank()) AsyncImage(ImageRequest.Builder(ctx).data(poster).size(342, 513).build(), it.name,
                Modifier.padding(start = 20.dp).width(138.dp).aspectRatio(2f / 3f).clip(RoundedCornerShape(14.dp)).border(1.dp, Color(0x1FFFFFFF), RoundedCornerShape(14.dp)), contentScale = ContentScale.Crop)
        }
        // Puntos (cuál destacado se ve)
        Row(Modifier.align(Alignment.BottomStart).padding(start = 30.dp, bottom = 14.dp)) {
            picks.indices.forEach { k -> Box(Modifier.padding(end = 6.dp).height(7.dp).width(if (k == i % picks.size) 22.dp else 7.dp).clip(RoundedCornerShape(99.dp)).background(if (k == i % picks.size) Color.White else Color(0x59FFFFFF))) }
        }
    }
}

// ---------------- Perfil arriba a la derecha (foto + nombre) ----------------
@OptIn(ExperimentalTvMaterial3Api::class)
@Composable
fun ProfileChip(name: String, avatar: String, onClick: (() -> Unit)?) {
    var foc by remember { mutableStateOf(false) }
    Surface(onClick = { onClick?.invoke() }, modifier = Modifier.height(44.dp).onFocusChanged { foc = it.isFocused },
        shape = ClickableSurfaceDefaults.shape(RoundedCornerShape(50)),
        colors = ClickableSurfaceDefaults.colors(containerColor = Color(0xD10D0C0B), focusedContainerColor = Color.White),
        border = ClickableSurfaceDefaults.border(border = Border(BorderStroke(1.dp, NatTheme.line))),
        scale = ClickableSurfaceDefaults.scale(focusedScale = 1.04f)) {
        Row(Modifier.padding(start = 4.dp, end = 14.dp).fillMaxHeight(), verticalAlignment = Alignment.CenterVertically) {
            AvatarImg(avatar, name, 36)
            Text(name, color = if (foc) Color.Black else Color.White, fontWeight = FontWeight.Bold, fontSize = 14.sp, modifier = Modifier.padding(start = 8.dp))
        }
    }
}

@Composable
fun AvatarImg(avatar: String, name: String, size: Int) {
    val ctx = LocalContext.current
    val m = remember(avatar) { avatarModel(avatar) }
    Box(Modifier.size(size.dp).clip(CircleShape).background(Color(0xFFF3EFEA)), contentAlignment = Alignment.Center) {
        if (m != null) AsyncImage(ImageRequest.Builder(ctx).data(m).size(size * 3).build(), name, Modifier.fillMaxSize(), contentScale = ContentScale.Crop)
        else Text(name.take(1).uppercase(), color = Color(0xFF111111), fontWeight = FontWeight.Black, fontSize = (size / 2).sp)
    }
}
