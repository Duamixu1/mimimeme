package com.huozhan.kumade.tour

import com.huozhan.kumade.script.GestureKind

/** 只改变提示。手势通过、主动示范和超时仍由 TourEngine 决定。 */
internal data class InteractionHelp(val instruction: String? = null, val highlightDemo: Boolean = false)

internal fun interactionHelp(
    kind: GestureKind, seconds: Double, hands: Int, allowed: Boolean, openPalm: Boolean,
    high: Boolean, heart: Boolean, inFrame: Boolean, satisfied: Boolean,
): InteractionHelp {
    if (satisfied) return InteractionHelp("收到啦")
    if (!allowed && hands == 0) return InteractionHelp("手部追踪未开启，可点「看示范」", true)
    if (seconds < 3) return InteractionHelp()
    val offer = seconds >= 15
    val instruction = when {
        hands == 0 -> when {
            offer -> "没看到手，可点「看示范」"
            seconds >= 8 -> "放下手柄，把手抬到胸前"
            else -> "把手移到眼前，让我看见"
        }
        kind == GestureKind.CLAP && hands < 2 -> "把两只手都放到眼前"
        seconds < 8 -> null
        else -> when (kind) {
            GestureKind.REACH -> when {
                high -> "抬高手，超过头顶"
                inFrame -> "朝画框里的手印伸手，稍停一下"
                else -> "手往前再伸一点，停一下"
            }
            GestureKind.PALM_UP -> if (openPalm) "手心转向上方，保持一下" else "先松开手指，再翻过手掌"
            GestureKind.TRACE -> if (heart) "用食指跟着金点，慢慢画心" else "用食指接着描发亮的针脚"
            GestureKind.PRESS_GLASS -> "用一只手的指尖轻碰光圈"
            GestureKind.CLAP -> "跟着节奏拍手，三、三、三、一"
        }
    }
    return InteractionHelp(instruction, offer)
}
