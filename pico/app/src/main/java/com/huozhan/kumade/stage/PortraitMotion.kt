package com.huozhan.kumade.stage

/** 中线附近保留上一侧视线，避免手腕微抖时不断重放转头。 */
internal fun lookAt(offset: Float?, previous: String): String = when {
    offset == null -> previous.ifEmpty { "watch-center" }
    offset < -0.055f || (offset < -0.030f && previous == "watch-left") -> "watch-left"
    offset > 0.055f || (offset > 0.030f && previous == "watch-right") -> "watch-right"
    else -> "watch-center"
}

internal fun lostHandLift(seconds: Float): Float {
    val t = ((seconds - 0.32f) / 0.55f).coerceIn(0f, 1f)
    return t * t * (3f - 2f * t)
}
