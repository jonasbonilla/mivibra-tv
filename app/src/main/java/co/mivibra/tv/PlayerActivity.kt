package co.mivibra.tv

import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.util.TypedValue
import android.view.Gravity
import android.view.KeyEvent
import android.view.GestureDetector
import android.view.MotionEvent
import android.view.View
import android.view.WindowManager
import android.widget.FrameLayout
import android.widget.TextView
import androidx.activity.ComponentActivity
import androidx.annotation.OptIn
import androidx.activity.OnBackPressedCallback
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.DefaultHttpDataSource
import androidx.media3.exoplayer.DefaultRenderersFactory
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.ui.AspectRatioFrameLayout
import androidx.media3.ui.PlayerView
import androidx.media3.ui.SubtitleView
import androidx.media3.ui.CaptionStyleCompat
import androidx.media3.common.TrackSelectionOverride
import android.app.AlertDialog
import java.util.Locale
import org.json.JSONArray
import org.json.JSONObject

/**
 * Reproductor nativo a pantalla completa (ExoPlayer): HLS, DASH, MPEG-TS, MP4,
 * pistas de audio, subtítulos, cambio de canal con arriba/abajo y retomar donde ibas.
 */
@OptIn(UnstableApi::class)
class PlayerActivity : ComponentActivity() {

    companion object {
        /** El pedido llega por aquí para no pasar listas enormes por el Intent. */
        @Volatile var pendingRequest: String? = null
        /** Solo un reproductor a la vez: si hay uno en la ventana flotante, se cierra al abrir otro. */
        private var active: java.lang.ref.WeakReference<PlayerActivity>? = null
        /** Para la app: en qué capítulo va y cuáles todavía no tienen enlace (capítulos de addons). */
        fun queueInfo(): String {
            val a = active?.get() ?: return "{\"open\":false}"
            val empty = org.json.JSONArray()
            for (i in 0 until a.queue.length()) if (a.queue.optJSONObject(i)?.optString("url").isNullOrBlank()) empty.put(i)
            return JSONObject().put("open", !a.isFinishing).put("index", a.index).put("len", a.queue.length()).put("empty", empty).toString()
        }
        /** La app consiguió el enlace de un capítulo (del mismo addon): se guarda en la cola. */
        fun setQueueUrl(i: Int, json: String) {
            val a = active?.get() ?: return
            a.runOnUiThread {
                val o = a.queue.optJSONObject(i) ?: return@runOnUiThread
                val n = try { JSONObject(json) } catch (_: Exception) { return@runOnUiThread }
                for (k in listOf("url", "ua", "ref", "alts")) if (n.has(k)) o.put(k, n.get(k))
            }
        }
    }
    private var replacedBy = false
    private var session: androidx.media3.session.MediaSession? = null
    private var panel: ChannelPanel? = null
    private val favToggles = linkedSetOf<String>()   // ids cuyo favorito cambió aquí (la app lo guarda al cerrar)
    private var panelOpen = false
    private lateinit var root: FrameLayout
    private val hidePanel = Runnable { closePanel() }

    private lateinit var view: PlayerView
    private lateinit var tracksBtn: TextView
    private lateinit var info: TextView
    private lateinit var errorView: TextView
    private var player: ExoPlayer? = null
    private val ui = Handler(Looper.getMainLooper())

    private var queue = JSONArray()
    private var index = 0
    private var live = false
    private var resizeMode = AspectRatioFrameLayout.RESIZE_MODE_FIT
    private var audioLang = "es"
    private var subLang = ""
    private var retries = 0

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        hideSystemBars()

        active?.get()?.let { old -> if (old !== this && !old.isFinishing) { old.replacedBy = true; old.player?.pause(); old.finishWithResult() } }
        active = java.lang.ref.WeakReference(this)

        val req = try { JSONObject(pendingRequest ?: "{}") } catch (_: Exception) { JSONObject() }
        pendingRequest = null
        queue = req.optJSONArray("queue") ?: JSONArray().put(req)
        index = req.optInt("index", 0).coerceIn(0, maxOf(0, queue.length() - 1))
        live = req.optBoolean("live", false)
        audioLang = req.optString("audioLang", "es")
        subLang = req.optString("subLang", "")
        subKey = req.optString("subKey", "")
        subAddons = req.optJSONArray("subAddons") ?: JSONArray()

        root = FrameLayout(this)
        root.setBackgroundColor(Color.BLACK)
        view = PlayerView(this)
        view.setShowSubtitleButton(true)
        view.setShowNextButton(queue.length() > 1)
        view.setShowPreviousButton(queue.length() > 1)
        view.controllerAutoShow = true
        view.setKeepContentOnPlayerReset(true)
        root.addView(view, FrameLayout.LayoutParams(-1, -1))
        setupTouch()

        info = TextView(this).apply {
            setTextColor(Color.WHITE)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 20f)
            typeface = Typeface.DEFAULT_BOLD
            setPadding(36, 22, 36, 22)
            background = android.graphics.drawable.GradientDrawable().apply {
                cornerRadius = 40f
                setColor(0xB30D0C0B.toInt())
                setStroke(2, 0x55FF6900)
            }
            visibility = View.GONE
        }
        root.addView(info, FrameLayout.LayoutParams(-2, -2, Gravity.TOP or Gravity.START).apply { setMargins(48, 40, 48, 0) })

        errorView = TextView(this).apply {
            setTextColor(Color.WHITE)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 18f)
            gravity = Gravity.CENTER
            setPadding(60, 40, 60, 40)
            visibility = View.GONE
        }
        root.addView(errorView, FrameLayout.LayoutParams(-1, -2, Gravity.CENTER))

        // Botón "Audio y subtítulos": aparece con los controles; en el control remoto también con MENÚ
        tracksBtn = TextView(this).apply {
            text = "Audio y subtítulos"
            setTextColor(Color.WHITE)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 16f)
            typeface = Typeface.DEFAULT_BOLD
            setPadding(34, 20, 34, 20)
            isFocusable = true
            isClickable = true
            background = android.graphics.drawable.StateListDrawable().apply {
                addState(intArrayOf(android.R.attr.state_focused), android.graphics.drawable.GradientDrawable().apply { cornerRadius = 50f; setColor(0xFFFF6900.toInt()) })
                addState(intArrayOf(), android.graphics.drawable.GradientDrawable().apply { cornerRadius = 50f; setColor(0xB30D0C0B.toInt()); setStroke(2, 0x55FFFFFF) })
            }
            setOnClickListener { showTracks() }
            visibility = View.GONE
        }

        // Los botones ⚙ y CC de la barra de controles abren el mismo menú de audio y subtítulos
        listOf(androidx.media3.ui.R.id.exo_settings, androidx.media3.ui.R.id.exo_subtitle).forEach { id ->
            view.findViewById<View>(id)?.setOnClickListener { showTracks() }
        }
        view.setShowSubtitleButton(true)
        arrangeControls()
        setupPanel(req)
        if (panel == null) compactControls()
        if (!live && queue.length() > 1) ui.postDelayed(nextTick, 1000)
        if (!live) ui.postDelayed(skipTick, 1000)
        applySubtitleStyle()
        setContentView(root)

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            // Atrás: primero esconde los controles; con los controles ocultos, sale del reproductor
            override fun handleOnBackPressed() {
                if (panelOpen && !portraitPanel()) closePanel()
                else if (view.isControllerFullyVisible) view.hideController() else finishWithResult()
            }
        })

        createPlayer()
        playIndex(index, req.optLong("startMs", 0))
    }

    // ---------- Controles táctiles (celular y tablet) ----------
    // Un toque: pausa o reproduce. Doble toque a la derecha: +30 s; a la izquierda: -30 s.
    // Deslizar arriba/abajo en la mitad izquierda: brillo; en la mitad derecha: volumen.
    private lateinit var hud: TextView
    private var hudHide: Runnable? = null
    /** Aviso del centro con ícono blanco (los mismos de la barra de control, sin emojis de colores). */
    private fun showHud(text: String, icon: Int = 0) {
        hud.text = text; hud.visibility = View.VISIBLE
        val d = if (icon != 0) androidx.core.content.ContextCompat.getDrawable(this, icon)?.mutate() else null
        d?.let { it.setTint(Color.WHITE); it.setBounds(0, 0, dp(30), dp(30)) }
        hud.setCompoundDrawables(d, null, null, null); hud.compoundDrawablePadding = dp(10)
        hudHide?.let { ui.removeCallbacks(it) }
        hudHide = Runnable { hud.visibility = View.GONE }.also { ui.postDelayed(it, 900) }
    }
    /** En vivo de verdad: el reproductor lo marca así, o viene de TV en vivo y no tiene duración. */
    private fun liveNow(p: ExoPlayer): Boolean = p.isCurrentMediaItemLive || (live && (p.duration <= 0 || p.duration == C.TIME_UNSET))
    private fun setupTouch() {
        hud = TextView(this).apply {
            setTextColor(Color.WHITE); setTextSize(TypedValue.COMPLEX_UNIT_SP, 22f); typeface = Typeface.DEFAULT_BOLD
            gravity = Gravity.CENTER; setPadding(dp(22), dp(12), dp(22), dp(12)); visibility = View.GONE
            background = android.graphics.drawable.GradientDrawable().apply { cornerRadius = dp(18).toFloat(); setColor(0xB30D0C0B.toInt()) }
        }
        root.addView(hud, FrameLayout.LayoutParams(-2, -2, Gravity.CENTER))
        if (!packageManager.hasSystemFeature(android.content.pm.PackageManager.FEATURE_TOUCHSCREEN)) return
        val audio = getSystemService(AUDIO_SERVICE) as android.media.AudioManager
        val maxVol = audio.getStreamMaxVolume(android.media.AudioManager.STREAM_MUSIC).coerceAtLeast(1)
        var mode = 0            // 0 = nada, 1 = brillo, 2 = volumen, 3 = adelantar/atrasar
        var startVal = 0f
        var startY = 0f
        var seekFrom = 0L; var seekTo = -1L
        fun fmt(ms: Long): String { val t = ms / 1000; val h = t / 3600; val m = (t % 3600) / 60; val sec = t % 60; return if (h > 0) String.format(Locale.US, "%d:%02d:%02d", h, m, sec) else String.format(Locale.US, "%d:%02d", m, sec) }
        val gd = GestureDetector(this, object : GestureDetector.SimpleOnGestureListener() {
            override fun onDown(e: MotionEvent): Boolean { mode = 0; seekTo = -1; startY = e.y; return true }
            // Un toque: solo muestra u oculta los controles (antes pausaba y se pausaba sin querer)
            override fun onSingleTapConfirmed(e: MotionEvent): Boolean {
                if (view.isControllerFullyVisible) view.hideController() else view.showController()
                return true
            }
            // Doble toque: en el centro pausa o sigue; a los lados atrasa o adelanta 30 s
            override fun onDoubleTap(e: MotionEvent): Boolean {
                val p = player ?: return true
                if (e.x > view.width * 0.3f && e.x < view.width * 0.7f) {
                    if (p.isPlaying) { p.pause(); showHud("Pausa", androidx.media3.ui.R.drawable.exo_styled_controls_pause) } else { p.play(); showHud("Reproducir", androidx.media3.ui.R.drawable.exo_styled_controls_play) }
                    return true
                }
                // Solo lo que de verdad es en vivo no se adelanta (una película dentro de una lista de canales sí)
                if (liveNow(p)) { showHud("En vivo: no se puede adelantar"); return true }
                if (!p.isCurrentMediaItemSeekable) { showHud("Este video no deja adelantar\n(el servidor no lo permite)"); return true }
                val right = e.x > view.width / 2f
                val d = p.duration
                var to = p.currentPosition + if (right) 30_000 else -30_000
                if (to < 0) to = 0
                if (d > 0 && d != C.TIME_UNSET && to > d - 1000) to = d - 1000
                p.seekTo(to)
                if (right) showHud("+30 s", androidx.media3.ui.R.drawable.exo_styled_controls_fastforward) else showHud("-30 s", androidx.media3.ui.R.drawable.exo_styled_controls_rewind)
                return true
            }
            override fun onScroll(e1: MotionEvent?, e2: MotionEvent, dx: Float, dy: Float): Boolean {
                val s = e1 ?: return false
                val totalY = s.y - e2.y
                val totalX = e2.x - s.x
                // Deslizar a los lados: adelanta o atrasa según cuánto se mueve el dedo (todo el ancho = una cuarta parte del video, entre 1 y 10 min)
                if (mode == 3 || (mode == 0 && kotlin.math.abs(totalX) > dp(24) && kotlin.math.abs(totalX) > kotlin.math.abs(totalY) * 1.5)) {
                    val p = player ?: return false
                    if (liveNow(p)) { if (mode == 0) { mode = 3; seekTo = -1; showHud("En vivo: no se puede adelantar") }; return true }
                    if (!p.isCurrentMediaItemSeekable) { if (mode == 0) { mode = 3; seekTo = -1; showHud("Este video no deja adelantar\n(el servidor no lo permite)") }; return true }
                    if (mode == 0) { mode = 3; seekFrom = p.currentPosition }
                    val dur = if (p.duration > 0 && p.duration != C.TIME_UNSET) p.duration else 0L
                    val span = if (dur > 0) (dur / 4).coerceIn(60_000L, 600_000L) else 120_000L
                    val delta = (totalX / view.width * span).toLong()
                    seekTo = (seekFrom + delta).coerceAtLeast(0L).let { if (dur > 0) it.coerceAtMost(dur - 1000) else it }
                    val d = seekTo - seekFrom
                    showHud((if (d >= 0) "+" else "-") + fmt(kotlin.math.abs(d)) + "\n" + fmt(seekTo) + (if (dur > 0) " / " + fmt(dur) else ""), if (d >= 0) androidx.media3.ui.R.drawable.exo_styled_controls_fastforward else androidx.media3.ui.R.drawable.exo_styled_controls_rewind)
                    return true
                }
                if (mode == 0) {
                    // Solo gestos verticales y lejos de los bordes de arriba y abajo (ahí están las barras del sistema)
                    if (kotlin.math.abs(totalY) < dp(18) || kotlin.math.abs(e2.x - s.x) > kotlin.math.abs(totalY)) return false
                    if (s.y < dp(40) || s.y > view.height - dp(40)) return false
                    mode = if (s.x < view.width / 2f) 1 else 2
                    startY = e2.y
                    startVal = if (mode == 1) {
                        val b = window.attributes.screenBrightness
                        if (b >= 0) b else try { android.provider.Settings.System.getInt(contentResolver, android.provider.Settings.System.SCREEN_BRIGHTNESS) / 255f } catch (_: Exception) { 0.5f }
                    } else audio.getStreamVolume(android.media.AudioManager.STREAM_MUSIC).toFloat() / maxVol
                }
                val frac = (startY - e2.y) / (view.height * 0.7f)
                val v = (startVal + frac).coerceIn(0f, 1f)
                if (mode == 1) {
                    val lp = window.attributes; lp.screenBrightness = v.coerceAtLeast(0.01f); window.attributes = lp
                    showHud("Brillo " + (v * 100).toInt() + " %", R.drawable.mv_ic_brightness)
                } else if (mode == 2) {
                    val vol = Math.round(v * maxVol)
                    audio.setStreamVolume(android.media.AudioManager.STREAM_MUSIC, vol, 0)
                    showHud("Volumen " + (vol * 100 / maxVol) + " %", if (vol == 0) R.drawable.mv_vol_off else R.drawable.mv_vol_on)
                }
                return true
            }
        })
        // Los botones de la barra de control siguen funcionando: este manejador solo recibe los toques que no son de un botón
        view.setOnTouchListener { _, ev ->
            gd.onTouchEvent(ev)
            // Al soltar el dedo se salta al punto elegido deslizando
            if ((ev.actionMasked == MotionEvent.ACTION_UP || ev.actionMasked == MotionEvent.ACTION_CANCEL) && mode == 3) {
                if (seekTo >= 0) { player?.seekTo(seekTo); view.showController() }
                mode = 0; seekTo = -1
            }
            true
        }
    }

    private fun dp(v: Int) = (v * resources.displayMetrics.density).toInt()

    /**
     * Controles estilo YouTube (diseño en res/layout/exo_player_control_view.xml): barra de progreso naranja,
     * botones abajo, botón grande al centro en pausa, se ocultan rápido y botón +1:30 para saltar openings.
     */
    @OptIn(UnstableApi::class)
    private fun arrangeControls() {
        view.controllerShowTimeoutMs = 2500
        // TV: margen de seguridad (muchos televisores recortan los bordes de la imagen)
        if (packageManager.hasSystemFeature("android.software.leanback")) {
            view.findViewById<View>(androidx.media3.ui.R.id.exo_controller)?.setPadding(dp(40), dp(18), dp(40), dp(22))
        }
        (view.findViewById<View>(androidx.media3.ui.R.id.exo_progress) as? androidx.media3.ui.DefaultTimeBar)?.apply {
            setScrubberColor(0xFFFF6900.toInt())
            if (this is MvTimeBar) setColors(0xFFFF6900.toInt(), 0x40FFFFFF, 0x66FFFFFF)
            else { setPlayedColor(0xFFFF6900.toInt()); setBufferedColor(0x66FFFFFF); setUnplayedColor(0x33FFFFFF) }
            // Con el control: 1 segundo por cada toque (si se mantiene, acelera) y se muestra a qué minuto va
            setKeyTimeIncrement(1000)
            timeBar = this
            addListener(object : androidx.media3.ui.TimeBar.OnScrubListener {
                override fun onScrubStart(timeBar: androidx.media3.ui.TimeBar, position: Long) = showSeek(position)
                override fun onScrubMove(timeBar: androidx.media3.ui.TimeBar, position: Long) = showSeek(position)
                override fun onScrubStop(timeBar: androidx.media3.ui.TimeBar, position: Long, canceled: Boolean) { showSeek(position); ui.removeCallbacks(hideSeekRun); ui.postDelayed(hideSeekRun, 1200) }
            })
        }
        view.findViewById<View>(R.id.mv_center_play)?.setOnClickListener { player?.play() }
        // Arriba: atrás y candado (el candado no hace falta en TV)
        view.findViewById<View>(R.id.mv_back)?.setOnClickListener { finishWithResult() }
        val isTv = packageManager.hasSystemFeature("android.software.leanback")
        view.findViewById<View>(R.id.mv_lock)?.apply { if (isTv) visibility = View.GONE else setOnClickListener { setLocked(true) } }
        view.findViewById<View>(R.id.mv_rotate)?.apply {
            if (isTv) visibility = View.GONE
            else setOnClickListener {
                requestedOrientation = if (portrait()) android.content.pm.ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE else android.content.pm.ActivityInfo.SCREEN_ORIENTATION_SENSOR_PORTRAIT
                view.showController()
            }
        }
        view.findViewById<View>(R.id.mv_audio)?.setOnClickListener { showTracks() }
        view.findViewById<View>(R.id.mv_aspect)?.setOnClickListener { cycleResize(); view.showController() }
        ui.removeCallbacks(infoTick); ui.post(infoTick)
        // Favorito del canal o video actual
        view.findViewById<android.widget.ImageButton>(R.id.mv_fav)?.setOnClickListener { toggleFav() }
        // Silenciar / quitar silencio
        view.findViewById<android.widget.ImageButton>(R.id.mv_mute)?.let { b ->
            b.setOnClickListener {
                val p = player ?: return@setOnClickListener
                val muted = p.volume > 0f
                p.volume = if (muted) 0f else 1f
                b.setImageResource(if (muted) R.drawable.mv_vol_off else R.drawable.mv_vol_on)
                b.contentDescription = if (muted) "Quitar silencio" else "Silenciar"
                view.showController()
            }
        }

        val left = view.findViewById<android.widget.LinearLayout>(R.id.mv_left) ?: return
        if (live) return
        val skip = TextView(this).apply {
            text = "+1:30"
            setTextColor(Color.WHITE)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f)
            typeface = Typeface.DEFAULT_BOLD
            gravity = Gravity.CENTER
            setPadding(dp(14), dp(6), dp(14), dp(6))
            isFocusable = true
            isClickable = true
            contentDescription = "Adelantar 1 minuto 30 segundos"
            background = android.graphics.drawable.StateListDrawable().apply {
                addState(intArrayOf(android.R.attr.state_focused), android.graphics.drawable.GradientDrawable().apply { cornerRadius = dp(20).toFloat(); setColor(0xFFFF6900.toInt()) })
                addState(intArrayOf(), android.graphics.drawable.GradientDrawable().apply { cornerRadius = dp(20).toFloat(); setColor(0x33FFFFFF); setStroke(dp(1), 0x88FFFFFF.toInt()) })
            }
            setOnClickListener {
                player?.let { p ->
                    val d = p.duration
                    val to = p.currentPosition + 90_000
                    p.seekTo(if (d > 0) minOf(to, d - 1000) else to)
                }
                view.showController()
            }
        }
        val next = left.findViewById<View>(androidx.media3.ui.R.id.exo_next)
        val at = if (next != null) left.indexOfChild(next) else left.childCount
        left.addView(skip, at, android.widget.LinearLayout.LayoutParams(-2, -2).apply {
            gravity = Gravity.CENTER_VERTICAL
            leftMargin = dp(6); rightMargin = dp(6)
        })
    }

    // ---------- Título, capítulo, calidad y a qué hora termina (abajo a la izquierda / derecha) ----------
    private val infoTick = object : Runnable {
        override fun run() {
            if (isFinishing) return
            try { updateInfo() } catch (_: Throwable) {}
            ui.postDelayed(this, 1000)
        }
    }
    private fun updateInfo() {
        val o = current()
        val title = view.findViewById<TextView>(R.id.mv_title) ?: return
        val t = o.optString("title"); if (title.text.toString() != t) title.text = t
        view.findViewById<TextView>(R.id.mv_sub)?.let { v ->
            val st = o.optString("subtitle").takeIf { it.isNotBlank() && it != t } ?: ""
            if (v.text.toString() != st) v.text = st
            v.visibility = if (st.isBlank()) View.GONE else View.VISIBLE
        }
        val p = player ?: return
        view.findViewById<TextView>(R.id.mv_meta)?.let { v ->
            val h = p.videoFormat?.height ?: 0
            val q = when { h >= 2000 -> "4K"; h >= 1000 -> "1080p"; h >= 700 -> "720p"; h >= 460 -> "480p"; h > 0 -> h.toString() + "p"; else -> "" }
            val m = listOf(q, if (live) "En vivo" else "").filter { it.isNotBlank() }.joinToString(" · ")
            if (v.text.toString() != m) v.text = m
            v.visibility = if (m.isBlank()) View.GONE else View.VISIBLE
        }
        view.findViewById<TextView>(R.id.mv_ends)?.let { v ->
            val d = p.duration
            val txt = if (!live && d > 0 && d != androidx.media3.common.C.TIME_UNSET) {
                val end = System.currentTimeMillis() + ((d - p.currentPosition) / p.playbackParameters.speed).toLong()
                "  ·  termina " + java.text.SimpleDateFormat("h:mm a", java.util.Locale("es", "CO")).format(java.util.Date(end))
            } else ""
            if (v.text.toString() != txt) v.text = txt
        }
    }

    // ---------- Candado: bloquea los toques (para que no se pause o adelante sin querer) ----------
    private var locked = false
    private var lockBtn: android.widget.ImageButton? = null
    private fun setLocked(on: Boolean) {
        locked = on
        if (on) {
            view.hideController(); view.useController = false
            val b = lockBtn ?: android.widget.ImageButton(this).apply {
                setImageResource(R.drawable.mv_ic_locked)
                background = android.graphics.drawable.GradientDrawable().apply { shape = android.graphics.drawable.GradientDrawable.OVAL; setColor(0x99000000.toInt()) }
                setPadding(dp(12), dp(12), dp(12), dp(12)); scaleType = android.widget.ImageView.ScaleType.FIT_CENTER
                contentDescription = "Desbloquear"
                setOnClickListener { setLocked(false) }
                root.addView(this, FrameLayout.LayoutParams(dp(48), dp(48), Gravity.TOP or Gravity.END).apply { topMargin = dp(16); rightMargin = dp(16) })
            }.also { lockBtn = it }
            b.visibility = View.VISIBLE; b.alpha = 1f
            ui.removeCallbacks(lockFade); ui.postDelayed(lockFade, 2500)
            android.widget.Toast.makeText(this, "Pantalla bloqueada: toca el candado para desbloquear", android.widget.Toast.LENGTH_SHORT).show()
        } else {
            lockBtn?.visibility = View.GONE
            view.useController = true; view.showController()
        }
    }
    private val lockFade = Runnable { lockBtn?.animate()?.alpha(0.25f)?.setDuration(400)?.start() }

    /** Botón grande al centro solo en pausa (como YouTube). */
    private fun updateCenterPlay() {
        val c = view.findViewById<View>(R.id.mv_center_play) ?: return
        val p = player
        c.visibility = View.GONE; if (p == null) return
    }

    // ---------- Siguiente episodio automático ----------
    private var nextCard: TextView? = null
    private var endWait = -1
    private var wantNext = false
    private fun hasNext() = !live && index < queue.length() - 1
    private fun nextReady() = hasNext() && !queue.optJSONObject(index + 1)?.optString("url").isNullOrBlank()
    private fun nextName(): String { val n = queue.optJSONObject(index + 1); return n?.optString("subtitle")?.ifBlank { null } ?: n?.optString("title") ?: "" }
    private fun goNext() {
        ui.removeCallbacks(endTick); endWait = -1
        nextCard?.visibility = View.GONE
        if (!hasNext()) return
        if (!nextReady()) { onEnded(); return }
        playIndex(index + 1, 0); panel?.setCurrent(index)
    }
    /** Al terminar: 3 s y pasa solo al siguiente. Si su enlace aún se está buscando (addons), espera hasta 25 s. */
    private fun onEnded() {
        if (!hasNext()) { finishWithResult(); return }
        if (current().optBoolean("skip") && nextReady()) { goNext(); return }   // música: sin la espera de 3 s entre canciones
        val card = nextCard ?: makeNextCard().also { nextCard = it }
        card.visibility = View.VISIBLE; card.requestFocus()
        endWait = if (nextReady()) 3 else 25
        ui.removeCallbacks(endTick); ui.post(endTick)
    }
    private val endTick = object : Runnable {
        override fun run() {
            val card = nextCard ?: return
            if (endWait < 0) return
            if (nextReady()) {
                if (endWait > 3) endWait = 3
                if (endWait <= 0) { endWait = -1; card.visibility = View.GONE; playIndex(index + 1, 0); panel?.setCurrent(index); return }
                card.text = "▶  Siguiente: " + nextName() + "  ·  en " + endWait + " s"
            } else {
                if (endWait <= 0) { endWait = -1; wantNext = true; finishWithResult(); return }
                card.text = "Buscando el enlace del siguiente capítulo…"
            }
            endWait--
            ui.postDelayed(this, 1000)
        }
    }
    /** En los últimos 30 s aparece el botón "Siguiente episodio" (OK para pasar ya). */
    private val nextTick = object : Runnable {
        override fun run() {
            val p = player
            if (p != null && hasNext() && p.duration > 0 && endWait < 0) {
                val left = (p.duration - p.currentPosition) / 1000
                val card = nextCard ?: makeNextCard().also { nextCard = it }
                if (left in 0..30) {
                    card.text = if (nextReady()) "Siguiente episodio  ›   " + nextName() else "Buscando el siguiente capítulo…"
                    if (card.visibility != View.VISIBLE) { card.visibility = View.VISIBLE; card.requestFocus() }
                } else card.visibility = View.GONE
            }
            ui.postDelayed(this, 1000)
        }
    }
    private fun makeNextCard(): TextView {
        val t = TextView(this).apply {
            setTextColor(android.content.res.ColorStateList(arrayOf(intArrayOf(android.R.attr.state_focused), intArrayOf()), intArrayOf(0xFF2A2C2E.toInt(), Color.WHITE)))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 16f)
            typeface = Typeface.DEFAULT_BOLD
            setPadding(dp(22), dp(14), dp(22), dp(14))
            isFocusable = true; isClickable = true
            background = android.graphics.drawable.StateListDrawable().apply {
                addState(intArrayOf(android.R.attr.state_focused), android.graphics.drawable.GradientDrawable().apply { cornerRadius = dp(26).toFloat(); setColor(0xFFF4F5F6.toInt()) })
                addState(intArrayOf(), android.graphics.drawable.GradientDrawable().apply { cornerRadius = dp(26).toFloat(); setColor(0xE62A2C2E.toInt()); setStroke(dp(2), 0x66FFFFFF) })
            }
            visibility = View.GONE
            setOnClickListener { goNext() }
        }
        root.addView(t, FrameLayout.LayoutParams(-2, -2, Gravity.BOTTOM or Gravity.END).apply { setMargins(0, 0, dp(28), dp(96)) })
        return t
    }

    // ---------- Saltar intro / resumen / créditos (segmentos de Jellyfin) ----------
    private var skipCard: TextView? = null
    private var skipSeg: JSONObject? = null
    private val skipTick = object : Runnable {
        override fun run() {
            val p = player
            val segs = current().optJSONArray("skips")
            var hit: JSONObject? = null
            if (p != null && segs != null && nextCard?.visibility != View.VISIBLE) {
                val t = p.currentPosition / 1000.0
                for (i in 0 until segs.length()) {
                    val g = segs.optJSONObject(i) ?: continue
                    if (t >= g.optDouble("s", 0.0) && t < g.optDouble("e", 0.0) - 1) { hit = g; break }
                }
            }
            if (hit !== skipSeg) {
                skipSeg = hit
                val card = skipCard ?: makeNextCard().also { c -> c.setOnClickListener { doSkip() }; skipCard = c }
                if (hit != null) {
                    card.text = "⏭  " + when (hit.optString("t")) { "recap" -> "Saltar resumen"; "outro" -> "Saltar créditos"; "preview" -> "Saltar avance"; "commercial" -> "Saltar anuncio"; else -> "Saltar intro" }
                    card.visibility = View.VISIBLE
                    if (!view.isControllerFullyVisible && !panelShowing()) card.requestFocus()
                } else card.visibility = View.GONE
            }
            ui.postDelayed(this, 500)
        }
    }
    private fun doSkip() {
        val g = skipSeg ?: return
        val p = player ?: return
        skipSeg = null; skipCard?.visibility = View.GONE
        val end = (g.optDouble("e", 0.0) * 1000).toLong()
        if (g.optString("t") == "outro" && hasNext() && (p.duration <= 0 || end >= p.duration - 5000)) { goNext(); return }
        p.seekTo(if (p.duration > 0) minOf(end, p.duration - 500) else end)
    }

    private fun isFav(o: JSONObject) = o.optBoolean("fav")
    private fun toggleFav() {
        val o = current()
        val id = o.optString("id"); if (id.isBlank()) return
        val on = !isFav(o)
        o.put("fav", on)
        if (!favToggles.remove(id)) favToggles.add(id)
        saveFavPending(this, id, on, o)
        updateFavBtn()
        panel?.setCurrent(index)
        android.widget.Toast.makeText(this, if (on) "Agregado a favoritos" else "Quitado de favoritos", android.widget.Toast.LENGTH_SHORT).show()
        view.showController()
    }
    private fun updateFavBtn() {
        val b = view.findViewById<android.widget.ImageButton>(R.id.mv_fav) ?: return
        val on = isFav(current())
        b.setImageResource(if (on) R.drawable.mv_ic_star_on else R.drawable.mv_ic_star)
        b.contentDescription = if (on) "Quitar de favoritos" else "Agregar a favoritos"
    }

    // ---------- Lista de canales (TV en vivo) ----------
    private fun portrait() = resources.configuration.orientation == android.content.res.Configuration.ORIENTATION_PORTRAIT
    private fun portraitPanel() = portrait() && panel != null
    private fun panelShowing() = panel != null && (panelOpen || portrait())

    private fun setupPanel(req: JSONObject) {
        if (!live || queue.length() < 2) return
        val recent = mutableListOf<String>()
        req.optJSONArray("recent")?.let { r -> for (i in 0 until r.length()) recent.add(r.optString(i)) }
        val touch = packageManager.hasSystemFeature("android.hardware.touchscreen") && !packageManager.hasSystemFeature("android.software.leanback")
        val p = ChannelPanel(this, queue, recent, touch,
            onPick = { i ->
                playIndex(i, 0, announce = true)
                panel?.setCurrent(i)
                if (!portrait()) closePanel()
            },
            onActivity = { if (panelOpen && !portrait()) { ui.removeCallbacks(hidePanel); ui.postDelayed(hidePanel, 12_000) } })
        p.setCurrent(index)
        p.startCountry(index)
        panel = p
        root.addView(p.root)
        view.findViewById<View>(R.id.mv_channels)?.apply {
            visibility = View.VISIBLE
            setOnClickListener { if (panelOpen) closePanel() else openPanel() }
        }
        layoutForOrientation()
    }

    /**
     * Barra de controles según el ancho: en pantallas angostas (celular vertical) quedan solo los botones
     * principales y más pequeños, para que nada quede encima de otra cosa.
     */
    private fun compactControls() {
        val wDp = resources.configuration.screenWidthDp
        val narrow = wDp < 600
        val size = dp(if (narrow) 38 else 44)
        val hideNarrow = listOf(androidx.media3.ui.R.id.exo_prev, R.id.mv_fav, R.id.mv_mute, R.id.mv_channels)
        listOf(androidx.media3.ui.R.id.exo_prev, androidx.media3.ui.R.id.exo_next,
            androidx.media3.ui.R.id.exo_subtitle, R.id.mv_audio, androidx.media3.ui.R.id.exo_settings, R.id.mv_fav, R.id.mv_mute, R.id.mv_channels, R.id.mv_aspect, R.id.mv_rotate).forEach { id ->
            val v = view.findViewById<View>(id) ?: return@forEach
            v.layoutParams = v.layoutParams.apply { width = size; height = size }
            v.setPadding(dp(if (narrow) 8 else 10), dp(if (narrow) 8 else 10), dp(if (narrow) 8 else 10), dp(if (narrow) 8 else 10))
            if (narrow && id in hideNarrow) v.alpha = 0f
            if (narrow && id in hideNarrow) v.layoutParams = v.layoutParams.apply { width = 0 }
            if (!narrow && v.alpha == 0f) v.alpha = 1f
            v.isFocusable = !(narrow && id in hideNarrow)
        }
        // La lista de canales no hace falta como botón cuando ya está fija debajo del video
        view.findViewById<View>(R.id.mv_channels)?.visibility = if (panel != null && !portrait()) View.VISIBLE else View.GONE
        listOf(androidx.media3.ui.R.id.exo_position, androidx.media3.ui.R.id.exo_duration).forEach { id ->
            view.findViewById<TextView>(id)?.setTextSize(TypedValue.COMPLEX_UNIT_SP, if (narrow) 12f else 14f)
        }
    }

    /** Celular vertical: video arriba (16:9) y lista abajo. Horizontal / TV: video completo y lista a la izquierda al abrirla. */
    private fun layoutForOrientation() {
        compactControls()
        val p = panel
        val w = resources.displayMetrics.widthPixels
        if (portrait()) {
            val vh = w * 9 / 16
            view.layoutParams = FrameLayout.LayoutParams(-1, if (p != null || live) vh else -1, Gravity.TOP or Gravity.CENTER_HORIZONTAL)
            if (!live) view.layoutParams = FrameLayout.LayoutParams(-1, -1)
            p?.root?.let { r ->
                r.layoutParams = FrameLayout.LayoutParams(-1, -1).apply { topMargin = vh }
                r.visibility = View.VISIBLE
            }
        } else {
            view.layoutParams = FrameLayout.LayoutParams(-1, -1)
            p?.root?.let { r ->
                r.layoutParams = FrameLayout.LayoutParams(maxOf(dp(380), (w * 0.44f).toInt()), -1, Gravity.START)
                r.visibility = if (panelOpen) View.VISIBLE else View.GONE
            }
        }
        view.requestLayout()
    }

    private fun openPanel() {
        val p = panel ?: return
        panelOpen = true
        view.hideController()
        p.root.visibility = View.VISIBLE
        p.setCurrent(index)
        p.focusCurrent()
        if (!portrait()) { ui.removeCallbacks(hidePanel); ui.postDelayed(hidePanel, 12_000) }
    }

    private fun closePanel() {
        ui.removeCallbacks(hidePanel)
        panelOpen = false
        if (!portrait()) panel?.root?.visibility = View.GONE
        view.requestFocus()
    }

    override fun onConfigurationChanged(newConfig: android.content.res.Configuration) {
        super.onConfigurationChanged(newConfig)
        layoutForOrientation()
        hideSystemBars()
    }

    private fun current(): JSONObject = queue.optJSONObject(index) ?: JSONObject()

    private lateinit var http: DefaultHttpDataSource.Factory

    /** Formas de abrir un canal: la URL tal cual, forzando HLS, con otro User-Agent, .ts/.m3u8 y señales alternativas. */
    private data class Attempt(val url: String, val forceHls: Boolean, val ua: String?)
    private var attempts = listOf<Attempt>()
    private var attemptIndex = 0
    private var startPosition = 0L
    private var subKey = ""
    private var subAddons = JSONArray()
    private var addonSubs: List<Subtitles.AddonSub>? = null   // null = buscando
    private var addonSubsFor = ""
    private var addonSubsNoId = false

    /** Id del video para los addons de subtítulos: el del addon de Stremio o el de IMDb (tt…:temporada:capítulo). */
    private fun addonSubId(item: JSONObject): Pair<String, String>? {
        val tv = item.optString("sKind") == "tv" || item.optInt("sSeason") > 0
        val st = item.optString("stSubId")
        if (st.isNotBlank()) return (if (tv) "series" else "movie") to st
        val imdb = item.optString("sImdb")
        if (!imdb.startsWith("tt")) return null
        return if (tv && item.optInt("sSeason") > 0) "series" to "$imdb:${item.optInt("sSeason")}:${item.optInt("sEpisode")}" else "movie" to imdb
    }

    private fun loadAddonSubs(item: JSONObject) {
        if (live || subAddons.length() == 0) return
        val (type, id) = addonSubId(item) ?: run { addonSubs = emptyList(); addonSubsNoId = true; addonSubsFor = item.optString("id"); return }
        addonSubsNoId = false
        val key = item.optString("id")
        addonSubsFor = key; addonSubs = null; autoSubTries = 0
        val addons = subAddons
        Thread {
            val res = try { Subtitles.fromAddons(addons, type, id) } catch (_: Exception) { emptyList() }
            // Primero el idioma preferido
            val want = when (subLang) { "en" -> "Inglés"; "pt" -> "Portugués"; else -> "Español" }
            val sorted = res.sortedBy { val l = Subtitles.langLabel(it.lang); if (l.startsWith(want)) 0 else if (l == "Inglés") 1 else 2 }
            ui.post { if (addonSubsFor == key) { addonSubs = sorted; ui.postDelayed({ autoAddonSub(key) }, 3500) } }
        }.start()
    }

    /**
     * Subtítulos en tu idioma aunque el video no los traiga: si elegiste un idioma de subtítulos (Español, por defecto el latino primero)
     * y el video no tiene una pista en ese idioma, se pone sola la primera que den tus addons de subtítulos.
     */
    private var autoSubDone = ""
    private fun autoAddonSub(key: String) {
        if (subLang.isBlank() || extSub != null || autoSubDone == key || addonSubsFor != key) return
        val p = player ?: return
        // Solo cuando el video ya está andando: poner el subtítulo reabre el video, y si se hace mientras
        // todavía carga, muchos servidores (1 conexión por cuenta) se quedan colgados y queda en 00:00
        if (p.playbackState != Player.STATE_READY || p.currentPosition < 3000) {
            if (autoSubTries++ < 40) ui.postDelayed({ autoAddonSub(key) }, 2000)
            return
        }
        val want = when (subLang) { "en" -> "Inglés"; "pt" -> "Portugués"; else -> "Español" }
        // ¿El video ya trae subtítulos en ese idioma?
        val has = p.currentTracks.groups.any { g -> g.type == C.TRACK_TYPE_TEXT && (0 until g.length).any { i -> (g.getTrackFormat(i).language ?: "").lowercase().startsWith(subLang) } }
        if (has) return
        val list = addonSubs ?: return
        val pick = list.firstOrNull { Subtitles.langLabel(it.lang) == "Español latino" && want == "Español" }
            ?: list.firstOrNull { Subtitles.langLabel(it.lang).startsWith(want) } ?: return
        autoSubDone = key
        applyAddonSub(pick, Subtitles.langLabel(pick.lang) + " · " + pick.src)
    }

    private fun applyAddonSub(s: Subtitles.AddonSub, label: String) {
        toastInfo("Descargando subtítulo…")
        Thread {
            try {
                val f = Subtitles.downloadAddon(java.io.File(cacheDir, "subs"), s)
                ui.post { extSub = f; extSubName = label; extOffset = 0; reloadExternal("Subtítulo listo. Si no coincide con la voz, sincronízalo en Audio y subtítulos") }
            } catch (e: Exception) {
                ui.post { toastInfo(e.message ?: "No se pudo descargar") }
            }
        }.start()
    }

    private fun addonSubsMenu(all: Boolean) {
        val list = addonSubs ?: return
        val m = GlassMenu(this, "Subtítulos de addons").chips().subtitle("Si no coincide con la voz, prueba otro o sincronízalo después.")
        val byLang = LinkedHashMap<String, MutableList<Subtitles.AddonSub>>()
        list.forEach { byLang.getOrPut(Subtitles.langLabel(it.lang)) { mutableListOf() }.add(it) }
        byLang.forEach { (lang, subs) ->
            m.header(lang)
            subs.take(if (all) 40 else 12).forEachIndexed { i, s -> m.option("$lang ${i + 1}", extSubName == "$lang ${i + 1} · ${s.src}") { applyAddonSub(s, "$lang ${i + 1} · ${s.src}") } }
        }
        m.close("Cerrar").show()
    }
    private var autoSubTries = 0
    private val deadHosts = mutableSetOf<String>()
    private fun hostOf(u: String) = try { Uri.parse(u).host ?: u } catch (_: Exception) { u }
    private var failedAll = false
    private var extSub: java.io.File? = null
    private var extSubName = ""
    private var extOffset = 0L

    private val vlcUa = "VLC/3.0.20 LibVLC/3.0.20"

    private fun createPlayer() {
        val first = current()
        http = DefaultHttpDataSource.Factory()
            .setAllowCrossProtocolRedirects(true)
            .setConnectTimeoutMs(8000)
            .setReadTimeoutMs(15000)
            .setUserAgent(first.optString("ua").ifBlank { Net.UA })
        val referer = first.optString("ref")
        if (referer.isNotBlank()) http.setDefaultRequestProperties(mapOf("Referer" to referer))

        // FFmpeg primero para el audio: AC3/E-AC3/MP2/DTS suenan aunque el equipo no los soporte
        val renderers = DefaultRenderersFactory(this)
            .setExtensionRendererMode(DefaultRenderersFactory.EXTENSION_RENDERER_MODE_PREFER)
            .setEnableDecoderFallback(true)

        // Arranca con 1 s en memoria y sigue llenando el búfer mientras se ve (con medio segundo, algunos Xtream se trababan)
        // Tope de memoria para el búfer: con películas 4K o de mucha calidad, 50 s podían ser cientos de MB
        // y Android cerraba la app a los 1–2 minutos (pasaba en LG y Samsung). Se ajusta a la memoria del equipo.
        // Pero primero se llenan los 15 s mínimos aunque pasen el tope: si no, en archivos con el audio lejos del video
        // (o en 4K) el tope se llenaba antes de tener qué mostrar y el video se quedaba trabado al empezar.
        val heap = Runtime.getRuntime().maxMemory()
        // Más búfer (hasta 2 min y no menos de 30 s guardados) para que no se corte con internet inestable;
        // al cortarse espera 4 s de reserva antes de seguir, así no vuelve a pararse enseguida
        val cap = (heap / 3).coerceIn(40L * 1048576, 220L * 1048576).toInt()
        // Tope duro: en 4K, 40 s de video pueden pesar más que toda la memoria de la app y se cerraba sola.
        // Al llegar a la mitad de la memoria deja de adelantar, sin importar cuántos segundos falten.
        val hard = (heap / 2).toInt()
        val alloc = androidx.media3.exoplayer.upstream.DefaultAllocator(true, C.DEFAULT_BUFFER_SEGMENT_SIZE)
        val load = object : androidx.media3.exoplayer.DefaultLoadControl(alloc, 40_000, 180_000, 2_000, 6_000, cap, true, 0, false) {
            override fun shouldContinueLoading(parameters: androidx.media3.exoplayer.LoadControl.Parameters): Boolean =
                alloc.totalBytesAllocated < hard && super.shouldContinueLoading(parameters)
        }
        val p = ExoPlayer.Builder(this, renderers)
            .setSeekBackIncrementMs(10_000).setSeekForwardIncrementMs(10_000)
            .setMediaSourceFactory(DefaultMediaSourceFactory(
                androidx.media3.datasource.DefaultDataSource.Factory(this, http),
                // Así más archivos se pueden adelantar (los que no traen índice): sin esto, al adelantar volvían al inicio
                androidx.media3.extractor.DefaultExtractorsFactory().setConstantBitrateSeekingEnabled(true).setConstantBitrateSeekingAlwaysEnabled(true)))
            .setLoadControl(load)
            .build()
        p.trackSelectionParameters = p.trackSelectionParameters.buildUpon()
            .setPreferredAudioLanguage(audioLang)
            .apply {
                if (subLang.isNotBlank()) setPreferredTextLanguage(subLang).setSelectUndeterminedTextLanguage(true)
            }
            .build()
        // Sesión de medios: la ventana flotante y el sistema muestran el título (no "Programa sin título")
        try {
            session?.release()
            session = androidx.media3.session.MediaSession.Builder(this, p).setId("mv" + System.nanoTime()).build()
        } catch (_: Throwable) {}
        p.addListener(object : Player.Listener {
            override fun onPlayerError(error: PlaybackException) { onFail(error) }
            override fun onIsPlayingChanged(isPlaying: Boolean) { updateCenterPlay(); WatchNext.update(this@PlayerActivity, current(), p, live) }
            override fun onTracksChanged(tracks: androidx.media3.common.Tracks) { logTracks(tracks); selectExternalIfPending(tracks) }

            override fun onPlaybackStateChanged(state: Int) {
                if (state == Player.STATE_READY) {
                    cancelWatchdog()
                    armProgressCheck()
                    hideLoading()
                    if (recon > 0) info.visibility = View.GONE
                    view.setKeepContentOnPlayerReset(true)
                    retries = 0
                    errorView.visibility = View.GONE
                    // Ya abrió: se recuerda qué enlace funcionó (la app lo usará primero la próxima vez)
                    attempts.getOrNull(attemptIndex)?.let { at ->
                        val id = current().optString("id")
                        if (id.isNotBlank()) worked.put(id, JSONObject().put("url", at.url).put("orig", current().optString("url")).put("tries", attemptIndex))
                    }
                }
                if (state == Player.STATE_ENDED && !live) { onEnded(); return }
            }
        })
        view.player = p
        player = p
    }

    /** Explica en palabras simples por qué falló, con el código para poder revisarlo. */
    private fun explain(e: PlaybackException): String {
        var cause: Throwable? = e
        var http = 0
        while (cause != null) {
            if (cause is androidx.media3.datasource.HttpDataSource.InvalidResponseCodeException) { http = cause.responseCode; break }
            cause = cause.cause
        }
        val why = when {
            http == 401 || http == 403 -> "El servidor rechazó la reproducción. Suele pasar cuando la cuenta ya tiene el máximo de pantallas abiertas (ciérrala en otros equipos o apps), está vencida o el proveedor bloquea esta app."
            http == 404 -> "El servidor no tiene este archivo (puede haberlo borrado)."
            http == 458 || http == 509 || http == 429 -> "El servidor tiene demasiadas conexiones con esta cuenta. Cierra la reproducción en otros equipos y vuelve a intentar."
            http >= 500 -> "El servidor del proveedor tiene un problema en este momento."
            http > 0 -> "El servidor respondió con un error."
            e.errorCode == PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_FAILED || e.errorCode == PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_TIMEOUT ->
                "No hay conexión con el servidor (revisa tu internet o el servidor está caído)."
            e.errorCode == PlaybackException.ERROR_CODE_IO_CLEARTEXT_NOT_PERMITTED -> "El enlace usa una conexión no permitida."
            e.errorCode == PlaybackException.ERROR_CODE_PARSING_CONTAINER_UNSUPPORTED || e.errorCode == PlaybackException.ERROR_CODE_PARSING_CONTAINER_MALFORMED ||
                e.errorCode == PlaybackException.ERROR_CODE_PARSING_MANIFEST_MALFORMED ->
                "El servidor no entregó un video válido (puede ser una página de error o un formato no compatible)."
            e.errorCode == PlaybackException.ERROR_CODE_DECODING_FORMAT_UNSUPPORTED || e.errorCode == PlaybackException.ERROR_CODE_DECODER_INIT_FAILED ||
                e.errorCode == PlaybackException.ERROR_CODE_DECODING_FORMAT_EXCEEDS_CAPABILITIES ->
                "Este equipo no puede decodificar el video (por ejemplo 4K o HEVC de 10 bits)."
            e.errorCode == PlaybackException.ERROR_CODE_DRM_UNSPECIFIED || e.errorCode in 6000..6999 -> "El contenido está protegido (DRM) y no se puede reproducir aquí."
            else -> "Error del reproductor."
        }
        return why + "\n(código " + (if (http > 0) "HTTP $http" else e.errorCodeName) + ")"
    }


    /** Si una forma de abrir falla (o se queda colgada), prueba la siguiente. */
    private fun onFail(error: PlaybackException) {
        cancelWatchdog()
        val p = player ?: return
        // Si falla en los últimos 90 s de un episodio (créditos cortados), pasa al siguiente
        if (!live && hasNext() && p.duration > 0 && p.duration - p.currentPosition < 90_000) { onEnded(); return }

        if (error.errorCode == PlaybackException.ERROR_CODE_BEHIND_LIVE_WINDOW) {
            p.seekToDefaultPosition(); p.prepare(); return
        }
        // Se cortó algo que ya se estaba viendo (internet o servidor): se reconecta solo desde el mismo minuto.
        // Antes un corte de pocos segundos terminaba en «No se pudo reproducir» y había que volver a abrir.
        if (played && recon < RECON_MS.size && error.errorCode in 2000..2999) {
            if (!live && p.currentPosition > 0) startPosition = p.currentPosition
            info.text = "Se cortó la conexión. Reconectando…"; info.visibility = View.VISIBLE; info.alpha = 1f
            ui.removeCallbacks(reconnect); ui.postDelayed(reconnect, RECON_MS[recon++])
            return
        }
        // No volvió: se prueban las otras fuentes con tiempo completo
        if (played) { played = false; info.visibility = View.GONE; zapStarted = android.os.SystemClock.uptimeMillis() }
        val transient = error.errorCode == PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_TIMEOUT ||
            error.errorCode == PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_FAILED
        if (transient && retries < 1) {
            retries++
            ui.postDelayed({ p.prepare(); p.play(); armWatchdog() }, 1500)
            return
        }
        // En vivo no se insiste más de ~40 s (los canales de eventos solo transmiten a su hora); películas y series, ~50 s
        // (antes se probaban hasta 24 variantes de 12-20 s: varios minutos en negro en 00:00)
        val tooLong = android.os.SystemClock.uptimeMillis() - zapStarted > (if (live) 40_000 else 50_000)
        // Servidor que no responde o rechaza la cuenta: no se prueban sus otras variantes (formato, protocolo, identificación)
        val code = (error.cause as? androidx.media3.datasource.HttpDataSource.InvalidResponseCodeException)?.responseCode ?: 0
        if (transient || code == 401 || code == 403 || code == 404 || code == 456 || code in 500..599)
            attempts.getOrNull(attemptIndex)?.let { deadHosts.add(hostOf(it.url)) }
        var nextI = attemptIndex + 1
        while (nextI < attempts.size && hostOf(attempts[nextI].url) in deadHosts) nextI++
        if (nextI < attempts.size && !tooLong) {
            attemptIndex = nextI
            retries = 0
            showLoading(current(), attemptIndex)
            startAttempt()
            return
        }
        hideLoading()
        // Una canción que no abre no detiene la lista: sigue con la que viene (hasta 4 seguidas; más es que no hay internet)
        if (current().optBoolean("skip") && nextReady() && skips < 4) {
            skips++
            info.text = "«" + current().optString("title") + "» no abrió. Sigue la siguiente…"; info.visibility = View.VISIBLE; info.alpha = 1f
            val at = index
            ui.postDelayed({ if (!isFinishing && index == at) { info.visibility = View.GONE; goNext() } }, 1800)
            return
        }
        failedAll = true
        // Película o capítulo de tus listas que no abrió: se vuelve a MiVibra para buscarlo en tus addons
        if (!live && current().optBoolean("fallback")) {
            errorView.text = "No abrió desde tu lista.\n\nBuscando en otras fuentes…"
            errorView.visibility = View.VISIBLE
            ui.postDelayed({ finishWithResult() }, 1300)
            return
        }
        errorView.text = (if (live) "Este canal no está transmitiendo ahora.\n\nLos canales de eventos (los que empiezan con una hora) solo funcionan cuando el evento está en vivo.\n\n" + explain(error) else "No se pudo reproducir este contenido.\n\n" + explain(error)) +
            (if (live) "\n\nPrueba otro canal con ▲ ▼." else "\n\nVuelve atrás e intenta de nuevo.")
        errorView.visibility = View.VISIBLE
    }

    private fun buildAttempts(item: JSONObject): List<Attempt> {
        val url = item.optString("url")
        val ua = item.optString("ua").ifBlank { null }
        val urls = mutableListOf(url)
        val lower = url.lowercase().substringBefore('?')
        // Xtream: el mismo canal suele existir en .m3u8 y en .ts
        if (lower.contains("/live/")) {
            if (lower.endsWith(".m3u8")) urls.add(url.replaceFirst(Regex("\\.m3u8", RegexOption.IGNORE_CASE), ".ts"))
            else if (lower.endsWith(".ts")) urls.add(url.replaceFirst(Regex("\\.ts", RegexOption.IGNORE_CASE), ".m3u8"))
        }
        // Xtream películas y series: el mismo archivo suele estar en otros formatos
        val vod = Regex("(/(?:movie|series)/[^?]+/\\d+)\\.(\\w{2,4})(\\?.*)?$", RegexOption.IGNORE_CASE).find(url)
        if (vod != null) {
            val ext = vod.groupValues[2].lowercase()
            for (e in listOf("mp4", "mkv", "m3u8", "ts", "avi")) if (e != ext) urls.add(url.replaceRange(vod.groups[2]!!.range, e))
        }
        // Mismo enlace con el otro protocolo (algunos servidores solo responden en http o en https)
        if (url.startsWith("https://", true)) urls.add("http://" + url.substring(8)) else if (url.startsWith("http://", true)) urls.add("https://" + url.substring(7))
        val alts = item.optJSONArray("alts")
        val altList = mutableListOf<String>()
        if (alts != null) for (i in 0 until alts.length()) alts.optString(i).takeIf { it.isNotBlank() && it != url }?.let { altList.add(it) }
        fun hlsOf(u: String) = u.lowercase().substringBefore('?').let { it.endsWith(".m3u8") || it.contains("/hls/") }
        val out = mutableListOf<Attempt>()
        // Orden pensado para arrancar rápido: 1) el enlace tal cual, 2) las otras listas (versiones de respaldo) tal cual,
        // 3) recién después las variantes de formato, protocolo e identificación de cada una
        out.add(Attempt(url, hlsOf(url), ua))
        for (a in altList) out.add(Attempt(a, hlsOf(a), ua))
        for (u in (urls + altList).distinct()) {
            val isHls = hlsOf(u)
            out.add(Attempt(u, isHls, ua))
            // HLS sin extensión .m3u8 (también películas: muchos enlaces de addons y servidores son HLS sin decirlo)
            if (!isHls) out.add(Attempt(u, true, ua))
            out.add(Attempt(u, isHls, vlcUa))                      // servidores que solo aceptan reproductores conocidos
            if (!live) out.add(Attempt(u, isHls, "IPTVSmartersPro"))
            if (!live && u == url) out.add(Attempt(u, isHls, "okhttp/4.12.0"))
        }
        return out.distinctBy { it.url + "|" + it.forceHls + "|" + it.ua }.take(if (live) 8 else if (item.optBoolean("skip")) 5 else 24)
    }

    private fun startAttempt() {
        val p = player ?: return
        val item = current()
        val at = attempts.getOrNull(attemptIndex) ?: return
        http.setUserAgent(at.ua ?: Net.UA)
        val b = MediaItem.Builder().setUri(Uri.parse(at.url)).setMediaId(item.optString("id", at.url))
            // En vivo: se juega 15 s detrás del borde en vivo (margen de búfer para que no se corte con internet inestable)
            .setLiveConfiguration(MediaItem.LiveConfiguration.Builder().setTargetOffsetMs(15_000).setMinOffsetMs(8_000).setMaxPlaybackSpeed(1.02f).build())
            .setMediaMetadata(androidx.media3.common.MediaMetadata.Builder()
                .setTitle(item.optString("title"))
                .setSubtitle(item.optString("subtitle"))
                .setArtworkUri(item.optString("poster").takeIf { it.startsWith("http") }?.let { Uri.parse(it) })
                .build())
        val lower = at.url.lowercase().substringBefore('?')
        when {
            at.forceHls -> b.setMimeType(MimeTypes.APPLICATION_M3U8)
            lower.endsWith(".mpd") -> b.setMimeType(MimeTypes.APPLICATION_MPD)
        }
        val ext = extSub
        val sub = if (ext != null) Uri.fromFile(Subtitles.shifted(ext, extOffset)).toString() else item.optString("sub")
        if (sub.isNotBlank()) {
            val sl = sub.lowercase()
            val mime = if (sl.endsWith(".vtt")) MimeTypes.TEXT_VTT else if (sl.endsWith(".ass") || sl.endsWith(".ssa")) MimeTypes.TEXT_SSA else MimeTypes.APPLICATION_SUBRIP
            b.setSubtitleConfigurations(
                listOf(
                    MediaItem.SubtitleConfiguration.Builder(Uri.parse(sub))
                        .setMimeType(mime)
                        .setId("mv-ext").setLabel(EXT_LABEL)
                        .setLanguage(subLang.ifBlank { "es" })
                        .setSelectionFlags(C.SELECTION_FLAG_DEFAULT)
                        .build()
                )
            )
        }
        errorView.visibility = View.GONE
        p.setMediaItem(b.build(), if (startPosition > 0) startPosition else C.TIME_UNSET)
        p.prepare()
        p.play()
        progressWaits = 0
        armWatchdog()
    }

    // Vigilante: si en 25 s no arranca, se toma como fallo y se prueba la siguiente forma
    private val watchdog = Runnable {
        val p = player
        if (p != null && p.playbackState != Player.STATE_READY) {
            onFail(PlaybackException("El servidor no respondió a tiempo", null, PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_TIMEOUT))
        }
    }
    // Los primeros intentos esperan menos (si no arranca rápido, mejor probar la versión de respaldo); los últimos, más
    private fun armWatchdog() { ui.removeCallbacks(watchdog); ui.postDelayed(watchdog, if (live) (if (attemptIndex < 3) 9000L else 12000L) else if (attemptIndex < 3) 12000L else 20000L) }
    private fun cancelWatchdog() { ui.removeCallbacks(watchdog); ui.removeCallbacks(progressCheck) }

    // "Listo" pero en negro en 00:00: algunos servidores mandan el encabezado y no el video.
    // Si a los pocos segundos no avanzó nada, se toma como fallo y se prueba el siguiente enlace.
    private var progressWaits = 0
    /** Ya se vio avanzar el video (para distinguir un corte de un enlace que nunca abrió) */
    private var played = false
    private var recon = 0
    private var skips = 0
    private val RECON_MS = longArrayOf(1500, 3000, 5000, 8000, 10000, 15000)
    private val reconnect = Runnable {
        val p = player ?: return@Runnable
        p.stop()   // suelta la conexión colgada (la posición se conserva)
        if (live) p.seekToDefaultPosition()
        p.prepare(); armWatchdog()
    }
    private var progressFrom = 0L
    private val progressCheck = Runnable {
        val p = player ?: return@Runnable
        if (p.currentPosition - progressFrom > 800) {
            if (recon > 0) info.visibility = View.GONE
            played = true; recon = 0; skips = 0
            return@Runnable
        }
        if (!p.playWhenReady) return@Runnable
        val more = attemptIndex < attempts.size - 1
        if (more || progressWaits >= 2) {
            onFail(PlaybackException("El video no avanzó", null, PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_TIMEOUT))
        } else { progressWaits++; armProgressCheck() }
    }
    private fun armProgressCheck() { progressFrom = player?.currentPosition ?: 0L; ui.removeCallbacks(progressCheck); ui.postDelayed(progressCheck, if (live) 9000L else 10000L) }

    /** announce: muestra el nombre arriba (solo al cambiar de canal con ▲▼, no al abrir). */
    private fun playIndex(i: Int, startMs: Long, announce: Boolean = false) {
        index = (i + queue.length()) % maxOf(1, queue.length())
        val item = current()
        if (item.optString("url").isBlank()) return
        // Portal MAC: primero se pide el enlace (vence en minutos, por eso se pide cada vez que se abre)
        val stk = item.optJSONObject("stk")
        if (stk != null && !item.optBoolean("stkReady")) {
            val want = index
            info.text = "Conectando con el portal…"; info.visibility = View.VISIBLE; info.alpha = 1f
            Thread {
                val res = try { Result.success(Stalker.link(stk)) } catch (e: Exception) { Result.failure(e) }
                runOnUiThread {
                    if (isFinishing || index != want) return@runOnUiThread
                    info.visibility = View.GONE
                    res.onSuccess { u ->
                        item.put("url", u); item.put("ua", Stalker.UA); item.put("stkReady", true)
                        playIndex(want, startMs, announce)
                    }.onFailure { e ->
                        errorView.text = "No se pudo abrir desde el portal.\n\n" + (e.message ?: "") + (if (live) "\n\nPrueba otro canal con ▲ ▼." else "\n\nVuelve atrás e intenta de nuevo.")
                        errorView.visibility = View.VISIBLE
                    }
                }
            }.start()
            return
        }
        if (stk != null) item.put("stkReady", false)   // la próxima vez se vuelve a pedir un enlace fresco
        // Al cambiar de canal se quita la imagen del anterior y se avisa que está cargando (antes parecía congelado)
        zapStarted = android.os.SystemClock.uptimeMillis()
        if (live) {
            view.setKeepContentOnPlayerReset(false)
            player?.stop()
            showLoading(item, 0)
        }
        val ref = item.optString("ref")
        http.setDefaultRequestProperties(if (ref.isNotBlank()) mapOf("Referer" to ref) else emptyMap())
        extSub = null; extSubName = ""; extOffset = 0L
        loadAddonSubs(item)
        attempts = buildAttempts(item)
        deadHosts.clear()
        played = false; recon = 0; ui.removeCallbacks(reconnect)
        if (!live) zapStarted = android.os.SystemClock.uptimeMillis()
        attemptIndex = 0
        retries = 0
        startPosition = startMs
        startAttempt()
        // Sin recuadro con el nombre del canal (pedido); solo se actualiza el botón de favorito
        updateFavBtn()
    }

    private fun showInfo(item: JSONObject) {
        val num = item.optString("num")
        val title = item.optString("title")
        val sub = item.optString("subtitle")
        info.text = buildString {
            if (num.isNotBlank()) append(num).append("  ·  ")
            append(title)
            if (sub.isNotBlank()) append("\n").append(sub)
        }
        info.visibility = View.VISIBLE
        info.alpha = 0f
        info.animate().alpha(1f).setDuration(250).start()
        ui.removeCallbacksAndMessages("info")
        ui.postAtTime({ info.animate().alpha(0f).setDuration(400).withEndAction { info.visibility = View.GONE }.start() }, "info", android.os.SystemClock.uptimeMillis() + 4000)
    }

    // ---------- Cargando canal ----------
    private var zapStarted = 0L
    private var loadingShown = false
    private fun showLoading(item: JSONObject, attempt: Int) {
        val num = item.optString("num")
        info.text = buildString {
            append(if (attempt == 0) "Cargando canal…" else "Probando otra forma de abrirlo (" + (attempt + 1) + " de " + attempts.size.coerceAtLeast(attempt + 1) + ")…")
            append("\n")
            if (num.isNotBlank()) append(num).append("  ·  ")
            append(item.optString("title"))
        }
        ui.removeCallbacksAndMessages("info")
        info.animate().cancel(); info.alpha = 1f; info.visibility = View.VISIBLE
        loadingShown = true
    }
    private fun hideLoading() {
        if (!loadingShown) return
        loadingShown = false
        info.animate().alpha(0f).setDuration(300).withEndAction { info.visibility = View.GONE }.start()
    }

    private fun zap(delta: Int) {
        if (queue.length() < 2) return
        playIndex(index + delta, 0, announce = true)
    }

    // ---------- Audio, subtítulos y pantalla ----------
    private val prefs by lazy { getSharedPreferences("player", MODE_PRIVATE) }
    private val subSizes = listOf("Pequeño" to 0.8f, "Mediano" to 1f, "Grande" to 1.3f, "Muy grande" to 1.6f)

    private fun applySubtitleStyle() {
        val f = subSizes.getOrNull(prefs.getInt("subSize", 1))?.second ?: 1f
        view.subtitleView?.apply {
            setFractionalTextSize(SubtitleView.DEFAULT_TEXT_SIZE_FRACTION * f)
            setApplyEmbeddedStyles(false)
            setStyle(CaptionStyleCompat(Color.WHITE, 0x99000000.toInt(), Color.TRANSPARENT, CaptionStyleCompat.EDGE_TYPE_OUTLINE, Color.BLACK, null))
        }
    }

    private fun langName(code: String?): String {
        if (code.isNullOrBlank() || code == "und") return ""
        val n = Locale.forLanguageTag(code).getDisplayLanguage(Locale("es"))
        return if (n.isBlank() || n == code) code.uppercase() else n.replaceFirstChar { it.uppercase() }
    }

    // Idiomas de audio y subtítulos que trae cada contenido (se devuelven a la app para mostrar solo esos en "Audio y subtítulos")
    private val trackLog = JSONObject()
    private val worked = JSONObject()   // id → enlace con el que realmente arrancó
    private fun logTracks(tracks: androidx.media3.common.Tracks) {
        if (live) return
        val id = current().optString("id"); if (id.isBlank()) return
        val a = JSONArray(); val t = JSONArray(); val seen = HashSet<String>()
        for (g in tracks.groups) for (i in 0 until g.length) {
            if (!g.isTrackSupported(i)) continue
            val f = g.getTrackFormat(i)
            val v = (f.language ?: "und") + "|" + (f.label ?: "")
            when (g.type) {
                C.TRACK_TYPE_AUDIO -> if (seen.add("a$v")) a.put(v)
                C.TRACK_TYPE_TEXT -> if (seen.add("t$v")) t.put(v)
            }
        }
        if (a.length() > 0 || t.length() > 0) trackLog.put(id, JSONObject().put("a", a).put("s", t))
    }

    private class Opt(val label: String, val selected: Boolean, val run: () -> Unit)

    private fun showTracks() {
        val p = player ?: return
        val audio = mutableListOf<Opt>()
        val text = mutableListOf<Opt>()
        val textOff = p.trackSelectionParameters.disabledTrackTypes.contains(C.TRACK_TYPE_TEXT)
        var anyTextSelected = false
        for (g in p.currentTracks.groups) {
            for (i in 0 until g.length) {
                if (!g.isTrackSupported(i)) continue
                val f = g.getTrackFormat(i)
                val sel = g.isTrackSelected(i)
                when (g.type) {
                    C.TRACK_TYPE_AUDIO -> {
                        val ch = when (f.channelCount) { 1 -> "Mono"; 2 -> "Estéreo"; 6 -> "5.1"; 8 -> "7.1"; else -> if (f.channelCount > 0) "${f.channelCount} canales" else "" }
                        val name = listOf(langName(f.language), f.label ?: "", ch).filter { it.isNotBlank() }.distinct().joinToString(" · ").ifBlank { "Pista ${audio.size + 1}" }
                        audio.add(Opt(name, sel) {
                            p.trackSelectionParameters = p.trackSelectionParameters.buildUpon().setOverrideForType(TrackSelectionOverride(g.mediaTrackGroup, i)).build()
                            toastInfo("Audio: $name")
                        })
                    }
                    C.TRACK_TYPE_TEXT -> {
                        if (sel && !textOff) anyTextSelected = true
                        val name = listOf(langName(f.language), f.label ?: "").filter { it.isNotBlank() }.distinct().joinToString(" · ").ifBlank { "Subtítulos ${text.size + 1}" }
                        text.add(Opt(name, sel && !textOff) {
                            p.trackSelectionParameters = p.trackSelectionParameters.buildUpon()
                                .setTrackTypeDisabled(C.TRACK_TYPE_TEXT, false)
                                .setOverrideForType(TrackSelectionOverride(g.mediaTrackGroup, i)).build()
                            toastInfo("Subtítulos: $name")
                        })
                    }
                }
            }
        }
        val m = GlassMenu(this, "Audio y subtítulos").chips()
            .subtitle("Elige el idioma del audio, los subtítulos y cómo se ve la imagen.")
        m.header("Idioma del audio")
        if (audio.isEmpty()) m.note("Este video no informa sus idiomas") else audio.forEach { o -> m.option(o.label, o.selected, action = o.run) }
        if (audio.size == 1) m.note("Solo trae este idioma.")

        m.header("Subtítulos")
        m.option("Desactivados", text.isEmpty() || !anyTextSelected) {
            p.trackSelectionParameters = p.trackSelectionParameters.buildUpon().setTrackTypeDisabled(C.TRACK_TYPE_TEXT, true).build()
            toastInfo("Subtítulos desactivados")
        }
        text.forEach { o -> m.option(o.label, o.selected, action = o.run) }
        if (extSub != null && !extSubName.contains(" · ")) m.option("Externo: $extSubName", true, action = null)
        if (!live && subAddons.length() > 0) {
            val asubs = addonSubs
            when {
                asubs == null -> m.note("Buscando subtítulos en tus addons…")
                asubs.isEmpty() && addonSubsNoId -> m.note("Tus addons de subtítulos buscan por el ID de IMDb y no se sabe cuál es este video (sin ficha de TMDB).")
                asubs.isEmpty() -> m.note("Tus addons de subtítulos no tienen para este video.")
                else -> {
                    // Accesos rápidos: los primeros del idioma preferido; el resto en "Más subtítulos"
                    asubs.take(4).forEachIndexed { i, sub -> val l = Subtitles.langLabel(sub.lang) + " " + (asubs.filter { Subtitles.langLabel(it.lang) == Subtitles.langLabel(sub.lang) }.indexOf(sub) + 1) + " · " + sub.src; m.option(l.substringBefore(" · "), extSubName == l) { applyAddonSub(sub, l) } }
                    if (asubs.size > 4) m.option("Más subtítulos (${asubs.size})", action = { addonSubsMenu(true) })
                }
            }
        }
        if (!live) {
            if (subKey.isNotBlank()) m.option("🔎  Buscar en internet", action = { searchSubs() })
            else m.option("🔎  Buscar en internet", action = null)
        }
        if (text.isEmpty() && extSub == null) m.note(if (live || subKey.isNotBlank()) "No trae subtítulos propios." else "No trae subtítulos propios. Para buscarlos en internet agrega la clave de SubDL en Ajustes.")
        if (extSub != null) {
            m.header("Sincronizar subtítulo" + offLabel())
            m.option("−5 s", action = { extOffset -= 5000; reloadExternal("Subtítulos " + offText()) })
            m.option("−0,5 s", action = { extOffset -= 500; reloadExternal("Subtítulos " + offText()) })
            m.option("+0,5 s", action = { extOffset += 500; reloadExternal("Subtítulos " + offText()) })
            m.option("+5 s", action = { extOffset += 5000; reloadExternal("Subtítulos " + offText()) })
            m.option("Quitar externo", action = { extSub = null; extOffset = 0; reloadExternal("Subtítulo externo quitado") })
        }

        // Cambiar de lista: el mismo título o canal en tus otras listas
        run {
            val item = current()
            val main = item.optString("url")
            val alts = item.optJSONArray("alts")
            val all = mutableListOf(main)
            if (alts != null) for (i in 0 until alts.length()) alts.optString(i).takeIf { it.isNotBlank() && it !in all && !it.startsWith("stalker:") && !it.startsWith("yt:") }?.let { all.add(it) }
            if (all.size > 1) {
                val names = item.optJSONObject("srcNames")
                val playing = attempts.getOrNull(attemptIndex)?.url ?: main
                m.header("Lista")
                all.forEachIndexed { n, u ->
                    val label = names?.optString(u)?.ifBlank { null } ?: ("Lista " + (n + 1) + " · " + (try { Uri.parse(u).host ?: "" } catch (_: Exception) { "" }))
                    val on = u == main
                    m.option(label + (if (on && playing != main) "  (respaldo en uso)" else ""), on) {
                        if (u == main) return@option
                        val pos = if (live) 0L else (player?.currentPosition ?: 0L)
                        val rest = org.json.JSONArray(); all.filter { it != u }.forEach { rest.put(it) }
                        item.put("url", u).put("alts", rest)
                        toastInfo("Cambiando a: $label")
                        playIndex(index, pos)
                    }
                }
            }
        }
        m.header("Tamaño de los subtítulos")
        val curSize = prefs.getInt("subSize", 1)
        subSizes.forEachIndexed { idx, sz -> m.option(sz.first, idx == curSize) { prefs.edit().putInt("subSize", idx).apply(); applySubtitleStyle(); toastInfo("Subtítulos: ${sz.first}") } }

        m.header("Pantalla")
        listOf(AspectRatioFrameLayout.RESIZE_MODE_FIT to "Original", AspectRatioFrameLayout.RESIZE_MODE_ZOOM to "Recortar (llenar)", AspectRatioFrameLayout.RESIZE_MODE_FILL to "Estirar").forEach { (mode, n) ->
            m.option(n, resizeMode == mode) { resizeMode = mode; view.resizeMode = mode; toastInfo("Pantalla: $n") }
        }
        // En el celular: duplicar la pantalla en un TV (Miracast / Transmitir)
        if (!packageManager.hasSystemFeature("android.software.leanback")) m.option("📡  Ver en un TV", action = { CastScreen.open(this) })
        m.show()
    }

    private val hideInfoRun = Runnable { info.animate().alpha(0f).setDuration(300).withEndAction { info.visibility = View.GONE }.start() }
    private fun hideInfo(delay: Long) { ui.removeCallbacks(hideInfoRun); ui.postDelayed(hideInfoRun, delay) }

    /** Al cargar un subtítulo descargado, se elige esa pista (si no, el reproductor podía dejar otra o ninguna). */
    private var extPending = false
    private val EXT_LABEL = "Subtítulo descargado"
    private fun selectExternalIfPending(tracks: androidx.media3.common.Tracks) {
        if (!extPending || extSub == null) return
        val p = player ?: return
        for (g in tracks.groups) {
            if (g.type != C.TRACK_TYPE_TEXT) continue
            for (i in 0 until g.length) {
                val f = g.getTrackFormat(i)
                if (f.label == EXT_LABEL || (f.id ?: "").contains("mv-ext")) {
                    extPending = false
                    p.trackSelectionParameters = p.trackSelectionParameters.buildUpon()
                        .setTrackTypeDisabled(C.TRACK_TYPE_TEXT, false)
                        .setOverrideForType(TrackSelectionOverride(g.mediaTrackGroup, i)).build()
                    return
                }
            }
        }
    }

    private fun offText() = if (extOffset == 0L) "sincronizados como vienen" else String.format(Locale("es"), "%+.1f s", extOffset / 1000.0)
    private fun offLabel() = if (extOffset != 0L) "   [ahora " + offText() + "]" else ""

    /** Vuelve a cargar el video con el subtítulo externo (corrido), en el mismo punto. */
    private fun reloadExternal(msg: String) {
        val p = player ?: return
        startPosition = p.currentPosition
        p.trackSelectionParameters = p.trackSelectionParameters.buildUpon().setTrackTypeDisabled(C.TRACK_TYPE_TEXT, extSub == null).clearOverridesOfType(C.TRACK_TYPE_TEXT).build()
        extPending = extSub != null
        // se cierra la conexión anterior antes de abrir la nueva (los servidores con 1 conexión por cuenta se colgaban)
        p.stop()
        ui.postDelayed({ startAttempt() }, 400)
        toastInfo(msg)
    }

    private fun searchSubs() {
        val item = current()
        val langs = when (subLang) { "en" -> "EN,ES"; "pt" -> "BR_PT,PT,ES"; else -> "ES,EN" }
        toastInfo("Buscando subtítulos…")
        Thread {
            val res = try { Subtitles.search(subKey, item, langs) } catch (e: Exception) { ui.post { toastInfo(e.message ?: "No se pudo buscar") }; return@Thread }
            ui.post {
                if (res.isEmpty()) { toastInfo("No encontré subtítulos para este título"); return@post }
                val names = res.map { r -> (if (r.lang.isNotBlank()) "[" + r.lang.uppercase() + "]  " else "") + r.name + (if (r.episode > 0) "  (T${r.season} E${r.episode})" else "") }.toTypedArray()
                val m = GlassMenu(this, "Elige un subtítulo").subtitle("Escoge el que coincida con tu versión del video.")
                names.forEachIndexed { w, n -> m.option(n, action = { applySub(res[w]) }) }
                m.close("Cancelar").show()
            }
        }.start()
    }

    private fun applySub(r: Subtitles.Result) {
        toastInfo("Descargando subtítulo…")
        Thread {
            try {
                val f = Subtitles.download(java.io.File(cacheDir, "subs"), r)
                ui.post { extSub = f; extSubName = r.name.take(40); extOffset = 0; reloadExternal("Subtítulo listo. Si no coincide, ajústalo en Ajustes del reproductor") }
            } catch (e: Exception) {
                ui.post { toastInfo(e.message ?: "No se pudo descargar") }
            }
        }.start()
    }

    private fun toastInfo(t: String) {
        info.text = t
        info.visibility = View.VISIBLE
        info.alpha = 1f
        ui.postDelayed({ info.visibility = View.GONE }, 1800)
    }

    private fun cycleResize() {
        resizeMode = when (resizeMode) {
            AspectRatioFrameLayout.RESIZE_MODE_FIT -> AspectRatioFrameLayout.RESIZE_MODE_ZOOM
            AspectRatioFrameLayout.RESIZE_MODE_ZOOM -> AspectRatioFrameLayout.RESIZE_MODE_FILL
            else -> AspectRatioFrameLayout.RESIZE_MODE_FIT
        }
        view.resizeMode = resizeMode
        val label = when (resizeMode) {
            AspectRatioFrameLayout.RESIZE_MODE_ZOOM -> "Ajustar: Recortar"
            AspectRatioFrameLayout.RESIZE_MODE_FILL -> "Ajustar: Estirar"
            else -> "Ajustar: Original"
        }
        info.text = label
        info.visibility = View.VISIBLE
        info.alpha = 1f
        ui.postDelayed({ info.visibility = View.GONE }, 1500)
    }

    private var timeBar: androidx.media3.ui.DefaultTimeBar? = null
    private var seekLabel: TextView? = null
    private val hideSeekRun = Runnable { seekLabel?.animate()?.alpha(0f)?.setDuration(250)?.start() }

    private fun fmtTime(ms: Long): String {
        val t = maxOf(0L, ms) / 1000
        val h = t / 3600; val mi = (t % 3600) / 60; val se = t % 60
        return if (h > 0) String.format(Locale.US, "%d:%02d:%02d", h, mi, se) else String.format(Locale.US, "%d:%02d", mi, se)
    }

    /** Minuto al que se adelanta o atrasa: pequeño, justo debajo de la barra y siguiendo el punto de la barra. */
    private fun showSeek(pos: Long) {
        val root = findViewById<android.widget.FrameLayout>(android.R.id.content) ?: return
        val tb = timeBar
        val lbl = seekLabel ?: TextView(this).apply {
            setTextColor(Color.WHITE)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f)
            typeface = Typeface.DEFAULT_BOLD
            setPadding(dp(9), dp(3), dp(9), dp(3))
            background = android.graphics.drawable.GradientDrawable().apply {
                cornerRadius = dp(999).toFloat(); setColor(0xCC161B26.toInt()); setStroke(dp(1), 0xFFFF8A1F.toInt())
            }
            root.addView(this, android.widget.FrameLayout.LayoutParams(-2, -2, Gravity.TOP or Gravity.START))
            seekLabel = this
        }
        val dur = player?.duration ?: 0L
        lbl.text = fmtTime(pos)
        ui.removeCallbacks(hideSeekRun)
        lbl.animate().cancel(); lbl.alpha = 1f; lbl.visibility = View.VISIBLE
        lbl.post {
            val rootLoc = IntArray(2); root.getLocationOnScreen(rootLoc)
            if (tb != null && tb.width > 0) {
                val loc = IntArray(2); tb.getLocationOnScreen(loc)
                val frac = if (dur > 0) (pos.toFloat() / dur).coerceIn(0f, 1f) else 0f
                val cx = loc[0] - rootLoc[0] + tb.paddingLeft + frac * (tb.width - tb.paddingLeft - tb.paddingRight)
                val x = (cx - lbl.width / 2f).coerceIn(dp(8).toFloat(), (root.width - lbl.width - dp(8)).toFloat())
                // Debajo de la barra; si no cabe, justo encima
                var y = (loc[1] - rootLoc[1] + tb.height - dp(4)).toFloat()
                if (y + lbl.height > root.height - dp(2)) y = (loc[1] - rootLoc[1] - lbl.height).toFloat()
                lbl.translationX = x; lbl.translationY = y
            } else {
                lbl.translationX = (root.width - lbl.width) / 2f; lbl.translationY = (root.height - lbl.height - dp(60)).toFloat()
            }
        }
    }

    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        // Barra de tiempo enfocada: un toque = 1 s; mantener presionado acelera poco a poco
        val tb = timeBar
        if (tb != null && currentFocus === tb && (event.keyCode == KeyEvent.KEYCODE_DPAD_LEFT || event.keyCode == KeyEvent.KEYCODE_DPAD_RIGHT)) {
            if (event.action == KeyEvent.ACTION_DOWN) {
                val r = event.repeatCount
                tb.setKeyTimeIncrement(when { r < 6 -> 1000L; r < 20 -> 5000L; r < 50 -> 15000L; else -> 30000L })
            }
        }
        val controllerVisible = view.isControllerFullyVisible
        if (panelOpen && !portraitPanel()) { ui.removeCallbacks(hidePanel); ui.postDelayed(hidePanel, 12_000) }
        if (event.action == KeyEvent.ACTION_DOWN) {
            when (event.keyCode) {
                KeyEvent.KEYCODE_CHANNEL_UP, KeyEvent.KEYCODE_PAGE_UP -> { zap(-1); return true }
                KeyEvent.KEYCODE_CHANNEL_DOWN, KeyEvent.KEYCODE_PAGE_DOWN -> { zap(1); return true }
                KeyEvent.KEYCODE_DPAD_UP -> if (live && !controllerVisible && !panelShowing()) { zap(-1); return true }
                KeyEvent.KEYCODE_DPAD_DOWN -> if (live && !controllerVisible && !panelShowing()) { zap(1); return true }
                // TV en vivo: OK o ◀ abren la lista de canales; ▶ la cierra
                KeyEvent.KEYCODE_DPAD_CENTER, KeyEvent.KEYCODE_ENTER, KeyEvent.KEYCODE_DPAD_LEFT ->
                    if (panel != null && !controllerVisible && !panelShowing()) { openPanel(); return true }
                KeyEvent.KEYCODE_DPAD_RIGHT -> if (panelOpen && !portraitPanel() && panel?.hasFocus() == true && currentFocus is android.widget.ListView) { closePanel(); return true }
                KeyEvent.KEYCODE_BUTTON_Y -> { cycleResize(); return true }
                KeyEvent.KEYCODE_MENU, KeyEvent.KEYCODE_CAPTIONS, KeyEvent.KEYCODE_BUTTON_X, KeyEvent.KEYCODE_MEDIA_AUDIO_TRACK -> { showTracks(); return true }
                KeyEvent.KEYCODE_BUTTON_B, KeyEvent.KEYCODE_ESCAPE -> { if (controllerVisible) view.hideController() else finishWithResult(); return true }
                KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE, KeyEvent.KEYCODE_BUTTON_A -> if (!controllerVisible) {
                    player?.let { if (it.isPlaying) it.pause() else it.play() }
                    view.showController()
                    return true
                }
            }
        }
        return super.dispatchKeyEvent(event)
    }

    private fun finishWithResult() {
        val p = player
        WatchNext.update(this, current(), p, live)
        val item = current()
        val result = JSONObject()
            .put("id", item.optString("id"))
            .put("url", item.optString("url"))
            .put("index", index)
            .put("position", p?.currentPosition ?: 0)
            .put("duration", p?.duration?.takeIf { it > 0 } ?: 0)
            .put("live", live)
            .put("replaced", replacedBy)
            .put("favToggles", JSONArray(favToggles.toList()))
            .put("tracks", trackLog)
            .put("worked", worked)
            .put("wantNext", wantNext)
            .put("failed", failedAll && (p?.currentPosition ?: 0) < 5000)
        setResult(RESULT_OK, Intent().putExtra("result", result.toString()))
        finish()
    }

    private fun hideSystemBars() {
        WindowCompat.setDecorFitsSystemWindows(window, false)
        val c = WindowInsetsControllerCompat(window, window.decorView)
        c.hide(WindowInsetsCompat.Type.systemBars())
        c.systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
    }

    override fun onResume() {
        super.onResume()
        RemoteHub.setCurrent(this)
        hideSystemBars()
    }

    override fun onStop() {
        super.onStop()
        if (Build.VERSION.SDK_INT >= 24 && isInPictureInPictureMode) return
        player?.pause()
    }

    override fun onUserLeaveHint() {
        super.onUserLeaveHint()
        // Ventana pequeña al salir con Inicio (celular, tablet y Android TV que lo soporten)
        // En TV no: al salir con Inicio el video se pausa (no sigue sonando ni gastando internet en segundo plano)
        val tv = (getSystemService(UI_MODE_SERVICE) as android.app.UiModeManager).currentModeType == android.content.res.Configuration.UI_MODE_TYPE_TELEVISION
        if (!tv && Build.VERSION.SDK_INT >= 26 && player?.isPlaying == true && packageManager.hasSystemFeature(android.content.pm.PackageManager.FEATURE_PICTURE_IN_PICTURE)) {
            try { enterPictureInPictureMode(android.app.PictureInPictureParams.Builder().build()) } catch (_: Exception) {}
        }
    }

    override fun onPictureInPictureModeChanged(isInPictureInPictureMode: Boolean, newConfig: android.content.res.Configuration) {
        super.onPictureInPictureModeChanged(isInPictureInPictureMode, newConfig)
        // En la ventana pequeña no se muestran controles ni avisos
        view.useController = !isInPictureInPictureMode
        if (isInPictureInPictureMode) { view.hideController(); info.visibility = View.GONE; tracksBtn.visibility = View.GONE }
    }

    override fun onDestroy() {
        ui.removeCallbacksAndMessages(null)
        try { session?.release() } catch (_: Throwable) {}
        session = null
        player?.release()
        player = null
        super.onDestroy()
    }
}

/**
 * Favoritos marcados en el reproductor: se guardan al instante en el equipo (estado final, no "cambio"),
 * así no se pierden si Android cierra la app mientras ves (pasaba en TV box con poca memoria) o si se sale con Inicio.
 * La interfaz los toma con Android.takeFavs() y los aplica.
 */
fun saveFavPending(c: android.content.Context, id: String, on: Boolean, o: JSONObject) {
    try {
        val p = c.getSharedPreferences("favs", android.content.Context.MODE_PRIVATE)
        val all = try { JSONObject(p.getString("pending", "{}") ?: "{}") } catch (_: Exception) { JSONObject() }
        all.put(id, JSONObject().put("on", on).put("t", System.currentTimeMillis())
            .put("title", o.optString("title")).put("logo", o.optString("logo")).put("url", o.optString("url")))
        p.edit().putString("pending", all.toString()).commit()
    } catch (_: Exception) {}
}
