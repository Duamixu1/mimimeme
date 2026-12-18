package com.huozhan.kumade.lab

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.graphics.BitmapFactory
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import com.huozhan.kumade.tour.TourStore
import com.huozhan.kumade.ui.*
import com.pico.spatial.ui.design.PicoTheme
import com.pico.spatial.ui.design.Text
import com.pico.spatial.ui.foundation.dsl.*
import com.pico.spatial.ui.platform.containers.StageStyle
import com.pico.spatial.ui.platform.containers.openStage
import kotlinx.coroutines.MainScope
import kotlinx.coroutines.launch

internal object Lab {
    private const val STAGE = "perch_lab"
    private val scope = MainScope()
    var visible by mutableStateOf(false)
        private set
    private var demo = true
    private var amber = false
    private var voice by mutableStateOf(false)
    // Inject a service at debug app startup only when a backend is available.
    var voiceGateway: VoiceGateway? = null
    private var video by mutableStateOf(false)
    private var opening by mutableStateOf(false)
    private var notice by mutableStateOf("请先征得同伴同意，再开启相机。")

    fun register(scope: SpatialAppScope) = with(scope) {
        Stage(id = STAGE, immersion = Immersion(default = 100, min = 0, max = 100)) {
            PicoTheme { ShoulderStage(demo, amber) }
        }
    }

    private fun open(context: Context, simulate: Boolean, selectAmber: Boolean = false) {
        if (opening || TourStore.tracking.value.stageOpen) return
        demo = simulate
        amber = selectAmber
        opening = true
        scope.launch {
            try {
                val result = context.applicationContext.openStage(STAGE, StageStyle.Mixed)
                TourStore.log("肩膀实验启动 demo=$simulate result=$result")
            } catch (e: Exception) {
                notice = "无法打开混合现实场景"
                TourStore.log("肩膀实验启动失败 ${e.javaClass.simpleName}")
            } finally {
                opening = false
            }
        }
    }

    fun preview(context: Context, arg: String?) {
        voice = arg == "voice"
        video = arg == "video"
        visible = arg != "off"
        if (arg == "demo" || arg == "amber") open(context, true, arg == "amber")
    }

    @Composable fun Entry(enabled: Boolean) {
        Pill("互动实验", { voice = false; video = false; visible = true }, enabled = enabled)
    }

    @Composable fun Panel(modifier: Modifier) {
        val context = LocalContext.current
        val camera = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) {
            if (it && visible) open(context, false) else notice = "相机未授权，可运行模拟走动。"
        }
        Column(modifier.fillMaxSize().background(Color(0xFF19191B)).padding(32.dp),
            verticalArrangement = Arrangement.spacedBy(22.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(if (video) "江户窗边  ·  模拟器片段" else "跟着咪去看展  ·  互动实验", Modifier.weight(1f), color = Paper, fontSize = 30.sp)
                Pill(if (video) "返回实验" else "回到首页", { if (video) video = false else visible = false }, enabled = !opening)
            }
            if (video) {
                FilmPanel()
                return@Column
            }
            Row(Modifier.weight(1f), horizontalArrangement = Arrangement.spacedBy(28.dp)) {
                val art = remember {
                    context.assets.open("art/edo-white-cat.jpg").use { BitmapFactory.decodeStream(it).asImageBitmap() }
                }
                Column(Modifier.weight(0.43f), verticalArrangement = Arrangement.spacedBy(14.dp)) {
                    Image(art, "江户白猫", Modifier.fillMaxWidth().weight(1f).clip(RoundedCornerShape(8.dp)),
                        contentScale = ContentScale.Crop)
                    Pill("看短片  ·  江户窗边", { video = true }, Modifier.fillMaxWidth(), enabled = !opening && !voice)
                }
                Column(Modifier.weight(0.57f), verticalArrangement = Arrangement.spacedBy(18.dp)) {
                    if (voice) {
                        VoicePanel(voiceGateway) { voice = false }
                    } else {
                        Text("江户  /  白猫", color = Gold, fontSize = 16.sp)
                        Text("邀咪来身边", color = Paper, fontSize = 32.sp)
                        Text("看向同伴的右肩，稍停一下", color = Paper, fontSize = 19.sp)
                        Text(notice, color = Paper.copy(alpha = .75f), fontSize = 16.sp)
                        Pill("真机识别", {
                            if (ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) ==
                                PackageManager.PERMISSION_GRANTED) open(context, false)
                            else camera.launch(Manifest.permission.CAMERA)
                        }, Modifier.fillMaxWidth(), primary = true, enabled = !opening)
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Pill("模拟 · 跟蓝衣", { open(context, true) }, Modifier.weight(1f), enabled = !opening)
                            Pill("模拟 · 跟橙衣", { open(context, true, true) }, Modifier.weight(1f), enabled = !opening)
                        }
                        Spacer(Modifier.weight(1f))
                        Pill("录音回听  ·  试音", { voice = true }, Modifier.fillMaxWidth(), enabled = !opening)
                    }
                }
            }
        }
    }
}
