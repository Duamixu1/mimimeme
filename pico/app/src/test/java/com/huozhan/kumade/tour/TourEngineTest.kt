package com.huozhan.kumade.tour

import com.huozhan.kumade.script.GestureKind
import com.huozhan.kumade.script.Script
import com.huozhan.kumade.script.Trigger
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Assume.assumeTrue
import org.junit.Test
import java.io.File

/** 正式剧本（剧本会话的 docs/剧本/script.json）；没有就跳过这些测试。 */
private val FORMAL = File("../../docs/剧本/script.json")
private val PLACEHOLDER = File("src/placeholder/script.json")

/** 以 0.1 s 步长推进，直到条件满足或超时。 */
private fun TourEngine.runUntil(t0: Double, maxSec: Double, cond: TourEngine.() -> Boolean): Double {
    var t = t0
    while (t < t0 + maxSec) { tick(t); if (cond()) return t; t += 0.1 }
    error("超时：station=${station?.id} playing=${playing?.id} waiting=${waiting?.beat?.id} armed=${armed.map { it.beat.id }}")
}

private fun TourEngine.waitingKind() = (waiting?.beat?.trigger as? Trigger.Gesture)?.kind
private fun TourEngine.waitingItem() = (waiting?.beat?.trigger as? Trigger.ItemTrigger)?.itemId

class FormalScriptTest {
    @Test fun oneResidentCatPerStation() {
        val cast = mapOf("edo" to "white-cat", "seoul" to "seoul-climber", "newyork" to "quilt-cat",
            "london" to "bastet", "home" to "white-cat")
        for (station in formal().stations) {
            val cats = station.beats.map { it.speaker }.toSet() - "narrator"
            assertEquals(station.id, setOf(cast.getValue(station.id)), cats)
        }
    }
    @Test fun demonstrationDuringHintPlaysTheRequestedActionOnce() {
        val events = mutableListOf<TourEvent>()
        val engine = TourEngine(formal()) { events += it }
        engine.start(0.0)
        val now = engine.runUntil(0.0, 180.0) { playMode == TourEngine.PlayMode.HINT && waiting != null }
        val target = engine.waiting!!.beat.id
        engine.demonstrate(now)
        engine.demonstrate(now)
        assertEquals(target, engine.playing?.id)
        assertEquals(TourEngine.PlayMode.DEMO, engine.playMode)
        assertEquals(1, events.filterIsInstance<TourEvent.BeatStarted>().count { it.beat.id == target })
        assertTrue(events.none { it is TourEvent.InputTimedOut })
    }

    private fun formal(): Script { assumeTrue("没有正式剧本", FORMAL.isFile); return Script.parse(FORMAL.readText()) }

    @Test fun everyCueHasAudioIncludingHintBeats() {
        val scripts = listOf(formal(), Script.parse(File("src/main/assets/gallery/tour.json").readText()))
        val ids = scripts.flatMap { it.stations }.flatMap { station ->
            listOfNotNull(station.ambience, station.stamp) + station.beats.mapNotNull { it.sfx }
        } + listOf("gesture-ok", "purr", "cat-land")
        val sounds = File("../../assets/sfx").listFiles().orEmpty()
            .filter { it.extension in setOf("ogg", "mp3", "wav") && it.length() > 44 }
            .map { it.nameWithoutExtension }.toSet()
        assertEquals(emptySet<String>(), ids.toSet() - sounds)
    }

    @Test fun parsesAndOrdersStationsByNext() {
        val s = formal()
        assertEquals(listOf("edo", "seoul", "newyork", "london", "home"), s.stations.map { it.id })
        assertEquals(98, s.stations.sumOf { it.beats.size })
        // 每个手势 / 吉祥物节拍都有提示和 force 兜底
        for (st in s.stations) for (b in st.beats.filter { it.trigger.waitsForInput }) {
            val hints = st.hintsFor(b.id)
            assertTrue(b.id, hints.isNotEmpty() && hints.last().force)
        }
    }

    /** 观众每次都照做（等待一开始就做）：五站走完，不播任何提示，三件吉祥物、五个章都齐。 */
    @Test fun walksWithPromptVisitor() {
        val events = mutableListOf<TourEvent>()
        val e = TourEngine(formal()) { events += it }
        e.start(0.0)
        var t = 0.0
        while (!e.finished && t < 2000) {
            e.tick(t)
            if (e.playing == null) {
                e.waitingKind()?.let { k -> e.onGesture(k, t, clapCount = 10, clapGroups = listOf(3, 3, 3, 1), recentClaps = 10) }
                e.waitingItem()?.let { e.onItem(it, t) }
            }
            t += 0.1
        }
        assertTrue("没走完，停在 ${e.station?.id}/${e.playing?.id}/${e.waiting?.beat?.id}", e.finished)
        assertTrue(events.none { it is TourEvent.InputTimedOut })
        assertTrue(events.filterIsInstance<TourEvent.BeatStarted>().none { it.mode != TourEngine.PlayMode.NORMAL })
        assertEquals(setOf("sparrow-feather", "red-heart", "scarab"), e.collected)
        assertEquals(5, e.stamps.size)
        // 主线节拍（非提示）全都播到了
        val played = events.filterIsInstance<TourEvent.BeatStarted>().map { it.beat.id }.toSet()
        val main = e.script.stations.flatMap { s -> s.beats.filter { !it.isHint }.map { it.id } }.toSet()
        assertEquals(main, played)
        println("正式剧本·照做：${"%.0f".format(t)} 秒走完")
    }

    /** 观众什么都不做：每次等待播 h1 提示、再 h2 替做，五站照样走完。 */
    @Test fun walksWithIdleVisitor() {
        val events = mutableListOf<TourEvent>()
        val e = TourEngine(formal()) { events += it }
        e.start(0.0)
        val t = e.runUntil(0.0, 3000.0) { finished }
        val inputs = e.script.stations.sumOf { s -> s.beats.count { it.trigger.waitsForInput } }
        assertEquals(inputs, events.count { it is TourEvent.InputTimedOut })
        val hints = events.filterIsInstance<TourEvent.BeatStarted>().filter { it.mode == TourEngine.PlayMode.HINT }.map { it.beat.id }
        assertTrue("应该播过 edo-10-h1", "edo-10-h1" in hints)
        // force 的 h2 自己也播了，然后才替做 G
        val order = events.filterIsInstance<TourEvent.BeatStarted>().map { it.beat.id }
        assertTrue(order.indexOf("edo-10-h1") < order.indexOf("edo-10-h2") && order.indexOf("edo-10-h2") < order.indexOf("edo-11"))
        assertEquals(5, e.stamps.size)
        assertEquals("猫替观众挂上的也算挂上", setOf("sparrow-feather", "red-heart", "scarab"), e.collected)
        println("正式剧本·不动：${"%.0f".format(t)} 秒走完，提示 ${hints.size} 次")
    }

    /** h1 提示播着的时候做了手势：这句播完就接 G，不再等 h2。 */
    @Test fun gestureDuringHintPlaysTargetAfterHint() {
        val events = mutableListOf<TourEvent>()
        val e = TourEngine(formal()) { events += it }
        e.start(0.0)
        var t = e.runUntil(0.0, 300.0) { playing?.id == "edo-10-h1" }
        assertTrue(e.onGesture(GestureKind.REACH, t))
        assertEquals("edo-10-h1", e.playing?.id)
        t = e.runUntil(t, 30.0) { playing?.id == "edo-11" }
        assertEquals(TourEngine.PlayMode.NORMAL, e.playMode)
        assertTrue(events.filterIsInstance<TourEvent.BeatStarted>().none { it.beat.id == "edo-10-h2" })
    }

    /** h1 播完不清零计时：h2 在等待开始后第 22 秒左右出现，而不是 h1 播完后再 22 秒。 */
    @Test fun hintTimerDoesNotReset() {
        val e = TourEngine(formal())
        e.start(0.0)
        val start = e.runUntil(0.0, 300.0) { waiting?.beat?.id == "edo-11" }
        val h2 = e.runUntil(start, 60.0) { playing?.id == "edo-10-h2" }
        assertEquals(22.0, h2 - start, 0.6)
    }

    /** 结尾 clap:first：第一下拍手就开播，不等第 3 下；之后再拍不再判定。 */
    @Test fun clapFirstStartsOnFirstClap() {
        val events = mutableListOf<TourEvent>()
        val e = TourEngine(formal()) { events += it }
        e.start(0.0)
        val t = e.runUntil(0.0, 3000.0) { waitingKind() == GestureKind.CLAP }
        assertTrue(e.onGesture(GestureKind.CLAP, t, clapCount = 1, recentClaps = 1))
        assertEquals("home-07", e.playing?.id)
        assertTrue("之后再拍不再判定", !e.onGesture(GestureKind.CLAP, t + 0.3, clapCount = 2, recentClaps = 2))
        assertTrue("一串结束的汇总事件不算拍手", !TourEngine(formal()).run { start(0.0); val tt = runUntil(0.0, 3000.0) { waitingKind() == GestureKind.CLAP }; onGesture(GestureKind.CLAP, tt, clapCount = 3, sequenceEnded = true) })
    }

    /** 「我喊，你拍。いよーっ！」还没说完观众就拍了：打断号召句，立刻播 home-07（音效从观众第一下起拍）。 */
    @Test fun clapFirstInterruptsPromptAndHint() {
        val e = TourEngine(formal())
        e.start(0.0)
        var t = e.runUntil(0.0, 3000.0) { playing?.id == "home-06" }
        assertTrue(e.onGesture(GestureKind.CLAP, t + 0.5, clapCount = 1, recentClaps = 1))
        assertEquals("home-07", e.playing?.id)
        // 提示播着时拍：也立刻开播，不等提示说完
        val e2 = TourEngine(formal())
        e2.start(0.0)
        t = e2.runUntil(0.0, 3000.0) { playing?.id == "home-06-h1" }
        assertTrue(e2.onGesture(GestureKind.CLAP, t + 0.2, clapCount = 1, recentClaps = 1))
        assertEquals("home-07", e2.playing?.id)
    }

    @Test fun explicitGestureParamsAndExhibit() {
        val s = formal()
        val home = s.station("home")!!
        assertEquals(Trigger.Gesture(GestureKind.REACH, "high"), home.beat("home-03")!!.trigger)
        val ny = s.station("newyork")!!
        assertEquals(listOf("outline", "heart"), ny.gestureBeats(GestureKind.TRACE).map { (it.trigger as Trigger.Gesture).param })
        for (st in s.stations) assertTrue("${st.id} 没有 exhibit", st.exhibit?.title?.isNotEmpty() == true)
        assertEquals("JP60", s.station("edo")!!.exhibit!!.accession)
    }

    @Test fun everyAnimAndSoundIsMapped() {
        val s = formal()
        AnimMap.load(File("src/main/assets/anim-map.json").readText())
        val beats = s.stations.flatMap { it.beats }
        val anims = beats.mapNotNull { it.anim }.toSet()
        val sounds = (beats.mapNotNull { it.sfx } + s.stations.mapNotNull { it.ambience } + s.stations.mapNotNull { it.stamp }).toSet()
        assertEquals("没映射的 anim", emptySet<String>(), anims.filter { AnimMap.spec(it) == null }.toSet())
        assertEquals("没映射的声音", emptySet<String>(), sounds.filter { AnimMap.sound(it) == null }.toSet())
        println("anim ${anims.size} 个、声音 ${sounds.size} 个都有映射")
    }
}

/** 旧占位稿（timeout / fallback / give 写法）仍然能跑。 */
class PlaceholderScriptTest {
    private fun placeholder(): Script = Script.parse(PLACEHOLDER.readText())

    @Test fun walksAllFiveStationsWithGestures() {
        val events = mutableListOf<TourEvent>()
        val e = TourEngine(placeholder()) { events += it }
        e.start(0.0)
        var t = 0.0
        fun waitFor(kind: GestureKind) { t = e.runUntil(t, 60.0) { waitingKind() == kind } }
        fun waitItem(id: String) { t = e.runUntil(t, 60.0) { waitingItem() == id } }

        waitFor(GestureKind.REACH); assertTrue(e.onGesture(GestureKind.REACH, t))
        t = e.runUntil(t, 60.0) { station?.id == "seoul" }
        waitFor(GestureKind.PALM_UP); e.onGesture(GestureKind.PALM_UP, t)
        waitItem("sparrow-feather"); assertTrue("sparrow-feather" in e.offered); e.onItem("sparrow-feather", t)
        t = e.runUntil(t, 60.0) { station?.id == "newyork" }
        waitFor(GestureKind.TRACE); e.onGesture(GestureKind.TRACE, t)
        e.onItem("red-heart", t) // 在等待开始前就挂上：也要能推进
        t = e.runUntil(t, 60.0) { station?.id == "london" }
        waitFor(GestureKind.PRESS_GLASS); e.onGesture(GestureKind.PRESS_GLASS, t)
        waitItem("scarab"); e.onItem("scarab", t)
        t = e.runUntil(t, 60.0) { station?.id == "home" }
        waitFor(GestureKind.CLAP)
        assertTrue(!e.onGesture(GestureKind.CLAP, t, clapCount = 1, clapGroups = listOf(1)))
        assertTrue(e.onGesture(GestureKind.CLAP, t, clapCount = 10, clapGroups = listOf(3, 3, 3, 1)))
        e.runUntil(t, 60.0) { finished }
        assertTrue(events.none { it is TourEvent.InputTimedOut })
        assertEquals(setOf("sparrow-feather", "red-heart", "scarab"), e.collected)
    }

    @Test fun noInputStillFinishesViaTimeouts() {
        val events = mutableListOf<TourEvent>()
        val e = TourEngine(placeholder()) { events += it }
        e.start(0.0)
        e.runUntil(0.0, 600.0) { finished }
        assertTrue(events.filterIsInstance<TourEvent.InputTimedOut>().size >= 5)
        assertTrue(events.any { it is TourEvent.BeatStarted && it.beat.id == "edo-04t" && it.timedOut })
    }

    @Test fun lenientClapCountAtSequenceEnd() {
        val e = TourEngine(Script.parse("""{"stations":[{"id":"x","beats":[
            {"id":"a","trigger":"enter","text":"拍","next":"b"},
            {"id":"b","trigger":"gesture:clap:3-3-3-1","text":"好"}]}]}"""))
        e.start(0.0)
        val t = e.runUntil(0.0, 20.0) { waiting != null }
        assertTrue(!e.onGesture(GestureKind.CLAP, t, 10, listOf(4, 2, 3, 1)))
        assertTrue(e.onGesture(GestureKind.CLAP, t, 10, listOf(4, 2, 3, 1), sequenceEnded = true))
    }

    @Test fun afterBeatRacesAheadOfGesture() {
        val e = TourEngine(Script.parse("""{"stations":[{"id":"x","beats":[
            {"id":"a","trigger":"enter","text":"伸手","next":"g"},
            {"id":"g","trigger":"gesture:reach","text":"好"},
            {"id":"t","trigger":"after:a","text":"算了"}]}]}"""))
        e.start(0.0)
        e.runUntil(0.0, 20.0) { playing?.id == "t" || playing?.id == "g" }
        assertEquals("t", e.playing?.id)
    }

    @Test fun gestureDuringPromptIsKeptForNextBeat() {
        val e = TourEngine(Script.parse("""{"stations":[{"id":"x","beats":[
            {"id":"a","trigger":"enter","text":"把手伸出去试试","next":"g"},
            {"id":"g","trigger":"gesture:reach","text":"好"},
            {"id":"z","trigger":"gesture:clap","text":"不相干"}]}]}"""))
        e.start(0.0)
        e.tick(0.5)
        assertEquals("a", e.playing?.id)
        assertTrue(e.onGesture(GestureKind.REACH, 1.0))
        assertTrue(!e.onGesture(GestureKind.PALM_UP, 1.0))
        e.runUntil(1.0, 20.0) { playing?.id == "g" }
        assertTrue(!e.playingTimedOut)
    }
}
