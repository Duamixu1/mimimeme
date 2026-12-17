package com.huozhan.kumade.stage

import android.content.Context
import com.huozhan.kumade.tour.TourStore
import com.pico.spatial.core.ecs.Entity
import com.pico.spatial.core.ecs.animation.AnimationPlayConfig
import com.pico.spatial.core.ecs.animation.AnimationPlaybackController
import com.pico.spatial.core.ecs.animation.AnimationTransitionMode
import com.pico.spatial.core.ecs.resource.AnimationResource
import org.json.JSONObject

/**
 * 播猫 GLB 里的骨骼动画片段。片段分三层（身体 / 头 / 尾巴，各管各的骨头），说明在
 * `assets/models/<槽位>.actions.json`：每层同时放一个片段，一次性的放完回到这一层的待机片段。
 *
 * 身体有姿态（坐 sit / 站 stand / 作揖 beg / 空中 air）：要放的片段起始姿态不对时，先插一个过渡片段
 * （坐着要蹭手 → 先 stand 再 rub-hand）。
 *
 * 槽位没有片段、或 SDK 拿不到骨骼时 [ok] 为 false，调用方照旧用整体平移旋转演。
 */
class CatAnimator private constructor(
    private val slot: String,
    private val player: Entity,
    private val clips: Map<String, AnimationResource>,
    private val meta: Map<String, Clip>,
) {
    data class Clip(val name: String, val layer: Int, val loop: Boolean, val seconds: Float, val from: String?, val to: String?, val script: List<String>)

    val ok get() = clips.isNotEmpty()
    var pose = "sit"
        private set

    private val playing = arrayOfNulls<AnimationPlaybackController>(3)
    private val current = arrayOfNulls<String>(3)
    private val endsAt = FloatArray(3) { Float.MAX_VALUE }
    /** 每层排队等着放的一次性片段。 */
    private val queue = Array(3) { ArrayDeque<String>() }
    private var now = 0f

    fun has(name: String) = name in clips

    /** 剧本 anim id（cat:rub-hand）对应的片段：actions.json 的 script 字段；没写就按名字。 */
    fun clipsFor(animId: String): List<String> {
        val byScript = meta.values.filter { animId in it.script && it.name in clips }.map { it.name }
        if (byScript.isNotEmpty()) return byScript.sortedBy { meta[it]?.layer ?: 0 }
        return listOfNotNull(animId.substringAfter(':').takeIf { it in clips })
    }

    /** 回到待机：身体按当前姿态，头和尾巴放各自的待机循环。 */
    fun rest(newPose: String? = null) {
        newPose?.let { pose = it }
        for (l in 0..2) { queue[l].clear(); start(l, restOf(l)) }
    }

    /** 放一个片段（会按需要先插过渡）。 */
    fun play(name: String) {
        val c = meta[name] ?: Clip(name, 0, false, 2f, null, null, emptyList())
        if (name !in clips) return
        val l = c.layer
        queue[l].clear()
        if (l == 0 && c.from != null && c.from != pose) {
            if (pose == "stand" && c.from == "beg" && has("sit")) queue[0].addLast("sit")
            transition(pose, c.from)?.let { queue[0].addLast(it) }
        }
        queue[l].addLast(name)
        next(l)
    }

    /** 按剧本 anim id 放（头、身、尾可以一起）。返回是否放了。 */
    fun playScript(animId: String): Boolean {
        val names = clipsFor(animId)
        // A script may request stand + stretch or raise-paws + its hold. Starting
        // both in the same frame would cancel the weight transfer.
        for (layer in names.groupBy { meta[it]?.layer ?: 0 }.values) {
            play(layer.first())
            for (name in layer.drop(1)) queue[meta[name]?.layer ?: 0].addLast(name)
        }
        return names.isNotEmpty()
    }

    fun update(t: Float) {
        now = t
        for (l in 0..2) if (t >= endsAt[l]) next(l)
    }

    /** 当前层放的是不是这个片段（还没放完）。 */
    fun isPlaying(name: String) = current.any { it == name }

    private fun next(l: Int) {
        val n = queue[l].removeFirstOrNull()
        if (n == null) { start(l, restOf(l)); return }
        start(l, n)
    }

    private fun start(l: Int, name: String?) {
        if (name == null) { endsAt[l] = Float.MAX_VALUE; return }
        val res = clips[name] ?: run { endsAt[l] = Float.MAX_VALUE; return }
        val c = meta[name]
        val loop = c?.loop ?: false
        if (current[l] == name && loop && playing[l]?.valid == true) { endsAt[l] = Float.MAX_VALUE; return }
        try {
            val r = if (loop) res else res.repeat(0)
            val fade = when (name) {
                "clap-paws" -> 0.035f
                "settle", "tickle" -> 0.075f
                "stand", "sit", "walk", "land" -> 0.15f
                else -> 0.25f
            }
            playing[l] = player.playAnimation(r, AnimationPlayConfig(fade, AnimationTransitionMode.CROSSFADE, l, 1f))
            if (!loop) TourStore.log("动作 $slot/$name")
            current[l] = name
            endsAt[l] = if (loop) Float.MAX_VALUE else now + (c?.seconds ?: playing[l]?.getDuration() ?: 2f)
            if (l == 0 && c?.to != null) pose = c.to
        } catch (e: Exception) {
            TourStore.log("猫动画 $slot/$name 播放失败：${e.message}")
            endsAt[l] = Float.MAX_VALUE
        }
    }

    private fun restOf(l: Int): String? = when {
        pose == "statue" -> listOf("still-body", "still-head", "still-tail")[l]
        l == 0 -> when (pose) {
            "sit" -> "sit-idle"
            "beg" -> "raise-paws-idle"
            "air" -> null
            "cling", "flat" -> pose
            else -> "idle"
        }
        l == 1 -> if (pose == "sit" && has("gaze-up")) "gaze-up" else "head-idle"
        else -> "tail-idle"
    }?.takeIf { it in clips }

    private fun transition(from: String, to: String): String? = when (from to to) {
        "sit" to "stand" -> "stand"
        "stand" to "sit" -> "sit"
        "air" to "stand" -> "land"
        "beg" to "sit" -> null
        "stand" to "beg", "sit" to "beg" -> "raise-paws"
        "beg" to "stand" -> "stand"
        else -> null
    }?.takeIf { it in clips }

    companion object {
        private val LAYERS = mapOf("body" to 0, "head" to 1, "tail" to 2)

        /** 在槽位模型（[ModelSlots.load] 的拷贝）上找骨骼和片段；失败返回 null。主线程调用。 */
        fun attach(context: Context, slot: String, model: Entity, initialPose: String = "sit"): CatAnimator? = try {
            val player = model.findSkeletonRootEntity(false).firstOrNull()
                ?: model.findSkinnedMeshEntity(false).firstOrNull()
            val res = (player?.getAnimationResources()?.toList().orEmpty()).ifEmpty { model.getAnimationResources().toList() }
            val host = if (player != null && player.getAnimationResources().isNotEmpty()) player else model
            val clips = res.associateBy { it.getName() }
            val meta = readMeta(context, slot)
            TourStore.log("猫动画 $slot：${clips.size} 个片段${if (clips.isEmpty()) "（拷贝里没有动画数据）" else ""}，骨骼 ${player?.getName() ?: "没找到"}")
            if (clips.isEmpty()) null else CatAnimator(slot, host, clips, meta).also { it.rest(initialPose) }
        } catch (e: Throwable) {
            TourStore.log("猫动画 $slot 初始化失败：${e.message}")
            null
        }

        private fun readMeta(context: Context, slot: String): Map<String, Clip> = try {
            val j = JSONObject(context.assets.open("models/$slot.actions.json").bufferedReader().use { it.readText() })
            val acts = j.getJSONObject("actions")
            acts.keys().asSequence().associateWith { k ->
                val a = acts.getJSONObject(k)
                val script = a.optJSONArray("script")?.let { arr -> (0 until arr.length()).map { arr.getString(it) } }.orEmpty()
                Clip(k, LAYERS[a.optString("layer")] ?: 0, a.optBoolean("loop"), a.optDouble("seconds", 2.0).toFloat(),
                    a.optString("from").ifEmpty { null }.takeIf { it != "null" }, a.optString("to").ifEmpty { null }.takeIf { it != "null" }, script)
            }
        } catch (e: Exception) {
            emptyMap()
        }
    }
}
