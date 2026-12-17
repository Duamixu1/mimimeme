package com.huozhan.kumade.stage

import com.huozhan.kumade.audio.AudioCues
import com.huozhan.kumade.gesture.GestureEvent
import com.huozhan.kumade.gesture.HandFrame
import com.huozhan.kumade.gesture.Vec3
import com.huozhan.kumade.script.GestureKind
import com.huozhan.kumade.stage.Geo.add
import com.huozhan.kumade.stage.Geo.at
import com.huozhan.kumade.stage.Geo.pos
import com.huozhan.kumade.stage.Geo.rgb
import com.huozhan.kumade.stage.Geo.scale
import com.huozhan.kumade.tour.ItemState
import com.huozhan.kumade.tour.TourStore
import com.huozhan.kumade.tour.TourUi
import com.pico.spatial.core.ecs.Entity
import kotlin.math.PI
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.roundToInt
import kotlin.math.sin

/**
 * 等观众做动作时，场景里「往哪做」的提示，以及做的过程和做成之后的反馈：
 * - 伸手：画框四边呼吸发光，画前一只半透明的手往画里推；举高：头顶上方一只手和向上的箭头
 * - 摊掌：胸前一块发光的圆盘和向上的箭头
 * - 描针脚：下一针的位置有一个跳动的金点
 * - 轻触玻璃：单手提示，光圈跟随触点
 * - 拍手：面前一排 3·3·3·1 的小点，拍一下亮一个
 * - 吉祥物：漂着的吉祥物外面一圈光，手碰到就挂上熊手
 * 识别中：手边一圈 16 个点按保持进度点亮。做成了：金色光点 + 一声「叮」（从做动作的地方发出）。
 *
 * 全部挂在当前站的 group 下，坐标用站内坐标（观众在 +Z）。跟头有关的提示只在开始等待时摆一次，不跟着头跑。
 */
class Cues(private val scene: StageScene) {
    val root = Geo.group("cues")

    private val pulse = Geo.glow(rgb(0xFFD27A), 0.6f)
    private val soft = Geo.glow(rgb(0xFFF4DC), 0.4f)
    private val dim = Geo.glow(rgb(0xFFFFFF), 0.3f)
    private val lit = Geo.mat(rgb(0xFFC233))

    private val outline = Geo.group("cue.outline")
    private val edges = (0..3).map { Geo.box("cue.edge$it", Vec3(1f, 1f, 1f), pulse) }
    private val pushHand = handprint("cue.push", thumbRight = false)
    private val arrow = Geo.cone("cue.arrow", 0.06f, 0.024f, pulse)
    private val palmDisc = Geo.sphere("cue.palm", 0.075f, soft)
    private val glassHand = handprint("cue.glass", thumbRight = false)
    private val tracePtr = Geo.group("cue.trace").add(
        Geo.sphere("cue.trace.pulse", 0.016f, pulse),
        Geo.sphere("cue.trace.gold", 0.011f, lit),
    )
    private val clapDim = List(10) { Geo.sphere("cue.clap$it", 0.011f, dim) }
    private val clapLit = List(10) { Geo.sphere("cue.clapOn$it", 0.013f, lit) }
    private val ring = Geo.group("cue.ring")
    private val ringDim = List(RING) { Geo.sphere("cue.ring$it", 0.006f, dim) }
    private val ringLit = List(RING) { Geo.sphere("cue.ringOn$it", 0.008f, lit) }
    private val halo = Geo.group("cue.halo")
    private val haloDots = List(8) { Geo.sphere("cue.halo$it", 0.007f, pulse) }
    private val sound = Geo.group("cue.sound")

    private val all: List<Entity>

    init {
        outline.add(*edges.toTypedArray())
        haloDots.forEachIndexed { i, e ->
            val a = 2 * PI.toFloat() * i / haloDots.size
            halo.addChild(e.at(Vec3(0.075f * cos(a), 0.075f * sin(a), 0f)))
        }
        ringDim.forEachIndexed { i, e -> ring.addChild(e.at(ringSpot(i))) }
        ringLit.forEachIndexed { i, e -> ring.addChild(e.at(ringSpot(i) + Vec3(0f, 0f, 0.002f))) }
        all = listOf(outline, pushHand, arrow, palmDisc, tracePtr, ring, halo, glassHand) + clapDim + clapLit
        root.add(*all.toTypedArray(), sound)
        all.forEach { it.enabled = false }
    }

    private var waitKey = ""
    private var anchor = Vec3.ZERO
    private var pushBase = Vec3.ZERO
    private var pushDir = Vec3.ZERO
    private var arrowBase = Vec3.ZERO
    private var prevKind: GestureKind? = null
    private var prevItem: String? = null
    private var prevBeat: String? = null
    private var lastBurstT = -1.0
    private var touchedItem: String? = null

    /**
     * 每帧调。[headL] = 头在站内的位置和水平朝前方向；[progress] = 正在等的那个识别器的进度（0–1）。
     */
    fun update(
        st: StationProps, ui: TourUi, t: Double, frame: HandFrame?, headL: Pair<Vec3, Vec3>,
        traceIdx: Int, traceProgress: Float, progress: Float, gesture: GestureEvent?,
    ) {
        if (root.getParent() != st.group) { root.setParent(st.group); waitKey = ""; prevBeat = null; touchedItem = null }
        val w = ui.waiting.firstOrNull()
        // 先看上一个等待是不是刚做成（要用它的 anchor），再给新的等待摆提示
        celebrate(st, ui, t, frame, gesture)
        prevKind = w?.kind; prevItem = w?.itemId; prevBeat = w?.beatId
        val showHandCue = TourStore.tracking.value.handsAllowed || w?.kind == null
        val key = "${st.id}/${w?.beatId}/${ui.reachHigh}/$showHandCue"
        if (key != waitKey) {
            waitKey = key
            all.forEach { it.enabled = false }
            if (showHandCue) arrange(st, ui, headL)
        }
        if (w == null || !showHandCue) return
        ring.enabled = false
        halo.enabled = false
        val tf = t.toFloat()
        val breathe = 0.5f + 0.5f * sin(tf * 3.2f)
        pulse.setOpacity(0.25f + 0.4f * breathe)
        soft.setOpacity(0.2f + 0.35f * breathe)

        when (w.kind) {
            GestureKind.REACH -> {
                outline.enabled = st.reachZone != null && !ui.reachHigh
                pushHand.enabled = true
                pushHand.pos = pushBase + pushDir * (0.07f * breathe)
                if (ui.reachHigh) { arrow.enabled = true; arrow.pos = arrowBase + Vec3(0f, 0.04f * breathe, 0f) }
            }
            GestureKind.PALM_UP -> {
                palmDisc.enabled = true
                arrow.enabled = true; arrow.pos = arrowBase + Vec3(0f, 0.05f * breathe, 0f)
            }
            GestureKind.PRESS_GLASS -> glassHand.enabled = progress < 0.1f
            GestureKind.TRACE -> st.tracePaths.getOrNull(traceIdx)?.let { p ->
                val i = (traceProgress * p.points.size).toInt().coerceIn(0, p.points.size - 1)
                tracePtr.enabled = true
                tracePtr.pos = scene.toLocal(st.group, scene.toWorld(p.host, p.points[i]))
                tracePtr.scale(1f + 0.35f * breathe)
            }
            GestureKind.CLAP -> {
                val n = (progress * 10f).roundToInt()
                clapDim.forEachIndexed { i, e -> e.enabled = i >= n }
                clapLit.forEachIndexed { i, e -> e.enabled = i < n }
            }
            null -> {}
        }

        // 吉祥物：外面一圈光；手碰到就挂上
        w.itemId?.let { id -> st.offered[id]?.takeIf { it.enabled }?.let { charm ->
            // 一圈小金点绕着吉祥物转（不用罩住它的球：半透明球会把吉祥物本身盖住）
            halo.enabled = true
            halo.at(charm.pos, Vec3(0f, yawToward(charm.pos, headL.first), tf * 70f))
            anchor = charm.pos
            val at = scene.toWorld(st.group, charm.pos)
            val touch = frame?.hands?.any { h -> h.palm.distanceTo(at) < 0.09f || h.indexTip.distanceTo(at) < 0.07f } == true
            if (touch && touchedItem != id) { touchedItem = id; TourStore.hangItem(id, "裸手") }
        } }

        // 保持类手势：手边一圈点按进度亮起来
        if (w.kind in HOLD_KINDS && progress > 0.03f && progress < 1f) {
            val side = TourStore.hub.all.firstOrNull { it.kind == w.kind }?.status?.side
            val center = if (w.kind == GestureKind.PRESS_GLASS) {
                TourStore.hub.pressGlass.contact?.let { scene.toLocal(st.group, it) }
            } else frame?.hands?.firstOrNull { it.side == side }?.let { scene.toLocal(st.group, it.palm) }
            if (center != null) {
                ring.enabled = true
                ring.at(center, Vec3(0f, yawToward(center, headL.first), 0f))
                val n = (progress * RING).toInt()
                ringLit.forEachIndexed { i, e -> e.enabled = i < n }
            }
        }
    }

    /** 开始等一个新动作：按这一站的目标和此刻观众的位置摆好提示。 */
    private fun arrange(st: StationProps, ui: TourUi, headL: Pair<Vec3, Vec3>) {
        val w = ui.waiting.firstOrNull() ?: return
        val (h, f) = headL
        val right = Vec3(-f.z, 0f, f.x)
        val face = { p: Vec3 -> Vec3(0f, yawToward(p, h), 0f) }
        when (w.kind) {
            GestureKind.REACH -> {
                val zone = st.reachZone
                if (zone != null && !ui.reachHigh) {
                    // 画框四边的光，再往前一点一只手往画里推
                    val th = 0.014f
                    outline.at(zone.center + zone.normal * 0.035f, Vec3(0f, yawOf(zone.normal), 0f))
                    edges[0].at(Vec3(0f, zone.halfH, 0f), scale = Vec3(zone.halfW * 2 + th, th, 0.006f))
                    edges[1].at(Vec3(0f, -zone.halfH, 0f), scale = Vec3(zone.halfW * 2 + th, th, 0.006f))
                    edges[2].at(Vec3(-zone.halfW, 0f, 0f), scale = Vec3(th, zone.halfH * 2, 0.006f))
                    edges[3].at(Vec3(zone.halfW, 0f, 0f), scale = Vec3(th, zone.halfH * 2, 0.006f))
                    pushDir = -zone.normal
                    pushBase = zone.center + zone.normal * 0.2f
                    pushHand.at(pushBase, Vec3(0f, yawOf(zone.normal), 0f))
                    anchor = zone.center + zone.normal * 0.12f
                } else if (ui.reachHigh) {
                    pushBase = h + f * 0.4f + Vec3(0f, 0.32f, 0f)
                    pushDir = Vec3.UP
                    pushHand.at(pushBase, face(pushBase))
                    arrowBase = pushBase + Vec3(0f, 0.15f, 0f)
                    arrow.at(arrowBase)
                    anchor = pushBase
                } else {
                    pushBase = h + f * 0.46f - Vec3(0f, 0.105f, 0f)
                    pushHand.scale(0.42f)
                    pushDir = f
                    pushHand.at(pushBase, face(pushBase))
                    anchor = pushBase
                }
            }
            GestureKind.PALM_UP -> {
                val at = h + f * 0.44f - Vec3(0f, 0.14f, 0f)
                arrow.scale(0.48f)
                palmDisc.at(at, scale = Vec3(0.63f, 0.055f, 0.63f))
                arrowBase = at + Vec3(0f, 0.045f, 0f)
                arrow.at(arrowBase)
                anchor = at
            }
            GestureKind.PRESS_GLASS -> st.glass?.let { g ->
                val yaw = Vec3(0f, yawOf(g.normal), 0f)
                glassHand.at(g.center + g.up * -0.05f + g.normal * 0.008f, yaw)
                anchor = g.center + g.normal * 0.05f
            }
            GestureKind.TRACE -> st.tracePaths.getOrNull(ui.traceIndex.coerceAtLeast(0))?.let { p ->
                p.points.lastOrNull()?.let { anchor = scene.toLocal(st.group, scene.toWorld(p.host, it)) }
            }
            GestureKind.CLAP -> {
                // 3·3·3·1：在白猫耳尖上方留出合拍空间。
                val xs = mutableListOf<Float>()
                var x = 0f
                listOf(3, 3, 3, 1).forEachIndexed { g, n -> repeat(n) { i -> xs += x; if (i < n - 1) x += 0.035f }; if (g < 3) x += 0.06f }
                val mid = h + f * 0.68f + Vec3(0f, 0.044f, 0f)
                xs.forEachIndexed { i, dx ->
                    val p = mid + right * (dx - x / 2)
                    clapDim[i].at(p); clapLit[i].at(p)
                }
                anchor = mid
            }
            null -> {}
        }
        TourStore.log("提示：${w.kind?.label ?: "挂 ${w.itemId}"}${if (ui.reachHigh) "（举高）" else ""} @ $anchor，头 $h 朝 $f")
    }

    /** 等的东西变了：要是刚才那个手势正好做成了，放一簇金光和一声「叮」。 */
    private fun celebrate(st: StationProps, ui: TourUi, t: Double, frame: HandFrame?, gesture: GestureEvent?) {
        if (prevBeat == null) return
        val w = ui.waiting.firstOrNull()
        val cleared = w?.beatId != prevBeat
        val fresh = gesture != null && gesture.t != lastBurstT && t - gesture.t < 1.0 && gesture.kind == prevKind
        val kind = prevKind
        val item = prevItem
        val hit = when {
            // 认出来的那一刻就亮（提示台词还在播时，剧情要等台词播完才往下走，反馈不能跟着等）
            kind != null && kind != GestureKind.CLAP -> fresh
            // 拍手每拍一下都有事件：等整串拍完、剧情往下走了再亮
            kind == GestureKind.CLAP -> cleared && fresh
            item != null -> cleared && !ui.timedOut && ui.items.any { it.id == item && it.state == ItemState.HUNG }
            else -> false
        }
        if (!hit) return
        lastBurstT = gesture?.t ?: t
        val at = when {
            item != null -> st.charms[item]?.let { scene.toLocal(st.group, scene.toWorld(it, Vec3.ZERO)) } ?: anchor
            kind == GestureKind.PRESS_GLASS || kind == GestureKind.CLAP -> anchor
            else -> nearestPalm(st, frame, anchor) ?: anchor
        }
        Fx.sparkle(st.group, at, t.toFloat())
        sound.pos = at
        val spatial = Fx.soundAt(sound, SOUND)
        if (!spatial) AudioCues.sfx(SOUND)
        TourStore.log("做成了：${kind?.label ?: "挂上 $item"} → 金光 + 叮（${if (spatial) "空间声" else "立体声"}）@ $at")
    }

    private fun nearestPalm(st: StationProps, frame: HandFrame?, near: Vec3): Vec3? =
        frame?.hands?.map { scene.toLocal(st.group, it.palm) }?.minByOrNull { it.distanceTo(near) }

    /** 平面手印，躺在 XY 面里朝 +Z，原点在掌心。 */
    private fun handprint(name: String, thumbRight: Boolean): Entity {
        val g = Geo.group(name)
        val d = 0.004f
        g.addChild(Geo.sphere("$name.palm", 0.042f, pulse).at(Vec3.ZERO, scale = Vec3(1f, 1.12f, 0.1f)))
        val lens = listOf(0.044f, 0.056f, 0.06f, 0.052f).let { if (thumbRight) it else it.reversed() } // 小指 → 食指
        listOf(-0.027f, -0.009f, 0.009f, 0.027f).forEachIndexed { i, x ->
            g.addChild(Geo.box("$name.f$i", Vec3(0.014f, lens[i], d), pulse).at(Vec3(x, 0.044f + lens[i] / 2, 0f)))
        }
        val s = if (thumbRight) 1f else -1f
        g.addChild(Geo.box("$name.thumb", Vec3(0.016f, 0.046f, d), pulse).at(Vec3(0.052f * s, 0.004f, 0f), Vec3(0f, 0f, -40f * s)))
        return g
    }

    private fun ringSpot(i: Int): Vec3 {
        // 从正上方开始顺时针
        val a = PI.toFloat() / 2 - 2 * PI.toFloat() * i / RING
        return Vec3(0.085f * cos(a), 0.085f * sin(a), 0f)
    }

    companion object {
        private const val RING = 16
        const val SOUND = "gesture-ok"
        private val HOLD_KINDS = setOf(GestureKind.REACH, GestureKind.PALM_UP, GestureKind.PRESS_GLASS)

        /** 站内朝向角（度，绕 Y，+Z 为 0），和 StageScene 的约定一致。 */
        fun yawOf(dir: Vec3) = Math.toDegrees(atan2(dir.x, dir.z).toDouble()).toFloat()

        fun yawToward(from: Vec3, to: Vec3) = yawOf((to - from).horizontal())
    }
}
