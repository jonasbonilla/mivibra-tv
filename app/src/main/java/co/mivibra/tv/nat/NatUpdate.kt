package co.mivibra.tv.nat

import android.content.Context
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.tv.material3.*
import co.mivibra.tv.BuildConfig
import co.mivibra.tv.Net
import co.mivibra.tv.Updater
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject

/** Actualizaciones de la app de TV desde la versión nativa (las mismas que publica MiVibra en GitHub) */
object NatUpdate {
    private const val REPO = "simank19/mivibra-tv"
    data class Rel(val n: Int, val url: String)

    fun latest(): Rel? {
        val file = { n: Int -> (if (BuildConfig.FLAVOR == "tv") "MiVibraTV-TV-" else "MiVibraTV-") + n + ".apk" }
        // API de GitHub; si falla o llega al límite, la página de novedades
        try {
            val c = Net.open("https://api.github.com/repos/$REPO/releases?per_page=8", mapOf("Accept" to "application/vnd.github+json"), 15000)
            try {
                val a = org.json.JSONArray(Net.body(c).bufferedReader().readText())
                for (i in 0 until a.length()) {
                    val r = a.optJSONObject(i) ?: continue
                    val n = Regex("^build-(\\d+)$").find(r.optString("tag_name"))?.groupValues?.get(1)?.toIntOrNull() ?: continue
                    if (r.optBoolean("prerelease") || r.optBoolean("draft")) continue
                    return Rel(n, "https://github.com/$REPO/releases/download/build-$n/" + file(n))
                }
            } finally { c.disconnect() }
        } catch (_: Exception) {}
        return try {
            val c = Net.open("https://github.com/$REPO/releases.atom", emptyMap(), 15000)
            val t = try { Net.body(c).bufferedReader().readText() } finally { c.disconnect() }
            val n = Regex("releases/tag/build-(\\d+)").find(t)?.groupValues?.get(1)?.toIntOrNull() ?: return null
            Rel(n, "https://github.com/$REPO/releases/download/build-$n/" + file(n))
        } catch (_: Exception) { null }
    }

    /** Hay versión nueva: pone el punto en «Ajustes» */
    val ready = mutableStateOf(false)

    fun download(ctx: Context, r: Rel, progress: (Int) -> Unit): java.io.File {
        val f = Updater.apkFile(ctx); if (f.exists()) f.delete()
        val code = Net.download(r.url, f, emptyMap(), decompress = false) { p -> progress(p) }
        if (code >= 400 || f.length() < 1_000_000) throw IllegalStateException("La descarga falló ($code)")
        return f
    }
}

/** Botón de actualizar: muestra la versión nueva si hay, descarga con avance y abre el instalador */
@OptIn(ExperimentalTvMaterial3Api::class)
@Composable
fun UpdateButton() {
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    var rel by remember { mutableStateOf<NatUpdate.Rel?>(null) }
    var state by remember { mutableStateOf("") }
    LaunchedEffect(Unit) { rel = withContext(Dispatchers.IO) { NatUpdate.latest() }?.takeIf { it.n > BuildConfig.VERSION_CODE } }
    val r = rel
    var foc by remember { mutableStateOf(false) }
    val label = when {
        state.isNotBlank() -> state
        r != null -> "Actualizar a la versión ${r.n}"
        else -> "Buscar actualización"
    }
    Surface(onClick = {
            if (state.isNotBlank() && !state.startsWith("No")) return@Surface
            scope.launch {
                val x = rel ?: run { state = "Buscando…"; val y = withContext(Dispatchers.IO) { NatUpdate.latest() }; rel = y?.takeIf { it.n > BuildConfig.VERSION_CODE }; rel }
                if (x == null) { state = "Ya tienes la última versión (${BuildConfig.VERSION_CODE})"; kotlinx.coroutines.delay(3500); state = ""; return@launch }
                if (!Updater.canInstall(ctx)) { Updater.askPermission(ctx); state = "Permite instalar y vuelve a tocar"; kotlinx.coroutines.delay(4000); state = ""; return@launch }
                try {
                    state = "Descargando… 0%"
                    val f = withContext(Dispatchers.IO) { NatUpdate.download(ctx, x) { p -> scope.launch { state = "Descargando… $p%" } } }
                    state = "Abriendo instalador…"
                    Updater.install(ctx, f)
                    kotlinx.coroutines.delay(3000); state = ""
                } catch (e: Exception) { state = "No se pudo: " + (e.message ?: "error"); kotlinx.coroutines.delay(4000); state = "" }
            }
        }, modifier = Modifier.height(44.dp).onFocusChanged { foc = it.isFocused },
        shape = ClickableSurfaceDefaults.shape(RoundedCornerShape(50)),
        colors = ClickableSurfaceDefaults.colors(containerColor = if (r != null) NatTheme.accent else Color(0x1FFFFFFF), focusedContainerColor = Color.White),
        scale = ClickableSurfaceDefaults.scale(focusedScale = 1.04f)) {
        Row(Modifier.padding(horizontal = 16.dp).fillMaxHeight(), verticalAlignment = Alignment.CenterVertically) {
            Text(label, color = if (foc) Color.Black else Color.White, fontWeight = FontWeight.Bold, fontSize = 14.sp)
        }
    }
}
