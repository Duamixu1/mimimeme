package com.huozhan.kumade.ui

import android.graphics.BitmapFactory
import androidx.compose.foundation.Image
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale

import android.content.pm.PackageManager
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import com.huozhan.kumade.platform.NightLauncher
import com.huozhan.kumade.WINDOW_KUMADE
import com.huozhan.kumade.tour.TourStore
import com.pico.spatial.ui.design.Text
import com.pico.spatial.ui.platform.containers.LocalSpatialNavigator

const val HAND_TRACKING_PERMISSION = "com.picovr.permission.HAND_TRACKING"
/** 平面检测（语义标签 WALL_ART / TABLE …）和空间网格都要这个运行时权限。 */
const val SPATIAL_DATA_PERMISSION = "com.picovr.permission.SPATIAL_DATA"

/** 展签窗：当前站、作品信息、这一句台词；「调试」页是手势识别结果和模拟按钮。 */
@Composable
fun LabelWindow(modifier: Modifier = Modifier) {
    val ui by TourStore.ui.collectAsState()
    val debug by TourStore.debug.collectAsState()
    val tracking by TourStore.tracking.collectAsState()
    val nav = LocalSpatialNavigator.current
    val context = LocalContext.current
    var mixed by remember { mutableStateOf(true) }
    val lab = com.huozhan.kumade.lab.Lab
    if (lab.visible && !ui.started && !tracking.stageOpen) {
        lab.Panel(modifier)
        return
    }
    /** 点了「开始」、正在等权限弹窗的结果：答完再开夜场（平面识别要先有权限才找得到墙和桌子）。 */
    var openAfterPermission by remember { mutableStateOf(false) }

    val permLauncher = runCatching {
        rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { res ->
            res.forEach { (p, ok) ->
                val what = if (p == HAND_TRACKING_PERMISSION) "手部追踪" else "空间数据（找墙上的画、桌面）"
                val fallback = if (p == HAND_TRACKING_PERMISSION) "可点看示范" else "画框和猫落点改用默认位置"
                TourStore.log("$what 权限：${if (ok) "已授权" else "被拒绝（$fallback）"}")
            }
            if (openAfterPermission) { openAfterPermission = false; NightLauncher.open(context.applicationContext, mixed) }
        }
    }.getOrNull()

    fun openNight() {
        val missing = listOf(HAND_TRACKING_PERMISSION, SPATIAL_DATA_PERMISSION)
            .filter { ContextCompat.checkSelfPermission(context, it) != PackageManager.PERMISSION_GRANTED }
        val asked = missing.isNotEmpty() && permLauncher != null && runCatching { permLauncher.launch(missing.toTypedArray()) }
            .onFailure { TourStore.log("申请权限失败：${it.message}") }.isSuccess
        if (asked) openAfterPermission = true else NightLauncher.open(context.applicationContext, mixed)
    }

    if (!ui.started && !debug && ui.error == null) {
        Column(modifier.fillMaxSize().background(Color(0xFF19191B)).padding(30.dp),
            verticalArrangement = Arrangement.spacedBy(18.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Column(Modifier.weight(1f)) {
                    Text("跟着咪去看展", color = Paper, fontSize = 32.sp, fontWeight = FontWeight.Bold)
                    Text("你负责找咪，咪负责带路。", color = Gold, fontSize = 16.sp)
                }
                lab.Entry(!openAfterPermission && !tracking.stageOpen)
                Pill("白猫的夜行记 · 五站", { TourStore.reload(); openNight() }, enabled = !openAfterPermission && !tracking.stageOpen)
                if (context.applicationInfo.flags and android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE != 0)
                    Pill("调试", { TourStore.setDebug(true) })
            }
            Row(Modifier.weight(1f).fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                for ((name, label) in listOf("noir" to "01    伸手，和黑猫打个招呼", "min" to "02    摊掌，等蝴蝶停下")) {
                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        val art = remember(name) {
                            context.assets.open("gallery/$name.jpg").use { BitmapFactory.decodeStream(it).asImageBitmap() }
                        }
                        Image(art, label, Modifier.weight(1f).fillMaxWidth().clip(RoundedCornerShape(8.dp)),
                            contentScale = ContentScale.Crop)
                        Text(label, color = Paper, fontSize = 20.sp)
                    }
                }
            }
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("放下手柄，面前留出一臂距离", Modifier.weight(1f), color = Paper, fontSize = 17.sp)
                Pill("开始 · 画外有猫", { TourStore.reload(gallery = true); openNight() },
                    Modifier.weight(0.7f), primary = true, enabled = !openAfterPermission && !tracking.stageOpen)
            }
        }
        return
    }

    Column(
        modifier.fillMaxSize().background(Color(0xFF1B1F2E)).padding(28.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text(if (ui.gallery) "画外有猫" else "白猫的夜行记", color = Color.White, fontSize = 30.sp, fontWeight = FontWeight.Bold)
            }
            if (context.applicationInfo.flags and android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE != 0)
                Pill(if (debug) "关调试" else "调试", { TourStore.setDebug(!debug) })
        }
        StationDots(ui.stationTitles, ui.stationIndex, ui.finished)

        if (debug) {
            DebugPage(mixed, { mixed = it }, tracking.stageOpen)
        } else {
            ExhibitCard(Modifier.weight(1f))
        }

        Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
            when {
                ui.error != null -> Text(ui.error ?: "", color = Vermilion)
                !ui.started -> Pill("跟咪出发", { openNight() }, primary = true)
                ui.finished -> Pill("再走一遍", {
                    if (tracking.stageOpen) { NightLauncher.foldWindows(context); TourStore.startTour() }
                    else { TourStore.reload(ui.gallery); openNight() }
                }, primary = true)
                else -> {
                    if (!tracking.stageOpen) Pill("从本站继续", { openNight() }, primary = true)
                    if (debug) Pill("跳过这一拍", { TourStore.skip() })
                }
            }
            if (!ui.gallery) Pill("熊手窗", { runCatching { nav.openWindowContainer(WINDOW_KUMADE) } })
            if (tracking.stageOpen) Pill("收起展签", { NightLauncher.foldWindows(context) })
            else if (ui.started) Pill("回到首页", { TourStore.reload() })
            Spacer(Modifier.weight(1f))
            if (debug) Text(ui.scriptSource, color = Color.White.copy(alpha = 0.35f), fontSize = 11.sp)
        }
    }
}

@Composable
private fun StationDots(titles: List<String>, current: Int, finished: Boolean) {
    Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
        titles.forEachIndexed { i, t ->
            val done = finished || i < current
            val now = i == current && !finished
            Box(Modifier.size(12.dp).clip(CircleShape).background(when { now -> Vermilion; done -> Gold; else -> Color.White.copy(alpha = 0.25f) }))
            Text(t, color = if (now) Color.White else Color.White.copy(alpha = 0.5f), fontSize = 13.sp, fontWeight = if (now) FontWeight.Bold else FontWeight.Normal)
        }
    }
}

@Composable
private fun ExhibitCard(modifier: Modifier = Modifier) {
    val ui by TourStore.ui.collectAsState()
    Column(modifier.fillMaxWidth().clip(RoundedCornerShape(20.dp)).background(Paper).padding(24.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        if (!ui.started) {
            Text("展签", color = Muted, fontSize = 13.sp)
            Text("戴好头显，站在一块 2 × 2 m 的空地上。", color = Ink, fontSize = 22.sp)
            Text("跟着咪的提示伸手、摊掌。想先看看动作，点「看示范」。", color = Ink.copy(alpha = 0.75f), fontSize = 15.sp, lineHeight = 22.sp)
            return@Column
        }
        Text("第 ${ui.stationIndex + 1} 站 · ${ui.stationTitle} · ${TIME_NAMES[ui.time] ?: ui.time}", color = Vermilion, fontSize = 14.sp, fontWeight = FontWeight.Bold)
        ui.exhibit?.let { e ->
            Text(e.title, color = Ink, fontSize = 24.sp, fontWeight = FontWeight.Bold)
            if (e.subtitle.isNotEmpty()) Text(e.subtitle, color = Ink.copy(alpha = 0.7f), fontSize = 14.sp)
            Text(listOf(e.artist, e.year).filter { it.isNotEmpty() }.joinToString(" · "), color = Ink.copy(alpha = 0.8f), fontSize = 15.sp)
            Text(listOf(e.museum, e.accession.takeIf { it.isNotEmpty() && it !in e.museum }).filterNotNull().joinToString(" · "), color = Ink.copy(alpha = 0.6f), fontSize = 13.sp)
            Text(e.credit, color = Muted, fontSize = 11.sp, maxLines = 3)
        }
        Spacer(Modifier.height(6.dp))
        Box(Modifier.fillMaxWidth().height(1.dp).background(Ink.copy(alpha = 0.15f)))
        if (ui.finished) Text("展线结束。纸熊手上的 ${ui.stamps.count { it.done }} 个章都盖齐了。", color = Ink, fontSize = 18.sp)
        else Bubble()
    }
}

@Composable
private fun DebugPage(mixed: Boolean, setMixed: (Boolean) -> Unit, stageOpen: Boolean) {
    val ui by TourStore.ui.collectAsState()
    val log by TourStore.log.collectAsState()
    Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(Color.Black.copy(alpha = 0.35f)).padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        RecognizerReadout(withButtons = true)
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
            Text("跳站", color = Color.White, fontSize = 13.sp)
            ui.stationTitles.forEachIndexed { i, t -> Pill("${i + 1}", { TourStore.jumpTo(i) }, primary = i == ui.stationIndex) }
            Pill(if (mixed) "Mixed 透视" else "Full 全虚拟", { setMixed(!mixed) })
            Pill("重新摆放", { TourStore.requestRecenter() })
            Pill(if (ui.propMode) "有实物布景" else "无实物布景", { TourStore.setPropMode(!ui.propMode) })
            Pill("重载剧本", { TourStore.reload() })
            Text(if (stageOpen) "Stage 已打开" else "Stage 未打开", color = Color.White.copy(alpha = 0.6f), fontSize = 12.sp)
        }
        Column(Modifier.fillMaxWidth().height(120.dp).clip(RoundedCornerShape(8.dp)).background(Color.Black.copy(alpha = 0.4f)).padding(8.dp)) {
            log.takeLast(7).forEach { Text(it, color = Color.White.copy(alpha = 0.8f), fontSize = 11.sp, maxLines = 1) }
        }
    }
}

val TIME_NAMES = mapOf("dusk" to "黄昏", "night" to "入夜", "midnight" to "深夜", "dawn" to "黎明", "sunrise" to "日出")
