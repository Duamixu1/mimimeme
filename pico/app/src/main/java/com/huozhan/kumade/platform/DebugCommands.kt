package com.huozhan.kumade.platform

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ApplicationInfo
import android.os.Build
import com.huozhan.kumade.STAGE_NIGHT
import com.huozhan.kumade.WINDOW_KUMADE
import com.huozhan.kumade.script.GestureKind
import com.huozhan.kumade.tour.TourStore
import com.pico.spatial.ui.platform.containers.StageStyle
import com.pico.spatial.ui.platform.containers.closeStage
import com.pico.spatial.ui.platform.containers.openStage
import com.pico.spatial.ui.platform.containers.minimizeWindowContainer
import com.pico.spatial.ui.platform.containers.openWindowContainer
import com.pico.spatial.ui.platform.containers.restoreWindowContainer
import com.huozhan.kumade.WINDOW_LABEL
import kotlinx.coroutines.MainScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/** 打开 Stage、收起两个窗口并开始展线。展签窗按钮和 adb 调试命令共用。 */
object NightLauncher {
    private val scope = MainScope()

    fun open(context: Context, mixed: Boolean = true, startTour: Boolean = true) {
        scope.launch {
            val r = runCatching { context.openStage(STAGE_NIGHT, if (mixed) StageStyle.Mixed else StageStyle.Full) }
            TourStore.log("打开 Stage（${if (mixed) "Mixed 透视" else "Full"}）：${r.getOrElse { "异常 ${it.message}" }}")
            if (startTour && !TourStore.ui.value.started && !TourStore.ui.value.gallery) TourStore.startTour()
        }
    }

    fun close() { scope.launch { runCatching { closeStage() } } }

    /**
     * 菜单「离开夜场」：先在夜场还开着（应用在前台）时叫回展签窗，再关 Stage。
     * 反过来不行：Stage 关掉后应用已退到后台，restore 和启动 intent 都不起作用（模拟器实测）。
     */
    fun leave(context: Context) {
        scope.launch {
            showLabel(context)
            delay(400)
            runCatching { closeStage() }
        }
    }

    fun foldWindows(context: Context) {
        runCatching { context.minimizeWindowContainer(WINDOW_LABEL) }.onFailure { TourStore.log("收起展签窗失败：${it.message}") }
        runCatching { context.minimizeWindowContainer(WINDOW_KUMADE) }
    }

    /** 叫回展签窗（只在应用还在前台、夜场开着时管用）。 */
    fun showLabel(context: Context, reopen: Boolean = true) {
        val restored = runCatching { context.restoreWindowContainer(WINDOW_LABEL) }
            .onFailure { TourStore.log("叫回展签窗失败：${it.message}") }.getOrDefault(false)
        // 仅在应用仍处于前台时重开默认展签。系统退出时不能反过来抢回焦点。
        if (!restored && reopen) {
            TourStore.log("展签未恢复，重新打开默认窗口")
            runCatching { context.openWindowContainer(WINDOW_LABEL) }
                .onFailure { TourStore.log("重开展签失败：${it.message}") }
        }
    }

    fun showKumade(context: Context) {
        scope.launch {
            runCatching { context.restoreWindowContainer(WINDOW_KUMADE) }
            runCatching { context.openWindowContainer(WINDOW_KUMADE) }.onFailure { TourStore.log("打开熊手窗失败：${it.message}") }
        }
    }
}

/**
 * 只在 debug 包里注册。模拟器里 `adb shell input tap` 点不到空间窗口，用广播驱动：
 *   adb shell am broadcast -a com.huozhan.kumade.DEBUG --es cmd start
 *   adb shell am broadcast -a com.huozhan.kumade.DEBUG --es cmd gesture --es arg reach
 * cmd: start | full | close | gesture <reach|palm-up|trace|press-glass|clap> | tejime | hang <itemId>
 *      | skip | jump <0-4> | debug <on|off> | recenter | restart
 *      | view <米>（整站往后推，截图用）| hide / show（最小化 / 恢复两个窗口）| leave（菜单的「离开夜场」）
 *      | reload（重读剧本：先 adb push 到 Android/data/com.huozhan.kumade/files/script.json）| prop on|off（有实物布景时的台词）
 */
class DebugCommandReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val cmd = intent.getStringExtra("cmd") ?: return
        val arg = intent.getStringExtra("arg")
        TourStore.log("adb：$cmd ${arg ?: ""}")
        when (cmd) {
            "lab" -> if (!TourStore.tracking.value.stageOpen && !TourStore.ui.value.started)
                com.huozhan.kumade.lab.Lab.preview(context, arg)
            "gallery" -> if (!TourStore.tracking.value.stageOpen) {
                TourStore.reload(gallery = true)
                NightLauncher.open(context.applicationContext)
            }
            "start" -> NightLauncher.open(context.applicationContext, mixed = true)
            "full" -> NightLauncher.open(context.applicationContext, mixed = false)
            "close" -> NightLauncher.close()
            "leave" -> NightLauncher.leave(context.applicationContext)
            "gesture" -> GestureKind.fromId(arg ?: "")?.let { TourStore.simulate(it) } ?: TourStore.log("未知手势 $arg")
            "tejime" -> TourStore.simulateTejime()
            "hang" -> arg?.let { TourStore.hangItem(it, "调试模拟") }
            "switch" -> TourStore.switchExhibit()
            "demo" -> TourStore.demonstrate()
            "skip" -> TourStore.skip()
            "jump" -> arg?.toIntOrNull()?.let { TourStore.jumpTo(it) }
            "debug" -> TourStore.setDebug(arg != "off")
            "recenter" -> TourStore.requestRecenter()
            "restart" -> TourStore.startTour()
            "view" -> TourStore.setViewExtra(arg?.toFloatOrNull() ?: 0f)
            "reload" -> TourStore.reload()
            "prop" -> TourStore.setPropMode(arg != "off")
            "hide" -> { runCatching { context.minimizeWindowContainer(WINDOW_LABEL) }; runCatching { context.minimizeWindowContainer(WINDOW_KUMADE) } }
            "show" -> { runCatching { context.restoreWindowContainer(WINDOW_LABEL) }; runCatching { context.restoreWindowContainer(WINDOW_KUMADE) } }
        }
    }

    companion object {
        const val ACTION = "com.huozhan.kumade.DEBUG"

        fun registerIfDebuggable(context: Context) {
            if (context.applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE == 0) return
            val filter = IntentFilter(ACTION)
            if (Build.VERSION.SDK_INT >= 33) context.registerReceiver(DebugCommandReceiver(), filter, Context.RECEIVER_EXPORTED)
            else context.registerReceiver(DebugCommandReceiver(), filter)
        }
    }
}
