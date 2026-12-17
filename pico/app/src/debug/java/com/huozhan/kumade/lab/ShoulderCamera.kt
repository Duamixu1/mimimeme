package com.huozhan.kumade.lab

import android.content.Context
import com.huozhan.kumade.gesture.Vec3
import com.pico.spatial.ml.readback.readbackContentSuspend
import com.pico.spatial.ml.securemr.SpatialMLInstance
import com.pico.spatial.ml.securemr.SpatialMLSession
import com.pico.spatial.ml.securemr.loadPipelinePackageFromAssets
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.withTimeout

internal fun monotonic() = System.nanoTime() * 1e-9
internal data class Observation(val position: Vec3, val time: Double, val aimed: Boolean)

internal suspend fun trackShoulder(context: Context, poses: StagePoseHistory, emit: (Observation?, String) -> Unit) {
    val instance = SpatialMLInstance.create(context)
    withTimeout(8000) {
        while (!instance.ready) delay(100)
    }
    delay(1500)
    val session = checkNotNull(instance.createSession(SpatialMLSession.InitInfo(
        imageWidth = 512, imageHeight = 512, containerWidth = 0, containerHeight = 0, containerDepth = 0,
        containerType = SpatialMLSession.ContainerType.DISABLED,
    )))
    val bundle = session.loadPipelinePackageFromAssets("SpatialML/shoulder")
    val inference = bundle.pipelines.getValue("inference")
    val packet = bundle.globalTensors.getValue("shoulder_packet")
    var previous = Double.NEGATIVE_INFINITY
    while (currentCoroutineContext().isActive) {
        val start = monotonic()
        inference.pipeline.submit(inference.submitBindings, null, null)
        val values = withTimeout(3000) {
            packet.readbackContentSuspend().use { it[0 until 32].asFloatArray() }
        }
        val cameraPoint = ShoulderProjection.inCamera(values)
        val capture = ShoulderProjection.capture(values, monotonic())
        val matrix = capture?.let { poses.atCapture(it) }
        when {
            cameraPoint == null -> emit(null, "等待双肩入镜")
            capture == null -> emit(null, "相机时间未对齐")
            capture <= previous -> emit(null, "等待新帧")
            matrix == null -> emit(null, "等待头部定位")
            else -> {
                previous = capture
                val aimed = ShoulderProjection.centered(cameraPoint)
                emit(Observation(ShoulderProjection.inStage(cameraPoint, matrix), capture, aimed),
                    if (aimed) "请稍停一下" else "将同伴右肩放在视野中央")
            }
        }
        delay((50L - ((monotonic() - start) * 1000).toLong()).coerceAtLeast(1L))
    }
}
