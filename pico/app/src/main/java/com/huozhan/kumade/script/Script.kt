package com.huozhan.kumade.script

import org.json.JSONArray
import org.json.JSONObject

/**
 * 剧本数据（script.json），格式以剧本会话的 `docs/剧本/动作与音效清单.md` 和 `check.py` 为准：
 *
 * station：id、title、time、ambience、stamp、next（下一站 id，null = 展线结束）、beats
 * beat：id、trigger、speaker、text、textProp（有实物布景时换这句）、anim、sfx、next、
 *       hold（播完再静等几秒）、waits + force（超时节拍，见 TourEngine）、cue（舞台说明，忽略）
 *
 * 旧占位稿的可选字段仍然认（剧本里不写也能跑）：station.exhibit、station.item、
 * beat.timeout / fallback / give / hint / duration。
 */
data class Script(val version: Int, val stations: List<Station>) {
    fun station(id: String) = stations.firstOrNull { it.id == id }

    companion object {
        fun parse(json: String): Script {
            val root = JSONObject(json)
            val raw = root.getJSONArray("stations").mapObjects { Station.parse(it) }
            require(raw.isNotEmpty()) { "script.json 没有 stations" }
            return Script(root.optInt("version", 1), order(raw))
        }

        /** 按 station.next 串起来；没写 next 的按文件顺序。 */
        private fun order(raw: List<Station>): List<Station> {
            if (raw.none { it.next != null }) return raw
            val byId = raw.associateBy { it.id }
            val out = mutableListOf<Station>()
            var cur: Station? = raw.first()
            while (cur != null && cur !in out) {
                out += cur
                cur = cur.next?.let { byId[it] }
            }
            // 链上走不到的站接在后面，不丢
            return out + raw.filter { it !in out }
        }
    }
}

data class Exhibit(
    val title: String,
    val artist: String,
    val year: String,
    val museum: String,
    val credit: String,
    /** 中文译名 / 原文名（剧本的 titleZh 或 titleOriginal）。 */
    val subtitle: String = "",
    val accession: String = "",
) {
    companion object {
        /** 兼容两种写法：剧本的 station.exhibit（title/titleZh/artist/date/museum/accession/credit）和 exhibits.json（title/artist/year/museum/credit）。 */
        fun parse(o: JSONObject) = Exhibit(
            title = o.optString("title"),
            artist = o.optString("artist"),
            year = o.optString("year").ifEmpty { o.optString("date") },
            museum = o.optString("museum"),
            credit = o.optString("credit"),
            subtitle = o.optString("titleZh").ifEmpty { o.optString("titleOriginal") },
            accession = o.optString("accession"),
        )
    }
}

data class Item(val id: String, val name: String)

data class Station(
    val id: String,
    val title: String,
    val time: String,
    val beats: List<Beat>,
    val exhibit: Exhibit? = null,
    val item: Item? = null,
    val ambience: String? = null,
    val stamp: String? = null,
    val next: String? = null,
) {
    fun beat(id: String) = beats.firstOrNull { it.id == id }

    /** 守着 [beatId] 的超时提示节拍，按秒数排好。 */
    fun hintsFor(beatId: String): List<Beat> =
        beats.filter { it.waits == beatId && it.trigger is Trigger.Timer }.sortedBy { (it.trigger as Trigger.Timer).seconds }

    /** 本站里等某个手势的节拍（按出现顺序）——纽约有两次 trace，用序号选描哪条路径。 */
    fun gestureBeats(kind: GestureKind) = beats.filter { (it.trigger as? Trigger.Gesture)?.kind == kind }

    /** 本站等的吉祥物（item:<id> 触发）。 */
    val itemIds: List<String> get() = beats.mapNotNull { (it.trigger as? Trigger.ItemTrigger)?.itemId }.distinct()

    companion object {
        fun parse(o: JSONObject) = Station(
            id = o.getString("id"),
            title = o.optString("title", o.getString("id")),
            time = o.optString("time", ""),
            beats = o.optJSONArray("beats")?.mapObjects { Beat.parse(it) } ?: emptyList(),
            exhibit = o.optJSONObject("exhibit")?.let { Exhibit.parse(it) },
            item = o.optJSONObject("item")?.let { Item(it.getString("id"), it.optString("name", it.getString("id"))) },
            ambience = o.optStringOrNull("ambience"),
            stamp = o.optStringOrNull("stamp"),
            next = o.optStringOrNull("next"),
        )
    }
}

data class Beat(
    val id: String,
    val trigger: Trigger,
    val speaker: String = "",
    val text: String = "",
    val textProp: String? = null,
    val anim: String? = null,
    val sfx: String? = null,
    val next: String? = null,
    val hold: Float = 0f,
    val waits: String? = null,
    val force: Boolean = false,
    val timeout: Float? = null,
    val fallback: String? = null,
    val give: String? = null,
    val hint: String? = null,
    val duration: Float? = null,
) {
    /** 超时提示节拍（timer + waits）。 */
    val isHint get() = trigger is Trigger.Timer && waits != null

    /**
     * 台词显示时长（不含 hold）：显式给了 duration 就用，否则按字数估（约 6 字/秒）。
     * 空台词那一拍（结尾手締め）按动作和音效算，给 5 秒。
     */
    fun displaySeconds(): Float = duration ?: if (text.isEmpty()) 5f else (1.2f + text.length * 0.16f).coerceIn(2.5f, 12f)

    fun textFor(propMode: Boolean) = if (propMode) textProp ?: text else text

    companion object {
        fun parse(o: JSONObject) = Beat(
            id = o.getString("id"),
            trigger = Trigger.parse(o.optString("trigger", "enter")),
            speaker = o.optString("speaker", ""),
            text = o.optString("text", ""),
            textProp = o.optStringOrNull("textProp"),
            anim = o.optStringOrNull("anim"),
            sfx = o.optStringOrNull("sfx"),
            next = o.optStringOrNull("next"),
            hold = if (o.has("hold") && !o.isNull("hold")) o.getDouble("hold").toFloat() else 0f,
            waits = o.optStringOrNull("waits"),
            force = o.optBoolean("force", false),
            timeout = if (o.has("timeout")) o.getDouble("timeout").toFloat() else null,
            fallback = o.optStringOrNull("fallback"),
            give = o.optStringOrNull("give"),
            hint = o.optStringOrNull("hint"),
            duration = if (o.has("duration")) o.getDouble("duration").toFloat() else null,
        )
    }
}

enum class GestureKind(val id: String, val label: String) {
    REACH("reach", "伸手"),
    PALM_UP("palm-up", "摊开手掌"),
    TRACE("trace", "沿路径描"),
    PRESS_GLASS("press-glass", "双手按玻璃"),
    CLAP("clap", "拍手");

    companion object {
        fun fromId(id: String) = entries.firstOrNull { it.id == id }
    }
}

sealed class Trigger {
    data object Enter : Trigger()
    data class After(val beatId: String) : Trigger()
    data class Timer(val seconds: Float) : Trigger()

    /**
     * param：reach:high（手高过头）；trace:<路径名>；拍手可写 first（识别到第一下就触发）、
     * 次数（"clap:10"）或节奏（"clap:3-3-3-1"）；拍手不写 = 3 秒内 ≥ 3 下。
     */
    data class Gesture(val kind: GestureKind, val param: String? = null) : Trigger()
    data class ItemTrigger(val itemId: String) : Trigger()

    val waitsForInput get() = this is Gesture || this is ItemTrigger

    /** clap:first：一识别到就开播，连正在播的提示 / 号召也打断，让音效从观众这一下起拍。 */
    val startsImmediately get() = this is Gesture && kind == GestureKind.CLAP && param == "first"

    companion object {
        fun parse(raw: String): Trigger {
            val s = raw.trim()
            return when {
                s.isEmpty() || s == "enter" -> Enter
                s.startsWith("after:") -> After(s.removePrefix("after:"))
                s.startsWith("timer:") -> Timer(s.removePrefix("timer:").toFloat())
                s.startsWith("item:") -> ItemTrigger(s.removePrefix("item:"))
                s.startsWith("gesture:") -> {
                    val rest = s.removePrefix("gesture:")
                    val kindId = rest.substringBefore(':')
                    val param = rest.substringAfter(':', "").ifEmpty { null }
                    val kind = GestureKind.fromId(kindId) ?: error("未知手势：$kindId（trigger=$raw）")
                    Gesture(kind, param)
                }
                else -> error("看不懂的 trigger：$raw")
            }
        }
    }
}

private fun JSONObject.optStringOrNull(key: String): String? =
    if (!has(key) || isNull(key)) null else optString(key).ifEmpty { null }

private fun <T> JSONArray.mapObjects(f: (JSONObject) -> T): List<T> =
    (0 until length()).map { f(getJSONObject(it)) }
