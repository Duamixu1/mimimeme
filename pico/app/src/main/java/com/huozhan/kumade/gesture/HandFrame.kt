package com.huozhan.kumade.gesture

import kotlin.math.sqrt

/** 手势模块自己的向量类型：不依赖 SDK，单元测试可以直接在 JVM 上跑。单位米。 */
data class Vec3(val x: Float, val y: Float, val z: Float) {
    operator fun plus(o: Vec3) = Vec3(x + o.x, y + o.y, z + o.z)
    operator fun minus(o: Vec3) = Vec3(x - o.x, y - o.y, z - o.z)
    operator fun times(s: Float) = Vec3(x * s, y * s, z * s)
    operator fun unaryMinus() = Vec3(-x, -y, -z)
    infix fun dot(o: Vec3) = x * o.x + y * o.y + z * o.z
    infix fun cross(o: Vec3) = Vec3(y * o.z - z * o.y, z * o.x - x * o.z, x * o.y - y * o.x)
    fun length() = sqrt(this dot this)
    fun distanceTo(o: Vec3) = (this - o).length()
    fun normalized(): Vec3 = length().let { if (it < 1e-6f) ZERO else this * (1f / it) }
    fun horizontal() = Vec3(x, 0f, z)
    override fun toString() = "(%.2f, %.2f, %.2f)".format(x, y, z)

    companion object {
        val ZERO = Vec3(0f, 0f, 0f)
        val UP = Vec3(0f, 1f, 0f)
        val FORWARD = Vec3(0f, 0f, -1f)
    }
}

/** 与 SDK `HandJoint.Index` 同序的 26 个关节（OpenXR 约定）。 */
enum class Joint {
    PALM, WRIST,
    THUMB_METACARPAL, THUMB_PROXIMAL, THUMB_DISTAL, THUMB_TIP,
    INDEX_METACARPAL, INDEX_PROXIMAL, INDEX_INTERMEDIATE, INDEX_DISTAL, INDEX_TIP,
    MIDDLE_METACARPAL, MIDDLE_PROXIMAL, MIDDLE_INTERMEDIATE, MIDDLE_DISTAL, MIDDLE_TIP,
    RING_METACARPAL, RING_PROXIMAL, RING_INTERMEDIATE, RING_DISTAL, RING_TIP,
    LITTLE_METACARPAL, LITTLE_PROXIMAL, LITTLE_INTERMEDIATE, LITTLE_DISTAL, LITTLE_TIP,
}

enum class Side { LEFT, RIGHT }

/**
 * 一只手一帧的数据。joints 用世界坐标（和 Stage 里实体同一个空间——真机要验证，见 SDK笔记）。
 * palmNormal 由关节几何算出（掌心朝外的方向），不依赖关节四元数的轴约定。
 */
class Hand(
    val side: Side,
    val joints: List<Vec3>,
    val pinch: Float = 0f,
) {
    init {
        require(joints.size == Joint.entries.size) { "需要 26 个关节，实际 ${joints.size}" }
    }

    operator fun get(j: Joint) = joints[j.ordinal]
    val palm get() = this[Joint.PALM]
    val indexTip get() = this[Joint.INDEX_TIP]

    /** 掌心法线（从手心指出去）。右手 = (食指掌骨−腕) × (小指掌骨−腕)，左手取反。 */
    val palmNormal: Vec3 by lazy {
        val w = this[Joint.WRIST]
        val n = (this[Joint.INDEX_METACARPAL] - w) cross (this[Joint.LITTLE_METACARPAL] - w)
        (if (side == Side.RIGHT) n else -n).normalized()
    }

    /** 手指张开程度：四指指尖到掌心的平均距离（米）。握拳约 0.03，张开约 0.08。 */
    val fingerSpread: Float by lazy {
        listOf(Joint.INDEX_TIP, Joint.MIDDLE_TIP, Joint.RING_TIP, Joint.LITTLE_TIP)
            .map { this[it].distanceTo(palm) }.average().toFloat()
    }
}

data class HeadPose(val position: Vec3, val forward: Vec3)

/** 手势识别的一帧输入。t 为秒。 */
data class HandFrame(
    val t: Double,
    val left: Hand?,
    val right: Hand?,
    val head: HeadPose?,
) {
    val hands get() = listOfNotNull(left, right)
}
