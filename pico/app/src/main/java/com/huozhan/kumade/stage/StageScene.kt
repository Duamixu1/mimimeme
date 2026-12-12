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
import kotlin.math.cos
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
    /** 白猫的骨骼动画；GLB 没片段时为 null，只用整体平移旋转演。 */
    private var cat: CatAnimator? = null
    private var bubble: Entity? = null
    private var hud: Entity? = null
    /** 舞台里的小菜单（展签 / 熊手 / 离开 / 挂上），代替收起来的两个窗口。 */
    private var menu: Entity? = null
    private lateinit var cues: Cues
    /** 气泡当前位置（站内），每帧往目标位置靠一点，免得跳。 */
    private var bubbleAt: Vec3? = null
    private var speakerSide = 0
    private var lastHead: HeadPose? = null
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
        Geo.reset(); Fx.reset()
        slots.preload()
        guide = Props.cat("cat.white-guide", rgb(0xF4F1EA), rgb(0xE8B4A8), slots, "cat.ukiyo-white")
        if (slots.has("cat.ukiyo-white")) cat = CatAnimator.attach(slots.context, "cat.ukiyo-white", guide)
        // 猫的叫声、呼噜、落地、穿画框，都从猫身上发出（空间音效）；其余音效照旧立体声
        com.huozhan.kumade.audio.AudioCues.spatial = { id -> id in CAT_SOUNDS && Fx.soundAt(guide, id) }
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
        cues = Cues(this)
        repeat(4) { i ->
            handMarkers += Geo.sphere("debug.hand$i", if (i % 2 == 0) 0.018f else 0.010f, if (i % 2 == 0) rgb(0x39D98A) else rgb(0xFFD84D)).also {
                it.enabled = false; root.addChild(it)
            }
        }
    }

    fun attachPanels(bubbleEntity: Entity?, hudEntity: Entity?, menuEntity: Entity?) {
        bubble = bubbleEntity
        hud = hudEntity
        menu = menuEntity
        stations[currentId]?.let { placeMenu(it, lastHead) }
    }

    fun update(ui: TourUi, t: Double, head: HeadPose?, frame: HandFrame?, debug: Boolean, traceProgress: Float) {
        val id = if (ui.started) ui.stationId else stations.keys.firstOrNull() ?: return
        val st = stations[id] ?: return
        if (head != null) lastHead = head
        if (id != currentId) enterStation(id, st, head)
        val hl = headLocal(st, head)

        // 新节拍：按 anim-map 分给白猫或布景
        if (ui.beatId != null && ui.beatId != animBeat) {
            animBeat = ui.beatId
            TourStore.animOf(ui.beatId)?.let { animId ->
                val spec = AnimMap.spec(animId)
                val moving = spec?.target == AnimMap.Target.GUIDE && spec.action in MOVES
                // 姿态类动作有骨骼片段就只放片段（转头、甩尾巴）；走动类动作自己挑片段
                val clipped = !moving && animId.startsWith("cat:") && cat?.playScript(animId) == true
                when (spec?.target) {
                    AnimMap.Target.GUIDE -> if (!(clipped && spec.action in POSE_ONLY)) guideDo(spec.action, t.toFloat())
                    AnimMap.Target.STATION -> { stationAction = spec.action; stationActionStart = t; st.onAction(spec.action, this) }
                    else -> {}
                }
            }
        }
        st.idle(t.toFloat())
        cat?.update(t.toFloat())
        Fx.update(t.toFloat())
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

        // 气泡挂在站 group 上（不继承猫的朝向，否则背对观众的猫会把气泡转反），每帧跟到说话的猫头上；
        // 猫出了视野就把气泡拉回视野边上，并在气泡上标出猫在哪边；气泡始终转向观众
        bubble?.let { b ->
            val host = st.speakers[ui.speaker] ?: guide
            if (b.getParent() != st.group) { b.setParent(st.group); bubbleAt = null }
            val top = host.convertPositionTo(Vector3(0f, st.bubbleHeight(ui.speaker, host == guide), 0f), st.group)
            val (target, dy) = clampToView(Vec3(top.x, top.y, top.z), hl)
            val cur = bubbleAt?.let { it + (target - it) * 0.12f } ?: target
            bubbleAt = cur
            b.at(cur, Vec3(0f, Cues.yawToward(cur, hl.first), 0f))
            b.enabled = ui.started && (ui.text.isNotEmpty() || ui.waiting.isNotEmpty())
            // 左右的提示带一点滞后，免得在边上来回闪
            speakerSide = when {
                dy > VIEW_YAW + 0.17f -> -1
                dy < -VIEW_YAW - 0.17f -> 1
                abs(dy) < VIEW_YAW -> 0
                else -> speakerSide
            }
            TourStore.setSpeakerSide(if (b.enabled) speakerSide else 0)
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

        // 场景里「往哪做」的提示、识别进度圈、做成后的金光
        val waitKind = ui.waiting.firstOrNull()?.kind
        val progress = waitKind?.let { k -> TourStore.hub.all.firstOrNull { it.kind == k }?.status?.progress } ?: 0f
        cues.update(st, ui, t, frame, hl, traceIdx, traceProgress, progress, TourStore.lastGesture.value)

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
        stations[id]?.let { place(it, head); placeMenu(it, head) }
    }

    private fun enterStation(id: String, st: StationProps, head: HeadPose?) {
        stations.values.forEach { it.group.enabled = false }
        st.reset()
        st.group.enabled = true
        currentId = id
        animBeat = null; stationAction = null; guideAction = null
        stations.values.forEach { it.portal?.release(guide) }
        st.portal?.adopt(guide) ?: guide.setParent(st.group)
        sitGuide(st)
        lastTraceIndex = -2
        place(st, head)
        bubbleAt = null
        placeMenu(st, head)
    }

    /** 头在站内的位置和水平朝前方向；没有头部位姿时假设观众站在 standOff 处面朝站。 */
    private fun headLocal(st: StationProps, head: HeadPose?): Pair<Vec3, Vec3> {
        if (head == null) return Vec3(0f, 1.55f, st.standOff) to Vec3(0f, 0f, -1f)
        val h = toLocal(st.group, head.position)
        val f = (toLocal(st.group, head.position + head.forward) - h).horizontal().normalized()
        return h to (if (f.length() < 0.5f) Vec3(0f, 0f, -1f) else f)
    }

    /** 菜单摆在观众面前偏下（低头就看到，平视不挡戏），朝向观众。进站和重新摆放时摆一次，不跟着头跑。 */
    private fun placeMenu(st: StationProps, head: HeadPose?) {
        val m = menu ?: return
        val (h, f) = headLocal(st, head)
        if (m.getParent() != st.group) m.setParent(st.group)
        // 视线下方约 32°，面板往上仰同样的角度正对眼睛（+X 是低头，所以取负）
        val at = h + f * 0.6f - Vec3(0f, 0.38f, 0f)
        m.at(at, Vec3(-32f, Cues.yawToward(at, h), 0f))
    }

    /**
     * 把气泡目标点限制在视线左右 ±[VIEW_YAW]、水平线下 20° 到上 8° 之间，离眼睛 0.75–1.4 m。
     * 返回限制后的位置和原来偏离视线的水平角（弧度，正 = 在左边）。
     */
    private fun clampToView(p: Vec3, hl: Pair<Vec3, Vec3>): Pair<Vec3, Float> {
        val (h, f) = hl
        val d = p - h
        val flat = d.horizontal()
        val yawF = atan2(f.x, f.z)
        var dy = atan2(flat.x, flat.z) - yawF
        while (dy > PI) dy -= (2 * PI).toFloat()
        while (dy < -PI) dy += (2 * PI).toFloat()
        val yaw = yawF + dy.coerceIn(-VIEW_YAW, VIEW_YAW)
        val pitch = atan2(d.y, flat.length()).coerceIn(-0.35f, 0.14f)
        val dist = d.length().coerceIn(0.75f, 1.4f)
        val dir = Vec3(cos(pitch) * sin(yaw), sin(pitch), cos(pitch) * cos(yaw))
        return (h + dir * dist) to dy
    }

    private fun sitGuide(st: StationProps) {
        guide.at(st.guideSpot, Vec3(0f, st.guideYaw, 0f), Vec3(1f, 1f, 1f))
        cat?.rest("sit")
    }

    private fun place(st: StationProps, head: HeadPose?) {
        val extra = TourStore.viewExtra
        val (pos, yaw) = if (head != null) {
            val f = head.forward.horizontal().normalized().let { if (it.length() < 0.5f) Vec3.FORWARD else it }
            val floorY = if (head.position.y > 0.8f) 0f else head.position.y - 1.55f
            val p = head.position.horizontal() + f * (st.standOff + extra)
            Vec3(p.x, floorY, p.z) to Math.toDegrees(atan2(-f.x, -f.z).toDouble()).toFloat()
        } else Vec3(0f, 0f, -(st.standOff + extra)) to 0f
        // 江户站：观众墙上有画（语义平面 WALL_ART）就把画框贴上去，门开在观众自己的墙上
        val art = if (st.portal != null && head != null && extra == 0f) Planes.hangSpot(head) else null
        if (st.portal != null) TourStore.log("江户挂画：平面 ${Planes.summary()} → ${art?.label ?: "没找到，摆在面前"}")
        if (st.portal != null && art == null && head != null && TourStore.debug.value) TourStore.log("墙：${Planes.describeWalls(head)}")
        if (art != null) {
            val n = art.normal
            val frameAt = art.center + n * 0.03f
            val o = frameAt - n * EdoPortal.Z
            val floorY = if (head!!.position.y > 0.8f) 0f else head.position.y - 1.55f
            val artYaw = Math.toDegrees(atan2(n.x, n.z).toDouble()).toFloat()
            st.group.at(Vec3(o.x, floorY, o.z), Vec3(0f, artYaw, 0f))
            val fwd = toWorld(st.group, Vec3(0f, 0f, 1f)) - toWorld(st.group, Vec3.ZERO)
            if ((fwd dot n) < 0f) st.group.at(Vec3(o.x, floorY, o.z), Vec3(0f, -artYaw, 0f))
            TourStore.log("摆放 ${st.id}：挂到${if (art.label == "WALL") "正前方的墙" else "墙上的画"} ${art.center}（${"%.2f".format(art.width)}×${"%.2f".format(art.height)} m），法线 $n")
            lastTraceIndex = -2
            return
        }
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

    private var guideLead = 0f
    private var guideYawFrom = 0f
    private var crossedOut = false
    /** 江户站：猫蹭完手要跳上去的真实桌面（站内坐标）；没有为 null。 */
    private var tableTarget: Vec3? = null

    private fun guideDo(action: String, t: Float) {
        val st = stations[currentId] ?: return
        if (action == "sit") { guideAction = null; sitGuide(st); return }
        // 江户站门开着时，「蹭手」= 从画里走出来，站到画框下的木台上再蹭
        // 猫在门外（木台或桌上）时，「跳进画」= 从门外一跃回到画里
        val outside = st.portal != null && guide.pos.z > EdoPortal.Z + 0.05f
        val a = when {
            action == "rub-hand" && st.portal?.isOpen == true -> "cross-out"
            // 在桌上：先跳回木台，再从画框正中跳进去（直接跳会从画框旁边的墙穿过去，被墙挡没）
            action == "jump" && outside && (guide.pos - EdoPortal.LEDGE_TOP).length() > 0.25f -> "leap-ledge"
            action == "jump" && outside -> "leap-in"
            else -> action
        }
        startGuide(a, t, st)
        if (a == "cross-out") {
            val ledge = toWorld(st.group, EdoPortal.LEDGE_TOP)
            val wall = toWorld(st.group, Vec3(0f, 0f, EdoPortal.Z - 0.03f)) // 真实的墙面（画框离墙 3 cm）
            val n = (toWorld(st.group, Vec3(0f, 0f, 1f)) - toWorld(st.group, Vec3.ZERO)).normalized()
            tableTarget = Planes.tableNear(ledge, wall, n)?.let { toLocal(st.group, it) }
            TourStore.log("桌面：${tableTarget?.let { "蹭完手跳到 $it（站内）" } ?: "附近没有，蹭完手留在木台上"}")
        }
        cat?.let { c ->
            val sitting = c.pose == "sit"
            when (a) {
                "approach", "walk-to-you", "cross-out" -> { guideLead = if (sitting) 0.9f else 0f; c.play("walk") }
                "rub-hand" -> c.playScript("cat:rub-hand")
                "jump" -> c.playScript("cat:jump-frame")
                "leap-in", "leap-ledge" -> c.play("jump-up")
                "land" -> c.play("land")
                else -> {}
            }
        }
    }

    private fun startGuide(a: String, t: Float, st: StationProps) {
        guideAction = a; guideStart = t; guideFrom = guide.pos; guideYawFrom = yawIn(guide, st.group)
        guideLead = 0f; crossedOut = false
    }

    /** 跳一下的通用弧线：0–0.45 s 蹲下转向，0.45–1.3 s 在空中，返回落地后的秒数（还没落地为负）。 */
    private fun hop(dt: Float, to: Vec3, height: Float): Float {
        val travel = (to - guideFrom).horizontal()
        val face = Math.toDegrees(atan2(travel.x, travel.z).toDouble()).toFloat()
        if (dt < 0.45f) {
            guide.euler(0f, guideYawFrom + shortestTo(guideYawFrom, face) * (dt / 0.45f), 0f)
            return dt - 1.3f
        }
        val m = min(1f, (dt - 0.45f) / 0.85f)
        val h = height + maxOf(0f, to.y - guideFrom.y)
        guide.pos = guideFrom + (to - guideFrom) * m + Vec3(0f, 4f * h * m * (1 - m), 0f)
        guide.euler(0f, face, 0f)
        return dt - 1.3f
    }



    private fun guideUpdate(t: Float) {
        val st = stations[currentId] ?: return
        val a = guideAction ?: run { if (cat == null) guide.scale(Vec3(1f, 1f + 0.015f * sin(t * 2.4f), 1f)); return }
        // 坐着要走：先等「站起来」片段放完再挪
        val dt = (t - guideStart - guideLead).coerceAtLeast(0f)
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
            "approach" -> {
                // 江户站门里：只走到窗台边（门面后面），手伸进来才出来
                val dist = if (st.portal != null) 0.1f else 0.25f
                guide.pos = guideFrom + towardVisitor * (dist * k)
                if (k >= 1f) cat?.rest()
            }
            "cross-out" -> {
                // 转身朝观众，沿弧线从窗台走过门面、落到画框下沿的木台；到了再蹭手
                val dur = 2.2f
                val m = min(1f, dt / dur)
                val e = m * m * (3 - 2 * m)
                val to = EdoPortal.LEDGE_TOP
                guide.pos = guideFrom + (to - guideFrom) * e + Vec3(0f, 0.07f * sin(e * PI.toFloat()), 0f)
                guide.euler(0f, guideYawFrom + shortestTo(guideYawFrom, 0f) * min(1f, dt / 0.6f), 0f)
                if (m >= 1f && !crossedOut) { crossedOut = true; cat?.playScript("cat:rub-hand"); Fx.inkBurst(st.group, to + Vec3(0f, 0.02f, 0f), t); Fx.soundAt(guide, "ink-splash") }
                done = false
                if (dt >= dur + 3.2f) {
                    if (tableTarget != null) { startGuide("to-table", t, st); cat?.play("jump-up"); return }
                    done = true
                }
            }
            "to-table" -> {
                val to = tableTarget ?: guideFrom
                val landed = hop(dt, to, 0.18f)
                if (landed >= 0f && !crossedOut) { crossedOut = true; Fx.soundAt(guide, "cat-land"); cat?.play("sit"); TourStore.log("白猫落到桌上：$to") }
                if (landed >= 0f) {
                    // 落到桌上坐下，再慢慢转回来看观众
                    val tr = (to - guideFrom).horizontal()
                    val face = Math.toDegrees(atan2(tr.x, tr.z).toDouble()).toFloat()
                    guide.euler(0f, face + shortestTo(face, yawTo(to, st)) * min(1f, landed / 0.6f), 0f)
                }
                done = landed >= 0.8f
            }
            "leap-ledge" -> {
                val landed = hop(dt, EdoPortal.LEDGE_TOP, 0.18f)
                if (landed >= 0.15f) { startGuide("leap-in", t, st); cat?.play("jump-up"); return }
                done = false
            }
            "leap-in" -> {
                // 从门外一跃回画里：落点在窗台后面，过了门再缩小
                val to = st.guideSpot + Vec3(0f, 0f, -0.35f)
                val landed = hop(dt, to, 0.2f)
                if (landed >= 0f) {
                    val k2 = min(1f, landed / 0.5f)
                    guide.pos = to + Vec3(0f, 0f, -0.3f * k2); guide.scale(1f - 0.8f * k2)
                }
                done = false
            }
            "rub-hand" -> {
                guide.pos = guideFrom + towardVisitor * (0.18f * min(1f, dt / 0.6f))
                guide.euler(0f, yaw + 14f * sin(dt * 7f), 0f); done = dt >= 2.5f
            }
            "jump" -> {
                // 跳进下一张画：弧线往后、缩小（江户站先转身朝画里，再跳回门里）
                if (st.portal != null) guide.euler(0f, guideYawFrom + shortestTo(guideYawFrom, 180f) * min(1f, dt / 0.35f), 0f)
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

    /** 站在 [from]（站内）面朝观众要转到的角度：观众在站内 +Z 方向远处。 */
    private fun yawTo(from: Vec3, st: StationProps): Float {
        val visitor = Vec3(0f, 0f, st.standOff + 0.6f)
        val d = (visitor - from).horizontal()
        return Math.toDegrees(atan2(d.x, d.z).toDouble()).toFloat()
    }

    /** 实体在 [ref] 里的朝向角（度，绕 Y；+Z 为 0）。不读欧拉角：180° 读回来可能变成 (180, 0, 180)。 */
    private fun yawIn(e: Entity, ref: Entity): Float {
        val o = e.convertPositionTo(Vector3(0f, 0f, 0f), ref)
        val f = e.convertPositionTo(Vector3(0f, 0f, 1f), ref)
        return Math.toDegrees(atan2((f.x - o.x).toDouble(), (f.z - o.z).toDouble())).toFloat()
    }

    companion object {
        /** 气泡离视线最多偏多少（弧度，约 24°）。 */
        private const val VIEW_YAW = 0.42f
        /** 走动类：位置由程序挪，片段由 guideDo 挑。 */
        val CAT_SOUNDS = setOf("purr", "meow", "cat-land", "frame-pass")
        val MOVES = setOf("approach", "rub-hand", "jump", "land", "walk-to-you", "hop-loop")
        /** 姿态类：有骨骼片段时不再整体转动（否则头转两次）。 */
        val POSE_ONLY = setOf("wiggle", "turn-to-visitor", "look-side", "look-down", "look-up", "look-around", "stretch", "hop")
    }

    private fun shortestTo(from: Float, to: Float): Float {
        var d = (to - from) % 360f
        if (d > 180f) d -= 360f
        if (d < -180f) d += 360f
        return d
    }
}
