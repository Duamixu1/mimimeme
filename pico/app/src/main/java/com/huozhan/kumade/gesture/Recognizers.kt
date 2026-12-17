package com.huozhan.kumade.gesture

import com.huozhan.kumade.script.GestureKind
import kotlin.math.abs

/** 有朝向的盒子 / 矩形：center + 三个正交轴（right、up、normal 朝观众）+ 半尺寸。 */
data class OBox(
    val center: Vec3,
    val right: Vec3,
    val up: Vec3,
    val normal: Vec3,
    val halfW: Float,
    val halfH: Float,
    val halfD: Float = 0f,
) {
    /** 点在盒子局部坐标里的 (u, v, d)。d>0 表示在 normal 那一侧（观众这边）。 */
    fun local(p: Vec3): Vec3 { val r = p - center; return Vec3(r dot right, r dot up, r dot normal) }

    fun contains(p: Vec3, margin: Float = 0f): Boolean {
        val l = local(p)
        return abs(l.x) <= halfW + margin && abs(l.y) <= halfH + margin && abs(l.z) <= halfD + margin
    }
}

/** 当前站给手势的空间目标（世界坐标）。没给的手势按通用条件识别。 */
data class GestureTargets(
    val reachZone: OBox? = null,
    val tracePath: List<Vec3>? = null,
    val glass: OBox? = null,
    /** 结尾「把熊手举高」：伸手要求手高过头（剧本里同一个 gesture:reach，按站区分）。 */
    val reachAboveHead: Boolean = false,
)

data class GestureEvent(
    val kind: GestureKind,
    val t: Double,
    val side: Side? = null,
    val clapCount: Int = 0,
    val clapGroups: List<Int> = emptyList(),
    val sequenceEnded: Boolean = false,
    val simulated: Boolean = false,
    /** 最近 3 秒内拍了几下（剧本：3 秒内 ≥ 3 下算 clap）。 */
    val recentClaps: Int = clapCount,
)

/** 识别器在调试面板上显示的状态。 */
data class RecognizerStatus(
    val kind: GestureKind,
    val progress: Float = 0f,
    val detail: String = "",
    val lastFiredAt: Double? = null,
    val side: Side? = null,
)

interface Recognizer {
    val kind: GestureKind
    /** 喂一帧，返回这一帧触发的事件（多半是空）。 */
    fun update(f: HandFrame, targets: GestureTargets): List<GestureEvent>
    val status: RecognizerStatus
    fun reset() {}
}

/**
 * 伸手：手掌沿视线水平方向伸出头部 [minExtension] 米以上，保持 [hold] 秒。
 * 给了 reachZone（窗外那块空间）时还要求手掌在区域里。缩回到 [rearm] 以内才能再次触发。
 */
class ReachRecognizer(
    val minExtension: Float = 0.32f,
    val rearm: Float = 0.23f,
    val hold: Float = 0.28f,
    /** 举高模式：手掌高过头顶多少米。 */
    val aboveHead: Float = 0.05f,
) : Recognizer {
    override val kind = GestureKind.REACH
    private var holdStart: Double? = null
    private var armed = true
    private var lastFired: Double? = null
    override var status = RecognizerStatus(kind); private set

    override fun update(f: HandFrame, targets: GestureTargets): List<GestureEvent> {
        if (targets.reachAboveHead) return updateHigh(f)
        var best = 0f
        var bestSide: Side? = null
        var inZone = false
        for (h in f.hands) {
            val ext = extension(h, f.head)
            val zoneOk = targets.reachZone?.let { zone ->
                val p = zone.local(h.palm)
                abs(p.x) <= zone.halfW + 0.08f && abs(p.y) <= zone.halfH + 0.08f &&
                    p.z in (-zone.halfD - 0.05f)..(zone.halfD + 0.22f)
            } ?: true
            if ((zoneOk && !inZone) || (inZone == zoneOk && ext > best)) {
                best = ext; bestSide = h.side; inZone = zoneOk
            }
        }
        val ok = best >= minExtension && inZone
        if (!armed && best < rearm) armed = true
        val out = mutableListOf<GestureEvent>()
        if (bestSide != status.side) holdStart = null
        if (ok && armed) {
            val s = holdStart ?: f.t.also { holdStart = it }
            if (f.t - s >= hold) {
                out += GestureEvent(kind, f.t, bestSide)
                armed = false; holdStart = null; lastFired = f.t
            }
        } else holdStart = null
        val prog = when {
            !inZone -> 0f
            !armed -> 1f
            else -> 0.5f * (2f * best / minExtension - 1f).coerceIn(0f, 1f) +
                0.5f * (holdStart?.let { ((f.t - it) / hold).toFloat() } ?: 0f)
        }
        status = RecognizerStatus(kind, prog, "伸出 %.2f m%s".format(best, if (!inZone) " · 往画框靠近" else ""), lastFired, bestSide)
        return out
    }

    private fun updateHigh(f: HandFrame): List<GestureEvent> {
        val head = f.head
        val best = f.hands.maxByOrNull { it.palm.y }
        val over = if (head != null && best != null) best.palm.y - head.position.y else -1f
        if (!armed && over < -0.1f) armed = true
        val out = mutableListOf<GestureEvent>()
        if (best?.side != status.side) holdStart = null
        if (over >= aboveHead && armed) {
            val s = holdStart ?: f.t.also { holdStart = it }
            if (f.t - s >= hold) { out += GestureEvent(kind, f.t, best?.side); armed = false; holdStart = null; lastFired = f.t }
        } else holdStart = null
        status = RecognizerStatus(kind, ((over + 0.3f) / 0.35f).coerceIn(0f, 1f), "举高模式 · 手比头高 %.2f m".format(over), lastFired, best?.side)
        return out
    }

    private fun extension(h: Hand, head: HeadPose?): Float {
        if (head == null) return 0f
        val fwd = head.forward.horizontal().normalized()
        return (h.palm - head.position).horizontal() dot fwd
    }

    override fun reset() { holdStart = null; armed = true; status = RecognizerStatus(kind) }
}

/** 摊掌：允许手腕自然倾斜，优先选张开的手，短暂角度抖动不打断计时。 */
class PalmUpRecognizer(
    val minUpDot: Float = 0.55f,
    val minSpread: Float = 0.05f,
    val hold: Float = 0.30f,
) : Recognizer {
    override val kind = GestureKind.PALM_UP
    private var holdStart: Double? = null
    private var fired = false
    private var lastFired: Double? = null
    override var status = RecognizerStatus(kind); private set

    override fun update(f: HandFrame, targets: GestureTargets): List<GestureEvent> {
        val open = f.hands.filter { it.fingerSpread >= minSpread }
        val best = open.firstOrNull { it.side == status.side && it.palmNormal.y >= minUpDot - 0.10f && holdStart != null }
            ?: open.maxByOrNull { it.palmNormal.y }
        if (best?.side != status.side) { holdStart = null; fired = false }
        val up = best?.let { it.palmNormal dot Vec3.UP } ?: -1f
        val spread = best?.fingerSpread ?: 0f
        val ok = up >= (if (holdStart == null) minUpDot else minUpDot - 0.10f) && spread >= minSpread
        val out = mutableListOf<GestureEvent>()
        if (ok) {
            val s = holdStart ?: f.t.also { holdStart = it }
            if (!fired && f.t - s >= hold) {
                out += GestureEvent(kind, f.t, best?.side)
                fired = true; lastFired = f.t
            }
        } else { holdStart = null; fired = false }
        val prog = holdStart?.let { 0.35f + 0.65f * ((f.t - it) / hold).toFloat().coerceIn(0f, 1f) }
            ?: 0.35f * (up / minUpDot).coerceIn(0f, 1f)
        status = RecognizerStatus(kind, prog, "朝上 %.2f · 张开 %.3f m".format(up, spread), lastFired, best?.side)
        return out
    }

    override fun reset() { holdStart = null; fired = false; status = RecognizerStatus(kind) }
}

/**
 * 描线：食指指尖依次经过路径上的点（离点 < [radius] 米算经过，允许跳过一两个点）。
 * 进度只增不减；走完整条路径触发一次。没给路径时不识别（模拟器里用调试按钮）。
 */
class TraceRecognizer(
    val radius: Float = 0.05f,
    val lookAhead: Int = 2,
    /** 走完路径的这个比例就算描完（剧本：约 70%）。 */
    val completeRatio: Float = 0.7f,
) : Recognizer {
    override val kind = GestureKind.TRACE
    private var path: List<Vec3>? = null
    private var reached = 0
    private var done = false
    private var lastFired: Double? = null
    override var status = RecognizerStatus(kind); private set

    val progress get() = path?.let { if (it.isEmpty()) 0f else reached.toFloat() / it.size } ?: 0f

    override fun update(f: HandFrame, targets: GestureTargets): List<GestureEvent> {
        val p = targets.tracePath
        if (p != path) { path = p; reached = 0; done = false }
        if (p.isNullOrEmpty()) {
            status = RecognizerStatus(kind, 0f, "这一站没有针脚路径", lastFired); return emptyList()
        }
        val out = mutableListOf<GestureEvent>()
        var tipDist = Float.MAX_VALUE
        if (reached < p.size) {
            for (h in f.hands) {
                if (reached == p.size) break
                val tip = h.indexTip
                tipDist = minOf(tipDist, tip.distanceTo(p[reached]))
                for (k in reached until minOf(p.size, reached + 1 + lookAhead)) {
                    if (tip.distanceTo(p[k]) < radius) reached = k + 1
                }
            }
            if (!done && reached >= kotlin.math.ceil(p.size * completeRatio).toInt()) { out += GestureEvent(kind, f.t); lastFired = f.t; done = true }
        }
        status = RecognizerStatus(kind, progress, "针脚 $reached/${p.size}" + if (tipDist < 10f) " · 离下一针 %.2f m".format(tipDist) else "", lastFired)
        return out
    }

    override fun reset() { reached = 0; done = false }
}

/**
 * 单手触碰。先按玻璃边界筛选，再用食指或掌心到玻璃的垂直距离驱动提示。
 */
class PressGlassRecognizer(
    val hold: Float = 0.16f,
    val maxFront: Float = 0.09f,
    val maxBehind: Float = 0.09f,
) : Recognizer {
    override val kind = GestureKind.PRESS_GLASS
    private var holdStart: Double? = null
    private var fired = false
    private var lastFired: Double? = null
    override var status = RecognizerStatus(kind); private set

    override fun update(f: HandFrame, targets: GestureTargets): List<GestureEvent> {
        val g = targets.glass
        if (g == null) { status = RecognizerStatus(kind, 0f, "这一站没有玻璃面", lastFired); return emptyList() }
        val nearby = f.hands.mapNotNull { h ->
            val local = listOf(h.indexTip, h.palm).map(g::local)
                .filter { abs(it.x) <= g.halfW + 0.03f && abs(it.y) <= g.halfH + 0.03f && it.z in -maxBehind..(maxFront + 0.15f) }
                .minByOrNull { abs(it.z) } ?: return@mapNotNull null
            h.side to local
        }
        val point = nearby.firstOrNull { it.first == status.side && it.second.z <= maxFront }
            ?: nearby.minByOrNull { abs(it.second.z) }
        if (point?.first != status.side) holdStart = null
        val distance = point?.second?.z ?: Float.POSITIVE_INFINITY
        val ok = distance <= maxFront
        contact = point?.second?.let { g.center + g.right * it.x + g.up * it.y + g.normal * 0.01f }
        val out = mutableListOf<GestureEvent>()
        if (ok) {
            val s = holdStart ?: f.t.also { holdStart = it }
            if (!fired && f.t - s >= hold) { out += GestureEvent(kind, f.t, point?.first); fired = true; lastFired = f.t }
        } else { holdStart = null; fired = false }
        val prog = holdStart?.let { 0.5f + 0.5f * ((f.t - it) / hold).toFloat().coerceIn(0f, 1f) }
            ?: 0.5f * (1f - (distance - maxFront) / 0.15f).coerceIn(0f, 1f)
        status = RecognizerStatus(kind, prog, if (point == null) "靠近玻璃" else "距玻璃 %.2f m".format(distance), lastFired, point?.first)
        return out
    }

    var contact: Vec3? = null
        private set

    override fun reset() { holdStart = null; fired = false; contact = null; status = RecognizerStatus(kind) }
}

/**
 * 拍手：两掌心距离从张开（> [openDist]）快速合到 < [closeDist]，合拢速度 > [minSpeed] m/s 记一次。
 * 相邻两拍间隔 > [groupGap] 秒算新的一组；> [sequenceGap] 秒没拍，这一串结束（发 sequenceEnded 事件）。
 * 手締め（一本締め）= 3-3-3-1。
 */
class ClapRecognizer(
    val openDist: Float = 0.12f,
    val closeDist: Float = 0.07f,
    val minSpeed: Float = 0.4f,
    val groupGap: Double = 0.7,
    val sequenceGap: Double = 1.6,
    val lostDist: Float = 0.15f,
) : Recognizer {
    override val kind = GestureKind.CLAP
    private var opened = true
    private var prevDist: Float? = null
    private var prevT = 0.0
    private var maxClosingSpeed = 0f
    private var lastClap: Double? = null
    private val groups = mutableListOf<Int>()
    private val times = ArrayDeque<Double>()
    private var lastFired: Double? = null
    override var status = RecognizerStatus(kind); private set

    val count get() = groups.sum()
    val currentGroups: List<Int> get() = groups.toList()

    override fun update(f: HandFrame, targets: GestureTargets): List<GestureEvent> {
        val out = mutableListOf<GestureEvent>()
        lastClap?.let { lc ->
            if (f.t - lc > sequenceGap && groups.isNotEmpty()) {
                out += GestureEvent(kind, f.t, clapCount = count, clapGroups = groups.toList(), sequenceEnded = true, recentClaps = 0)
                groups.clear(); lastClap = null
            }
        }
        val l = f.left; val r = f.right
        if (l == null || r == null) {
            // 真机上两掌相碰时常常丢追踪：快速合拢到 15 cm 内后紧接着丢手，也算一拍
            val pd = prevDist
            if (pd != null && pd < lostDist && opened && maxClosingSpeed >= minSpeed && f.t - prevT < 0.15) {
                opened = false; maxClosingSpeed = 0f
                out += registerClap(f.t)
            }
            prevDist = null
            status = RecognizerStatus(kind, 0f, "需要两只手 · 已拍 $count ${groups}", lastFired); return out
        }
        val d = l.palm.distanceTo(r.palm)
        prevDist?.let { pd ->
            val dt = (f.t - prevT).toFloat()
            if (dt > 0f) {
                val v = (pd - d) / dt // 合拢为正
                maxClosingSpeed = if (d < openDist) maxOf(maxClosingSpeed, v) else v.coerceAtLeast(0f)
            }
        }
        if (d > openDist) opened = true
        if (opened && d < closeDist && maxClosingSpeed >= minSpeed) {
            opened = false; maxClosingSpeed = 0f
            out += registerClap(f.t)
        }
        prevDist = d; prevT = f.t
        status = RecognizerStatus(kind, (count / 10f).coerceAtMost(1f), "两掌 %.2f m · 已拍 $count $groups".format(d), lastFired)
        return out
    }

    /** 调试按钮也走这里，保证节奏计数和真识别一致。 */
    fun registerClap(t: Double, simulated: Boolean = false): GestureEvent {
        val lc = lastClap
        if (lc == null || t - lc > groupGap) groups += 1 else groups[groups.lastIndex] = groups.last() + 1
        lastClap = t; lastFired = t
        times.addLast(t)
        while (times.isNotEmpty() && t - times.first() > 3.0) times.removeFirst()
        return GestureEvent(kind, t, clapCount = count, clapGroups = groups.toList(), simulated = simulated, recentClaps = times.size)
    }

    /** 只检查串是否结束（没有手部数据时由调试 / 模拟器路径调用）。 */
    fun pollSequenceEnd(t: Double): GestureEvent? {
        val lc = lastClap ?: return null
        if (t - lc > sequenceGap && groups.isNotEmpty()) {
            val e = GestureEvent(kind, t, clapCount = count, clapGroups = groups.toList(), sequenceEnded = true, simulated = true, recentClaps = 0)
            groups.clear(); lastClap = null
            return e
        }
        return null
    }

    fun dropMotion() { opened = true; prevDist = null; maxClosingSpeed = 0f }
    override fun reset() { groups.clear(); times.clear(); lastClap = null; dropMotion(); status = RecognizerStatus(kind) }
}
