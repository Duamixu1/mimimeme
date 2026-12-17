package com.huozhan.kumade.lab

import com.huozhan.kumade.gesture.Vec3
import kotlin.math.abs
import kotlin.math.sqrt

/** SpatialML debug packet. No images leave the graph. Right shoulder = landmark 12. */
internal object ShoulderProjection {
    // Camera coordinates at exposure, not today's head position or eye tracking.
    fun centered(shoulder: Vec3): Boolean {
        val depth = -shoulder.z
        return depth in .85f..3.3f && abs(shoulder.x) <= depth * .14f && abs(shoulder.y) <= depth * .18f
    }

    // Accept a monotonic timespec only when consistent with this device clock.
    fun capture(p: FloatArray, now: Double): Double? {
        if (p.size != 32 || p[29] != 0f || p[31] != 0f || p[30] !in 0f..1e9f) return null
        return (p[28].toDouble() + p[30] * 1e-9).takeIf { now - it in -0.005..0.25 }
    }

    fun inCamera(p: FloatArray): Vec3? {
        if (p.size != 32 || !p.all { it.isFinite() } || p[0] < 0.5f || p[1] < .72f) return null
        val fx = p[24]
        val fy = p[25]
        if (fx !in 60f..1500f || fy !in 60f..1500f || p[26] !in 0f..512f || p[27] !in 0f..512f) return null
        val det = p[18] * p[22] - p[19] * p[21]
        if (abs(det) < 1e-5f) return null
        fun ray(i: Int): Vec3? {
            if (p[i+3] < 0f || p[i+4] < 0f) return null // visibility and presence logits
            val x = p[i] - p[20]
            val y = p[i+1] - p[23]
            val u = (x * p[22] - y * p[19]) / det
            val v = (y * p[18] - x * p[21]) / det
            if (u !in 4f..508f || v !in 4f..508f) return null
            return Vec3((u - p[26]) / fx, (p[27] - v) / fy, -1f)
        }
        val right = ray(2) ?: return null
        val left = ray(10) ?: return null
        val span = Vec3(p[15] - p[7], p[16] - p[8], p[17] - p[9])
        if (span.length() !in .2f.. .62f || abs(span.z) > .78f * span.length()) return null
        // Model outputs hip-relative meters. Solve |left*(d+dz) - right*d| = shoulder width.
        val a = left - right
        val b = left * span.z
        val aa = a dot a
        val ab = a dot b
        val disc = ab * ab + aa * ((span dot span) - (b dot b))
        if (aa < .003f || disc <= 0) return null
        val d = (sqrt(disc) - ab) / aa
        if (d !in .85f..3.3f) return null
        return right * d
    }

    // Rectified optical axes approximated by HMD axes. Measure camera extrinsics on hardware.
    fun inStage(point: Vec3, m: FloatArray): Vec3 {
        fun row(i: Int) = m[i] * point.x + m[i+1] * point.y + m[i+2] * point.z + m[i+3]
        return Vec3(row(0), row(4), row(8)) + Vec3.UP * .035f
    }
}
