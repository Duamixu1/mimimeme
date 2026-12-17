package com.huozhan.kumade.lab

import com.huozhan.kumade.gesture.Vec3
import kotlin.math.abs
import kotlin.math.exp
import kotlin.math.sin

/** 只处理一位参与者的右肩。每个新曝光只交一次，时间单位秒，世界坐标单位米。 */
internal class Perch(val home: Vec3) {
    enum class Phase(val title: String) {
        WAIT("等待一位同伴"), AIM("确认肩膀"), JUMP("起跳"), RIDE("跟随中"),
        HOLD("暂时失去目标"), BACK("跳回原处"), REST("已回到原处")
    }
    var phase = Phase.WAIT
        private set
    var position = home
        private set
    private var start = home
    private var startTime = 0.0
    private var previous: Vec3? = null
    private var target = home
    private var velocity = Vec3.ZERO
    private var last = Double.NEGATIVE_INFINITY
    private var count = 0
    val marker get() = if (phase == Phase.AIM) target else null

    // Acquisition uses the camera ray. Once locked, follow motion in metres,
    // independently of screen order or a turn of the visitor's head.
    fun observeFrame(points: List<Vec3>, aimed: Vec3?, time: Double, now: Double) {
        if (phase == Phase.WAIT || phase == Phase.AIM) {
            if (aimed != null && aimed in points) observe(aimed, time, now)
            return
        }
        if (phase != Phase.JUMP && phase != Phase.RIDE && phase != Phase.HOLD) return
        val dt = time - last
        if (dt <= 0.0 || dt > 0.42) return
        val prediction = (previous ?: return) + velocity * dt.coerceAtMost(.24).toFloat()
        val ranked = points.filter { it.length().isFinite() }.sortedBy { it.distanceTo(prediction) }
        val point = ranked.firstOrNull() ?: return
        val distance = point.distanceTo(prediction)
        if (distance > .093f + 1.15f * dt.coerceAtMost(.20)) return
        // Ambiguous shoulders are a tracking gap, never a reason to switch people.
        if (ranked.size > 1 && ranked[1].distanceTo(prediction) - distance < .075f) return
        observe(point, time, now)
    }

    fun observe(point: Vec3, time: Double, now: Double) {
        if (phase == Phase.BACK || phase == Phase.REST || time <= last ||
            now - time !in -0.005..0.25 || !point.length().isFinite()) return
        val dt = time - last
        val old = previous
        val acquiring = phase == Phase.WAIT || phase == Phase.AIM
        if (old != null && (dt > 0.42 || point.distanceTo(old) > 0.095f + 1.9f * dt.coerceAtMost(0.14))) {
            if (!acquiring) return
            reset()
        }
        if (previous == null) {
            phase = Phase.AIM
            startTime = time
            target = point
        } else {
            val gain = (1 - exp(-dt / 0.064)).toFloat()
            val delta = point - target
            val v = delta * (gain / dt.toFloat())
            velocity += (v * (1.6f / v.length().coerceAtLeast(1.6f)) - velocity) * 0.38f
            target += delta * gain
        }
        previous = point
        last = time
        count++
        if (phase == Phase.AIM && count >= 5 && time - startTime >= 0.38) {
            phase = Phase.JUMP
            startTime = now
        }
        if (phase == Phase.HOLD) phase = Phase.RIDE
    }

    fun recall(now: Double) {
        if (phase == Phase.BACK || phase == Phase.REST) return
        start = position
        startTime = now
        phase = if (position == home) Phase.REST else Phase.BACK
    }

    fun reset() {
        phase = Phase.WAIT
        count = 0
        velocity = Vec3.ZERO
        previous = null
        last = Double.NEGATIVE_INFINITY
        position = home
    }

    fun tick(now: Double): Vec3 {
        val age = now - last
        if (phase == Phase.AIM && age > 0.21) reset()
        if (phase == Phase.JUMP || phase == Phase.RIDE || phase == Phase.HOLD) {
            if (age > 0.42) recall(now)
            else if (age > 0.16 && phase == Phase.RIDE) phase = Phase.HOLD
        }
        val goal = target + velocity * (age + 0.04).coerceIn(0.0, 0.1).toFloat()
        val elapsed = (now - startTime).toFloat()
        position = when (phase) {
            Phase.JUMP -> arc(home, goal, elapsed / 0.85f, Phase.RIDE)
            Phase.RIDE -> goal
            Phase.HOLD -> position
            Phase.BACK -> arc(start, home, elapsed / 0.75f, Phase.REST)
            else -> home
        }
        return position
    }

    private fun arc(a: Vec3, b: Vec3, u: Float, done: Phase): Vec3 {
        val t = u.coerceIn(0f, 1f)
        if (t == 1f) phase = done
        return a + (b - a) * t + Vec3.UP * (4f * t * (1 - t) * 0.28f)
    }
}

/** 仅供模拟器回放。走过、短遮挡、离场，和真机共用起落与丢失状态机。 */
internal fun simulatedShoulder(t: Double) =
    Vec3(0.36f * sin(t.toFloat()) - .09f, -0.09f + 0.018f * abs(sin(t.toFloat() * 5)), -1.42f)

internal fun rehearsal(t: Double): Vec3? =
    if (t < 1.0 || t > 8.2 || t in 4.4..4.64) null else simulatedShoulder(t)

/** Two different depths, alternating detector order, a short gap and a permanent departure. */
internal fun visitor(t: Double, amber: Boolean): Vec3 {
    val x = .43f * kotlin.math.cos((t - 1.45).toFloat() * .84f)
    return Vec3((if (amber) x else -x) - .166f,
        -.095f + .018f * abs(sin(t.toFloat() * 5f)), if (amber) -1.86f else -1.47f)
}

internal fun Perch.rehearsePair(t: Double, now: Double, amber: Boolean) {
    if (t < 1.0) return
    val wanted = visitor(t, amber)
    val other = visitor(t, !amber)
    val points = when {
        t > 8.2 || t in 4.4..4.64 -> listOf(other)
        (t * 10).toInt() % 2 == 0 -> listOf(wanted, other)
        else -> listOf(other, wanted)
    }
    observeFrame(points, wanted, now, now)
}
