package com.huozhan.kumade.stage

import android.app.ActivityManager

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import com.huozhan.kumade.tour.TourStore
import com.huozhan.kumade.tracking.HandSource
import com.huozhan.kumade.platform.NightLauncher
import com.huozhan.kumade.ui.Bubble
import com.huozhan.kumade.ui.StageMenu
import com.huozhan.kumade.ui.RecognizerReadout
import com.pico.spatial.core.ecs.AttachmentPanelComponent
import com.pico.spatial.ui.foundation.content.SpatialView
import com.pico.spatial.ui.foundation.content.panelSize
import com.pico.spatial.ui.platform.LengthUnit
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive

private const val BUBBLE = "bubble"
private const val HUD = "hud"
private const val MENU = "menu"

/** Stage 内容：五站布景 + 白猫 + 气泡。打开时启动手部 / 头部追踪，关闭时停掉。 */
@Composable
fun NightStage() {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val hands = remember { HandSource(scope) }

    DisposableEffect(Unit) {
        val allowed = context.checkSelfPermission(com.huozhan.kumade.ui.HAND_TRACKING_PERMISSION) ==
            android.content.pm.PackageManager.PERMISSION_GRANTED
        TourStore.updateTracking { it.copy(stageOpen = true, handsAllowed = allowed) }
        TourStore.log("Stage 打开")
        // 进夜场就把两个窗口收起来：它们原地留着会正好挡在布景和猫前面。舞台里有小菜单可以叫回来。
        // 放在 Stage 内容出现时做（openStage 一返回就收，第二次进夜场时会被窗口抢回前台）
        NightLauncher.foldWindows(context)
        hands.start(allowed)
        if (context.checkSelfPermission(com.huozhan.kumade.ui.SPATIAL_DATA_PERMISSION) ==
            android.content.pm.PackageManager.PERMISSION_GRANTED) Planes.start(scope)
        else TourStore.log("未授权空间数据，使用默认画框和落点")
        onDispose {
            hands.stop()
            TourStore.stageClosed()
            Planes.stop()
            TourStore.setSpeakerSide(0)
            NightLauncher.showLabel(context, reopen = false)
            TourStore.updateTracking { it.copy(stageOpen = false) }
            TourStore.log("Stage 关闭")
        }
    }

    val ui by TourStore.ui.collectAsState()
    key(ui.gallery) { ExhibitStage(hands) }
}

@Composable
private fun ExhibitStage(hands: HandSource) {
    val context = LocalContext.current
    var scene by remember { mutableStateOf<StageScene?>(null) }
    val recenter by TourStore.recenter.collectAsState()
    val bubbleSize: IntSize = panelSize(0.46f, 0.21f, LengthUnit.Meters)
    val hudSize: IntSize = panelSize(0.6f, 0.36f, LengthUnit.Meters)
    val menuSize: IntSize = panelSize(0.42f, 0.07f, LengthUnit.Meters)

    SpatialView(
        modifier = Modifier.fillMaxSize(),
        attachments = {
            AttachmentPanel(BUBBLE, bubbleSize, AttachmentPanelComponent.Alignment.CENTER) {
                Box(Modifier.fillMaxSize(), contentAlignment = androidx.compose.ui.Alignment.Center) { Bubble(large = true) }
            }
            AttachmentPanel(HUD, hudSize, AttachmentPanelComponent.Alignment.CENTER) {
                Box(Modifier.clip(RoundedCornerShape(16.dp)).background(Color(0xCC10131C)).padding(14.dp)) {
                    RecognizerReadout(withButtons = false)
                }
            }
            AttachmentPanel(MENU, menuSize, AttachmentPanelComponent.Alignment.CENTER) {
                StageMenu(
                    onLabel = { NightLauncher.showLabel(context) },
                    onKumade = { NightLauncher.showKumade(context) },
                    onLeave = { NightLauncher.leave(context) },
                )
            }
        },
        initial = { content, attachments ->
            val s = StageScene(ModelSlots(context))
            try {
                s.build(TourStore.stationIds(), TourStore.stationTimes()) // 挂起函数：模型异步加载、每站之间让出主线程
                content.addEntity(s.root)
                s.attachPanels(
                    runCatching { attachments.entity(BUBBLE) }.getOrNull(),
                    runCatching { attachments.entity(HUD) }.getOrNull(),
                    runCatching { attachments.entity(MENU) }.getOrNull(),
                )
                TourStore.stageReady()
                scene = s
            } catch (e: kotlinx.coroutines.CancellationException) {
                throw e
            } catch (e: Exception) {
                android.util.Log.e("Kumade", "搭建场景失败", e)
                TourStore.log("搭建场景失败：${e.message}")
            }
        },
    )

    LaunchedEffect(scene) {
        val s = scene ?: return@LaunchedEffect
        val process = ActivityManager.RunningAppProcessInfo()
        var checkAt = 0.0
        var cached = false
        while (isActive) {
            val now = TourStore.now()
            if (now >= checkAt) {
                ActivityManager.getMyMemoryState(process)
                val next = process.importance >= ActivityManager.RunningAppProcessInfo.IMPORTANCE_CACHED
                if (next != cached || checkAt == 0.0) TourStore.log("舞台调度：进程优先级 ${process.importance} 缓存态=$next")
                cached = next
                checkAt = now + 1.0
            }
            Geo.safe("场景更新") {
                s.update(
                    TourStore.ui.value, now, hands.latestHead, TourStore.hub.lastFrame,
                    TourStore.debug.value, TourStore.hub.trace.progress,
                )
            }
            // 部分模拟器收起全部平面窗后仍保留 Stage，系统却已把进程列为缓存态。
            delay(if (cached) 100L else if (TourStore.ui.value.finished) 50L else 16L)
        }
    }
    LaunchedEffect(recenter) { if (recenter > 0) scene?.recenter(hands.latestHead) }
}
