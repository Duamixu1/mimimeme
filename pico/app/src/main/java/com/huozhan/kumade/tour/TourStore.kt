package com.huozhan.kumade.tour

import android.content.Context
import android.os.SystemClock
import android.util.Log
import com.huozhan.kumade.gesture.GestureEvent
import com.huozhan.kumade.gesture.GestureHub
import com.huozhan.kumade.gesture.GestureTargets
import com.huozhan.kumade.gesture.HandFrame
import com.huozhan.kumade.gesture.RecognizerStatus
import com.huozhan.kumade.script.Exhibit
import com.huozhan.kumade.script.GestureKind
import com.huozhan.kumade.script.Script
import com.huozhan.kumade.script.Trigger
import com.huozhan.kumade.audio.AudioCues
import org.json.JSONObject
import java.io.File
import kotlinx.coroutines.Job
import kotlinx.coroutines.MainScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch

data class WaitInfo(val beatId: String, val label: String, val hint: String?, val remaining: Int, val kind: GestureKind?, val itemId: String?)

data class ItemUi(val id: String, val name: String, val stationTitle: String, val state: ItemState)

data class StampUi(val stationTitle: String, val stampId: String, val done: Boolean)

/** 剧本里的吉祥物 id → 中文名（剧本只给 id）。 */
val ITEM_NAMES = mapOf("sparrow-feather" to "雀羽", "red-heart" to "红心", "scarab" to "圣甲虫")

enum class ItemState { NOT_YET, OFFERED, HUNG }

data class TourUi(
    val loaded: Boolean = false,
    val scriptSource: String = "",
    val started: Boolean = false,
    val finished: Boolean = false,
    val stationIndex: Int = -1,
    val stationCount: Int = 0,
    val stationId: String = "",
    val stationTitle: String = "",
    val time: String = "",
    val exhibit: Exhibit? = null,
    val beatId: String? = null,
    val speaker: String = "",
    val text: String = "",
    val timedOut: Boolean = false,
    /** 正在播的是超时提示（hint）还是替观众做完（forced）。 */
    val playMode: String = "",
    val waiting: List<WaitInfo> = emptyList(),
    val items: List<ItemUi> = emptyList(),
    val stamps: List<StampUi> = emptyList(),
    /** 纽约有两次 trace：当前等的是本站第几次（0 起）；没在等 trace 为 -1。 */
    val traceIndex: Int = -1,
    /** trigger 里写明的路径名（gesture:trace:outline / heart），优先于 traceIndex。 */
    val traceParam: String? = null,
    /** 正在等 gesture:reach:high（举高）。home 站不写参数也按举高判。 */
    val reachHigh: Boolean = false,
    val propMode: Boolean = false,
    val stationTitles: List<String> = emptyList(),
    val error: String? = null,
)

data class TrackingInfo(
    val handSupport: String = "未启动",
    val headSupport: String = "未启动",
    val handFrames: Long = 0,
    val leftTracked: Boolean = false,
    val rightTracked: Boolean = false,
    val head: String = "-",
    val stageOpen: Boolean = false,
)

/**
 * 进程内单例：剧本、状态机、手势识别。Stage 和两个 Planar 窗口都是同一个进程里的不同容器，
 * 通过这里的 StateFlow 共享状态（不走 bundle）。
 */
object TourStore {
    const val TAG = "Kumade"

    private val scope = MainScope()
    private var engine: TourEngine? = null
    private var ticker: Job? = null

    private val _ui = MutableStateFlow(TourUi())
    val ui: StateFlow<TourUi> = _ui.asStateFlow()

    private val _debug = MutableStateFlow(false)
    val debug: StateFlow<Boolean> = _debug.asStateFlow()

    private val _recognizers = MutableStateFlow<List<RecognizerStatus>>(emptyList())
    val recognizers: StateFlow<List<RecognizerStatus>> = _recognizers.asStateFlow()

    private val _tracking = MutableStateFlow(TrackingInfo())
    val tracking: StateFlow<TrackingInfo> = _tracking.asStateFlow()

    private val _log = MutableStateFlow<List<String>>(emptyList())
    val log: StateFlow<List<String>> = _log.asStateFlow()

    /** 最近一次手势事件（Stage 用来做反馈动画）。 */
    private val _lastGesture = MutableStateFlow<GestureEvent?>(null)
    val lastGesture: StateFlow<GestureEvent?> = _lastGesture.asStateFlow()

    val hub = GestureHub { onGesture(it) }

    /** 说话的那只猫在视野外的哪边（-1 左、1 右、0 在视野里）：气泡上画个箭头。 */
    private val _speakerSide = MutableStateFlow(0)
    val speakerSide: StateFlow<Int> = _speakerSide.asStateFlow()
    fun setSpeakerSide(side: Int) { if (_speakerSide.value != side) _speakerSide.value = side }

    fun now(): Double = SystemClock.elapsedRealtime() / 1000.0

    private var appContext: Context? = null
    private var exhibits: Map<String, Exhibit> = emptyMap()
    @Volatile var propMode = false
        private set

    fun init(context: Context) {
        if (appContext != null) return
        appContext = context.applicationContext
        AudioCues.init(context.applicationContext)
        runCatching { AnimMap.load(context.assets.open("anim-map.json").bufferedReader().use { it.readText() }) }
            .onFailure { log("anim-map.json 载入失败：${it.message}") }
        exhibits = runCatching {
            val o = JSONObject(context.assets.open("exhibits.json").bufferedReader().use { it.readText() })
            o.keys().asSequence().filter { !it.startsWith("_") }.associateWith { Exhibit.parse(o.getJSONObject(it)) }
        }.getOrElse { log("exhibits.json 载入失败：${it.message}"); emptyMap() }
        reload()
    }

    /**
     * 载入剧本。优先读设备上的 `Android/data/com.huozhan.kumade/files/script.json`（adb push 上去即可换剧本，不用重装），
     * 没有就读 APK 里的 assets/script.json（构建时从 docs/剧本/script.json 拷进来，没有则用占位稿）。
     */
    fun reload() {
        val ctx = appContext ?: return
        val external = ctx.getExternalFilesDir(null)?.let { File(it, "script.json") }?.takeIf { it.isFile }
        try {
            val (json, from) = if (external != null) external.readText() to "设备文件 ${external.path}"
            else ctx.assets.open("script.json").bufferedReader().use { it.readText() } to "APK assets/script.json"
            val script = Script.parse(json)
            engine = TourEngine(script) { onTourEvent(it) }
            ticker?.cancel(); ticker = null
            AudioCues.stopAmbience()
            _ui.value = TourUi(
                loaded = true,
                scriptSource = "$from · ${script.stations.size} 站 · ${script.stations.sumOf { it.beats.size }} 拍",
                stationCount = script.stations.size,
                stationTitles = script.stations.map { it.title },
                propMode = propMode,
            )
            log("剧本已载入：${_ui.value.scriptSource}")
            checkIds(script)
        } catch (e: Exception) {
            Log.e(TAG, "script.json 载入失败", e)
            _ui.value = TourUi(error = "script.json 载入失败：${e.message}")
        }
        refresh()
    }

    /** 剧本里出现、但应用里没有映射的 anim / sfx id：记一行日志，不报错。 */
    private fun checkIds(script: Script) {
        val beats = script.stations.flatMap { it.beats }
        val unknownAnims = beats.mapNotNull { it.anim }.distinct().filter { AnimMap.spec(it) == null }
        val unknownSfx = (beats.mapNotNull { it.sfx } + script.stations.mapNotNull { it.ambience } + script.stations.mapNotNull { it.stamp })
            .distinct().filter { AnimMap.sound(it) == null }
        if (unknownAnims.isNotEmpty()) log("没有映射的 anim（会被忽略）：${unknownAnims.joinToString()}")
        if (unknownSfx.isNotEmpty()) log("没有映射的声音（静音）：${unknownSfx.joinToString()}")
    }

    fun setPropMode(on: Boolean) { propMode = on; refresh() }

    fun startTour() {
        val e = engine ?: return
        e.start(now())
        hub.all.forEach { it.reset() }
        ensureTicker()
        refresh()
    }

    fun jumpTo(index: Int) {
        val e = engine ?: return
        if (_ui.value.started.not()) e.start(now())
        e.jumpToStation(index, now())
        ensureTicker()
        refresh()
    }

    fun skip() { engine?.skip(now()); refresh() }

    private val _recenter = MutableStateFlow(0)
    val recenter: StateFlow<Int> = _recenter.asStateFlow()
    fun requestRecenter() { _recenter.value += 1 }

    /** 调试：把整站往后推多少米（模拟器相机固定，近处的布景拍不全时用）。 */
    @Volatile var viewExtra = 0f
        private set
    fun setViewExtra(m: Float) { viewExtra = m; requestRecenter() }

    fun animOf(beatId: String): String? = engine?.script?.stations?.firstNotNullOfOrNull { it.beat(beatId) }?.anim

    fun stationTimes(): Map<String, String> = engine?.script?.stations?.associate { it.id to it.time } ?: emptyMap()

    fun stationIds(): List<String> = engine?.script?.stations?.map { it.id } ?: emptyList()

    fun setDebug(on: Boolean) { _debug.value = on }

    fun setGestureEnabled(kind: GestureKind, on: Boolean) { hub.enabled[kind] = on; publishRecognizers() }

    /** 调试按钮：模拟一次手势。 */
    fun simulate(kind: GestureKind) {
        log("调试：模拟 ${kind.label}")
        hub.simulate(kind, now())
    }

    /** 调试按钮：按真实节奏模拟一次手締め 3-3-3-1。 */
    fun simulateTejime() {
        scope.launch {
            log("调试：模拟手締め 3-3-3-1")
            for ((g, n) in listOf(3, 3, 3, 1).withIndex()) {
                repeat(n) { hub.simulate(GestureKind.CLAP, now()); delay(260) }
                if (g < 3) delay(600)
            }
        }
    }

    fun hangItem(itemId: String) {
        log("熊手窗：挂上 $itemId")
        engine?.onItem(itemId, now())
        refresh()
    }

    fun setTargets(t: GestureTargets) { hub.targets = t }

    fun onHandFrame(f: HandFrame) {
        hub.feed(f)
        _tracking.update {
            it.copy(
                handFrames = hub.framesSeen,
                leftTracked = f.left != null,
                rightTracked = f.right != null,
                head = f.head?.let { h -> "${h.position} → ${h.forward}" } ?: "-",
            )
        }
    }

    fun updateTracking(f: (TrackingInfo) -> TrackingInfo) = _tracking.update(f)

    private fun onGesture(e: GestureEvent) {
        _lastGesture.value = e
        val extra = if (e.kind == GestureKind.CLAP) " #${e.clapCount} ${e.clapGroups}${if (e.sequenceEnded) " 结束" else ""}" else ""
        if (!(e.kind == GestureKind.CLAP && e.sequenceEnded && e.clapCount == 0)) {
            log("手势：${e.kind.label}$extra${if (e.simulated) "（模拟）" else ""}")
        }
        val advanced = engine?.onGesture(e.kind, now(), e.clapCount, e.clapGroups, e.sequenceEnded, e.recentClaps) ?: false
        if (advanced) log("→ 手势推动剧情")
        refresh()
    }

    private fun onTourEvent(e: TourEvent) {
        when (e) {
            is TourEvent.StationEntered -> {
                log("进站 ${e.index + 1}：${e.station.title}")
                AudioCues.ambience(e.station.ambience)
            }
            is TourEvent.StationCompleted -> {
                log("本站结束：${e.station.title}${e.station.stamp?.let { " · 盖章 $it" } ?: ""}")
                AudioCues.sfx(e.station.stamp)
            }
            is TourEvent.BeatStarted -> {
                val tag = when (e.mode) { TourEngine.PlayMode.HINT -> "（提示）"; TourEngine.PlayMode.FORCED -> "（超时·替做）"; else -> "" }
                log("${e.beat.id}$tag ${e.beat.speaker}：${e.beat.textFor(propMode)}${e.beat.anim?.let { " [$it]" } ?: ""}")
                AudioCues.sfx(e.beat.sfx)
            }
            is TourEvent.BeatFinished -> {}
            is TourEvent.WaitStarted -> log("等待：${e.beat.trigger.let { (it as? Trigger.Gesture)?.kind?.label ?: (it as? Trigger.ItemTrigger)?.itemId }}（${e.beat.id}）")
            is TourEvent.ItemOffered -> log("吉祥物递到面前：${e.itemId}")
            is TourEvent.InputTimedOut -> log("等待超时：${e.beat.id} → ${e.fallback?.id ?: "照常播放"}")
            is TourEvent.ItemCollected -> log("吉祥物挂上熊手：${e.itemId}")
            is TourEvent.Warning -> log("警告：${e.message}")
            TourEvent.TourFinished -> { log("展线结束"); AudioCues.stopAmbience() }
        }
    }

    private fun ensureTicker() {
        if (ticker?.isActive == true) return
        ticker = scope.launch {
            while (isActive) {
                val t = now()
                engine?.tick(t)
                if (hub.lastFrame == null || t - (hub.lastFrame?.t ?: 0.0) > 0.5) hub.idle(t)
                refresh()
                delay(100)
            }
        }
    }

    private fun refresh() {
        val e = engine ?: return
        val st = e.station
        val t = now()
        val itemStation = e.script.stations.flatMap { s -> (s.itemIds + listOfNotNull(s.item?.id)).map { it to s.title } }.toMap()
        val items = itemStation.keys.map { id ->
            val name = ITEM_NAMES[id] ?: e.script.stations.firstNotNullOfOrNull { s -> s.item?.takeIf { it.id == id }?.name } ?: id
            ItemUi(id, name, itemStation[id] ?: "", when (id) { in e.collected -> ItemState.HUNG; in e.offered -> ItemState.OFFERED; else -> ItemState.NOT_YET })
        }
        val stamps = e.script.stations.mapNotNull { s -> s.stamp?.let { StampUi(s.title, it, it in e.stamps) } }
        val playing = e.playing
        val w = e.waiting
        val waitInfo = w?.let {
            val left = e.waitRemaining(t) ?: 0
            when (val tr = it.beat.trigger) {
                is Trigger.Gesture -> WaitInfo(it.beat.id, tr.kind.label + (tr.param?.let { p -> " $p" } ?: ""), it.beat.hint ?: defaultHint(st?.id, tr), left, tr.kind, null)
                is Trigger.ItemTrigger -> WaitInfo(it.beat.id, "把${ITEM_NAMES[tr.itemId] ?: tr.itemId}挂上熊手", it.beat.hint ?: "伸手碰一下漂在面前的${ITEM_NAMES[tr.itemId] ?: tr.itemId}", left, null, tr.itemId)
                else -> null
            }
        }
        val traceIndex = w?.beat?.takeIf { (it.trigger as? Trigger.Gesture)?.kind == GestureKind.TRACE }
            ?.let { b -> st?.gestureBeats(GestureKind.TRACE)?.indexOf(b) } ?: -1
        val waitGesture = w?.beat?.trigger as? Trigger.Gesture
        _ui.update {
            it.copy(
                started = e.stationIndex >= 0,
                finished = e.finished,
                stationIndex = e.stationIndex,
                stationId = st?.id ?: "",
                stationTitle = st?.title ?: "",
                time = st?.time ?: "",
                exhibit = st?.let { s -> s.exhibit ?: exhibits[s.id] }, // 剧本里的优先，exhibits.json 备用
                beatId = playing?.id,
                speaker = playing?.speaker ?: it.speaker,
                text = playing?.textFor(propMode) ?: it.text,
                timedOut = e.playingTimedOut,
                playMode = when { playing == null -> ""; e.playMode == TourEngine.PlayMode.HINT -> "提示"; e.playMode == TourEngine.PlayMode.FORCED -> "替你做"; else -> "" },
                waiting = listOfNotNull(waitInfo),
                items = items,
                stamps = stamps,
                traceIndex = traceIndex,
                traceParam = waitGesture?.takeIf { it.kind == GestureKind.TRACE }?.param,
                reachHigh = waitGesture?.let { it.kind == GestureKind.REACH && it.param == "high" } == true,
                propMode = propMode,
            )
        }
        publishRecognizers()
    }

    /** 剧本没写 hint 时，气泡上「该做什么」的默认说法（说动作，不说手势名）。 */
    private fun defaultHint(stationId: String?, tr: Trigger.Gesture): String = when (tr.kind) {
        GestureKind.REACH -> if (tr.param == "high") "把手举过头顶" else if (stationId == "edo") "把手伸进画框里" else "把手伸出去"
        GestureKind.PALM_UP -> "摊开手掌，手心朝上"
        GestureKind.TRACE -> "伸出食指，沿着亮点描一遍"
        GestureKind.PRESS_GLASS -> "两只手按在玻璃上"
        GestureKind.CLAP -> "跟着拍手：三·三·三·一"
    }

    private fun publishRecognizers() { _recognizers.value = hub.statuses() }

    fun log(msg: String) {
        Log.i(TAG, msg)
        _log.update { (it + msg).takeLast(60) }
    }
}
