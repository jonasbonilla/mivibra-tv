package co.mivibra.tv

import android.annotation.SuppressLint
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.app.PictureInPictureParams
import android.os.Build
import android.os.Bundle
import android.util.Rational
import android.os.SystemClock
import android.view.InputDevice
import android.view.KeyEvent
import android.view.MotionEvent
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.ComponentActivity
import androidx.core.content.ContextCompat
import androidx.webkit.WebViewAssetLoader
import org.json.JSONObject
import java.io.File

/** Pantalla principal: la interfaz glass (HTML) dentro de un WebView, con puente nativo. */
class MainActivity : ComponentActivity() {
    companion object {
        private var inst: java.lang.ref.WeakReference<MainActivity>? = null
        /** La versión nativa pide a la app que le vuelva a mandar listas, perfiles y la clave de TMDB */
        fun runJs(code: String) { inst?.get()?.js(code) }
        fun keep(on: Boolean) { inst?.get()?.let { a -> a.runOnUiThread { a.keepAlive(on) } } }
        /** Pedidos que llegaron mientras la página estaba cerrada por falta de memoria: se hacen al volver a abrirla */
        private val late = java.util.Collections.synchronizedList(ArrayList<String>())
        fun alive() = inst?.get() != null
        fun syncNative() { inst?.get()?.js("window.MV&&MV.natSyncNow&&MV.natSyncNow()") }
    }
    lateinit var web: WebView
    lateinit var preview: Preview
    private lateinit var bridge: Bridge
    private val pending = HashMap<Int, (Int, Intent?) -> Unit>()
    private var reqSeq = 100
    private var pageReady = false
    private var started = false
    /** La página se cerró por memoria mientras la versión nativa estaba al frente: se vuelve a abrir solo cuando haga falta */
    private var dead = false
    private val queue = mutableListOf<String>()
    private var lastAxisNav = 0L

    private val storageReceiver = object : BroadcastReceiver() {
        override fun onReceive(c: Context?, i: Intent?) {
            js("window.MV&&MV.onStorageChanged&&MV.onStorageChanged()")
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    /** Cierres que no son de Java (librerías nativas como Telegram, o Android cerrando la app): Android 11+ guarda el motivo.
     *  Se deja en crash.txt para mostrarlo con el reporte de siempre, junto con el último paso de Telegram. */
    private fun memFree(): String = try { val am = getSystemService(ACTIVITY_SERVICE) as android.app.ActivityManager; val mi = android.app.ActivityManager.MemoryInfo(); am.getMemoryInfo(mi); (mi.availMem / 1048576).toString() + " de " + (mi.totalMem / 1048576) + " MB" } catch (_: Exception) { "?" }
    private fun nativeExit() {
        if (android.os.Build.VERSION.SDK_INT < 30) return
        val am = getSystemService(ACTIVITY_SERVICE) as android.app.ActivityManager
        val e = am.getHistoricalProcessExitReasons(packageName, 0, 5).firstOrNull { it.processName == packageName } ?: return
        val sp = getSharedPreferences("mv", MODE_PRIVATE)
        if (e.timestamp <= sp.getLong("exitSeen", 0L)) return
        sp.edit().putLong("exitSeen", e.timestamp).apply()
        // También cuando Android la cierra por memoria o por usar demasiados recursos (para saber por qué se cerró sola)
        val why = when (e.reason) {
            android.app.ApplicationExitInfo.REASON_CRASH_NATIVE -> "Cierre en código nativo"
            android.app.ApplicationExitInfo.REASON_ANR -> "La app dejó de responder"
            android.app.ApplicationExitInfo.REASON_LOW_MEMORY -> "Android la cerró por falta de memoria"
            android.app.ApplicationExitInfo.REASON_EXCESSIVE_RESOURCE_USAGE -> "Android la cerró por usar demasiados recursos"
            android.app.ApplicationExitInfo.REASON_SIGNALED -> if (e.importance <= android.app.ActivityManager.RunningAppProcessInfo.IMPORTANCE_FOREGROUND_SERVICE) "Android la cerró (señal ${e.status})" else return
            android.app.ApplicationExitInfo.REASON_CRASH -> if (File(filesDir, "crash.txt").exists()) return else "Error en la app"
            else -> return
        }
        if (System.currentTimeMillis() - e.timestamp > 3600_000L || File(filesDir, "crash.txt").exists()) return
        val step = try { File(filesDir, "tdlib/step.txt").takeIf { it.exists() }?.readText() } catch (_: Exception) { null }
        File(filesDir, "crash.txt").writeText("Versión " + BuildConfig.VERSION_NAME + " · " + android.os.Build.MODEL + " · Android " + android.os.Build.VERSION.RELEASE +
            "\n" + why + ": " + (e.description ?: "") + " · memoria libre " + memFree() + " · usaba " + (e.pss / 1024) + " MB" +
            (if (step != null) "\nTelegram: $step" else "") + "\nprocesos ABI: " + android.os.Build.SUPPORTED_ABIS.joinToString(",") + " · 64 bits: " + android.os.Process.is64Bit())
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        inst = java.lang.ref.WeakReference(this)
        // Carátulas guardadas en el equipo y reducidas al tamaño de pantalla (más rápido y menos memoria)
        try { ImgCache.init(this, BuildConfig.FLAVOR == "tv" || (getSystemService(UI_MODE_SERVICE) as android.app.UiModeManager).currentModeType == Configuration.UI_MODE_TYPE_TELEVISION || packageManager.hasSystemFeature("android.software.leanback")) } catch (_: Throwable) {}
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG)
        val loader = WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .addPathHandler("/net/", WebViewAssetLoader.InternalStoragePathHandler(this, File(cacheDir, "net").apply { mkdirs() }))
            .addPathHandler("/media/", MediaFiles(this))
            .addPathHandler("/logo/", LogoFiles(this))
            .addPathHandler("/books/", WebViewAssetLoader.InternalStoragePathHandler(this, File(cacheDir, "books").apply { mkdirs() }))
            .addPathHandler("/thumbs/", WebViewAssetLoader.InternalStoragePathHandler(this, File(cacheDir, "thumbs").apply { mkdirs() }))
            .addPathHandler("/games/", GameFiles(File(filesDir, "games").apply { mkdirs() }))
            .addPathHandler("/photos/", WebViewAssetLoader.InternalStoragePathHandler(this, File(filesDir, "photos").apply { mkdirs() }))
            .build()

        web = WebView(this)
        web.setBackgroundColor(0xFF0D0C0B.toInt())
        with(web.settings) {
            javaScriptEnabled = true
            domStorageEnabled = true
            @Suppress("DEPRECATION")
            databaseEnabled = true
            mediaPlaybackRequiresUserGesture = false
            mixedContentMode = WebSettings.MIXED_CONTENT_ALWAYS_ALLOW
            allowFileAccess = false
            useWideViewPort = true
            loadWithOverviewMode = true
            textZoom = 100
        }
        web.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? =
                ImgCache.serve(request) ?: loader.shouldInterceptRequest(request.url)

            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                if (request.url.host == "appassets.androidplatform.net") return false
                try { startActivity(Intent(Intent.ACTION_VIEW, request.url)) } catch (_: Exception) {}
                return true
            }

            override fun onPageFinished(view: WebView, url: String) {
                pageReady = true
                // Si la vez anterior Android cerró la página por falta de memoria, la app arranca en modo liviano
                val gone = getSharedPreferences("mv", MODE_PRIVATE).getLong("rendererGone", 0L)
                if (System.currentTimeMillis() - gone < 6 * 3600_000L) web.evaluateJavascript("window.MV&&(MV.lowMem=true)", null)
                try { nativeExit() } catch (_: Throwable) {}
                try { val cf = File(filesDir, "crash.txt"); if (cf.exists()) { val txt = cf.readText(); cf.delete(); web.evaluateJavascript("window.MV&&MV.showCrash&&MV.showCrash(" + org.json.JSONObject.quote(txt) + ")", null) } } catch (_: Exception) {}
                val list = queue.toList() + synchronized(late) { late.toList().also { late.clear() } }
                queue.clear()
                list.forEach { web.evaluateJavascript(it, null) }
            }

            /**
             * En TV con poca memoria Android puede cerrar la página (el "renderizador") al cargar listas grandes.
             * Antes eso cerraba toda la app; ahora se vuelve a abrir la pantalla sola y en modo liviano.
             */
            override fun onRenderProcessGone(view: WebView, detail: android.webkit.RenderProcessGoneDetail): Boolean {
                // Por qué se cerró (se muestra al volver): falla del motor de la página o Android liberando memoria
                val why = try {
                    val mi = android.app.ActivityManager.MemoryInfo(); (getSystemService(ACTIVITY_SERVICE) as android.app.ActivityManager).getMemoryInfo(mi)
                    (if (detail.didCrash()) "falla de la página" else "Android liberó memoria") + " · " + (mi.availMem / 1048576) + " de " + (mi.totalMem / 1048576) + " MB libres"
                } catch (_: Exception) { "" }
                getSharedPreferences("mv", MODE_PRIVATE).edit().putLong("rendererGone", System.currentTimeMillis()).putString("rendererWhy", why).apply()
                try { (view.parent as? android.view.ViewGroup)?.removeView(view); view.destroy() } catch (_: Exception) {}
                pageReady = false
                // Detrás de la versión nativa (o de un video) no se reabre enseguida: con la memoria llena se cerraba y abría sin parar
                if (!started && co.mivibra.tv.nat.NatActivity.open) { dead = true; return true }
                try { recreate() } catch (_: Exception) { finish() }
                return true
            }
        }
        web.webChromeClient = object : WebChromeClient() {
            // Micrófono para MiVibra Podcast (estudio de grabación). Solo para la app y las páginas de MiVibra.
            override fun onPermissionRequest(request: android.webkit.PermissionRequest) {
                val origin = request.origin?.toString() ?: ""
                val ours = origin.startsWith("https://appassets.androidplatform.net") || origin.startsWith("https://simank19.github.io") || origin.startsWith("file:")
                if (!ours || !request.resources.contains(android.webkit.PermissionRequest.RESOURCE_AUDIO_CAPTURE)) { request.deny(); return }
                val res = arrayOf(android.webkit.PermissionRequest.RESOURCE_AUDIO_CAPTURE)
                if (checkSelfPermission(android.Manifest.permission.RECORD_AUDIO) == android.content.pm.PackageManager.PERMISSION_GRANTED) runOnUiThread { request.grant(res) }
                else { pendingMic = request; @Suppress("DEPRECATION") requestPermissions(arrayOf(android.Manifest.permission.RECORD_AUDIO), 7303) }
            }
        }
        bridge = Bridge(this)
        web.addJavascriptInterface(bridge, "Android")
        web.isFocusable = true
        web.isFocusableInTouchMode = true
        // El WebView va dentro de un marco para poder poner encima el canal en vivo del Inicio (reproductor nativo)
        val root = android.widget.FrameLayout(this)
        root.addView(web, android.widget.FrameLayout.LayoutParams(-1, -1))
        setContentView(root)
        preview = Preview(this, root)
        // Sin el recuadro de foco que Android TV dibuja alrededor de toda la página (se veía naranja sobre la intro)
        if (android.os.Build.VERSION.SDK_INT >= 26) web.defaultFocusHighlightEnabled = false
        web.requestFocus()
        // En TV, si falta memoria Android cierra primero esta página (que está detrás) y no la app completa
        if (co.mivibra.tv.nat.NatActivity.isTv(this)) keepAlive(false)
        web.loadUrl("https://appassets.androidplatform.net/assets/www/index.html")
        // Android TV: abre directo la versión nativa (más liviana) si ya tiene tus listas y no la apagaste
        if (savedInstanceState == null && co.mivibra.tv.nat.NatActivity.autoStart(this)) startActivity(android.content.Intent(this, co.mivibra.tv.nat.NatActivity::class.java))

        RemoteHub.setMain(this)
        val filter = IntentFilter().apply {
            addAction(Intent.ACTION_MEDIA_MOUNTED)
            addAction(Intent.ACTION_MEDIA_UNMOUNTED)
            addAction(Intent.ACTION_MEDIA_REMOVED)
            addDataScheme("file")
        }
        ContextCompat.registerReceiver(this, storageReceiver, filter, ContextCompat.RECEIVER_EXPORTED)
        if (savedInstanceState == null) handleViewIntent(intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleViewIntent(intent)
        // Al volver a abrir desde el menú de la TV se cerraba la versión nativa (la app vuelve al inicio de su pila)
        // y aparecía la normal: ahora vuelve a la nativa, igual que al encenderla
        if (intent.action == Intent.ACTION_MAIN && !co.mivibra.tv.nat.NatActivity.open && co.mivibra.tv.nat.NatActivity.autoStart(this)) {
            co.mivibra.tv.nat.NatActivity.webLite = false
            startActivity(Intent(this, co.mivibra.tv.nat.NatActivity::class.java))
        }
    }

    private fun handleViewIntent(i: Intent?) {
        val uri = i?.data ?: return
        if (i.action != Intent.ACTION_VIEW) return
        // Desde "Continuar viendo" del inicio de Android TV
        // Desde la versión nativa: abrir una sección de la app (mivibra://go?act=nav&arg=music&pid=…)
        if (uri.scheme == "mivibra" && uri.host == "go") {
            // Se usa una sola vez: si Android vuelve a crear la pantalla no repite la sección anterior (Juegos abría Música)
            setIntent(Intent(this, MainActivity::class.java))
            val q = { k: String -> org.json.JSONObject.quote(uri.getQueryParameter(k) ?: "") }
            js("(function w(n){if(window.MV&&MV.natGo){MV.natGo(" + q("act") + "," + q("arg") + "," + q("pid") + ")}else if(n<80)setTimeout(function(){w(n+1)},250)})(0)")
            return
        }
        if (uri.scheme == "mivibra") {
            val key = uri.getQueryParameter("key") ?: return
            // play = seguir viendo; open = abrir la ficha (fila de recomendados)
            val detail = if (uri.host == "open") ",0,true" else ""
            js("window.MV&&MV.openFromHome&&MV.openFromHome(" + org.json.JSONObject.quote(key) + detail + ")")
            return
        }
        bridge.readLocalFile("open-intent", uri.toString())
    }

    // ---------- Ventana flotante (PiP) del reproductor web ----------
    private var pipWanted = false
    // En TV no hay ventana flotante: al salir de la app nada sigue corriendo en segundo plano
    private fun pipSupported() = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && packageManager.hasSystemFeature(PackageManager.FEATURE_PICTURE_IN_PICTURE) &&
        (getSystemService(UI_MODE_SERVICE) as android.app.UiModeManager).currentModeType != Configuration.UI_MODE_TYPE_TELEVISION
    private fun pipParams(): PictureInPictureParams? {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return null
        val b = PictureInPictureParams.Builder().setAspectRatio(Rational(16, 9))
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) b.setAutoEnterEnabled(pipWanted).setSeamlessResizeEnabled(true)
        return b.build()
    }
    fun setPip(on: Boolean) {
        pipWanted = on
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && pipSupported()) try { setPictureInPictureParams(pipParams()!!) } catch (_: Exception) {}
    }
    override fun onUserLeaveHint() {
        super.onUserLeaveHint()
        // En Android 12+ entra sola (setAutoEnterEnabled); antes hay que pedirlo al salir con Inicio
        if (pipWanted && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && Build.VERSION.SDK_INT < Build.VERSION_CODES.S && pipSupported()) {
            try { enterPictureInPictureMode(pipParams()!!) } catch (_: Exception) {}
        }
    }
    override fun onPictureInPictureModeChanged(isInPictureInPictureMode: Boolean, newConfig: Configuration) {
        super.onPictureInPictureModeChanged(isInPictureInPictureMode, newConfig)
        js("window.MV&&MV.onPip&&MV.onPip(" + isInPictureInPictureMode + ")")
    }
    /** Con una publicación en marcha, la página sigue con prioridad alta aunque la app no se vea */
    fun keepAlive(on: Boolean) {
        if (Build.VERSION.SDK_INT >= 26) try { web.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, !on) } catch (_: Exception) {}
    }

    override fun onStart() {
        super.onStart()
        started = true
        if (dead) { dead = false; recreate() }
    }

    override fun onStop() {
        super.onStop()
        started = false
        // La vista previa del Inicio se apaga (libera el decodificador para el reproductor y no suena en segundo plano)
        preview.release()
        js("window.MV&&MV.onPreview&&MV.onPreview('stopped')")
        // Pantalla apagada, ventana flotante cerrada o app en segundo plano: el video de YouTube se pausa
        // (las reglas de YouTube no permiten reproducir sin que el reproductor se vea)
        js("window.MV&&MV.onHidden&&MV.onHidden()")
    }

    override fun onResume() {
        super.onResume()
        RemoteHub.setCurrent(this)
        js("window.MV&&MV.onResume&&MV.onResume()")
    }

    override fun onDestroy() {
        try { unregisterReceiver(storageReceiver) } catch (_: Exception) {}
        RemoteHub.server?.stop()
        RemoteHub.server = null
        try { web.destroy() } catch (_: Exception) {}
        super.onDestroy()
    }

    fun js(code: String) {
        runOnUiThread {
            if (dead) {
                if (code.startsWith("window.MV&&MV.on")) return@runOnUiThread   // avisos de pantalla: ya no aplican
                late.add(code)
                // Guardar lo visto puede esperar; lo que pide una pantalla (Ajustes, Música…) la vuelve a abrir
                if (!code.startsWith("MV.natRecordPlay")) { dead = false; try { recreate() } catch (_: Exception) {} }
                return@runOnUiThread
            }
            if (pageReady) web.evaluateJavascript(code, null) else queue.add(code)
        }
    }

    @Suppress("DEPRECATION")
    fun startSenderForResult(sender: android.content.IntentSender, cb: (Int, Intent?) -> Unit) {
        val rc = reqSeq++
        pending[rc] = cb
        try { startIntentSenderForResult(sender, rc, null, 0, 0, 0) } catch (e: Exception) { pending.remove(rc); throw e }
    }

    @Suppress("DEPRECATION")
    fun startForResult(i: Intent, cb: (Int, Intent?) -> Unit) {
        val rc = reqSeq++
        pending[rc] = cb
        try {
            startActivityForResult(i, rc)
        } catch (e: Exception) {
            pending.remove(rc)
            throw e
        }
    }

    @Deprecated("Deprecated in Java")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        pending.remove(requestCode)?.invoke(resultCode, data)
    }

    private var pendingMic: android.webkit.PermissionRequest? = null
    @Deprecated("Deprecated in Java")
    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == 7303) {
            val r = pendingMic ?: return; pendingMic = null
            if (grantResults.firstOrNull() == android.content.pm.PackageManager.PERMISSION_GRANTED) r.grant(arrayOf(android.webkit.PermissionRequest.RESOURCE_AUDIO_CAPTURE)) else r.deny()
            return
        }
        js("window.MV&&MV.onStorageChanged&&MV.onStorageChanged()")
    }

    /** Abre el reproductor nativo; al cerrarlo devuelve posición y duración a la interfaz. */
    fun openPlayer(json: String) {
        val req = try { JSONObject(json) } catch (_: Exception) { null }
        if (req?.optBoolean("ext") == true && openExternalPlayer(req)) return
        PlayerActivity.pendingRequest = json
        startForResult(Intent(this, PlayerActivity::class.java)) { _, data ->
            val r = data?.getStringExtra("result") ?: JSONObject().put("id", "").toString()
            js("window.MV&&MV.onPlayerClosed&&MV.onPlayerClosed($r)")
        }
    }

    /**
     * Abre el video en otra app (VLC, MX Player…). Se envían título, agente y referer (MX Player los usa) y la posición
     * para continuar; al volver, MX Player y VLC devuelven dónde quedó y se guarda como "continuar viendo".
     */
    private fun openExternalPlayer(req: JSONObject): Boolean {
        val q = req.optJSONArray("queue") ?: return false
        val it = q.optJSONObject(req.optInt("index", 0)) ?: return false
        val url = it.optString("url")
        // Los canales de portal (MAC) necesitan que MiVibra pida el enlace: esos siguen en el reproductor propio
        if (url.isBlank() || it.opt("stk") is JSONObject) return false
        val headers = ArrayList<String>()
        it.optString("ua").takeIf { u -> u.isNotBlank() }?.let { u -> headers.add("User-Agent"); headers.add(u) }
        it.optString("ref").takeIf { r -> r.isNotBlank() }?.let { r -> headers.add("Referer"); headers.add(r) }
        val pos = req.optLong("startMs", 0).coerceAtLeast(0)
        val mime = if (url.contains(".m3u8", true)) "application/x-mpegURL" else if (url.contains(".mpd", true)) "application/dash+xml" else "video/*"
        val i = Intent(Intent.ACTION_VIEW).setDataAndType(Uri.parse(url), mime)
            .putExtra("title", it.optString("title"))
            .putExtra("return_result", true)
            .putExtra("secure_uri", true)
            .apply {
                if (headers.isNotEmpty()) putExtra("headers", headers.toTypedArray())
                if (pos > 0) { putExtra("position", pos.toInt()); putExtra("extra_position", pos) }
            }
        val id = it.optString("id")
        val live = req.optBoolean("live")
        return try {
            startForResult(i) { _, data ->
                // MX Player: position/duration (ms); VLC: extra_position/extra_duration (ms)
                val p = data?.getIntExtra("position", -1)?.takeIf { v -> v >= 0 }?.toLong() ?: data?.getLongExtra("extra_position", -1L) ?: -1L
                val d = data?.getIntExtra("duration", -1)?.takeIf { v -> v >= 0 }?.toLong() ?: data?.getLongExtra("extra_duration", -1L) ?: -1L
                val r = JSONObject().put("id", id).put("position", if (p > 0) p else 0L).put("duration", if (d > 0) d else 0L).put("live", live)
                js("window.MV&&MV.onPlayerClosed&&MV.onPlayerClosed($r)")
            }
            true
        } catch (_: android.content.ActivityNotFoundException) {
            js("window.MV&&MV.toast&&MV.toast('No hay un reproductor externo instalado (instala VLC o MX Player). Se abre con MiVibra TV.')")
            false
        }
    }

    private var backDown = false

    /** Botón de micrófono / búsqueda del control: dictar y buscar en MiVibra */
    fun voiceSearch() {
        val i = Intent(android.speech.RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
            .putExtra(android.speech.RecognizerIntent.EXTRA_LANGUAGE_MODEL, android.speech.RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            .putExtra(android.speech.RecognizerIntent.EXTRA_LANGUAGE, "es-CO")
            .putExtra(android.speech.RecognizerIntent.EXTRA_PROMPT, "¿Qué quieres ver o jugar?")
        try {
            startForResult(i) { code, data ->
                val t = data?.getStringArrayListExtra(android.speech.RecognizerIntent.EXTRA_RESULTS)?.firstOrNull()
                if (code == RESULT_OK && !t.isNullOrBlank()) js("window.MV&&MV.voiceSearch&&MV.voiceSearch(" + JSONObject.quote(t) + ")")
            }
        } catch (_: Exception) {
            js("window.MV&&MV.toast&&MV.toast('Este TV no tiene búsqueda por voz disponible')")
        }
    }

    override fun onSearchRequested(): Boolean { voiceSearch(); return true }

    /** Micrófono del teclado: dicta y pone el texto en la caja (el buscador busca solo) */
    fun voiceDictate(target: String) {
        val i = Intent(android.speech.RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
            .putExtra(android.speech.RecognizerIntent.EXTRA_LANGUAGE_MODEL, android.speech.RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            .putExtra(android.speech.RecognizerIntent.EXTRA_LANGUAGE, "es-CO")
            .putExtra(android.speech.RecognizerIntent.EXTRA_PROMPT, "Di lo que quieres buscar")
        try {
            startForResult(i) { code, data ->
                val t = data?.getStringArrayListExtra(android.speech.RecognizerIntent.EXTRA_RESULTS)?.firstOrNull()
                if (code == RESULT_OK && !t.isNullOrBlank()) js("window.MV&&MV.voiceText&&MV.voiceText(" + JSONObject.quote(target) + "," + JSONObject.quote(t) + ")")
            }
        } catch (_: Exception) {
            js("window.MV&&MV.toast&&MV.toast('Este equipo no tiene dictado por voz. Usa el celular como control para dictar.')")
        }
    }

    private var okLong = false
    private var introOn = false
    private var introSkipping = false
    fun introShown(on: Boolean) {
        introOn = on
        if (!on && introSkipping) {
            introSkipping = false
            web.animate().alpha(1f).setDuration(250).start()
        }
    }
    private fun skipIntroNow() {
        introOn = false; introSkipping = true
        web.animate().cancel(); web.alpha = 0f
        try { bridge.introAudio(false) } catch (_: Exception) {}
        try { web.evaluateJavascript("window.MV&&MV.introSkip&&MV.introSkip()", null) } catch (_: Exception) {}
        // Por si la página no avisa: se vuelve a mostrar igual
        web.postDelayed({ if (introSkipping) introShown(false) }, 8000)
    }
    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        // Mandos con los botones al estilo Nintendo (A a la derecha, B abajo): opción para intercambiar A y B en los menús
        if ((event.keyCode == KeyEvent.KEYCODE_BUTTON_A || event.keyCode == KeyEvent.KEYCODE_BUTTON_B) &&
            getSharedPreferences("pad", MODE_PRIVATE).getBoolean("swapAB", false)) {
            val to = if (event.keyCode == KeyEvent.KEYCODE_BUTTON_A) KeyEvent.KEYCODE_BUTTON_B else KeyEvent.KEYCODE_BUTTON_A
            return realKey(KeyEvent(event.downTime, event.eventTime, event.action, to, event.repeatCount, event.metaState, event.deviceId, event.scanCode, event.flags, event.source))
        }
        return realKey(event)
    }
    private fun realKey(event: KeyEvent): Boolean {
        // Intro: cualquier botón (menos volumen) la quita al instante. Mientras la página termina de cargar, el JavaScript
        // puede ir atrasado, así que Android tapa la página, apaga la música y la vuelve a mostrar cuando la intro ya se quitó
        if (introOn && event.action == KeyEvent.ACTION_DOWN && event.keyCode != KeyEvent.KEYCODE_VOLUME_UP &&
            event.keyCode != KeyEvent.KEYCODE_VOLUME_DOWN && event.keyCode != KeyEvent.KEYCODE_VOLUME_MUTE) {
            skipIntroNow()
            return true
        }
        if (introSkipping) return true
        if (event.keyCode == KeyEvent.KEYCODE_SEARCH || event.keyCode == KeyEvent.KEYCODE_VOICE_ASSIST) {
            if (event.action == KeyEvent.ACTION_UP) voiceSearch()
            return true
        }
        when (event.keyCode) {
            KeyEvent.KEYCODE_BACK, KeyEvent.KEYCODE_BUTTON_B, KeyEvent.KEYCODE_ESCAPE -> {
                // Solo cuenta un Atrás completo (bajar y soltar aquí): al cerrarse el teclado de la TV llega un "soltar" suelto
                if (event.action == KeyEvent.ACTION_DOWN) { if (event.repeatCount == 0) backDown = true; return true }
                if (event.action == KeyEvent.ACTION_UP) {
                    if (!backDown) return true
                    backDown = false
                    web.evaluateJavascript("(window.MV&&MV.onBack&&MV.onBack())?'1':'0'") { r ->
                        if (r == null || !r.contains("1")) finish()
                    }
                }
                return true
            }
            KeyEvent.KEYCODE_BUTTON_A, KeyEvent.KEYCODE_BUTTON_START, KeyEvent.KEYCODE_DPAD_CENTER, KeyEvent.KEYCODE_NUMPAD_ENTER -> {
                // Mantener OK: al medio segundo se avisa a la app (opciones del juego) y las repeticiones no pasan al navegador
                if (event.action == KeyEvent.ACTION_DOWN && event.repeatCount > 0) {
                    if (!okLong && event.eventTime - event.downTime >= 480) { okLong = true; js("window.MV&&MV.okLong&&MV.okLong()") }
                    return true
                }
                if (event.action == KeyEvent.ACTION_DOWN) okLong = false
                return web.dispatchKeyEvent(KeyEvent(event.downTime, event.eventTime, event.action, KeyEvent.KEYCODE_ENTER, 0))
            }
            KeyEvent.KEYCODE_MENU, KeyEvent.KEYCODE_BUTTON_Y, KeyEvent.KEYCODE_BUTTON_X -> {
                if (event.action == KeyEvent.ACTION_UP) js("window.MV&&MV.onKey&&MV.onKey('menu')")
                return true
            }
            KeyEvent.KEYCODE_BUTTON_L1, KeyEvent.KEYCODE_PAGE_UP, KeyEvent.KEYCODE_CHANNEL_UP -> {
                if (event.action == KeyEvent.ACTION_UP) js("window.MV&&MV.onKey&&MV.onKey('prevTab')")
                return true
            }
            KeyEvent.KEYCODE_BUTTON_R1, KeyEvent.KEYCODE_PAGE_DOWN, KeyEvent.KEYCODE_CHANNEL_DOWN -> {
                if (event.action == KeyEvent.ACTION_UP) js("window.MV&&MV.onKey&&MV.onKey('nextTab')")
                return true
            }
        }
        return super.dispatchKeyEvent(event)
    }

    private var lastHat = 0

    /** La palanca izquierda de un mando también mueve el foco en los menús. */
    override fun dispatchGenericMotionEvent(ev: MotionEvent): Boolean {
        if ((ev.source and InputDevice.SOURCE_JOYSTICK) == InputDevice.SOURCE_JOYSTICK && ev.action == MotionEvent.ACTION_MOVE) {
            // La cruceta de muchos mandos llega como "HAT" (no como teclas): también mueve el foco
            val hx = ev.getAxisValue(MotionEvent.AXIS_HAT_X)
            val hy = ev.getAxisValue(MotionEvent.AXIS_HAT_Y)
            val hat = when {
                hy < -0.5f -> KeyEvent.KEYCODE_DPAD_UP
                hy > 0.5f -> KeyEvent.KEYCODE_DPAD_DOWN
                hx < -0.5f -> KeyEvent.KEYCODE_DPAD_LEFT
                hx > 0.5f -> KeyEvent.KEYCODE_DPAD_RIGHT
                else -> 0
            }
            if (hat != lastHat) {
                lastHat = hat
                if (hat != 0) {
                    val t = SystemClock.uptimeMillis()
                    web.dispatchKeyEvent(KeyEvent(t, t, KeyEvent.ACTION_DOWN, hat, 0))
                    web.dispatchKeyEvent(KeyEvent(t, t, KeyEvent.ACTION_UP, hat, 0))
                    lastAxisNav = t
                }
                return true
            }
            val x = ev.getAxisValue(MotionEvent.AXIS_X)
            val y = ev.getAxisValue(MotionEvent.AXIS_Y)
            val now = SystemClock.uptimeMillis()
            if (now - lastAxisNav > 220) {
                val code = when {
                    y < -0.6f -> KeyEvent.KEYCODE_DPAD_UP
                    y > 0.6f -> KeyEvent.KEYCODE_DPAD_DOWN
                    x < -0.6f -> KeyEvent.KEYCODE_DPAD_LEFT
                    x > 0.6f -> KeyEvent.KEYCODE_DPAD_RIGHT
                    else -> 0
                }
                if (code != 0) {
                    lastAxisNav = now
                    web.dispatchKeyEvent(KeyEvent(now, now, KeyEvent.ACTION_DOWN, code, 0))
                    web.dispatchKeyEvent(KeyEvent(now, now, KeyEvent.ACTION_UP, code, 0))
                    return true
                }
            }
        }
        return super.dispatchGenericMotionEvent(ev)
    }
}
