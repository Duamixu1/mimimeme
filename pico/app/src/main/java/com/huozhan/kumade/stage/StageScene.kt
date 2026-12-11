package com.huozhan.kumade.stage

import com.huozhan.kumade.gesture.GestureTargets
import com.huozhan.kumade.gesture.HandFrame
import com.huozhan.kumade.gesture.HeadPose
import com.huozhan.kumade.gesture.OBox
import com.huozhan.kumade.gesture.Vec3
import com.huozhan.kumade.stage.Geo.at
import com.huozhan.kumade.stage.Geo.euler
import com.huozhan.kumade.stage.Geo.pos
import com.huozhan.kumade.stage.Geo.rgb
import com.huozhan.kumade.stage.Geo.scale
import com.huozhan.kumade.tour.AnimMap
import com.huozhan.kumade.tour.ItemState
import com.huozhan.kumade.tour.TourStore
import com.huozhan.kumade.tour.TourUi
import com.pico.spatial.core.ecs.Entity
import com.pico.spatial.core.math.Vector3
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.atan2
import kotlin.math.min
import kotlin.math.sin

/**
 * Stage 里的全部内容：五站的虚拟替身、白猫向导、台词气泡、调试 HUD。
 *
 * 每站一个 group，站内坐标：原点在地面、站中心；观众站在 +Z 约 standOff 米处面朝 -Z。
 * 进站时把 group 放到观众正前方（用头部位姿），所以一个房间里原地转身就能走完五站。
 * 剧本的 anim id 经 assets/anim-map.json 翻译成 guide:<动作>（白猫演）或 station:<动作>（本站布景演）。
 */
class StageScene(private val slots: ModelSlots) {
    val root = Geo.group("root")
    private val stations = linkedMapOf<String, StationProps>()
    private lateinit var guide: Entity
    private var bubble: Entity? = null
    private var hud: Entity? = null
    private val handMarkers = mutableListOf<Entity>()

    private var currentId: String? = null
    private var animBeat: String? = null
    private var stationAction: String? = null
    private var stationActionStart = 0.0
    private var lastHudHost: Entity? = null
    private var lastTraceIndex = -2
    private var lastTargetsKey = ""

    /** 搭五站布景。每搭完一站让出一次主线程，免得 Stage 打开时卡住输入（ANR）。 */
    suspend fun build(stationIds: List<String>, times: Map<String, String>) {
        slots.preload()
        guide = Props.cat("cat.white-guide", rgb(0xF4F1EA), rgb(0xE8B4A8), slots, "cat.ukiyo-white")
        for (id in stationIds) {
            kotlinx.coroutines.yield()
            val time = times[id] ?: "night"
            val p = when (id) {
                "edo" -> Props.edo(slots, time)
                "seoul" -> Props.seoul(slots, time)
                "newyork" -> Props.newyork(slots, time)
                "london" -> Props.london(slots, time)
                "home", "finale" -> Props.edo(slots, time, id = id, home = true)
                else -> Props.generic(id, time)
            }
            p.group.enabled = false
            root.addChild(p.group)
            stations[id] = p
        }
        repeat(4) { i ->
            handMarkers += Geo.sphere("debug.hand$i", if (i % 2 == 0) 0.018f else 0.010f, if (i % 2 == 0) rgb(0x39D98A) else rgb(0xFFD84D)).also {
                it.enabled = false; root.addChild(it)
            }
        }
    }

    fun attachPanels(bubbleEntity: Entity?, hudEntity: Entity?) {
        bubble = bubbleEntity
        hud = hudEntity
    }

    fun update(ui: TourUi, t: Double, head: HeadPose?, frame: HandFrame?, debug: Boolean, traceProgress: Float) {
        val id = if (ui.started) ui.stationId else stations.keys.firstOrNull() ?: return
        val st = stations[id] ?: return
        if (id != currentId) enterStation(id, st, head)

        // 新节拍：按 anim-map 分给白猫或布景
        if (ui.beatId != null && ui.beatId != animBeat) {
            animBeat = ui.beatId
            TourStore.animOf(ui.beatId)?.let { animId ->
                val spec = AnimMap.spec(animId)
                when (spec?.target) {
                    AnimMap.Target.GUIDE -> guideDo(spec.action, t.toFloat())
                    AnimMap.Target.STATION -> { stationAction = spec.action; stationActionStart = t; st.onAction(spec.action, this) }
                    else -> {}
                }
            }
        }
        st.idle(t.toFloat())
        stationAction?.let { st.animate(it, (t - stationActionStart).toFloat(), this, frame) }
        guideUpdate(t.toFloat())

        // 吉祥物：挂上的出现在熊手上；递出但还没挂的漂在面前
        for (item in ui.items) {
            st.charms[item.id]?.enabled = item.state == ItemState.HUNG
            st.offered[item.id]?.let { e ->
                e.enabled = item.state == ItemState.OFFERED
                if (e.enabled) e.pos = st.offerSpot + Vec3(0f, 0.04f * sin(t.toFloat() * 2f), 0f)
            }
        }

        // 气泡挂在站 group 上（不继承猫的朝向，否则背对观众的猫会把气泡转反），每帧跟到说话的猫头上
        bubble?.let { b ->
            val host = st.speakers[ui.speaker] ?: guide
            if (b.getParent() != st.group) b.setParent(st.group)
            val top = host.convertPositionTo(Vector3(0f, st.bubbleHeight(ui.speaker, host == guide), 0f), st.group)
            b.at(Vec3(top.x, top.y, top.z))
            b.enabled = ui.started && (ui.text.isNotEmpty() || ui.waiting.isNotEmpty())
        }
        hud?.let { h ->
            if (lastHudHost != st.group) { h.setParent(st.group); h.at(Vec3(-0.85f, 1.55f, 0.35f), Vec3(0f, 25f, 0f)); lastHudHost = st.group }
            h.enabled = debug
        }

        // 要描的路径：等第几次 trace 就用第几条；进度用金点表示
        // trigger 写了路径名就按名字找，否则按本站第几次 trace
        val traceIdx = ui.traceParam?.let { name -> st.tracePaths.indexOfFirst { it.name == name }.takeIf { it >= 0 } } ?: ui.traceIndex
        val key = "$traceIdx/${ui.reachHigh}"
        if (lastTraceIndex == -2 || key != lastTargetsKey) {
            lastTraceIndex = traceIdx; lastTargetsKey = key
            st.tracePaths.getOrNull(traceIdx)?.show(true)
            TourStore.setTargets(worldTargets(st, traceIdx, ui.reachHigh))
        }
        st.tracePaths.getOrNull(traceIdx)?.done?.let { done ->
            val n = (traceProgress * done.size).toInt()
            done.forEachIndexed { i, e -> e.enabled = i < n }
        }

        // 调试：手掌（绿）和食指尖（黄）标记，用来核对追踪坐标和场景坐标是不是同一个空间
        val pts = listOfNotNull(frame?.left?.palm, frame?.left?.indexTip, frame?.right?.palm, frame?.right?.indexTip)
        handMarkers.forEachIndexed { i, m ->
            val p = pts.getOrNull(i)
            m.enabled = debug && p != null
            if (p != null) m.pos = p
        }
    }

    /** 调试按钮：按当前头部位姿重新摆放本站。 */
    fun recenter(head: HeadPose?) {
        val id = currentId ?: return
        stations[id]?.let { place(it, head) }
    }

    private fun enterStation(id: String, st: StationProps, head: HeadPose?) {
        stations.values.forEach { it.group.enabled = false }
        st.reset()
        st.group.enabled = true
        currentId = id
        animBeat = null; stationAction = null; guideAction = null
        guide.setParent(st.group)
        sitGuide(st)
        lastTraceIndex = -2
        place(st, head)
    }

    private fun sitGuide(st: StationProps) = guide.at(st.guideSpot, Vec3(0f, st.guideYaw, 0f), Vec3(1f, 1f, 1f))

    private fun place(st: StationProps, head: HeadPose?) {
        val extra = TourStore.viewExtra
        val (pos, yaw) = if (head != null) {
            val f = head.forward.horizontal().normalized().let { if (it.length() < 0.5f) Vec3.FORWARD else it }
            val floorY = if (head.position.y > 0.8f) 0f else head.position.y - 1.55f
            val p = head.position.horizontal() + f * (st.standOff + extra)
            Vec3(p.x, floorY, p.z) to Math.toDegrees(atan2(-f.x, -f.z).toDouble()).toFloat()
        } else Vec3(0f, 0f, -(st.standOff + extra)) to 0f
        st.group.at(pos, Vec3(0f, yaw, 0f))
        // 核对引擎的旋转方向和这里的约定一致；反了就取反
        val fwd = toWorld(st.group, Vec3(0f, 0f, -1f)) - toWorld(st.group, Vec3.ZERO)
        val want = head?.forward?.horizontal()?.normalized() ?: Vec3.FORWARD
        if ((fwd dot want) < 0f) st.group.at(pos, Vec3(0f, -yaw, 0f))
        TourStore.log("摆放 ${st.id}：$pos yaw=${"%.0f".format(yaw)}${if (head == null) "（没有头部位姿，用默认位置）" else "，头 ${head.position} 朝 ${head.forward}"}")
        lastTraceIndex = -2 // 下一帧重算手势目标
    }

    private fun worldTargets(st: StationProps, traceIndex: Int, reachHigh: Boolean): GestureTargets {
        fun box(b: OBox) = OBox(
            center = toWorld(st.group, b.center),
            right = (toWorld(st.group, b.center + b.right) - toWorld(st.group, b.center)).normalized(),
            up = (toWorld(st.group, b.center + b.up) - toWorld(st.group, b.center)).normalized(),
            normal = (toWorld(st.group, b.center + b.normal) - toWorld(st.group, b.center)).normalized(),
            halfW = b.halfW, halfH = b.halfH, halfD = b.halfD,
        )
        val path = st.tracePaths.getOrNull(traceIndex.coerceAtLeast(0))
        return GestureTargets(
            reachZone = st.reachZone?.let(::box),
            tracePath = path?.let { p -> p.points.map { toWorld(p.host, it) } },
            glass = st.glass?.let(::box),
            reachAboveHead = st.reachAboveHead || reachHigh,
        )
    }

    fun toWorld(e: Entity, local: Vec3): Vec3 =
        e.convertPositionTo(Vector3(local.x, local.y, local.z), root).let { Vec3(it.x, it.y, it.z) }

    fun toLocal(e: Entity, world: Vec3): Vec3 =
        e.convertPositionFrom(Vector3(world.x, world.y, world.z), root).let { Vec3(it.x, it.y, it.z) }

    // ---- 白猫向导（guide:<动作>，见 anim-map.json）----
    private var guideAction: String? = null
    private var guideStart = 0f
    private var guideFrom = Vec3.ZERO

    private fun guideDo(action: String, t: Float) {
        val st = stations[currentId] ?: return
        if (action == "sit") { guideAction = null; sitGuide(st); return }
        guideAction = action; guideStart = t; guideFrom = guide.pos
    }

    private fun guideUpdate(t: Float) {
        val st = stations[currentId] ?: return
        val a = guideAction ?: run { guide.scale(Vec3(1f, 1f + 0.015f * sin(t * 2.4f), 1f)); return }
        val dt = t - guideStart
        val k = min(1f, dt / 1.2f)
        val bump = sin(k * PI.toFloat())
        val yaw = st.guideYaw
        val towardVisitor = Vec3(0f, 0f, 1f) // 观众在站内 +Z
        var done = k >= 1f
        when (a) {
            "wiggle" -> guide.euler(0f, yaw + 8f * sin(dt * 18f) * (1 - k), 0f)
            "turn-to-visitor" -> {
                // 转向观众，停 2 秒，再转回去
                val turn = shortestTo(yaw, 0f)
                val w = when { dt < 0.5f -> dt / 0.5f; dt < 2.5f -> 1f; else -> 1f - min(1f, (dt - 2.5f) / 0.5f) }
                guide.euler(0f, yaw + turn * w, 0f); done = dt >= 3f
            }
            "look-side" -> { val w = if (dt < 2f) min(1f, dt / 0.4f) else 1f - min(1f, (dt - 2f) / 0.4f); guide.euler(0f, yaw - 60f * w, 0f); done = dt >= 2.4f }
            "look-down" -> { val w = if (dt < 2f) min(1f, dt / 0.4f) else 1f - min(1f, (dt - 2f) / 0.4f); guide.euler(18f * w, yaw, 0f); done = dt >= 2.4f }
            "look-up" -> { val w = if (dt < 2f) min(1f, dt / 0.4f) else 1f - min(1f, (dt - 2f) / 0.4f); guide.euler(-18f * w, yaw, 0f); done = dt >= 2.4f }
            "look-around" -> { guide.euler(0f, yaw + 40f * sin(dt * 2.5f) * (1 - min(1f, dt / 2.5f)), 0f); done = dt >= 2.5f }
            "stretch" -> guide.scale(Vec3(1f - 0.08f * bump, 1f + 0.2f * bump, 1f))
            "hop" -> guide.pos = guideFrom + Vec3(0f, 0.15f * bump, 0f)
            "hop-loop" -> {
                // 跟手締め 3·3·3·1 的节奏跳：每拍 0.26 s，组间 0.6 s
                val beats = listOf(0f, .26f, .52f, 1.38f, 1.64f, 1.9f, 2.76f, 3.02f, 3.28f, 4.14f)
                val near = beats.minOf { abs(dt - it) }
                guide.pos = guideFrom + Vec3(0f, if (near < 0.12f) 0.06f * (1 - near / 0.12f) else 0f, 0f)
                done = dt > 4.6f
            }
            "approach" -> guide.pos = guideFrom + towardVisitor * (0.25f * k)
            "rub-hand" -> {
                guide.pos = guideFrom + towardVisitor * (0.18f * min(1f, dt / 0.6f))
                guide.euler(0f, yaw + 14f * sin(dt * 7f), 0f); done = dt >= 2.5f
            }
            "jump" -> {
                // 跳进下一张画：弧线往后、缩小
                guide.pos = guideFrom + Vec3(0f, 0.25f * bump, -0.6f * k); guide.scale(1f - 0.8f * k); done = false
            }
            "land" -> {
                // 从画里落回座位：先小后大
                guide.at(st.guideSpot + Vec3(0f, 0.25f * (1 - k), -0.4f * (1 - k)), Vec3(0f, st.guideYaw, 0f), Vec3(0.2f + 0.8f * k, 0.2f + 0.8f * k, 0.2f + 0.8f * k))
            }
            "walk-to-you" -> {
                val target = Vec3(0.1f, 0f, (st.standOff - 0.35f).coerceAtLeast(0.3f))
                val kk = min(1f, dt / 2.5f)
                guide.pos = guideFrom + (target - guideFrom) * kk + Vec3(0f, 0.04f * abs(sin(dt * 8f)) * (1 - kk), 0f)
                guide.euler(0f, 0f, 0f); done = false
            }
            else -> done = true
        }
        if (done) {
            guideAction = null
            if (a == "stretch" || a == "land") guide.scale(1f)
        }
    }

    private fun shortestTo(from: Float, to: Float): Float {
        var d = (to - from) % 360f
        if (d > 180f) d -= 360f
        if (d < -180f) d += 360f
        return d
    }
}
