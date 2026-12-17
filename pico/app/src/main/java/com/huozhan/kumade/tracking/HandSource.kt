package com.huozhan.kumade.tracking

import com.huozhan.kumade.gesture.Hand
import com.huozhan.kumade.gesture.HandFrame
import com.huozhan.kumade.gesture.HeadPose
import com.huozhan.kumade.gesture.Joint
import com.pico.spatial.tracking.hand.HandJoint
import com.huozhan.kumade.gesture.Side
import com.huozhan.kumade.gesture.Vec3
import com.huozhan.kumade.tour.TourStore
import com.pico.spatial.core.math.Vector3
import com.pico.spatial.tracking.DataProvider
import com.pico.spatial.tracking.hand.HandPinch
import com.pico.spatial.tracking.hand.HandPose
import com.pico.spatial.tracking.hand.HandTrackingProvider
import com.pico.spatial.tracking.hmd.HMDTrackingProvider
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch

/**
 * SDK 手部 / 头部追踪 → [HandFrame]。只在 Stage（Full Space）打开时启动：
 * 不在 Full Space 时 SupportState 会是 NOT_IN_FULL_SPACE。
 */
class HandSource(private val scope: CoroutineScope) {
    private var hand: HandTrackingProvider? = null
    private var hmd: HMDTrackingProvider? = null
    private var job: Job? = null

    @Volatile var latestHead: HeadPose? = null
        private set

    fun start(allowHands: Boolean) {
        if (job != null) return
        val h = if (allowHands) runCatching { HandTrackingProvider() }.getOrNull() else null
        val m = runCatching { HMDTrackingProvider() }.getOrNull()
        hand = h; hmd = m
        val hr = runCatching { h?.start() }.onFailure { TourStore.log("手部追踪启动异常：${it.message}") }.getOrNull()
        val mr = runCatching { m?.start() }.onFailure { TourStore.log("头部追踪启动异常：${it.message}") }.getOrNull()
        TourStore.log("追踪启动：手 $hr / ${h?.supportState}，头 $mr / ${m?.supportState}")
        job = scope.launch {
            launch {
                m?.dataFlow?.collect { d ->
                    val p = d.hmdPose
                    latestHead = HeadPose(p.position.v(), p.rotation.rotateVector(Vector3(0f, 0f, -1f)).v())
                }
            }
            launch {
                h?.dataFlow?.collect { d ->
                    val t = TourStore.now()
                    TourStore.onHandFrame(
                        HandFrame(
                            t = t,
                            left = d.left.toHand(Side.LEFT, d.leftPinch),
                            right = d.right.toHand(Side.RIGHT, d.rightPinch),
                            head = latestHead,
                        )
                    )
                }
            }
            // 支持状态会变（权限弹窗、进出 Full Space），定期刷到调试面板
            while (isActive) {
                TourStore.updateTracking {
                    it.copy(
                        handSupport = "${h?.state ?: "无"} / ${h?.supportState ?: "无"}",
                        headSupport = "${m?.state ?: "无"} / ${m?.supportState ?: "无"}",
                    )
                }
                delay(1000)
            }
        }
    }

    fun stop() {
        job?.cancel(); job = null
        runCatching { hand?.stop() }
        runCatching { hmd?.stop() }
        hand = null; hmd = null
        TourStore.updateTracking { it.copy(handSupport = "已停止", headSupport = "已停止") }
    }
}

private fun Vector3.v() = Vec3(x, y, z)

private fun HandPose?.toHand(side: Side, pinch: HandPinch?): Hand? {
    val pose = this ?: return null
    if (pose.handJoints.size < Joint.entries.size) return null
    val pts = runCatching { Joint.entries.map { pose.joint(HandJoint.Index.valueOf(it.name)).position.v() } }.getOrNull() ?: return null
    // 没追踪到时 SDK 给全零
    if (pts.all { it.length() < 1e-5f }) return null
    return Hand(side, pts, pinch?.pinchValue ?: 0f)
}
