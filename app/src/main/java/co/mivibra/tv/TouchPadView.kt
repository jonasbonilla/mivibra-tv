package co.mivibra.tv

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import android.view.HapticFeedbackConstants
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.View
import kotlin.math.hypot
import kotlin.math.min

/**
 * Controles táctiles nativos sobre el juego: joystick (también cruceta), A B X Y, L1 R1 L2 R2,
 * SELECT, START y botón de menú. Admite varios dedos a la vez.
 */
@SuppressLint("ViewConstructor")
class TouchPadView(
    context: Context,
    private val onKey: (keyCode: Int, down: Boolean) -> Unit,
    private val onStick: (x: Float, y: Float) -> Unit,
    private val onMenu: () -> Unit
) : View(context) {
    // ---- Ajustes (menú › Ajustar controles en pantalla): cruceta o palanca, tamaño, transparencia y posición ----
    private val sp = context.getSharedPreferences("mandos", Context.MODE_PRIVATE)
    var dpadMode = sp.getBoolean("tp_dpad", false); private set
    private var scale = sp.getFloat("tp_scale", 1f)
    private var alphaF = sp.getFloat("tp_alpha", 1f)
    private val groups = listOf("stick", "face", "lt", "rt", "mid")
    private val off = HashMap<String, FloatArray>().also { m -> groups.forEach { g -> m[g] = floatArrayOf(sp.getFloat("tp_ox_$g", 0f), sp.getFloat("tp_oy_$g", 0f)) } }
    var editing = false; private set
    var onEditDone: (() -> Unit)? = null
    private var dragGroup: String? = null
    private var dragX = 0f
    private var dragY = 0f
    private var dpadDir = 0   // bits: 1 arriba, 2 abajo, 4 izquierda, 8 derecha

    fun setDpad(on: Boolean) { releaseAll(); dpadMode = on; sp.edit().putBoolean("tp_dpad", on).apply(); invalidate() }
    fun setScale(f: Float) { scale = f; sp.edit().putFloat("tp_scale", f).apply(); relayout() }
    fun setOpacity(f: Float) { alphaF = f; sp.edit().putFloat("tp_alpha", f).apply(); invalidate() }
    fun startEdit() { releaseAll(); editing = true; relayout() }
    fun reset() {
        val e = sp.edit(); groups.forEach { g -> off[g] = floatArrayOf(0f, 0f); e.remove("tp_ox_$g").remove("tp_oy_$g") }
        e.remove("tp_scale").remove("tp_alpha").remove("tp_dpad").apply(); scale = 1f; alphaF = 1f; dpadMode = false; relayout()
    }
    private fun a(v: Int) = (v * alphaF).toInt().coerceIn(0, 255)
    private fun relayout() { if (width > 0) onSizeChanged(width, height, width, height); invalidate() }
    private fun groupOf(b: Btn) = when (b.label) { "A", "B", "X", "Y" -> "face"; "L1", "L2" -> "lt"; "R1", "R2" -> "rt"; else -> "mid" }
    private fun groupRect(g: String): RectF {
        if (g == "stick") return RectF(stickCx - stickR, stickCy - stickR, stickCx + stickR, stickCy + stickR)
        val r = RectF(); buttons.filter { groupOf(it) == g }.forEach { if (r.isEmpty) r.set(it.r) else r.union(it.r) }; return r
    }

    private class Btn(val label: String, val code: Int, val round: Boolean) {
        val r = RectF()
        var pressed = false
    }

    private val buttons = listOf(
        Btn("A", KeyEvent.KEYCODE_BUTTON_A, true),
        Btn("B", KeyEvent.KEYCODE_BUTTON_B, true),
        Btn("X", KeyEvent.KEYCODE_BUTTON_X, true),
        Btn("Y", KeyEvent.KEYCODE_BUTTON_Y, true),
        Btn("L1", KeyEvent.KEYCODE_BUTTON_L1, false),
        Btn("R1", KeyEvent.KEYCODE_BUTTON_R1, false),
        Btn("L2", KeyEvent.KEYCODE_BUTTON_L2, false),
        Btn("R2", KeyEvent.KEYCODE_BUTTON_R2, false),
        Btn("SELECT", KeyEvent.KEYCODE_BUTTON_SELECT, false),
        Btn("START", KeyEvent.KEYCODE_BUTTON_START, false)
    )
    private val menuRect = RectF()

    private var stickCx = 0f
    private var stickCy = 0f
    private var stickR = 0f
    private var knobX = 0f
    private var knobY = 0f
    private var stickPointer = -1
    private val owner = HashMap<Int, Btn>()   // dedo -> botón presionado
    private var menuPointer = -1

    private val fill = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.FILL }
    private val stroke = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; color = Color.argb(150, 255, 255, 255) }
    private val text = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.WHITE; textAlign = Paint.Align.CENTER; isFakeBoldText = true }
    private val accent = Color.rgb(255, 105, 0)

    init {
        isHapticFeedbackEnabled = true
        isFocusable = false
    }

    override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
        val u0 = min(w, h).toFloat()
        val u = u0 * scale
        stroke.strokeWidth = u0 * 0.006f
        text.textSize = u * 0.045f
        // Joystick a la izquierda
        stickR = u * 0.17f
        stickCx = w * 0.15f + stickR * 0.2f
        stickCy = h - stickR - u * 0.08f
        knobX = stickCx; knobY = stickCy
        // A B X Y en rombo a la derecha
        val br = u * 0.075f
        val cx = w - u * 0.27f
        val cy = h - u * 0.30f
        val gap = br * 1.45f
        // Como un mando de Xbox (igual que los mandos físicos en Android): A abajo, B derecha, X izquierda, Y arriba
        place("A", cx, cy + gap, br)
        place("B", cx + gap, cy, br)
        place("X", cx - gap, cy, br)
        place("Y", cx, cy - gap, br)
        // Gatillos arriba
        val sw = u * 0.20f
        val sh = u * 0.085f
        val m = u * 0.04f
        rect("L1", m, m + sh + m * 0.4f, sw, sh)
        rect("L2", m, m, sw, sh)
        rect("R1", w - m - sw, m + sh + m * 0.4f, sw, sh)
        rect("R2", w - m - sw, m, sw, sh)
        // SELECT y START abajo al centro
        val pw = u * 0.18f
        val ph = u * 0.07f
        rect("SELECT", w / 2f - pw - m * 0.3f, h - ph - m * 0.6f, pw, ph)
        rect("START", w / 2f + m * 0.3f, h - ph - m * 0.6f, pw, ph)
        // Menú arriba al centro
        val mw = u * 0.11f
        menuRect.set(w / 2f - mw / 2, m * 0.6f, w / 2f + mw / 2, m * 0.6f + mw * 0.6f)
        // Lo que moviste de lugar
        val o = off["stick"]!!; stickCx += o[0] * w; stickCy += o[1] * h; knobX = stickCx; knobY = stickCy
        for (b in buttons) { val oo = off[groupOf(b)]!!; b.r.offset(oo[0] * w, oo[1] * h) }
        if (editing) { val mw2 = u0 * 0.22f; menuRect.set(w / 2f - mw2 / 2, u0 * 0.024f, w / 2f + mw2 / 2, u0 * 0.024f + u0 * 0.075f) }
    }

    private fun btn(l: String) = buttons.first { it.label == l }
    private fun place(l: String, x: Float, y: Float, r: Float) { btn(l).r.set(x - r, y - r, x + r, y + r) }
    private fun rect(l: String, x: Float, y: Float, w: Float, h: Float) { btn(l).r.set(x, y, x + w, y + h) }

    override fun onDraw(c: Canvas) {
        stroke.color = Color.argb(a(150), 255, 255, 255); text.alpha = a(255)
        if (dpadMode) {
            // Cruceta: 4 brazos; se ilumina la dirección presionada
            val t = stickR * 0.36f
            val arms = listOf(1 to RectF(stickCx - t, stickCy - stickR, stickCx + t, stickCy - t), 2 to RectF(stickCx - t, stickCy + t, stickCx + t, stickCy + stickR),
                4 to RectF(stickCx - stickR, stickCy - t, stickCx - t, stickCy + t), 8 to RectF(stickCx + t, stickCy - t, stickCx + stickR, stickCy + t))
            fill.color = Color.argb(a(70), 255, 255, 255); c.drawRect(stickCx - t, stickCy - t, stickCx + t, stickCy + t, fill)
            for ((bit, r) in arms) {
                fill.color = if (dpadDir and bit != 0) Color.argb(a(210), 255, 105, 0) else Color.argb(a(70), 255, 255, 255)
                c.drawRoundRect(r, t * 0.25f, t * 0.25f, fill); c.drawRoundRect(r, t * 0.25f, t * 0.25f, stroke)
            }
        } else {
            // Joystick
            fill.color = Color.argb(a(60), 255, 255, 255)
            c.drawCircle(stickCx, stickCy, stickR, fill)
            c.drawCircle(stickCx, stickCy, stickR, stroke)
            fill.color = if (stickPointer >= 0) Color.argb(a(200), 255, 105, 0) else Color.argb(a(130), 255, 255, 255)
            c.drawCircle(knobX, knobY, stickR * 0.42f, fill)
        }
        // Botones
        for (b in buttons) {
            fill.color = if (b.pressed) Color.argb(a(210), Color.red(accent), Color.green(accent), Color.blue(accent)) else Color.argb(a(70), 255, 255, 255)
            if (b.round) {
                c.drawCircle(b.r.centerX(), b.r.centerY(), b.r.width() / 2, fill)
                c.drawCircle(b.r.centerX(), b.r.centerY(), b.r.width() / 2, stroke)
            } else {
                val rr = b.r.height() / 2
                c.drawRoundRect(b.r, rr, rr, fill)
                c.drawRoundRect(b.r, rr, rr, stroke)
            }
            val size = text.textSize
            if (b.label.length > 2) text.textSize = size * 0.7f
            c.drawText(b.label, b.r.centerX(), b.r.centerY() - (text.descent() + text.ascent()) / 2, text)
            text.textSize = size
        }
        if (editing) {
            // Modo mover: cada grupo con su recuadro y el botón Listo arriba
            val dash = Paint(stroke).apply { color = Color.rgb(255, 105, 0); pathEffect = android.graphics.DashPathEffect(floatArrayOf(18f, 12f), 0f); strokeWidth = stroke.strokeWidth * 1.6f }
            for (g in groups) { val r = groupRect(g); r.inset(-14f, -14f); c.drawRoundRect(r, 24f, 24f, dash) }
            fill.color = Color.rgb(255, 105, 0); val rr0 = menuRect.height() / 2; c.drawRoundRect(menuRect, rr0, rr0, fill)
            val ts = text.textSize; text.textSize = menuRect.height() * 0.45f; text.alpha = 255
            c.drawText("Listo", menuRect.centerX(), menuRect.centerY() - (text.descent() + text.ascent()) / 2, text); text.textSize = ts
            text.textSize = ts * 0.8f; c.drawText("Arrastra los grupos de botones a donde te queden cómodos", width / 2f, menuRect.bottom + ts * 1.6f, text); text.textSize = ts
            return
        }
        // Menú (≡)
        fill.color = Color.argb(a(if (menuPointer >= 0) 200 else 70), 255, 255, 255)
        val rr = menuRect.height() / 2
        c.drawRoundRect(menuRect, rr, rr, fill)
        c.drawRoundRect(menuRect, rr, rr, stroke)
        val lx1 = menuRect.centerX() - menuRect.width() * 0.22f
        val lx2 = menuRect.centerX() + menuRect.width() * 0.22f
        for (i in -1..1) {
            val y = menuRect.centerY() + i * menuRect.height() * 0.2f
            c.drawLine(lx1, y, lx2, y, stroke)
        }
    }

    private fun hit(x: Float, y: Float): Btn? {
        // Zona un poco más grande que el dibujo para que sea fácil acertar
        return buttons.firstOrNull { b ->
            val pad = b.r.height() * 0.25f
            x >= b.r.left - pad && x <= b.r.right + pad && y >= b.r.top - pad && y <= b.r.bottom + pad
        }
    }

    private fun inStickZone(x: Float, y: Float) = hit(x, y) == null && (hypot(x - stickCx, y - stickCy) < stickR * 1.8f || (off["stick"]!!.all { it == 0f } && x < width * 0.45f && y > height * 0.3f))

    private fun moveStick(x: Float, y: Float) {
        if (dpadMode) {
            val dx = x - stickCx; val dy = y - stickCy
            var d = 0
            if (hypot(dx, dy) > stickR * 0.22f) {
                // 8 direcciones (también diagonales)
                val ang = Math.toDegrees(Math.atan2(dy.toDouble(), dx.toDouble()))
                val sec = (((ang + 360 + 22.5) % 360) / 45).toInt()
                d = when (sec) { 0 -> 8; 1 -> 8 or 2; 2 -> 2; 3 -> 2 or 4; 4 -> 4; 5 -> 4 or 1; 6 -> 1; else -> 1 or 8 }
            }
            if (d != dpadDir) {
                if (d != 0) performHapticFeedback(HapticFeedbackConstants.VIRTUAL_KEY)
                dpadDir = d
                onStick(if (d and 8 != 0) 1f else if (d and 4 != 0) -1f else 0f, if (d and 2 != 0) 1f else if (d and 1 != 0) -1f else 0f)
            }
            return
        }
        var dx = x - stickCx
        var dy = y - stickCy
        val d = hypot(dx, dy)
        if (d > stickR) { dx = dx / d * stickR; dy = dy / d * stickR }
        knobX = stickCx + dx; knobY = stickCy + dy
        onStick(dx / stickR, dy / stickR)
    }

    private fun press(pointer: Int, b: Btn?) {
        val old = owner[pointer]
        if (old === b) return
        if (old != null) { old.pressed = owner.filter { it.key != pointer }.values.any { it === old }; if (!old.pressed) onKey(old.code, false) }
        if (b != null) {
            owner[pointer] = b
            if (!b.pressed) { b.pressed = true; onKey(b.code, true); performHapticFeedback(HapticFeedbackConstants.VIRTUAL_KEY) }
        } else owner.remove(pointer)
    }

    @SuppressLint("ClickableViewAccessibility")
    override fun onTouchEvent(e: MotionEvent): Boolean {
        if (editing) {
            val x = e.x; val y = e.y
            when (e.actionMasked) {
                MotionEvent.ACTION_DOWN -> {
                    if (menuRect.contains(x, y)) { editing = false; dragGroup = null
                        val ed = sp.edit(); groups.forEach { g -> ed.putFloat("tp_ox_$g", off[g]!![0]).putFloat("tp_oy_$g", off[g]!![1]) }; ed.apply()
                        relayout(); onEditDone?.invoke(); return true }
                    dragGroup = groups.firstOrNull { val r = groupRect(it); r.inset(-30f, -30f); r.contains(x, y) }; dragX = x; dragY = y
                }
                MotionEvent.ACTION_MOVE -> dragGroup?.let { g ->
                    val o = off[g]!!; o[0] += (x - dragX) / width; o[1] += (y - dragY) / height; dragX = x; dragY = y
                    // que no se salga de la pantalla
                    relayout(); val r = groupRect(g)
                    if (r.left < 0) o[0] -= r.left / width; if (r.right > width) o[0] -= (r.right - width) / width
                    if (r.top < 0) o[1] -= r.top / height; if (r.bottom > height) o[1] -= (r.bottom - height) / height
                    relayout()
                }
                MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> dragGroup = null
            }
            invalidate(); return true
        }
        when (e.actionMasked) {
            MotionEvent.ACTION_DOWN, MotionEvent.ACTION_POINTER_DOWN -> {
                val i = e.actionIndex
                val id = e.getPointerId(i)
                val x = e.getX(i)
                val y = e.getY(i)
                when {
                    menuRect.contains(x, y) -> menuPointer = id
                    stickPointer < 0 && inStickZone(x, y) -> { stickPointer = id; moveStick(x, y); performHapticFeedback(HapticFeedbackConstants.VIRTUAL_KEY) }
                    else -> press(id, hit(x, y))
                }
            }
            MotionEvent.ACTION_MOVE -> {
                for (i in 0 until e.pointerCount) {
                    val id = e.getPointerId(i)
                    if (id == stickPointer) moveStick(e.getX(i), e.getY(i))
                    else if (id != menuPointer && owner.containsKey(id)) press(id, hit(e.getX(i), e.getY(i)))
                }
            }
            MotionEvent.ACTION_UP, MotionEvent.ACTION_POINTER_UP, MotionEvent.ACTION_CANCEL -> {
                val all = e.actionMasked == MotionEvent.ACTION_CANCEL
                val ids = if (all) (0 until e.pointerCount).map { e.getPointerId(it) } else listOf(e.getPointerId(e.actionIndex))
                for (id in ids) {
                    if (id == stickPointer) { stickPointer = -1; knobX = stickCx; knobY = stickCy; dpadDir = 0; onStick(0f, 0f) }
                    if (id == menuPointer) { menuPointer = -1; if (!all) onMenu() }
                    press(id, null)
                }
            }
        }
        invalidate()
        return true
    }

    /** Suelta todo (al ocultar los controles o abrir el menú). */
    fun releaseAll() {
        owner.keys.toList().forEach { press(it, null) }
        if (stickPointer >= 0) { stickPointer = -1; knobX = stickCx; knobY = stickCy; dpadDir = 0; onStick(0f, 0f) }
        menuPointer = -1
        invalidate()
    }
}
