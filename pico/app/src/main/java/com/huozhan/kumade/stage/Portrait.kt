package com.huozhan.kumade.stage

import com.huozhan.kumade.gesture.HandFrame
import com.huozhan.kumade.gesture.Side
import com.huozhan.kumade.script.GestureKind
import com.huozhan.kumade.audio.AudioCues
import com.huozhan.kumade.gesture.Vec3
import com.huozhan.kumade.stage.Geo.add
import com.huozhan.kumade.stage.Geo.at
import com.huozhan.kumade.stage.Geo.euler
import com.huozhan.kumade.stage.Geo.pos
import com.huozhan.kumade.stage.Geo.rgb
import com.huozhan.kumade.stage.Geo.scale
import com.huozhan.kumade.tour.TourStore
import com.huozhan.kumade.tour.TourUi
import kotlin.math.sin
import kotlin.math.cos
import kotlin.math.PI

/** 两张画都与视线齐平。动作在身前完成，不要求触碰墙面。 */
class Portrait(id: String, slots: ModelSlots) {
    private val white = id == "min"
    private val group = Geo.group("gallery.$id")
    val station = StationProps(id, group).apply { standOff = 1.27f }
    private val width = 0.8f * (if (white) 572f / 893 else 960f / 1283)
    private val art = Geo.picture("print.$id", width, 0.8f, slots.texture("gallery/$id.jpg"), rgb(0xFFF2D4))
    private val cat = Props.cat(id, rgb(if (white) 0xFFF3D9 else 0x211E22), rgb(0xCA9952),
        slots, "cat.$id", if (white) 0.235f else 0.34f)
    private val moth = Geo.group("butterfly")
    private val aureole = Geo.group("poster.halo")
    private val shadow = Geo.sphere("shadow", 0.105f, rgb(0x100B0A), 0.36f)
        .at(Vec3(0f, -0.399f, 0.22f), scale = Vec3(1.12f, 0.012f, 1.1f))
    private val contactShade = Geo.sphere("shadow.contact", 0.078f, rgb(0x140D09), 0.46f)
    private val wings = listOf(-1f, 1f).map { sign ->
        Geo.group("wing").add(
            Geo.sphere("upper", 0.031f, rgb(0xED862B)).at(Vec3(sign * 0.028f, 0.017f, 0f),
                scale = Vec3(1f, 0.77f, 0.09f)),
            Geo.sphere("lower", 0.021f, rgb(0xB04922)).at(Vec3(sign * 0.019f, -0.014f, 0f),
                scale = Vec3(1f, 0.86f, 0.12f))
        )
    }
    private var launched: Double? = null
    private val animator = CatAnimator.attach(slots.context, "cat.$id", cat)
    private var palmSide: Side? = null
    private var pawX = 0f
    private var lastTime = 0f
    private var nextLook = 0.9f
    private var lastLook = ""
    private val demoLanding = Vec3(0.11f, -0.05f, 0.61f)
    private var landing = demoLanding
    private var lastSeen = 0f

    init {
        group.add(
            Geo.box("frame", Vec3(width + 0.042f, 0.842f, 0.04f), rgb(0x281C1B)).at(Vec3(0f, 0f, -0.025f)),
            Geo.box("trim", Vec3(width + 0.009f, 0.809f, 0.004f), rgb(0xC79A56)).at(Vec3(0f, 0f, -0.003f)),
            Geo.picture("mat", width, 0.8f, galleryMat(white), rgb(if (white) 0x2B4946 else 0xB54127))
                .first.at(Vec3(0f, 0f, 0.001f)),
            art.first.at(Vec3(0f, 0f, 0.009f)), shadow, contactShade,
            Geo.box("ledge", Vec3(width + 0.05f, 0.025f, 0.42f), rgb(if (white) 0x24423D else 0xBB7044)).at(Vec3(0f, -0.413f, 0.19f)),
            cat
        )
        if (white) {
            group.addChild(moth.add(wings[0], wings[1],
                Geo.sphere("body", 0.005f, rgb(0x362216)).at(Vec3.ZERO, scale = Vec3(1f, 4f, 1f))))
        } else {
            // 海报上猫头后的细金线。外圈连成一笔，内圈留断口。
            for (i in 0 until 48) {
                val a = i * PI.toFloat() / 24f
                val radial = Vec3(cos(a), sin(a), 0f)
                val turn = Vec3(0f, 0f, i * 7.5f)
                aureole.add(Geo.box("halo.rim", Vec3(0.002f, 0.015f, 0.001f), rgb(0xE6AF68))
                    .at(radial * 0.109f, turn))
                if (i % 2 == 0) aureole.add(Geo.box("halo.mark", Vec3(0.012f, 0.002f, 0.001f), rgb(0xE6AF68))
                    .at(radial * 0.097f, turn))
            }
            group.add(aureole)
        }
        station.reset = {
            launched = null
            lastTime = 0f
            lastSeen = 0f
            palmSide = null
            shadow.enabled = false
            contactShade.enabled = false
            nextLook = 0.9f
            lastLook = ""
            animator?.rest()
            cat.enabled = false
            aureole.enabled = false
            moth.enabled = false
            art.second.setOpacity(1f)
            landing = demoLanding
            if (white) TourStore.hub.palmUp.reset()
        }
    }

    fun update(scene: StageScene, ui: TourUi, now: Double, frame: HandFrame?) {
        if (launched == null && (ui.beatId == "noir-reach" || ui.beatId == "min-palm")) {
            launched = now
            val kind = if (white) GestureKind.PALM_UP else GestureKind.REACH
            palmSide = TourStore.lastGesture.value?.takeIf {
                ui.playMode.isEmpty() && it.kind == kind && now - it.t in 0.0..1.5
            }?.side
            pawX = 0f
            TourStore.log("出画 ${station.id}")
        }
        val t = launched?.let { (now - it).toFloat() } ?: 0f
        val hand = frame?.takeIf { now - it.t in 0.0..0.25 }?.hands
            ?.firstOrNull { it.side == palmSide }?.palm?.let { scene.toLocal(group, it) }
        if (!white && t < 0.55f && hand != null) {
            val dt = (t - lastTime).coerceIn(0f, 0.08f)
            pawX += (hand.x.coerceIn(-0.13f, 0.13f) - pawX) * (1f - kotlin.math.exp(-11f * dt))
        }
        val phase = if (white) ((t - 0.25f) / 1.04f).coerceIn(0f, 1f) else (t / 0.82f).coerceIn(0f, 1f)
        val fade = (t / 0.42f).coerceIn(0f, 1f)
        val back = if (white) 0f else ((t - 5f) / 0.75f).coerceIn(0f, 1f)
        val u = phase * (1f - back)
        val amount = u * u * (3 - 2 * u)
        // 立体猫落地时让原画完全退场，回画时再显现。
        art.second.setOpacity(1f - fade * (1f - back))
        cat.enabled = amount > 0f
        shadow.enabled = amount > 0.66f
        contactShade.enabled = amount > 0.92f
        if (cat.enabled) {
            val arc = 4f * amount * (1f - amount)
            val x = if (white) 0.01f else -0.09f * (1f - amount) + pawX * amount
            val height = if (white) -0.18f - 0.22f * amount else -0.16f - 0.24f * amount + 0.095f * arc
            val contact = ((amount - 0.66f) / 0.34f).coerceIn(0f, 1f)
            shadow.pos = Vec3(x, -0.399f, 0.025f + 0.203f * amount)
            shadow.scale(Vec3((if (white) 1.28f else 1f) * contact, 0.012f,
                (if (white) 1.54f else 0.87f) * contact))
            if (contactShade.enabled) {
                val footprint = ((amount - 0.92f) / 0.08f).coerceIn(0f, 1f)
                contactShade.at(Vec3(x + if (white) 0f else 0.018f, -0.398f, 0.245f),
                    scale = Vec3(footprint * (if (white) 1.18f else 0.83f), 0.009f, footprint * 0.74f))
            }
            cat.at(Vec3(x, height, 0.025f + 0.203f * amount),
                Vec3(if (white) -6f * arc else 10f * arc, 0f, 0f), Vec3(amount, amount, amount))
            if (!white) respond(t, hand?.let { it.x - x })
        }
        if (!white) {
            aureole.enabled = amount > 0.02f
            val ink = Vec3(-0.017f, 0.255f, 0.012f)
            val head = Vec3(pawX + 0.069f, -0.108f, 0.18f)
            aureole.at(ink + (head - ink) * amount, Vec3(0f, 0f, -30f * amount))
            return
        }

        // 只认触发手。短遮挡保持落点，持续丢手时逐渐飞回画前盘旋。
        if (hand != null) lastSeen = t
        val hover = if (palmSide == null) 0f else lostHandLift(t - lastSeen)
        if (t > 0f && t < 3.62f) {
            val target = if (hand != null) hand + Vec3(0f, 0.04f, 0f)
                else landing + (demoLanding + Vec3(0f, 0.055f, 0f) - landing) * hover
            val dt = (t - lastTime).coerceIn(0f, 0.06f)
            landing += (target - landing) * (1f - kotlin.math.exp(-(if (hand == null) 4f else 14f) * dt))
        }
        moth.enabled = t > 0f
        val out = (t / 2.15f).coerceIn(0f, 1f)
        val flight = out * out * (3f - 2f * out)
        val start = Vec3(0.154f, 0.26f, 0.02f)
        val perch = Vec3(0.045f, -0.183f, 0.343f)
        val home = ((t - 3.62f) / 1.46f).coerceIn(0f, 1f)
        val fold = home * home * (3 - 2 * home)
        val position = start + (landing - start) * flight + (perch - landing) * fold +
            Vec3(-0.23f * sin(4.71f * out) * sin(3.14f * out), 0.12f * sin(3.14f * home), 0f)
        val size = 0.48f + 0.24f * flight
        moth.at(position, scale = Vec3(size, size, size))
        val beat = sin(t * 16f) * (1f - 0.92f * flight + 0.92f * sin(home * PI.toFloat()) +
            0.53f * hover * flight * (1f - home)).coerceAtMost(1f)
        wings[0].euler(0f, 32f * beat, 0f)
        wings[1].euler(0f, -32f * beat, 0f)
        if (cat.enabled) respond(t, moth.pos.x - cat.pos.x)
    }

    private fun respond(t: Float, offset: Float?) {
        animator?.update(t)
        fun crossed(at: Float) = lastTime < at && t >= at
        fun sound(id: String) {
            if (!Fx.soundAt(cat, id)) AudioCues.sfx(id)
        }
        if (crossed(if (white) 1.09f else 0.62f)) animator?.play("settle")
        if (!white && crossed(0.82f)) sound("cat-land")
        // 只在方向明显改变时切换。最后一段留给眨眼或蝴蝶落下。
        if (t >= nextLook && t < (if (white) 4.6f else 2.75f)) {
            val look = lookAt(offset, lastLook)
            if (look != lastLook) {
                animator?.play(look)
                lastLook = look
                nextLook = t + 0.62f
            }
        }
        if (crossed(if (white) 5.05f else 2.8f)) {
            animator?.play(if (white) "tickle" else "trust")
            animator?.play("flick")
            sound("purr")
            TourStore.log(if (white) "蝴蝶落下，白猫抖耳" else "黑猫慢眨眼")
        }
        lastTime = t
    }
}
