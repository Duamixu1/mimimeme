package com.huozhan.kumade

import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.huozhan.kumade.stage.NightStage
import com.huozhan.kumade.ui.KumadeWindow
import com.huozhan.kumade.ui.LabelWindow
import com.pico.spatial.ui.design.PicoTheme
import com.pico.spatial.ui.foundation.dsl.DefaultWindowContainer
import com.pico.spatial.ui.foundation.dsl.Form
import com.pico.spatial.ui.foundation.dsl.Immersion
import com.pico.spatial.ui.foundation.dsl.Placement
import com.pico.spatial.ui.foundation.dsl.SpatialAppScope
import com.pico.spatial.ui.foundation.dsl.Stage
import com.pico.spatial.ui.foundation.dsl.WindowContainer
import com.pico.spatial.ui.foundation.dsl.WindowContainerSize
import com.pico.spatial.ui.platform.resize.ContainerResizeType

/**
 * 三个容器：
 * - 展签窗（DefaultWindowContainer，Planar）：当前站、作品信息、开始 / 调试
 * - 熊手窗（WindowContainer，Planar）：收集到的吉祥物，点「挂上」触发 item:<id>
 * - 白猫的夜行记（Stage）：五站的虚拟替身、猫、台词气泡；手部追踪只在这里（Full Space）有数据
 */
fun mainApp(scope: SpatialAppScope) =
    with(scope) {
        DefaultWindowContainer {
            PicoTheme { LabelWindow(Modifier.windowConstraints(width = LABEL_W, height = LABEL_H)) }
        }

        WindowContainer(
            id = WINDOW_KUMADE,
            form = Form.Planar,
            defaultSize = WindowContainerSize(width = KUMADE_W, height = KUMADE_H),
            resizeType = ContainerResizeType.ContentSize,
            // 熊手窗出现在展签窗右边（6.2.8 新增的 placement；旧笔记里「不能指定位置」只对 openWindowContainer 的参数成立）
            placement = {
                containers.firstOrNull()?.let { Placement.right(it, 40.dp) } ?: Placement.none()
            },
        ) {
            PicoTheme { KumadeWindow(Modifier.windowConstraints(width = KUMADE_W, height = KUMADE_H)) }
        }

        Stage(id = STAGE_NIGHT, immersion = Immersion(default = 100, min = 0, max = 100)) {
            PicoTheme { NightStage() }
        }
        com.huozhan.kumade.lab.Lab.register(this)
    }

const val STAGE_NIGHT = "kumade_night"
const val WINDOW_KUMADE = "kumade"
/** 展签窗 = DefaultWindowContainer，id 来自 AndroidManifest 的 pico.spatial.windowcontainer.id */
const val WINDOW_LABEL = "LabelWindow"

private val LABEL_W = 860.dp
private val LABEL_H = 640.dp
private val KUMADE_W = 520.dp
private val KUMADE_H = 640.dp
