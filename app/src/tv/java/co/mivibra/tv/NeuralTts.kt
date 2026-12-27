package co.mivibra.tv

import android.content.Context

/** En la versión de TV no van las voces naturales (pesan mucho): solo las del sistema y las de Google. */
object NeuralTts {
    const val PREFIX = "MiVibra natural · "
    @Volatile var lang = "es"
    @Volatile var gap = 0
    fun names(ctx: Context): List<String> = emptyList()
    fun speak(ctx: Context, id: String, text: String, rate: Double, name: String, done: (Boolean, String?) -> Unit) { done(false, "Las voces naturales solo están en la app del celular") }
    fun stop() {}
    fun prefetch(ctx: Context, text: String, rate: Double, name: String) {}
}
