package com.huozhan.kumade.gesture

import com.huozhan.kumade.script.GestureKind

/**
 * 把一帧手部数据分给五个识别器，事件交给 [onEvent]。每个识别器可以单独开关，便于单独测试。
 * 模拟器里拿不到（或只有一只手）时，用 [simulate] 从调试按钮注入事件。
 */
class GestureHub(private val onEvent: (GestureEvent) -> Unit) {
    val reach = ReachRecognizer()
    val palmUp = PalmUpRecognizer()
    val trace = TraceRecognizer()
    val pressGlass = PressGlassRecognizer()
    val clap = ClapRecognizer()
    val all: List<Recognizer> = listOf(reach, palmUp, trace, pressGlass, clap)

    val enabled = GestureKind.entries.associateWith { true }.toMutableMap()
    var targets = GestureTargets()
        set(value) { if (value != field) { field = value; trace.reset(); pressGlass.reset() } }

    var framesSeen = 0L; private set
    var lastFrame: HandFrame? = null; private set

    fun feed(f: HandFrame) {
        if (lastFrame?.let { it.t >= f.t } == true) return
        expire(f.t)
        framesSeen++
        lastFrame = f
        for (r in all) {
            if (enabled[r.kind] != true) continue
            r.update(f, targets).forEach(onEvent)
        }
    }

    /** 无回调也要清掉旧坐标和连续计时。描线已走过的点仍然有效。 */
    fun expire(t: Double): Boolean {
        val frame = lastFrame ?: return false
        if (t - frame.t <= 0.25) return false
        lastFrame = null
        reach.reset()
        palmUp.reset()
        pressGlass.reset()
        clap.dropMotion()
        return true
    }

    fun beginWait(kind: GestureKind) {
        if (kind != GestureKind.CLAP) all.first { it.kind == kind }.reset()
    }

    /** 没有手部帧时也要推进拍手串的结束判定。 */
    fun idle(t: Double) {
        clap.pollSequenceEnd(t)?.let(onEvent)
    }

    fun simulate(kind: GestureKind, t: Double) {
        if (kind == GestureKind.CLAP) onEvent(clap.registerClap(t, simulated = true))
        else onEvent(GestureEvent(kind, t, simulated = true))
    }

    fun statuses(): List<RecognizerStatus> = all.map { it.status }
}
