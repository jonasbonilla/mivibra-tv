package co.mivibra.tv

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioTrack
import android.os.Handler
import android.os.Looper
import android.widget.Toast
import com.k2fsa.sherpa.onnx.GenerationConfig
import com.k2fsa.sherpa.onnx.OfflineTts
import com.k2fsa.sherpa.onnx.OfflineTtsConfig
import com.k2fsa.sherpa.onnx.OfflineTtsKokoroModelConfig
import com.k2fsa.sherpa.onnx.OfflineTtsModelConfig
import com.k2fsa.sherpa.onnx.OfflineTtsSupertonicModelConfig
import com.k2fsa.sherpa.onnx.OfflineTtsVitsModelConfig
import java.io.File
import java.net.HttpURLConnection
import java.net.URL

/**
 * Voces naturales sin internet para el lector (sherpa-onnx): Supertonic 3 (seis narradores), Piper «Daniela» (acento argentino)
 * y las primeras de Kokoro («Santa», «Alex» y «Dora»), que solo se muestran a quien ya las tenía descargadas.
 * La voz se descarga una sola vez (de los modelos publicados por sherpa-onnx en GitHub) la primera vez que se usa.
 */
object NeuralTts {
    const val PREFIX = "MiVibra natural · "
    private class V(val label: String, val pack: String, val kokoro: Boolean, val model: String, val sid: Int, val mb: Int) { val sup get() = pack.contains("supertonic") }
    private const val SUP = "sherpa-onnx-supertonic-3-tts-int8-2026-05-11"
    private val VOICES = listOf(
        V("Tomás (hombre)", SUP, false, "", 8, 129),
        V("Lucía (mujer)", SUP, false, "", 0, 129),
        V("Mateo (hombre, expresivo)", SUP, false, "", 5, 129),
        V("Julián (hombre, voz grave)", SUP, false, "", 6, 129),
        V("Valeria (mujer, expresiva)", SUP, false, "", 1, 129),
        V("Marina (mujer, voz clara)", SUP, false, "", 3, 129),
        V("Santa (hombre)", "kokoro-int8-multi-lang-v1_0", true, "model.int8.onnx", 53, 130),
        V("Alex (hombre)", "kokoro-int8-multi-lang-v1_0", true, "model.int8.onnx", 29, 130),
        V("Dora (mujer)", "kokoro-int8-multi-lang-v1_0", true, "model.int8.onnx", 28, 130),
        V("Daniela (mujer, acento argentino)", "vits-piper-es_AR-daniela-high", false, "es_AR-daniela-high.onnx", 0, 110),
    )
    private const val BASE = "https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/"
    private val engines = HashMap<String, OfflineTts>()
    @Volatile private var token = 0
    @Volatile private var track: AudioTrack? = null
    @Volatile private var pending: ((Boolean, String?) -> Unit)? = null
    private val main = Handler(Looper.getMainLooper())
    // Un solo hilo genera la voz (el motor no es para varios a la vez); el párrafo siguiente se prepara mientras suena el actual
    private val gen = java.util.concurrent.Executors.newSingleThreadExecutor()
    private val ahead = java.util.Collections.synchronizedMap(object : LinkedHashMap<String, java.util.concurrent.Future<Clip>>() {
        override fun removeEldestEntry(e: MutableMap.MutableEntry<String, java.util.concurrent.Future<Clip>>?) = size > 4
    })
    private fun voiceOf(name: String): V { val label = name.removePrefix(PREFIX).substringBefore(" · se descarga"); return VOICES.firstOrNull { it.label == label } ?: VOICES[0] }
    private fun keyOf(v: V, text: String, rate: Double) = v.label + "|" + rate + "|" + lang + "|" + text
    private fun job(ctx: Context, v: V, text: String, rate: Double) = gen.submit(java.util.concurrent.Callable {
        download(ctx, v)
        val e = engine(ctx, v)
        if (!v.sup) e.generate(text = text, sid = v.sid, speed = rate.toFloat().coerceIn(0.5f, 2f)).let { tidy(it.samples, it.sampleRate, 1f) }
        else {
            // Muy rápido se come las palabras: se genera casi normal y el resto de la velocidad la pone el reproductor
            val sp = rate.toFloat().coerceIn(0.75f, 1.15f); val t0 = System.nanoTime()
            val a = e.generateWithConfig(text, GenerationConfig(sid = v.sid, speed = sp, numSteps = steps, extra = mapOf("lang" to lang)))
            // Si el equipo no alcanza a generar antes de que termine lo que suena, menos pasadas (sigue sonando natural)
            val took = (System.nanoTime() - t0) / 1e9; val dur = a.samples.size.toDouble() / a.sampleRate.coerceAtLeast(1)
            if (dur > 2) { if (took > dur * 0.7 / rate.coerceAtLeast(1.0) && steps > 5) steps-- else if (took < dur * 0.25 && steps < 8) steps++ }
            tidy(a.samples, a.sampleRate, (rate.toFloat() / sp).coerceIn(0.5f, 2.5f))
        }
    })
    private class Clip(val samples: FloatArray, val sampleRate: Int, val speed: Float)
    @Volatile private var steps = 8
    /** Idioma del libro (es, en, pt, fr…): lo pone el lector según el texto. */
    @Volatile var lang = "es"
    /** Silencio antes del próximo trozo (fin de frase, de párrafo, título…). */
    @Volatile var gap = 0
    @Volatile private var endedAt = 0L
    /** Quita el silencio de las puntas (medio segundo por lado: sonaba a frases sueltas) y empareja el volumen. */
    private fun tidy(x: FloatArray, sr: Int, speed: Float): Clip {
        if (x.isEmpty()) return Clip(x, sr, speed)
        val h = maxOf(1, sr / 100); var a = 0; var b = x.size
        fun loud(i: Int): Boolean { var m = 0f; for (k in i until minOf(i + h, x.size)) m = maxOf(m, kotlin.math.abs(x[k])); return m > 0.015f }
        while (a + h < b && !loud(a)) a += h
        while (b - h > a && !loud(b - h)) b -= h
        a = maxOf(0, a - sr / 40); b = minOf(x.size, b + sr / 20)
        val y = x.copyOfRange(a, b); var p = 0f; for (q in y) p = maxOf(p, kotlin.math.abs(q))
        val g = if (p > 0.02f) (0.85f / p).coerceIn(0.5f, 2.6f) else 1f
        val fade = minOf(sr / 100, y.size / 2)
        for (i in y.indices) y[i] = y[i] * g * (if (i < fade) i.toFloat() / fade else if (i >= y.size - fade) (y.size - i).toFloat() / fade else 1f)
        return Clip(y, sr, speed)
    }
    /** Preparar ya el siguiente párrafo (sin sonar) */
    fun prefetch(ctx: Context, text: String, rate: Double, name: String) {
        if (text.isBlank()) return
        val v = voiceOf(name); if (!ready(ctx, v)) return
        val k = keyOf(v, text, rate); if (ahead.containsKey(k)) return
        ahead[k] = job(ctx, v, text, rate)
    }

    private fun root(ctx: Context) = File(ctx.filesDir, "voces")
    private fun ready(ctx: Context, v: V) = File(File(root(ctx), v.pack), ".ok").exists()

    fun names(ctx: Context): List<String> = VOICES.filter { !it.kokoro || ready(ctx, it) }.map { PREFIX + it.label + if (ready(ctx, it)) "" else " · se descarga (${it.mb} MB)" }

    private fun toast(ctx: Context, t: String) = main.post { Toast.makeText(ctx.applicationContext, t, Toast.LENGTH_SHORT).show() }

    @Synchronized private fun download(ctx: Context, v: V) {
        if (ready(ctx, v)) return
        val dir = root(ctx); dir.mkdirs()
        val tmp = File(ctx.cacheDir, v.pack + ".tar.bz2")
        toast(ctx, "Descargando la voz ${v.label.substringBefore(" (")} (${v.mb} MB)… solo esta vez")
        var u = URL(BASE + v.pack + ".tar.bz2"); var c: HttpURLConnection
        var hops = 0
        while (true) {
            c = u.openConnection() as HttpURLConnection
            c.instanceFollowRedirects = false; c.connectTimeout = 20000; c.readTimeout = 60000
            val code = c.responseCode
            if (code in 300..399 && hops++ < 6) { u = URL(u, c.getHeaderField("Location")); c.disconnect(); continue }
            if (code != 200) throw IllegalStateException("No se pudo descargar la voz (respuesta $code)")
            break
        }
        val total = c.contentLengthLong; var got = 0L; var last = 0
        c.inputStream.use { ins -> tmp.outputStream().use { os ->
            val buf = ByteArray(256 * 1024)
            while (true) { val n = ins.read(buf); if (n < 0) break; os.write(buf, 0, n); got += n
                if (total > 0) { val p = (got * 100 / total).toInt(); if (p >= last + 20) { last = p; toast(ctx, "Voz ${v.label.substringBefore(" (")}: $p%") } } }
        } }
        toast(ctx, "Preparando la voz…")
        val bz = org.apache.commons.compress.compressors.bzip2.BZip2CompressorInputStream(tmp.inputStream().buffered(1 shl 16))
        org.apache.commons.compress.archivers.tar.TarArchiveInputStream(bz).use { tar ->
            while (true) {
                val e = tar.nextTarEntry ?: break
                val out = File(dir, e.name)
                if (!out.canonicalPath.startsWith(dir.canonicalPath)) continue
                if (e.isDirectory) { out.mkdirs(); continue }
                out.parentFile?.mkdirs(); out.outputStream().use { tar.copyTo(it, 1 shl 16) }
            }
        }
        tmp.delete()
        File(File(dir, v.pack), ".ok").writeText("1")
    }

    @Synchronized private fun engine(ctx: Context, v: V): OfflineTts {
        engines[v.pack]?.let { return it }
        // Una sola voz en memoria: al cambiar se suelta la anterior
        engines.values.forEach { try { it.release() } catch (_: Throwable) {} }; engines.clear()
        val d = File(root(ctx), v.pack).absolutePath
        val threads = maxOf(2, minOf(4, Runtime.getRuntime().availableProcessors() / 2))
        val model = if (v.sup) OfflineTtsModelConfig(
            supertonic = OfflineTtsSupertonicModelConfig(durationPredictor = "$d/duration_predictor.int8.onnx", textEncoder = "$d/text_encoder.int8.onnx", vectorEstimator = "$d/vector_estimator.int8.onnx",
                vocoder = "$d/vocoder.int8.onnx", ttsJson = "$d/tts.json", unicodeIndexer = "$d/unicode_indexer.bin", voiceStyle = "$d/voice.bin"),
            numThreads = threads, debug = false, provider = "cpu")
        else if (v.kokoro) OfflineTtsModelConfig(
            kokoro = OfflineTtsKokoroModelConfig(model = "$d/${v.model}", voices = "$d/voices.bin", tokens = "$d/tokens.txt",
                dataDir = "$d/espeak-ng-data", lexicon = "$d/lexicon-us-en.txt", lang = "es-419"),
            numThreads = threads, debug = false, provider = "cpu")
        else OfflineTtsModelConfig(
            vits = OfflineTtsVitsModelConfig(model = "$d/${v.model}", tokens = "$d/tokens.txt", dataDir = "$d/espeak-ng-data"),
            numThreads = threads, debug = false, provider = "cpu")
        val t = OfflineTts(config = OfflineTtsConfig(model = model))
        engines[v.pack] = t
        return t
    }

    fun speak(ctx: Context, id: String, text: String, rate: Double, name: String, done: (Boolean, String?) -> Unit) {
        val v = voiceOf(name)
        stop()
        val my = ++token
        pending = done
        try {
            val k = keyOf(v, text, rate)
            val f = ahead.remove(k) ?: job(ctx, v, text, rate)
            val a = f.get()
            if (my != token) return
            val s = a.samples
            if (s.isEmpty()) { finish(my, true, null); return }
            // La pausa cuenta desde que terminó lo anterior
            val until = endedAt + gap; gap = 0
            while (my == token && System.currentTimeMillis() < until) Thread.sleep(minOf(20L, maxOf(1L, until - System.currentTimeMillis())))
            if (my != token) return
            val minBuf = AudioTrack.getMinBufferSize(a.sampleRate, AudioFormat.CHANNEL_OUT_MONO, AudioFormat.ENCODING_PCM_FLOAT)
            val tr = AudioTrack.Builder()
                .setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build())
                .setAudioFormat(AudioFormat.Builder().setEncoding(AudioFormat.ENCODING_PCM_FLOAT).setSampleRate(a.sampleRate).setChannelMask(AudioFormat.CHANNEL_OUT_MONO).build())
                .setBufferSizeInBytes(maxOf(minBuf, 4 * a.sampleRate)).setTransferMode(AudioTrack.MODE_STREAM).build()
            if (kotlin.math.abs(a.speed - 1f) > 0.02f) try { tr.playbackParams = tr.playbackParams.setSpeed(a.speed).setPitch(1f) } catch (_: Throwable) {}
            track = tr
            tr.play()
            var off = 0
            while (off < s.size && my == token) { val n = tr.write(s, off, minOf(8192, s.size - off), AudioTrack.WRITE_BLOCKING); if (n <= 0) break; off += n }
            // esperar a que suene lo que quedó en el búfer
            val t0 = System.currentTimeMillis(); val maxMs = (s.size * 1000L / a.sampleRate / minOf(1f, a.speed)).toLong() + 3000
            while (my == token && tr.playbackHeadPosition < s.size && System.currentTimeMillis() - t0 < maxMs) Thread.sleep(40)
            try { tr.stop(); tr.release() } catch (_: Exception) {}
            if (track === tr) track = null
            endedAt = System.currentTimeMillis()
            finish(my, true, null)
        } catch (e: Throwable) {
            val c = if (e is java.util.concurrent.ExecutionException) e.cause ?: e else e
            finish(my, false, c.message ?: "No se pudo leer con esta voz")
        }
    }

    private fun finish(my: Int, ok: Boolean, err: String?) {
        if (my != token) return
        val d = pending; pending = null; d?.invoke(ok, err)
    }

    fun stop() {
        token++
        val d = pending; pending = null
        try { track?.let { it.pause(); it.flush(); it.stop(); it.release() } } catch (_: Exception) {}
        track = null
        d?.invoke(false, "interrupted")
    }
}
