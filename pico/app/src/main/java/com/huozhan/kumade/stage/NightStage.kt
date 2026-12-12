package com.huozhan.kumade.stage

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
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
    var scene by remember { mutableStateOf<StageScene?>(null) }
    val recenter by TourStore.recenter.collectAsState()

    DisposableEffect(Unit) {
        TourStore.updateTracking { it.copy(stageOpen = true) }
        TourStore.log("Stage 打开")
        // 进夜场就把两个窗口收起来：它们原地留着会正好挡在布景和猫前面。舞台里有小菜单可以叫回来。
        // 放在 Stage 内容出现时做（openStage 一返回就收，第二次进夜场时会被窗口抢回前台）
        NightLauncher.foldWindows(context)
        hands.start()
        Planes.start(scope)
        onDispose {
            hands.stop()
            Planes.stop()
            TourStore.setSpeakerSide(0)
            NightLauncher.showLabel(context) // 尽量叫回展签窗（系统关掉夜场时应用已在后台，多半不生效，从应用图标重新打开即可）
            TourStore.updateTracking { it.copy(stageOpen = false) }
            TourStore.log("Stage 关闭")
        }
    }

    val bubbleSize: IntSize = panelSize(0.46f, 0.21f, LengthUnit.Meters)
    val hudSize: IntSize = panelSize(0.6f, 0.36f, LengthUnit.Meters)
    val menuSize: IntSize = panelSize(0.42f, 0.07f, LengthUnit.Meters)

    SpatialView(
        modifier = Modifier.fillMaxSize(),
        attachments = {
            AttachmentPanel(BUBBLE, bubbleSize, AttachmentPanelComponent.Alignment.BOTTOM_CENTER) {
                Box(Modifier.width(460.dp)) { Bubble(large = true) }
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
                scene = s
            } catch (e: Exception) {
                android.util.Log.e("Kumade", "搭建场景失败", e)
                TourStore.log("搭建场景失败：${e.message}")
            }
        },
    )

    LaunchedEffect(scene) {
        val s = scene ?: return@LaunchedEffect
        while (isActive) {
            Geo.safe("场景更新") {
                s.update(
                    TourStore.ui.value, TourStore.now(), hands.latestHead, TourStore.hub.lastFrame,
                    TourStore.debug.value, TourStore.hub.trace.progress,
                )
            }
            delay(16)
        }
    }
    LaunchedEffect(recenter) { if (recenter > 0) scene?.recenter(hands.latestHead) }
}
