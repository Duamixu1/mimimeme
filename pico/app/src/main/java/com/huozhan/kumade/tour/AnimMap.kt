package com.huozhan.kumade.tour

import org.json.JSONObject

/**
 * 剧本 anim / sfx id 的映射表（assets/anim-map.json）。
 * anim → 「谁演、演什么」；声音只记类别，有没有声音看 assets/sfx/ 里有没有对应文件（见 AudioCues）。
 */
object AnimMap {
    enum class Status { DONE, APPROX, NONE }

    data class AnimSpec(val id: String, val status: Status, val target: Target, val action: String, val note: String)
    enum class Target { GUIDE, STATION, NONE }

    private var anims: Map<String, AnimSpec> = emptyMap()
    private var sounds: Map<String, String> = emptyMap()

    fun load(json: String) {
        val root = JSONObject(json)
        val a = root.getJSONObject("anims")
        anims = a.keys().asSequence().associateWith { id ->
            val o = a.getJSONObject(id)
            val doStr = o.optString("do", "none")
            val target = when {
                doStr.startsWith("guide:") -> Target.GUIDE
                doStr.startsWith("station:") -> Target.STATION
                else -> Target.NONE
            }
            AnimSpec(id, Status.valueOf(o.optString("status", "none").uppercase()), target, doStr.substringAfter(':', ""), o.optString("note"))
        }
        val s = root.getJSONObject("sounds")
        sounds = s.keys().asSequence().associateWith { s.getString(it) }
    }

    fun spec(id: String): AnimSpec? = anims[id]
    fun sound(id: String): String? = sounds[id]
    val allAnims get() = anims.values
    val allSounds get() = sounds
}
