package com.huozhan.kumade.stage

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import com.huozhan.kumade.tour.TourStore
import com.pico.spatial.core.ecs.resource.TextureResource
import com.pico.spatial.core.ecs.Entity
import com.pico.spatial.core.ecs.ModelFormat
import com.pico.spatial.core.ecs.TransformComponent
import com.pico.spatial.core.math.Vector3

/**
 * 资产槽位：资产会话把 GLB 放到仓库根目录 `assets/models/<槽位>.glb`，构建时被拷进 APK 的
 * `assets/models/`。有文件就用模型，没有就用占位几何体。
 *
 * 约定（同 docs/Tripo资产清单.md）：面朝 +Z，原点在底面中心，单位米。
 * 这里再按 [targetHeight] 等比缩放，防止 Tripo 单位不准。
 */
class ModelSlots(val context: Context) {
    private val available: Set<String> =
        runCatching { context.assets.list("models")?.filter { it.endsWith(".glb") }?.map { it.removeSuffix(".glb") }?.toSet() }
            .getOrNull() ?: emptySet()

    init {
        TourStore.log("资产槽位：${if (available.isEmpty()) "没有 GLB，全部用占位" else available.joinToString()}")
    }

    fun has(slot: String) = slot in available

    private val textures = mutableMapOf<String, TextureResource?>()

    /** APK assets 里的一张图 → 贴图（缓存）。没有或解码失败返回 null，调用方用纯色代替。 */
    fun texture(path: String, maxSide: Int = 2048): TextureResource? = textures.getOrPut(path) {
        try {
            val opts = BitmapFactory.Options().apply { inJustDecodeBounds = true }
            context.assets.open(path).use { BitmapFactory.decodeStream(it, null, opts) }
            var sample = 1
            while (maxOf(opts.outWidth, opts.outHeight) / sample > maxSide) sample *= 2
            val bmp = context.assets.open(path).use {
                BitmapFactory.decodeStream(it, null, BitmapFactory.Options().apply { inSampleSize = sample; inPreferredConfig = Bitmap.Config.ARGB_8888 })
            } ?: return@getOrPut null
            TextureResource.create(bmp)
        } catch (e: Exception) {
            TourStore.log("贴图 $path 加载失败：${e.message}")
            null
        }
    }

    /** 共享道具复用同一份原型。 */
    private val prototypes = mutableMapOf<String, Entity>()

    /** 在 Stage 搭场景前调用：逐个异步加载 GLB。 */
    suspend fun preload(gallery: Boolean, only: String? = null) {
        val portraits = setOf("cat.noir", "cat.min")
        for (slot in available.sorted().filter { (it in portraits) == gallery && it != "cat.joseon-sitter" }) {
            if (only != null && slot != only) continue
            try {
                val e = context.assets.openFd("models/$slot.glb").use { Entity.loadSuspend(it, ModelFormat.GLTF) }
                prototypes[slot] = e
            } catch (ex: Exception) {
                TourStore.log("槽位 $slot 加载失败，用占位：${ex.message}")
            }
        }
        TourStore.log("模型预加载完成：${prototypes.keys.joinToString()}")
    }

    /** 房间按原始米制坐标加载。单件道具传 targetHeight 时才移到底面中心并缩放。 */
    fun load(slot: String, targetHeight: Float? = null): Entity? {
        val proto = prototypes[slot] ?: return null
        return try {
            val e = proto.clone(Entity.CloneOptions(true, true)) ?: return null
            if (targetHeight == null) return e
            val b = e.getVisualBounds(e, true, false)
            val h = b.size.y
            if (!b.isEmpty() && h > 1e-4f) {
                val s = targetHeight / h
                val t = e.components[TransformComponent::class.java] ?: TransformComponent().also { e.components.set(it) }
                t.setScaleVector(Vector3(s, s, s))
                t.setPosition(Vector3(-b.center.x * s, -b.min.y * s, -b.center.z * s))
            }
            e.setName("slot:$slot")
            e
        } catch (ex: Exception) {
            TourStore.log("槽位 $slot 拷贝失败，用占位：${ex.message}")
            null
        }
    }
}
