package com.huozhan.kumade.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.huozhan.kumade.script.GestureKind
import com.huozhan.kumade.tour.TourStore
import com.pico.spatial.ui.design.Button
import com.pico.spatial.ui.design.ButtonDefaults
import com.pico.spatial.ui.design.Text

val Ink = Color(0xFF1E1A16)
val Paper = Color(0xFFF4EDE0)
val Vermilion = Color(0xFFC0262D)
val Gold = Color(0xFFC9A86A)
val Muted = Color(0xFF8C8273)

val SPEAKER_NAMES = mapOf(
    "narrator" to "旁白", "white-cat" to "白猫", "seoul-climber" to "爬树的猫", "seoul-sitter" to "树下的猫",
    "quilt-cat" to "布猫", "bastet" to "青铜猫", "joseon-cat" to "爬树的猫", "bastet-cat" to "青铜猫",
)

@Composable
fun Pill(text: String, onClick: () -> Unit, modifier: Modifier = Modifier, primary: Boolean = false, enabled: Boolean = true) {
    Button(
        modifier = modifier.height(44.dp).semantics { contentDescription = text },
        enabled = enabled,
        colors = if (primary) ButtonDefaults.buttonColors(containerColor = Vermilion, contentColor = Color.White)
        else ButtonDefaults.buttonColors(containerColor = Color.White.copy(alpha = 0.12f), contentColor = Color.White),
        onClick = onClick,
    ) { Text(text, fontSize = 15.sp) }
}

/**
 * 台词气泡。Stage 里挂在说话的猫身上（[large]：字大一档，戴头显在 1 米外也读得清）；展签窗里也显示同一句。
 * 说话的猫在视野外时，名字前面标出它在哪边。等观众做动作时，最后一行是提示（不显示倒计时秒数）。
 */
@Composable
fun Bubble(modifier: Modifier = Modifier, large: Boolean = false) {
    val ui by TourStore.ui.collectAsState()
    val side by TourStore.speakerSide.collectAsState()
    val roomTitle = large && ui.beatId == "ny-01"
    if (ui.gallery || (large && ui.waiting.isNotEmpty()) || roomTitle) {
        val wait = ui.waiting.firstOrNull()
        val instruction = wait?.hint ?: wait?.label ?: ui.text
        val label = when {
            roomTitle -> "纽约 · 约 1850 年 · 猫纹贴布被"
            ui.gallery && ui.playMode.isNotEmpty() -> "${ui.playMode} · $instruction"
            !ui.gallery -> instruction
            ui.finished -> "再看看咪，它也在看你。"
            else -> "${ui.stationIndex + 1} / 2    $instruction"
        }
        Box(if (large) modifier.fillMaxSize() else modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
            Text(label, modifier = Modifier.clip(RoundedCornerShape(20.dp)).background(Ink)
                .padding(horizontal = 20.dp, vertical = 12.dp),
                color = Paper, fontSize = 23.sp, fontWeight = FontWeight.Bold)
        }
        return
    }
    val k = if (large && ui.text.length < 46) 1.09f else 1f
    Box(modifier.clip(RoundedCornerShape(22.dp)).background(Paper).padding(horizontal = 22.dp, vertical = 14.dp)) {
        Column {
            if (ui.text.isNotEmpty()) {
                val name = (SPEAKER_NAMES[ui.speaker] ?: ui.speaker) + (if (ui.playMode.isNotEmpty()) " · ${ui.playMode}" else "")
                val arrow = if (large && ui.speaker != "narrator") when (side) { -1 -> "◀ "; 1 -> "▶ "; else -> "" } else ""
                val label = if (arrow.isEmpty()) name else if (side < 0) "$arrow${name}在左边" else "${name}在右边 ▶"
                Text(label, color = if (ui.speaker == "narrator") Muted else Vermilion, fontSize = (14 * k).sp, fontWeight = FontWeight.Bold)
                Text(ui.text, color = Ink, fontSize = (21 * k).sp, lineHeight = (29 * k).sp)
            }
            ui.waiting.firstOrNull()?.let { w ->
                Row(Modifier.padding(top = 8.dp).clip(RoundedCornerShape(12.dp)).background(Gold.copy(alpha = 0.22f)).padding(horizontal = 10.dp, vertical = 4.dp)) {
                    Text("✋ ${w.hint ?: w.label}", color = Ink, fontSize = (16 * k).sp, fontWeight = FontWeight.Medium)
                }
            }
        }
    }
}

/** Stage 里的小菜单：夜场里两个窗口是收起来的，要看展签、熊手或离开从这里点。等挂吉祥物时多一个「挂上」。 */
@Composable
fun StageMenu(onLabel: () -> Unit, onKumade: () -> Unit, onLeave: () -> Unit) {
    val ui by TourStore.ui.collectAsState()
    Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { Row(
        Modifier.clip(RoundedCornerShape(24.dp)).background(Color(0xD91B1F2E)).padding(horizontal = 10.dp, vertical = 8.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically,
    ) {
        if (ui.finished) {
            Pill(if (ui.gallery) "白猫的夜行记" else "画外有猫", { TourStore.switchExhibit() }, primary = true)
            Pill("再看一次", { TourStore.startTour() })
            Pill("退出", onLeave)
            return@Row
        }
        ui.waiting.firstOrNull()?.itemId?.let { id ->
            Pill("挂上${ui.items.firstOrNull { it.id == id }?.name ?: id}", { TourStore.hangItem(id) }, primary = true)
        }
        Pill("展签", onLabel)
        val wait = ui.waiting.firstOrNull()
        if (wait?.kind != null) Pill("看示范", { TourStore.demonstrate() }, primary = wait.highlightDemo)
        else if (!ui.gallery) Pill("熊手", onKumade)
        Pill(if (ui.gallery) "返回" else "结束夜游", onLeave)
    } }
}

/** 调试：五个识别器的实时状态 + 模拟按钮。展签窗和 Stage HUD 共用。 */
@Composable
fun RecognizerReadout(modifier: Modifier = Modifier, withButtons: Boolean) {
    val statuses by TourStore.recognizers.collectAsState()
    val tracking by TourStore.tracking.collectAsState()
    val ui by TourStore.ui.collectAsState()
    val waitingKinds = ui.waiting.mapNotNull { it.kind }.toSet()
    Column(modifier, verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text("手 ${tracking.handSupport} · 帧 ${tracking.handFrames} · 左${if (tracking.leftTracked) "✓" else "✗"} 右${if (tracking.rightTracked) "✓" else "✗"}", color = Color.White, fontSize = 12.sp)
        Text("头 ${tracking.headSupport} · ${tracking.head}", color = Color.White.copy(alpha = 0.7f), fontSize = 12.sp)
        for (s in statuses) {
            val waiting = s.kind in waitingKinds
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.width(96.dp)) {
                    Text((if (waiting) "▶ " else "") + s.kind.label, color = if (waiting) Gold else Color.White, fontSize = 13.sp, fontWeight = if (waiting) FontWeight.Bold else FontWeight.Normal)
                }
                Box(Modifier.width(80.dp).height(8.dp).clip(RoundedCornerShape(4.dp)).background(Color.White.copy(alpha = 0.15f))) {
                    Box(Modifier.fillMaxWidth(s.progress.coerceIn(0f, 1f)).height(8.dp).background(if (s.lastFiredAt != null) Gold else Color.White.copy(alpha = 0.6f)))
                }
                Text("  ${s.detail}", color = Color.White.copy(alpha = 0.75f), fontSize = 11.sp, modifier = Modifier.weight(1f))
                if (withButtons) {
                    if (s.kind == GestureKind.CLAP) {
                        Pill("拍×1", { TourStore.simulate(GestureKind.CLAP) })
                        Pill("手締め", { TourStore.simulateTejime() }, Modifier.padding(start = 6.dp), primary = waiting)
                    } else Pill("模拟", { TourStore.simulate(s.kind) }, primary = waiting)
                }
            }
        }
    }
}
