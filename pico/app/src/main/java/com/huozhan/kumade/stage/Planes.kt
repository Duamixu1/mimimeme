package com.huozhan.kumade.stage

import com.huozhan.kumade.gesture.HeadPose
import com.huozhan.kumade.gesture.Vec3
import com.huozhan.kumade.tour.TourStore
import com.pico.spatial.core.math.Vector3
import com.pico.spatial.sense.base.AnchorUpdate
import com.pico.spatial.sense.base.SemanticLabelType
import com.pico.spatial.sense.plane.PlaneAnchor
import com.pico.spatial.sense.plane.PlaneTrackingManager
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import kotlin.math.abs

/**
 * 语义平面：找观众房间墙上真的挂着的画（WALL_ART）。江户站进站时如果找到了，
 * 广重原作的画框就贴到那幅画的位置上，门开在观众自己的墙上；找不到就照旧摆在观众正前方。
 *
 * 需要 Stage（Full Space）打开，以及运行时授权 com.picovr.permission.SPATIAL_DATA（LabelWindow 进夜场前申请）。
 * 平面的坐标是 Stage 空间，和头部位姿、场景 root 同一个空间。
 */
object Planes {
    private val anchors = ConcurrentHashMap<UUID, PlaneAnchor>()
    private var job: Job? = null

    data class Spot(val center: Vec3, val normal: Vec3, val width: Float, val height: Float, val label: String = "WALL_ART")

    /** 江户站挂画的位置：先找墙上真的画；没有就挂在正前方 0.8–2.2 米的那面墙上（视线和墙的交点）。 */
    fun hangSpot(head: HeadPose): Spot? = wallArt(head) ?: wallAhead(head)

    fun wallAhead(head: HeadPose, minDist: Float = 0.8f, maxDist: Float = 2.2f): Spot? {
        val f = head.forward.horizontal().normalized()
        if (f.length() < 0.5f) return null
        return anchors.values.filter { it.semantics == SemanticLabelType.WALL }.mapNotNull { a ->
            runCatching {
                val (c, n) = centerNormal(a, head)
                val denom = f dot (-n)
                if (denom < 0.7f) return@runCatching null // 墙要大致正对观众（±45°）
                val t = ((head.position - c) dot n) / denom
                if (t !in minDist..maxDist) return@runCatching null
                val hit = head.position.horizontal() + f * t
                // 交点要在这块墙附近（识别出来的墙常是几块拼的，放宽 0.6 m），太小的碎片不要
                val half = maxOf(a.boundingBoxSize.x, a.boundingBoxSize.y) / 2f
                if ((hit - c.horizontal()).horizontal().length() > half + 0.6f || half < 0.4f) return@runCatching null
                Spot(Vec3(hit.x, c.y, hit.z), n, a.boundingBoxSize.x, a.boundingBoxSize.y, "WALL") to t
            }.getOrNull()
        }.minByOrNull { it.second }?.first
    }

    /**
     * 猫能跳上去的真实桌面（TABLE，朝上的水平面）：高 0.35–1.2 m，离 [from] 水平 1.8 m 以内，
     * 在墙的观众这一侧（离墙面至少 0.1 m）。返回落脚点（世界坐标）：桌面中心往 [from] 那边挪，留 12 cm 边。
     */
    fun tableNear(from: Vec3, wallFrom: Vec3, wallNormal: Vec3): Vec3? =
        anchors.values.filter { it.semantics == SemanticLabelType.TABLE }.mapNotNull { a ->
            runCatching {
                val c = a.transform.position.let { Vec3(it.x, it.y, it.z) }
                val n = meshNormal(a)
                if (kotlin.math.abs(n.y) < 0.85f) return@runCatching null
                if (c.y !in 0.35f..1.2f) return@runCatching null
                if (((c - wallFrom) dot wallNormal) < 0.1f) return@runCatching null
                val d = (c - from).horizontal().length()
                if (d > 1.8f || d < 0.2f) return@runCatching null
                val r = (minOf(a.boundingBoxSize.x, a.boundingBoxSize.y) / 2f - 0.12f).coerceAtLeast(0f)
                val toward = (from - c).horizontal().normalized()
                (c + toward * minOf(r, d * 0.5f)) to d
            }.getOrNull()
        }.minByOrNull { it.second }?.first

    /** 平面网格自己的法线（世界坐标，未翻转），取面积最大的三角形。 */
    private fun meshNormal(a: PlaneAnchor): Vec3 {
        val v = a.vertices.map { Vec3(it.x, it.y, it.z) }
        val idx = a.indices
        var best = Vec3.ZERO
        var i = 0
        while (i + 2 < idx.size && i < 300) {
            val p0 = v.getOrNull(idx[i]); val p1 = v.getOrNull(idx[i + 1]); val p2 = v.getOrNull(idx[i + 2])
            if (p0 != null && p1 != null && p2 != null) {
                val cr = (p1 - p0) cross (p2 - p0)
                if (cr.length() > best.length()) best = cr
            }
            i += 3
        }
        val local = if (best.length() > 1e-6f) best.normalized() else Vec3(0f, 0f, 1f)
        return a.transform.quaternion.rotateVector(Vector3(local.x, local.y, local.z)).let { Vec3(it.x, it.y, it.z) }
    }

    /** 调试：每面墙的中心、法线、尺寸、视线距离。 */
    fun describeWalls(head: HeadPose): String {
        val f = head.forward.horizontal().normalized()
        return anchors.values.filter { it.semantics == SemanticLabelType.WALL || it.semantics == SemanticLabelType.WALL_ART || it.semantics == SemanticLabelType.TABLE }.joinToString("; ") { a ->
            val (c, n) = centerNormal(a, head)
            val denom = f dot (-n)
            val t = if (denom > 0.01f) ((head.position - c) dot n) / denom else -1f
            "${a.semantics.name.take(4)} c=$c n=$n ${"%.1f".format(a.boundingBoxSize.x)}x${"%.1f".format(a.boundingBoxSize.y)} cos=${"%.2f".format(denom)} t=${"%.2f".format(t)}"
        }
    }

    private fun centerNormal(a: PlaneAnchor, head: HeadPose): Pair<Vec3, Vec3> {
        val c = a.transform.position.let { Vec3(it.x, it.y, it.z) }
        var n = meshNormal(a).horizontal().normalized()
        if ((n dot (head.position - c).horizontal()) < 0f) n = -n
        return c to n
    }

    fun start(scope: CoroutineScope) {
        if (job != null) return
        job = scope.launch {
            try {
                val collect = launch {
                    PlaneTrackingManager.anchorUpdates().collect { u ->
                        if (u.event == AnchorUpdate.Event.REMOVED) anchors.remove(u.anchor.anchorUUID)
                        else anchors[u.anchor.anchorUUID] = u.anchor
                    }
                }
                PlaneTrackingManager.start()
                delay(2000)
                runCatching { PlaneTrackingManager.loadAllAnchors().forEach { anchors[it.anchorUUID] = it } }
                TourStore.log("平面识别：${PlaneTrackingManager.state}，${summary()}")
                collect.join()
            } catch (e: kotlinx.coroutines.CancellationException) {
                throw e
            } catch (e: Throwable) {
                TourStore.log("平面识别不可用（照旧摆在面前）：${e.message}")
            }
        }
    }

    fun stop() {
        if (job != null) {
            job?.cancel()
            job = null
            runCatching { PlaneTrackingManager.stop() }
        }
        anchors.clear()
    }

    fun summary(): String =
        if (anchors.isEmpty()) "没有平面" else anchors.values.groupingBy { it.semantics.name }.eachCount().entries.joinToString { "${it.key}×${it.value}" }

    /** 观众前方 4 米内、左右 60° 以内最近的一幅墙上的画。normal 水平、指向观众这一侧。 */
    fun wallArt(head: HeadPose, maxDist: Float = 4f): Spot? {
        val f = head.forward.horizontal().normalized()
        return anchors.values.filter { it.semantics == SemanticLabelType.WALL_ART }.mapNotNull { a ->
            runCatching {
                val (c, n) = centerNormal(a, head)
                val toHead = (head.position - c).horizontal()
                val dir = (c - head.position).horizontal().normalized()
                val d = toHead.length()
                if (d > maxDist || n.length() < 0.5f || (dir dot f) < 0.5f) null
                else Spot(c, n, a.boundingBoxSize.x, a.boundingBoxSize.y) to d
            }.getOrNull()
        }.minByOrNull { it.second }?.first
    }
}
