package com.huozhan.kumade.lab

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.huozhan.kumade.gesture.Vec3
import com.huozhan.kumade.platform.NightLauncher
import com.huozhan.kumade.stage.*
import com.huozhan.kumade.stage.Geo.at
import com.huozhan.kumade.stage.Geo.rgb
import com.huozhan.kumade.tour.TourStore
import com.huozhan.kumade.ui.*
import com.pico.spatial.core.ecs.AttachmentPanelComponent
import com.pico.spatial.ui.design.Text
import com.pico.spatial.ui.foundation.content.SpatialView
import com.pico.spatial.ui.foundation.content.panelSize
import com.pico.spatial.ui.platform.LengthUnit
import kotlinx.coroutines.*

@Composable
internal fun ShoulderStage(demo: Boolean, amber: Boolean) {
    val context = LocalContext.current
    var run by remember { mutableIntStateOf(0) }
    var state by remember { mutableStateOf(Perch.Phase.WAIT) }
    var status by remember { mutableStateOf(if (demo) "模拟肩点" else "启动相机") }
    var recall by remember { mutableStateOf(false) }
    val poses = remember { StagePoseHistory() }
    var live by remember { mutableStateOf<Observation?>(null) }
    var prepared by remember { mutableStateOf(false) }
    var sceneUpdate by remember { mutableStateOf<(() -> Unit)?>(null) }
    var origin by remember { mutableStateOf<Vec3?>(null) }
    var back by remember { mutableStateOf(Vec3(0f, 0f, 1f)) }

    DisposableEffect(Unit) {
        TourStore.updateTracking { it.copy(stageOpen = true) }
        NightLauncher.foldWindows(context)
        runCatching { poses.start() }.onFailure { status = "头部追踪不可用" }
        onDispose {
            poses.close()
            TourStore.updateTracking { it.copy(stageOpen = false) }
            NightLauncher.showLabel(context)
        }
    }
    val active = prepared && !demo && state != Perch.Phase.REST && state != Perch.Phase.BACK
    LaunchedEffect(active, run) {
        if (!active) return@LaunchedEffect
        live = null
        status = "启动相机"
        try {
            withContext(Dispatchers.Default) {
                trackShoulder(context.applicationContext, poses) { sample, message ->
                    if (sample != null) live = sample
                    if (status != message) status = message
                }
            }
        } catch (e: Throwable) {
            if (e is CancellationException && e !is TimeoutCancellationException) throw e
            if (e !is Exception && e !is LinkageError) throw e
            status = "识别服务不可用"
            android.util.Log.w("Kumade", "SpatialML initialization/readback failed", e)
        }
    }

    val size = panelSize(.56f, .096f, LengthUnit.Meters)
    val perch = remember { Perch(Vec3(-.25f, -.32f, -.98f)) }
    var start by remember { mutableDoubleStateOf(monotonic()) }
    SpatialView(
        modifier = Modifier.fillMaxSize(),
        attachments = {
            AttachmentPanel("controls", size, AttachmentPanelComponent.Alignment.CENTER) {
                Row(Modifier.fillMaxSize().background(Color(0xED19191B), RoundedCornerShape(16.dp)).padding(12.dp),
                    verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Column(Modifier.weight(1f)) {
                        Text(if (!demo) "相机 · 右肩" else if (amber) "模拟 · 橙衣" else "模拟 · 蓝衣",
                            color = Gold, fontSize = 15.sp)
                        Text(if (!demo && state == Perch.Phase.WAIT) status else state.title,
                            color = Paper, fontSize = 17.sp)
                    }
                    Pill(if (state == Perch.Phase.REST) "再来一次" else "召回", {
                        if (state == Perch.Phase.REST) {
                            live = null
                            start = monotonic()
                            perch.reset()
                            state = perch.phase
                            run++
                        } else recall = true
                    })
                    Pill("退出", { NightLauncher.leave(context) })
                }
            }
        },
        initial = { content, panels ->
            // Stage teardown closes SDK meshes, even when our Kotlin process survives.
            Geo.reset()
            val slots = ModelSlots(context)
            slots.preload(gallery = false, only = "cat.ukiyo-white")
            val cat = Props.cat("visitor", rgb(0xFFEFDB), rgb(0xD49D78), slots, "cat.ukiyo-white", .19f)
            val animator = CatAnimator.attach(context, "cat.ukiyo-white", cat, "stand")
            val stand = Geo.box("ledge", Vec3(.32f,.016f,.21f), rgb(0x815A42))
            stand.addChild(Geo.box("edge", Vec3(.324f,.004f,.214f), rgb(0xD6AE74)).at(Vec3(0f,.005f,0f)))
            stand.addChild(Geo.box("inlay", Vec3(.29f,.002f,.19f), rgb(0x563E32)).at(Vec3(0f,.008f,0f)))
            val marker = Geo.sphere("shoulder", .018f, rgb(0xF4BE57))
            val panel = panels.entity("controls")
            val root = Geo.group("perch-stage")
            val blue = if (demo) WalkingTarget(root, false) else null
            val orange = if (demo) WalkingTarget(root, true) else null
            root.addChild(stand)
            root.addChild(marker)
            root.addChild(cat)
            panel?.let { root.addChild(it) }
            root.enabled = false
            content.addEntity(root)
            start = monotonic()
            prepared = true
            val begin = start
            sceneUpdate = update@{
                val now = monotonic()
                val pose = poses.atCapture(now)
                if (origin == null) {
                    if (pose == null && now - begin < 2.0) return@update
                    origin = if (pose == null) Vec3(0f,1.55f,0f) else Vec3(pose[3],pose[7],pose[11])
                    if (pose != null) {
                        val direction = Vec3(pose[2],0f,pose[10]).normalized()
                        if (direction.length() > .5f) back = direction
                    }
                    root.at(checkNotNull(origin), Vec3(0f, Cues.yawOf(back), 0f))
                    root.enabled = true
                    start = now
                    TourStore.log("肩膀实验 已摆放 头部定位=${pose != null}")
                }
                fun local(world: Vec3): Vec3 {
                    val d = world - checkNotNull(origin)
                    return Vec3(d dot (Vec3.UP cross back), d.y, d dot back)
                }
                val head = if (pose != null) local(Vec3(pose[3], pose[7], pose[11])) else Vec3.ZERO
                stand.at(perch.home - Vec3.UP * .011f)
                panel?.at(Vec3(0f,-.283f,-.77f), Vec3(-20f,0f,0f))
                if (recall) {
                    perch.recall(now)
                    recall = false
                }
                if (demo) {
                    perch.rehearsePair(now - start, now, amber)
                    blue?.update(now - start, !amber)
                    orange?.update(now - start, amber)
                } else live?.let {
                    val point = local(it.position)
                    perch.observeFrame(listOf(point), if (it.aimed) point else null, it.time, now)
                }
                val at = perch.tick(now)
                animator?.update((now - begin).toFloat())
                if (state != perch.phase) {
                    state = perch.phase
                    TourStore.log("肩膀实验 demo=$demo phase=$state")
                    when (state) {
                        Perch.Phase.JUMP -> animator?.play("jump-up")
                        Perch.Phase.BACK -> {
                            animator?.rest("stand")
                            animator?.play("jump-down")
                        }
                        Perch.Phase.RIDE -> animator?.rest("sit")
                        Perch.Phase.REST -> animator?.rest("stand")
                        else -> Unit
                    }
                }
                val point = perch.marker
                marker.enabled = point != null
                if (point != null) marker.at(point)
                cat.at(at, Vec3(0f,Cues.yawToward(at, head),0f))
            }
        },
    )
    LaunchedEffect(sceneUpdate) {
        val update = sceneUpdate ?: return@LaunchedEffect
        while (isActive) {
            update()
            delay(16)
        }
    }
}
