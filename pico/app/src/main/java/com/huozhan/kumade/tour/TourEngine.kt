package com.huozhan.kumade.tour

import com.huozhan.kumade.script.Beat
import com.huozhan.kumade.script.GestureKind
import com.huozhan.kumade.script.Script
import com.huozhan.kumade.script.Station
import com.huozhan.kumade.script.Trigger

/**
 * 站点状态机。纯 Kotlin，不依赖 SDK，时间由调用方传入（秒），方便单元测试。
 * 语义按 `docs/剧本/动作与音效清单.md`「等待和超时」一节：
 *
 * 1. 进站播 trigger=enter 的那一拍。一拍播完（加上 hold）后接 next；`after:<id>` 的节拍同样在 <id> 播完后接上。
 * 2. 接上的是 gesture:/item: 节拍 G 时，进入「等待 G」并开始计时；等 item 时吉祥物出现在观众面前（熊手窗「待挂」）。
 * 3. 等待中识别到 G → 立刻播 G。超时提示正在播时识别到也算：这句播完就播 G。
 * 4. 计时到了某个 `timer:N` + `waits: G` 的提示节拍就播它。播完：没有 force → 回去接着等，计时不清零；
 *    force → 停止等待，直接播 G（由猫替观众做完）。
 * 5. 猫还在说上一句时观众就照做了：记下来，等待一开始就直接触发（[EARLY_WINDOW] 秒内有效）。
 * 6. 一拍播完没有后续 → 本站结束（盖章），[STATION_GAP] 秒后进下一站；最后一站结束 → 展线结束。
 *
 * 兼容旧占位稿：G 没有任何提示节拍时，用 beat.timeout（默认 [DEFAULT_INPUT_TIMEOUT]）+ fallback 兜底；
 * 不在 waits 里的 timer 节拍按「武装后 N 秒」触发；同时武装的 after: 节拍会抢先（旧的分支写法）。
 */
class TourEngine(
    val script: Script,
    private val listener: (TourEvent) -> Unit = {},
) {
    data class Armed(val beat: Beat, val armedAt: Double)

    /** 正在等的手势 / 吉祥物节拍。 */
    class Wait(val beat: Beat, val start: Double) {
        val firedHints = mutableSetOf<String>()
        /** 提示节拍播着的时候手势就来了。 */
        var satisfied = false
    }

    enum class PlayMode { NORMAL, HINT, FORCED, DEMO }

    var stationIndex = -1
        private set
    var playing: Beat? = null
        private set
    var playMode = PlayMode.NORMAL
        private set
    private var playStart = 0.0
    var armed: List<Armed> = emptyList()
        private set
    var waiting: Wait? = null
        private set
    private var stationEndAt: Double? = null
    var finished = false
        private set

    val collected = linkedSetOf<String>()
    val offered = linkedSetOf<String>()
    val stamps = linkedSetOf<String>()

    val station: Station? get() = script.stations.getOrNull(stationIndex)

    /** 兼容旧接口：播的是超时 / 替做的节拍。 */
    val playingTimedOut get() = playMode == PlayMode.FORCED

    fun start(now: Double) {
        finished = false
        collected.clear(); offered.clear(); stamps.clear()
        enterStation(0, now)
    }

    fun jumpToStation(index: Int, now: Double) {
        finished = false
        enterStation(index.coerceIn(0, script.stations.lastIndex), now)
    }

    /** 当前等待离下一次提示 / 替做还剩几秒（UI 倒计时用）。 */
    fun waitRemaining(now: Double): Int? {
        val w = waiting ?: return null
        val st = station ?: return null
        val next = st.hintsFor(w.beat.id).firstOrNull { it.id !in w.firedHints }
        val at = next?.let { (it.trigger as Trigger.Timer).seconds.toDouble() }
            ?: if (st.hintsFor(w.beat.id).isEmpty()) (w.beat.timeout ?: DEFAULT_INPUT_TIMEOUT).toDouble() else return 0
        return (at - (now - w.start)).toInt().coerceAtLeast(0)
    }

    fun tick(now: Double) {
        if (finished) return
        stationEndAt?.let { at ->
            if (now >= at) {
                stationEndAt = null
                if (stationIndex + 1 < script.stations.size) enterStation(stationIndex + 1, now)
                else { finished = true; emit(TourEvent.TourFinished) }
            }
            return
        }
        playing?.let { b ->
            if (now - playStart >= b.displaySeconds() + b.hold) finishBeat(b, now)
            return
        }
        // 立即 / 定时触发（after 抢在等待前面：旧占位稿的分支写法）
        armed.firstOrNull { a ->
            when (val t = a.beat.trigger) {
                Trigger.Enter, is Trigger.After -> true
                is Trigger.Timer -> now - a.armedAt >= t.seconds
                else -> false
            }
        }?.let { fire(it.beat, now); return }

        val w = waiting ?: return
        val st = station ?: return
        val g = w.beat
        if (w.satisfied || (g.trigger as? Trigger.ItemTrigger)?.itemId?.let { it in collected } == true) {
            fire(g, now); return
        }
        val hints = st.hintsFor(g.id)
        if (hints.isNotEmpty()) {
            hints.firstOrNull { it.id !in w.firedHints && now - w.start >= (it.trigger as Trigger.Timer).seconds }?.let { h ->
                w.firedHints += h.id
                fire(h, now, PlayMode.HINT)
            }
            return
        }
        // 旧写法兜底
        if (now - w.start >= (g.timeout ?: DEFAULT_INPUT_TIMEOUT)) {
            val fb = g.fallback?.let { st.beat(it) }
            emit(TourEvent.InputTimedOut(g, fb))
            waiting = null
            fire(fb ?: g, now, PlayMode.FORCED)
        }
    }

    /**
     * 手势事件。clapCount / clapGroups / recentClaps 只对拍手有意义（recentClaps = 最近 3 秒内拍了几下）。
     * 返回是否被剧情接住（推动了剧情，或者记下来等会儿用）。
     */
    fun onGesture(
        kind: GestureKind, now: Double,
        clapCount: Int = 0, clapGroups: List<Int> = emptyList(), sequenceEnded: Boolean = false, recentClaps: Int = clapCount,
    ): Boolean {
        if (finished) return false
        fun matches(b: Beat) = (b.trigger as? Trigger.Gesture)?.let {
            it.kind == kind && matchesParam(it, clapCount, clapGroups, sequenceEnded, recentClaps)
        } == true

        waiting?.let { w ->
            if (!matches(w.beat)) return false
            if (playing != null && !w.beat.trigger.startsImmediately) { w.satisfied = true; return true } // 提示正在播：播完就接
            fire(w.beat, now); return true
        }
        val p = playing ?: return false
        // clap:first 的号召句还没说完观众就拍了：打断，立刻开播
        upcomingAfter(p).firstOrNull { matches(it) && it.trigger.startsImmediately }?.let { g ->
            emit(TourEvent.BeatFinished(p))
            fire(g, now); return true
        }
        if (upcomingAfter(p).any(::matches)) {
            early = EarlyGesture(kind, now, clapCount, clapGroups, sequenceEnded, recentClaps)
            return true
        }
        return false
    }

    /** 观众把吉祥物挂上了熊手（熊手窗「挂上」，或以后的手部碰撞）。 */
    fun onItem(itemId: String, now: Double): Boolean {
        if (itemId in collected) return false
        collected += itemId
        offered -= itemId
        emit(TourEvent.ItemCollected(itemId))
        val w = waiting ?: return true
        if ((w.beat.trigger as? Trigger.ItemTrigger)?.itemId == itemId) {
            if (playing != null) w.satisfied = true else fire(w.beat, now)
        }
        return true
    }

    /** 观众主动看示范时，即使提示词还没播完也立即演出。 */
    fun demonstrate(now: Double) {
        val w = waiting ?: return
        if (w.satisfied) return
        playing?.let { emit(TourEvent.BeatFinished(it)) }
        fire(w.beat, now, PlayMode.DEMO)
    }

    /** 调试：跳过——正在播的立刻播完；在等输入的当作已满足。 */
    fun skip(now: Double) {
        playing?.let { finishBeat(it, now); return }
        stationEndAt?.let { stationEndAt = now; tick(now); return }
        waiting?.let { w -> (w.beat.trigger as? Trigger.ItemTrigger)?.let { onItem(it.itemId, now) } ?: fire(w.beat, now); return }
        armed.firstOrNull()?.let { fire(it.beat, now) }
    }

    private data class EarlyGesture(val kind: GestureKind, val t: Double, val count: Int, val groups: List<Int>, val ended: Boolean, val recent: Int)
    private var early: EarlyGesture? = null

    private fun upcomingAfter(beat: Beat): List<Beat> {
        val st = station ?: return emptyList()
        return (listOfNotNull(beat.next?.let { st.beat(it) }) + st.beats.filter { (it.trigger as? Trigger.After)?.beatId == beat.id }).distinct()
    }

    private fun matchesParam(t: Trigger.Gesture, count: Int, groups: List<Int>, ended: Boolean, recent: Int): Boolean {
        if (t.kind != GestureKind.CLAP) return true
        // 剧本约定：不带参数的 clap = 3 秒内拍手 ≥ 3 下；clap:first = 第一下就算（一串结束的汇总事件不算）
        val p = t.param ?: return recent >= 3
        if (p == "first") return count >= 1 && !ended
        p.toIntOrNull()?.let { n -> return count >= n }
        val pattern = p.split('-').mapNotNull { it.trim().toIntOrNull() }
        if (pattern.isEmpty()) return true
        if (groups == pattern) return true
        return ended && count >= pattern.sum() // 节奏没拍准，但一串拍完、总数够了也算
    }

    private fun enterStation(index: Int, now: Double) {
        stationIndex = index
        playing = null; waiting = null; stationEndAt = null; early = null; armed = emptyList()
        val st = script.stations[index]
        emit(TourEvent.StationEntered(index, st))
        val entries = st.beats.filter { it.trigger == Trigger.Enter }.ifEmpty { st.beats.take(1) }
        armed = entries.map { Armed(it, now) }
        if (armed.isEmpty()) endStation(now) else tick(now)
    }

    private fun fire(beat: Beat, now: Double, mode: PlayMode = PlayMode.NORMAL) {
        armed = emptyList()
        if (mode != PlayMode.HINT) waiting = null
        playing = beat
        playMode = mode
        playStart = now
        beat.give?.let { if (it !in collected && offered.add(it)) emit(TourEvent.ItemOffered(it)) }
        // item 节拍开播 = 吉祥物已经挂上（观众挂的，或者超时由猫替观众挂的）
        (beat.trigger as? Trigger.ItemTrigger)?.itemId?.let { if (collected.add(it)) { offered -= it; emit(TourEvent.ItemCollected(it)) } }
        emit(TourEvent.BeatStarted(beat, mode))
    }

    private fun finishBeat(beat: Beat, now: Double) {
        playing = null
        emit(TourEvent.BeatFinished(beat))
        val st = station ?: return

        if (beat.isHint) {
            val w = waiting
            when {
                w == null -> {}
                w.satisfied -> fire(w.beat, now)
                beat.force -> { emit(TourEvent.InputTimedOut(w.beat, null)); fire(w.beat, now, PlayMode.FORCED) }
                else -> tick(now) // 接着等，计时不清零
            }
            return
        }

        val nexts = (listOfNotNull(beat.next) + st.beats.filter { (it.trigger as? Trigger.After)?.beatId == beat.id }.map { it.id })
            .distinct()
            .mapNotNull { id -> st.beat(id) ?: run { emit(TourEvent.Warning("站 ${st.id} 里找不到节拍 $id")); null } }
        val input = nexts.firstOrNull { it.trigger.waitsForInput }
        armed = nexts.filter { !it.trigger.waitsForInput }.map { Armed(it, now) }
        if (input != null) startWait(input, now)
        if (input == null && armed.isEmpty()) endStation(now) else if (playing == null) tick(now)
    }

    private fun startWait(g: Beat, now: Double) {
        waiting = Wait(g, now)
        (g.trigger as? Trigger.ItemTrigger)?.itemId?.let { if (it !in collected && offered.add(it)) emit(TourEvent.ItemOffered(it)) }
        emit(TourEvent.WaitStarted(g))
        early?.let { e ->
            early = null
            if (now - e.t <= EARLY_WINDOW) onGesture(e.kind, now, e.count, e.groups, e.ended, e.recent)
        }
    }

    private fun endStation(now: Double) {
        station?.let { st ->
            st.stamp?.let { stamps += it }
            emit(TourEvent.StationCompleted(stationIndex, st))
        }
        stationEndAt = now + STATION_GAP
    }

    private fun emit(e: TourEvent) = listener(e)

    companion object {
        /** 旧占位稿（没有提示节拍）时，等多久算超时。 */
        const val DEFAULT_INPUT_TIMEOUT = 40f
        const val STATION_GAP = 2.0
        /** 猫还在说话时做出的手势，最多保留多久（秒）。 */
        const val EARLY_WINDOW = 12.0
    }
}

sealed class TourEvent {
    data class StationEntered(val index: Int, val station: Station) : TourEvent()
    data class StationCompleted(val index: Int, val station: Station) : TourEvent()
    data class BeatStarted(val beat: Beat, val mode: TourEngine.PlayMode) : TourEvent() {
        val timedOut get() = mode == TourEngine.PlayMode.FORCED
    }
    data class BeatFinished(val beat: Beat) : TourEvent()
    data class WaitStarted(val beat: Beat) : TourEvent()
    data class InputTimedOut(val beat: Beat, val fallback: Beat?) : TourEvent()
    data class ItemOffered(val itemId: String) : TourEvent()
    data class ItemCollected(val itemId: String) : TourEvent()
    data class Warning(val message: String) : TourEvent()
    data object TourFinished : TourEvent()
}
