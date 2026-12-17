package com.huozhan.kumade.gesture

import com.huozhan.kumade.script.GestureKind
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** 合成一只手：palm 位置、掌心法线 n、手指方向 f（与 n 垂直）、张开程度。 */
fun synthHand(side: Side, palm: Vec3, n: Vec3, f: Vec3, spread: Float = 0.085f): Hand {
    val nn = n.normalized(); val ff = f.normalized()
    val s = if (side == Side.RIGHT) ff cross nn else nn cross ff // 从小指指向食指的方向
    val wrist = palm - ff * 0.04f
    val pts = Array(26) { palm }
    fun set(j: Joint, p: Vec3) { pts[j.ordinal] = p }
    set(Joint.PALM, palm); set(Joint.WRIST, wrist)
    val fingers = listOf(
        Triple(Joint.INDEX_METACARPAL, 0.025f, 0f), Triple(Joint.MIDDLE_METACARPAL, 0.005f, 0f),
        Triple(Joint.RING_METACARPAL, -0.015f, 0f), Triple(Joint.LITTLE_METACARPAL, -0.035f, 0f),
    )
    for ((mc, lateral, _) in fingers) {
        val base = wrist + ff * 0.065f + s * lateral
        set(mc, base)
        for (k in 1..4) set(Joint.entries[mc.ordinal + k], palm + s * lateral + ff * (spread * k / 4f))
    }
    for (k in 0..3) set(Joint.entries[Joint.THUMB_METACARPAL.ordinal + k], wrist + s * (0.03f + 0.01f * k) + ff * (0.02f * k))
    return Hand(side, pts.toList())
}

private fun frame(t: Double, left: Hand? = null, right: Hand? = null, head: HeadPose? = HeadPose(Vec3(0f, 1.6f, 0f), Vec3(0f, 0f, -1f))) =
    HandFrame(t, left, right, head)

class RecognizersTest {
    private val down = Vec3(0f, -1f, 0f)
    private val fwd = Vec3(0f, 0f, -1f)

    @Test fun palmNormalPointsOutOfPalmForBothHands() {
        val r = synthHand(Side.RIGHT, Vec3.ZERO, Vec3.UP, fwd)
        val l = synthHand(Side.LEFT, Vec3.ZERO, Vec3.UP, fwd)
        assertTrue(r.palmNormal.y > 0.95f)
        assertTrue(l.palmNormal.y > 0.95f)
        assertTrue(synthHand(Side.RIGHT, Vec3.ZERO, down, fwd).palmNormal.y < -0.95f)
    }

    @Test fun reachFiresAfterHoldAndNeedsRetractToRearm() {
        val r = ReachRecognizer()
        val near = synthHand(Side.RIGHT, Vec3(0.2f, 1.3f, -0.2f), down, fwd)
        val far = synthHand(Side.RIGHT, Vec3(0.2f, 1.3f, -0.6f), down, fwd)
        val ev = mutableListOf<GestureEvent>()
        var t = 0.0
        repeat(5) { ev += r.update(frame(t, right = near), GestureTargets()); t += 0.1 }
        assertEquals(0, ev.size)
        repeat(7) { ev += r.update(frame(t, right = far), GestureTargets()); t += 0.1 }
        assertEquals("保持后只触发一次", 1, ev.size)
        repeat(5) { ev += r.update(frame(t, right = far), GestureTargets()); t += 0.1 }
        assertEquals("保持伸着不重复触发", 1, ev.size)
        repeat(2) { ev += r.update(frame(t, right = near), GestureTargets()); t += 0.1 }
        repeat(7) { ev += r.update(frame(t, right = far), GestureTargets()); t += 0.1 }
        assertEquals(2, ev.size)
    }

    @Test fun reachRespectsZone() {
        val r = ReachRecognizer()
        val zone = OBox(Vec3(1f, 1.3f, -0.6f), Vec3(1f, 0f, 0f), Vec3.UP, Vec3(0f, 0f, 1f), 0.2f, 0.2f, 0.2f)
        val far = synthHand(Side.RIGHT, Vec3(0.2f, 1.3f, -0.6f), down, fwd)
        var n = 0
        for (i in 0..10) n += r.update(frame(i * 0.1, right = far), GestureTargets(reachZone = zone)).size
        assertEquals("手不在窗外区域就不算", 0, n)
    }

    @Test fun palmUpNeedsUpwardOpenHandHeld() {
        val r = PalmUpRecognizer()
        val up = synthHand(Side.LEFT, Vec3(0f, 1.1f, -0.35f), Vec3.UP, fwd)
        val fist = synthHand(Side.LEFT, Vec3(0f, 1.1f, -0.35f), Vec3.UP, fwd, spread = 0.03f)
        var n = 0
        for (i in 0..12) n += r.update(frame(i * 0.1, left = fist), GestureTargets()).size
        assertEquals(0, n)
        for (i in 13..15) n += r.update(frame(i * 0.1, left = up), GestureTargets()).size
        assertEquals(0, n)
        for (i in 16..30) n += r.update(frame(i * 0.1, left = up), GestureTargets()).size
        assertEquals(1, n)
    }

    @Test fun traceFollowsPathInOrder() {
        val path = (0..9).map { Vec3(it * 0.05f, 1f, -0.4f) }
        val r = TraceRecognizer()
        val t = GestureTargets(tracePath = path)
        var fired = 0
        // 先戳到路径最后一个点：不能跳到终点
        fired += r.update(frame(0.0, right = handWithTip(path.last())), t).size
        assertEquals(0f, r.progress, 1e-4f)
        path.forEachIndexed { i, p -> fired += r.update(frame(0.1 * (i + 1), right = handWithTip(p)), t).size }
        assertEquals(1f, r.progress, 1e-4f)
        assertEquals(1, fired)
    }

    private fun handWithTip(tip: Vec3): Hand {
        val h = synthHand(Side.RIGHT, Vec3(0f, 0f, 0f), down, fwd)
        return Hand(Side.RIGHT, h.joints.mapIndexed { i, p -> if (i == Joint.INDEX_TIP.ordinal) tip else p + Vec3(0f, 0.5f, 0f) })
    }

    @Test fun pressGlassAcceptsOneHandWithoutFiringAgainWhenSecondArrives() {
        val glass = OBox(Vec3(0f, 1.2f, -0.4f), Vec3(1f, 0f, 0f), Vec3.UP, Vec3(0f, 0f, 1f), 0.25f, 0.27f)
        val r = PressGlassRecognizer()
        val g = GestureTargets(glass = glass)
        // 掌心朝 -Z（朝玻璃），贴在玻璃前 2 cm
        val l = synthHand(Side.LEFT, Vec3(-0.1f, 1.2f, -0.38f), fwd, Vec3.UP)
        val rr = synthHand(Side.RIGHT, Vec3(0.1f, 1.2f, -0.38f), fwd, Vec3.UP)
        var n = 0
        for (i in 0..12) n += r.update(frame(i * 0.1, left = l), g).size
        assertEquals("一只手即可", 1, n)
        for (i in 13..26) n += r.update(frame(i * 0.1, left = l, right = rr), g).size
        assertEquals(1, n)
    }

    @Test fun fingerTouchRequiresDwellInsideGlass() {
        val glass = OBox(Vec3(0f, 1.2f, -0.57f), Vec3(1f, 0f, 0f), Vec3.UP, -fwd, 0.25f, 0.27f)
        val r = PressGlassRecognizer()
        fun touch(t: Double, x: Float, z: Float) =
            r.update(frame(t, right = tipAt(Vec3(x, 1.2f, z))), GestureTargets(glass = glass))
        assertTrue(touch(0.0, 0.5f, -0.57f).isEmpty())
        assertTrue(touch(0.2, 0.5f, -0.57f).isEmpty())
        assertTrue(touch(0.3, 0f, -0.39f).isEmpty())
        assertTrue(r.status.progress in 0.01f..0.49f)
        assertTrue(touch(0.4, 0f, -0.52f).isEmpty())
        assertEquals(Side.RIGHT, touch(0.58, 0f, -0.57f).single().side)
    }

    @Test fun handSwitchCannotFinishPalmHoldAndClosedHandCannotMaskOpenHand() {
        val r = PalmUpRecognizer()
        val l = synthHand(Side.LEFT, Vec3.ZERO, Vec3.UP, fwd)
        val fist = synthHand(Side.LEFT, Vec3.ZERO, Vec3.UP, fwd, spread = 0.03f)
        val right = synthHand(Side.RIGHT, Vec3.ZERO, Vec3(0.8f, 0.6f, 0f), fwd)
        r.update(frame(0.0, left = l), GestureTargets())
        assertTrue(r.update(frame(0.31, fist, right), GestureTargets()).isEmpty())
        assertEquals(Side.RIGHT, r.update(frame(0.62, fist, right), GestureTargets()).single().side)
    }

    @Test fun staleFrameDoesNotCompleteReachAndNewBeatRearmsIt() {
        val events = mutableListOf<GestureEvent>()
        val hub = GestureHub { events += it }
        val hand = synthHand(Side.RIGHT, Vec3(0f, 1.2f, -0.34f), down, fwd)
        fun feed(t: Double) = hub.feed(frame(t, right = hand))
        feed(0.0); feed(0.2)
        assertTrue(hub.expire(0.5))
        assertEquals(null, hub.lastFrame)
        feed(4.0); feed(4.2)
        assertTrue(events.isEmpty())
        feed(4.3)
        assertEquals(1, events.size)
        hub.beginWait(GestureKind.REACH)
        feed(4.4); feed(4.6); feed(4.7)
        assertEquals(2, events.size)
    }

    @Test fun traceSurvivesTrackingGapAndTwoHandsCanFinishTogether() {
        val path = listOf(Vec3.ZERO, Vec3(0.2f, 0f, 0f))
        val events = mutableListOf<GestureEvent>()
        val hub = GestureHub { events += it }
        hub.targets = GestureTargets(tracePath = path)
        hub.feed(frame(0.0, right = tipAt(path.first())))
        hub.expire(1.0)
        assertEquals(0.5f, hub.trace.progress)
        val hand = tipAt(path.last())
        hub.feed(frame(1.1, Hand(Side.LEFT, hand.joints), hand))
        assertEquals(1, events.count { it.kind == GestureKind.TRACE })
    }

    @Test fun clapCountsTejimeRhythm() {
        val c = ClapRecognizer()
        val events = mutableListOf<GestureEvent>()
        var t = 0.0
        fun clapOnce() {
            // 张开 30 cm → 合拢 3 cm，用 4 帧（约 0.13 s）
            for (d in listOf(0.30f, 0.20f, 0.10f, 0.03f, 0.03f, 0.18f)) {
                val l = synthHand(Side.LEFT, Vec3(-d / 2, 1.2f, -0.35f), Vec3(1f, 0f, 0f), Vec3.UP)
                val r = synthHand(Side.RIGHT, Vec3(d / 2, 1.2f, -0.35f), Vec3(-1f, 0f, 0f), Vec3.UP)
                events += c.update(frame(t, l, r), GestureTargets()); t += 0.033
            }
        }
        fun pause(s: Double) {
            val l = synthHand(Side.LEFT, Vec3(-0.15f, 1.2f, -0.35f), Vec3(1f, 0f, 0f), Vec3.UP)
            val r = synthHand(Side.RIGHT, Vec3(0.15f, 1.2f, -0.35f), Vec3(-1f, 0f, 0f), Vec3.UP)
            val end = t + s
            while (t < end) { events += c.update(frame(t, l, r), GestureTargets()); t += 0.05 }
        }
        for ((g, n) in listOf(3, 3, 3, 1).withIndex()) {
            repeat(n) { clapOnce() }
            if (g < 3) pause(0.8)
        }
        val claps = events.filter { !it.sequenceEnded }
        assertEquals(10, claps.size)
        assertEquals(listOf(3, 3, 3, 1), claps.last().clapGroups)
        pause(2.0)
        assertTrue(events.last().sequenceEnded)
        assertEquals(10, events.last().clapCount)
    }

    @Test fun slowlyTouchingHandsIsNotAClap() {
        val c = ClapRecognizer()
        var n = 0
        var t = 0.0
        var d = 0.3f
        while (d > 0.02f) {
            val l = synthHand(Side.LEFT, Vec3(-d / 2, 1.2f, -0.35f), Vec3(1f, 0f, 0f), Vec3.UP)
            val r = synthHand(Side.RIGHT, Vec3(d / 2, 1.2f, -0.35f), Vec3(-1f, 0f, 0f), Vec3.UP)
            n += c.update(frame(t, l, r), GestureTargets()).count { it.kind == GestureKind.CLAP && !it.sequenceEnded }
            t += 0.033; d -= 0.004f // 约 0.12 m/s
        }
        assertEquals(0, n)
    }

    @Test fun clapCountsWhenTrackingDropsAtContact() {
        val c = ClapRecognizer()
        var n = 0
        var t = 0.0
        for (d in listOf(0.30f, 0.22f, 0.12f)) {
            val l = synthHand(Side.LEFT, Vec3(-d / 2, 1.2f, -0.35f), Vec3(1f, 0f, 0f), Vec3.UP)
            val r = synthHand(Side.RIGHT, Vec3(d / 2, 1.2f, -0.35f), Vec3(-1f, 0f, 0f), Vec3.UP)
            n += c.update(frame(t, l, r), GestureTargets()).size; t += 0.033
        }
        n += c.update(frame(t, null, null), GestureTargets()).size
        assertEquals(1, n)
    }

    @Test fun reachHighNeedsHandAboveHead() {
        val r = ReachRecognizer()
        val g = GestureTargets(reachAboveHead = true)
        val forward = synthHand(Side.RIGHT, Vec3(0.2f, 1.3f, -0.6f), down, fwd)
        val high = synthHand(Side.RIGHT, Vec3(0.1f, 1.85f, -0.3f), fwd, Vec3.UP)
        var n = 0
        for (i in 0..10) n += r.update(frame(i * 0.1, right = forward), g).size
        assertEquals("往前伸不算举高", 0, n)
        for (i in 11..20) n += r.update(frame(i * 0.1, right = high), g).size
        assertEquals(1, n)
    }

    @Test fun traceCompletesAtSeventyPercent() {
        val path = (0..9).map { Vec3(it * 0.05f, 1f, -0.4f) }
        val r = TraceRecognizer()
        val t = GestureTargets(tracePath = path)
        var fired = 0
        path.take(6).forEachIndexed { i, p -> fired += r.update(frame(0.1 * i, right = tipAt(p)), t).size }
        assertEquals(0, fired)
        fired += r.update(frame(1.0, right = tipAt(path[6])), t).size
        assertEquals("描到第 7 个点（70%）触发", 1, fired)
    }

    private fun tipAt(tip: Vec3): Hand {
        val h = synthHand(Side.RIGHT, Vec3(0f, 0f, 0f), down, fwd)
        return Hand(Side.RIGHT, h.joints.mapIndexed { i, p -> if (i == Joint.INDEX_TIP.ordinal) tip else p + Vec3(0f, 0.5f, 0f) })
    }

    @Test fun clapEventsCarryThreeSecondWindow() {
        val c = ClapRecognizer()
        assertEquals(1, c.registerClap(0.0).recentClaps)
        assertEquals(2, c.registerClap(0.4).recentClaps)
        assertEquals(3, c.registerClap(0.8).recentClaps)
        assertEquals("3 秒前的不算", 1, c.registerClap(5.0).recentClaps)
    }
}
