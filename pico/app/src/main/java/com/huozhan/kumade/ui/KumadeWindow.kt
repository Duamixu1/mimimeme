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
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.huozhan.kumade.tour.ItemState
import com.huozhan.kumade.tour.TourStore
import com.pico.spatial.ui.design.Text

private val CHARM_COLORS = mapOf("sparrow-feather" to Color(0xFF8A6A4A), "red-heart" to Color(0xFFC0262D), "scarab" to Color(0xFFD4A73A))
private val CHARM_NOTES = mapOf(
    "sparrow-feather" to "老树上飘下的雀羽，祝她长寿。",
    "red-heart" to "照着被面新描的红心，等她回家。",
    "scarab" to "青铜猫送的一束光，陪她看日出。",
)

/**
 * 熊手窗：收集到的吉祥物。猫递过来的东西先显示「待挂」，观众点「挂上」→ 状态机收到 item:<id>。
 * 这是多窗口之间真正的交互，不只是展示。
 */
@Composable
fun KumadeWindow(modifier: Modifier = Modifier) {
    val ui by TourStore.ui.collectAsState()
    val hung = ui.items.count { it.state == ItemState.HUNG }
    Column(modifier.fillMaxSize().background(Color(0xFF241C16)).padding(24.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
        Text("白猫的夜行记 · 三份祝福", color = Color.White, fontSize = 26.sp, fontWeight = FontWeight.Bold)
        Text("把祝福挂在熊手上，替白猫把福气耙进门。已挂 $hung / ${ui.items.size}", color = Color.White.copy(alpha = 0.6f), fontSize = 13.sp)
        KumadeDrawing(ui.items.associate { it.id to (it.state == ItemState.HUNG) })
        // 章：每站最后一拍播完时盖在熊手柄上（有实物时工作人员给纸熊手盖章）
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
            Text("章", color = Color.White.copy(alpha = 0.6f), fontSize = 13.sp)
            for (s in ui.stamps) {
                Box(
                    Modifier.size(width = 72.dp, height = 30.dp).clip(RoundedCornerShape(6.dp))
                        .background(if (s.done) Vermilion else Color.White.copy(alpha = 0.08f)),
                    contentAlignment = Alignment.Center,
                ) { Text(s.stationTitle.substringBefore(" ·").substringBefore("·"), color = if (s.done) Color.White else Color.White.copy(alpha = 0.35f), fontSize = 12.sp) }
            }
        }
        for (item in ui.items) {
            Row(
                Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp))
                    .background(if (item.state == ItemState.OFFERED) Gold.copy(alpha = 0.25f) else Color.White.copy(alpha = 0.06f))
                    .padding(horizontal = 14.dp, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Box(Modifier.size(18.dp).clip(CircleShape).background(if (item.state == ItemState.NOT_YET) Color.White.copy(alpha = 0.15f) else CHARM_COLORS[item.id] ?: Gold))
                Column(Modifier.weight(1f).padding(start = 12.dp)) {
                    Text("${item.name} · ${item.stationTitle}", color = Color.White, fontSize = 16.sp)
                    Text(if (item.state == ItemState.NOT_YET) "等咪带你去找" else CHARM_NOTES[item.id] ?: "", color = Color.White.copy(alpha = 0.55f), fontSize = 12.sp)
                }
                when (item.state) {
                    ItemState.OFFERED -> Pill("挂上", { TourStore.hangItem(item.id) }, primary = true)
                    ItemState.HUNG -> Text("已挂", color = Gold, fontSize = 14.sp)
                    ItemState.NOT_YET -> {}
                }
            }
        }
    }
}

/** 用色块画一把熊手：竹柄、耙面、三个吉祥物位。 */
@Composable
private fun KumadeDrawing(hung: Map<String, Boolean>) {
    Box(Modifier.fillMaxWidth().height(170.dp), contentAlignment = Alignment.Center) {
        Box(Modifier.width(8.dp).height(150.dp).padding(top = 60.dp).background(Gold))
        Box(Modifier.width(220.dp).height(90.dp).padding(bottom = 60.dp).clip(RoundedCornerShape(topStart = 40.dp, topEnd = 40.dp, bottomStart = 8.dp, bottomEnd = 8.dp)).background(Gold.copy(alpha = 0.85f)))
        Row(Modifier.padding(bottom = 70.dp), horizontalArrangement = Arrangement.spacedBy(28.dp)) {
            for (id in listOf("sparrow-feather", "red-heart", "scarab")) {
                Box(Modifier.size(30.dp).clip(CircleShape).background(if (hung[id] == true) CHARM_COLORS[id] ?: Gold else Color.Black.copy(alpha = 0.25f)))
            }
        }
    }
}
