package com.huozhan.kumade.stage

import com.huozhan.kumade.gesture.HandFrame
import com.huozhan.kumade.gesture.OBox
import com.huozhan.kumade.gesture.Vec3
import com.huozhan.kumade.stage.Geo.add
import com.huozhan.kumade.stage.Geo.at
import com.huozhan.kumade.stage.Geo.euler
import com.huozhan.kumade.stage.Geo.pos
import com.huozhan.kumade.stage.Geo.rgb
import com.huozhan.kumade.stage.Geo.scale
import com.pico.spatial.core.ecs.Entity
import com.pico.spatial.core.math.Color4
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.min
import kotlin.math.sin

/** 一条要描的路径：点在 host 的局部坐标里；dots 是白点，done 是描过后变金的点。 */
class TracePath(val name: String, val host: Entity, val points: List<Vec3>, val dots: List<Entity>, val done: List<Entity>) {
    fun show(on: Boolean) = dots.forEach { it.enabled = on }
}

/** 一站的布景和交互目标（站内坐标：原点在地面，观众在 +Z 面朝 -Z）。 */
class StationProps(val id: String, val group: Entity) {
    /** 观众离站原点多远（米）。要伸手摸到的站放近一点。 */
    var standOff = 1.0f
    var guideSpot = Vec3(-0.5f, 0f, 0.3f)
    var guideYaw = 30f
    /** speaker id → 气泡挂在哪个实体头上。旁白挂在 narrator 锚点（画框上方）。 */
    val speakers = mutableMapOf<String, Entity>()
    val speakerHeights = mutableMapOf<String, Float>()
    var narratorSpot = Vec3(0f, 2.2f, -0.6f)
    val charms = mutableMapOf<String, Entity>()
    val offered = mutableMapOf<String, Entity>()
    var offerSpot = Vec3(0.15f, 1.15f, 0.45f)
    var reachZone: OBox? = null
    var reachAboveHead = false
    val tracePaths = mutableListOf<TracePath>()
    var glass: OBox? = null
    /** 只有江户站有：挂在墙上的原作 = 通往画里的门。 */
    var portal: EdoPortal? = null

    /** 剧本动作 station:<action> 开始。 */
    var onAction: (String, StageScene) -> Unit = { _, _ -> }
    /** 每帧推进当前动作，t = 动作开始后的秒数。 */
    var animate: (String, Float, StageScene, HandFrame?) -> Unit = { _, _, _, _ -> }
    var idle: (Float) -> Unit = {}
    var reset: () -> Unit = {}

    fun bubbleHeight(speaker: String, isGuide: Boolean) = if (isGuide) 0.42f else speakerHeights[speaker] ?: 0.42f
}

object Props {
    private val SKY = mapOf(
        "dusk" to 0xE39B5E, "night" to 0x27304F, "midnight" to 0x161B33,
        "dawn" to 0x9DB4D0, "sunrise" to 0xF3C47D,
    )

    fun sky(time: String) = rgb((SKY[time] ?: 0x27304F).toLong())

    private val WOOD = rgb(0x3B2A20)
    private val PLASTER = rgb(0xD9C7A3)
    private val BAMBOO = rgb(0xC9A86A)
    private val GOLD = rgb(0xFFC233)
    /** 结尾三个小画框里的猫：首尔、纽约、伦敦。 */
    private val AWAKEN_SLOTS = listOf("cat.joseon-tabby", "cat.quilt-red", "statue.gayer-anderson")
    private val AWAKEN_FALLBACK = listOf(arrayOf<String>(), arrayOf<String>(), arrayOf("cat.bastet-bronze"))

    private val CHARM_COLORS = mapOf("sparrow-feather" to rgb(0x8A6A4A), "red-heart" to rgb(0xC0262D), "scarab" to rgb(0xD4A73A))

    /**
     * 猫，面朝 +Z，原点在脚下。有槽位模型就用模型（slot 可以给多个，按顺序找第一个有的），否则用坐着的占位猫。
     * 模型的姿态用两层组：先绕 Y 转 [modelYaw]，再绕 X 转 [modelPitch]（名字 `$name.pitch` / `$name.yaw`，动画里可以再改）。
     */
    fun cat(
        name: String, body: Color4, ear: Color4, slots: ModelSlots, slot: String, height: Float = 0.34f,
        modelYaw: Float = 0f, modelPitch: Float = 0f, vararg fallbackSlots: String,
    ): Entity {
        val g = Geo.group(name)
        (listOf(slot) + fallbackSlots).firstNotNullOfOrNull { slots.load(it, height) }?.let { m ->
            val yaw = Geo.group("$name.yaw").at(Vec3.ZERO, Vec3(0f, modelYaw, 0f)).add(m)
            val pitch = Geo.group("$name.pitch").at(Vec3.ZERO, Vec3(modelPitch, 0f, 0f)).add(yaw)
            g.setName("$name·model")
            return g.add(pitch)
        }
        val k = height / 0.34f
        g.add(
            Geo.sphere("$name.body", 0.1f * k, body).at(Vec3(0f, 0.115f * k, 0f), scale = Vec3(0.85f, 1.15f, 1f)),
            Geo.sphere("$name.head", 0.068f * k, body).at(Vec3(0f, 0.255f * k, 0.035f * k)),
            Geo.cone("$name.earL", 0.055f * k, 0.026f * k, ear).at(Vec3(-0.036f * k, 0.315f * k, 0.03f * k), Vec3(0f, 0f, 14f)),
            Geo.cone("$name.earR", 0.055f * k, 0.026f * k, ear).at(Vec3(0.036f * k, 0.315f * k, 0.03f * k), Vec3(0f, 0f, -14f)),
            Geo.sphere("$name.eyeL", 0.009f * k, rgb(0x2A2A2A)).at(Vec3(-0.024f * k, 0.266f * k, 0.096f * k)),
            Geo.sphere("$name.eyeR", 0.009f * k, rgb(0x2A2A2A)).at(Vec3(0.024f * k, 0.266f * k, 0.096f * k)),
            Geo.cylinder("$name.tail", 0.22f * k, 0.014f * k, body).at(Vec3(0.07f * k, 0.05f * k, -0.1f * k), Vec3(75f, 0f, -25f)),
        )
        return g
    }

    /** 画框：从一个画框钻进另一个画框。backdrop 用这一站的时间色。 */
    private fun frame(name: String, w: Float, h: Float, center: Vec3, time: String): Entity {
        val g = Geo.group(name).at(center)
        val b = 0.07f
        val gold = rgb(0x9C7A3C)
        return g.add(
            Geo.box("$name.back", Vec3(w, h, 0.02f), sky(time)).at(Vec3(0f, 0f, -0.02f)),
            Geo.box("$name.top", Vec3(w + 2 * b, b, 0.05f), gold).at(Vec3(0f, h / 2 + b / 2, 0f)),
            Geo.box("$name.bottom", Vec3(w + 2 * b, b, 0.05f), gold).at(Vec3(0f, -h / 2 - b / 2, 0f)),
            Geo.box("$name.left", Vec3(b, h, 0.05f), gold).at(Vec3(-w / 2 - b / 2, 0f, 0f)),
            Geo.box("$name.right", Vec3(b, h, 0.05f), gold).at(Vec3(w / 2 + b / 2, 0f, 0f)),
        )
    }

    private fun charm(id: String, name: String): Entity {
        val c = CHARM_COLORS[id] ?: rgb(0xFFFFFF)
        val g = Geo.group(name)
        when (id) {
            "sparrow-feather" -> g.add(Geo.cone("$name.f", 0.09f, 0.018f, c).at(Vec3.ZERO, Vec3(0f, 0f, 160f)))
            "red-heart" -> g.add(
                Geo.sphere("$name.l", 0.022f, c).at(Vec3(-0.016f, 0.01f, 0f)),
                Geo.sphere("$name.r", 0.022f, c).at(Vec3(0.016f, 0.01f, 0f)),
                Geo.cone("$name.p", 0.04f, 0.034f, c).at(Vec3(0f, -0.016f, 0f), Vec3(0f, 0f, 180f)),
            )
            "scarab" -> g.add(Geo.sphere("$name.s", 0.025f, c).at(Vec3.ZERO, scale = Vec3(1f, 0.6f, 1.4f)))
            else -> g.add(Geo.sphere("$name.s", 0.025f, c))
        }
        return g
    }

    private fun finish(p: StationProps) {
        for (id in CHARM_COLORS.keys) {
            val e = charm(id, "offer.$id").also { it.enabled = false }
            p.group.addChild(e)
            p.offered[id] = e
        }
        val n = Geo.group("narrator.${p.id}").at(p.narratorSpot)
        p.group.addChild(n)
        p.speakers["narrator"] = n
        p.speakerHeights["narrator"] = 0f
    }

    /** 一条路径的白点和金点。 */
    private fun tracePath(host: Entity, name: String, pts: List<Vec3>, r: Float = 0.011f, visible: Boolean = false): TracePath {
        val dots = pts.mapIndexed { i, pt -> Geo.sphere("$name$i", r, rgb(0xFFFFFF)).at(pt).also { it.enabled = visible; host.addChild(it) } }
        val done = pts.mapIndexed { i, pt -> Geo.sphere("$name$i.done", r * 1.3f, GOLD).at(pt + Vec3(0f, 0.002f, 0.002f)).also { it.enabled = false; host.addChild(it) } }
        return TracePath(name, host, pts, dots, done)
    }

    /** 熊手：竹柄 + 耙面 + 阿龟面，三个吉祥物位。 */
    private fun kumade(p: StationProps, slots: ModelSlots): Entity {
        val g = Geo.group("kumade")
        val model = slots.load("edo.kumade", 0.8f)
        if (model != null) g.add(model) else {
            g.add(
                Geo.cylinder("kumade.handle", 0.75f, 0.012f, BAMBOO).at(Vec3(0f, 0.375f, 0f)),
                Geo.box("kumade.rake", Vec3(0.42f, 0.3f, 0.015f), BAMBOO).at(Vec3(0f, 0.82f, 0f)),
                Geo.sphere("kumade.okame", 0.045f, rgb(0xF7EEE4)).at(Vec3(0f, 0.8f, 0.02f), scale = Vec3(1f, 1.1f, 0.5f)),
            )
            for (i in -3..3) g.add(Geo.box("kumade.tine$i", Vec3(0.012f, 0.12f, 0.012f), BAMBOO).at(Vec3(i * 0.06f, 0.62f, 0f), Vec3(0f, 0f, i * 6f)))
        }
        val spots = mapOf("sparrow-feather" to Vec3(-0.13f, 0.88f, 0.03f), "red-heart" to Vec3(0f, 0.7f, 0.03f), "scarab" to Vec3(0.13f, 0.88f, 0.03f))
        for ((id, at) in spots) {
            val c = charm(id, "kumade.$id").at(at).also { it.enabled = false }
            g.addChild(c); p.charms[id] = c
        }
        return g
    }

    // ---------------- 0 江户窗边 / 4 回到窗边（home） ----------------
    fun edo(slots: ModelSlots, time: String, id: String = "edo", home: Boolean = false): StationProps {
        val g = Geo.group("station.$id")
        val p = StationProps(id, g)
        p.standOff = if (home) 0.8f else 0.95f
        // 江户站：屋子装进画框后面的 Portal 世界里；结尾回家那站照旧直接摆在面前
        val portal = if (home) null else EdoPortal(slots, g)
        val room = portal?.world ?: g
        val win = Geo.group("edo.window")
        val winModel = slots.load("edo.lattice-window", 1.9f)
        if (winModel != null) win.add(winModel) else {
            win.add(
                Geo.box("wall.left", Vec3(0.7f, 2.1f, 0.05f), PLASTER).at(Vec3(-0.9f, 1.05f, -0.03f)),
                Geo.box("wall.right", Vec3(0.7f, 2.1f, 0.05f), PLASTER).at(Vec3(0.9f, 1.05f, -0.03f)),
                Geo.box("wall.top", Vec3(1.1f, 0.3f, 0.05f), PLASTER).at(Vec3(0f, 1.95f, -0.03f)),
                Geo.box("wall.below", Vec3(1.1f, 0.9f, 0.05f), rgb(0x6E4B36)).at(Vec3(0f, 0.45f, -0.03f)),
                Geo.box("frame.top", Vec3(1.2f, 0.07f, 0.1f), WOOD).at(Vec3(0f, 1.78f, 0f)),
                Geo.box("frame.left", Vec3(0.07f, 0.9f, 0.1f), WOOD).at(Vec3(-0.55f, 1.35f, 0f)),
                Geo.box("frame.right", Vec3(0.07f, 0.9f, 0.1f), WOOD).at(Vec3(0.55f, 1.35f, 0f)),
                Geo.box("sill", Vec3(1.3f, 0.06f, 0.34f), WOOD).at(Vec3(0f, 0.92f, 0.08f)),
            )
            // 格子推到左半边，右半边开着（手从这里伸出去）
            for (i in 0..5) win.add(Geo.box("lattice.v$i", Vec3(0.014f, 0.82f, 0.02f), WOOD).at(Vec3(-0.5f + i * 0.09f, 1.36f, -0.05f)))
            for (j in 0..2) win.add(Geo.box("lattice.h$j", Vec3(0.47f, 0.014f, 0.02f), WOOD).at(Vec3(-0.27f, 1.05f + j * 0.3f, -0.05f)))
        }
        room.addChild(win)
        if (portal != null) {
            // 门里斜着看也是屋子：窗两边、上面补上灰泥墙和天井（否则侧看露出门后的纯黑）
            room.add(
                Geo.box("room.wallL", Vec3(1.6f, 2.8f, 0.04f), PLASTER).at(Vec3(-1.75f, 1.4f, -0.08f)),
                Geo.box("room.wallR", Vec3(1.6f, 2.8f, 0.04f), PLASTER).at(Vec3(1.75f, 1.4f, -0.08f)),
                Geo.box("room.lintel", Vec3(5.2f, 0.9f, 0.04f), PLASTER).at(Vec3(0f, 2.45f, -0.08f)),
                Geo.box("room.ceiling", Vec3(5.2f, 0.04f, 1.2f), WOOD).at(Vec3(0f, 2.4f, 0.5f)),
                Geo.box("room.tatami", Vec3(5.2f, 0.04f, 1.2f), rgb(0x8C8A55)).at(Vec3(0f, 0.0f, 0.5f)),
            )
        }
        // 窗外：田圃、富士、去酉之市的人
        room.add(
            Geo.box("view.sky", Vec3(4.4f, 3.4f, 0.02f), sky(time)).at(Vec3(0f, 1.9f, -1.62f)),
            Geo.box("view.field", Vec3(4.4f, 0.4f, 0.02f), rgb(0x6B7040)).at(Vec3(0f, 0.85f, -1.55f)),
            Geo.cone("view.fuji", 0.5f, 0.42f, rgb(0x6F7FA0)).at(Vec3(0.55f, 1.2f, -1.58f)),
            Geo.cone("view.fujicap", 0.14f, 0.12f, rgb(0xF2F2F2)).at(Vec3(0.55f, 1.38f, -1.57f)),
        )
        val walkers = if (home) 4 else 12 // 早上路上的人少了
        for (i in 0 until walkers) room.add(Geo.sphere("view.walker$i", 0.018f, rgb(0x2B2420)).at(Vec3(-1.1f + i * 0.13f, 1.0f + 0.02f * sin(i * 1.3f), -1.52f)))
        room.add(
            Geo.cylinder("sill.bowl", 0.045f, 0.05f, rgb(0x2F4F6F)).at(Vec3(-0.38f, 0.973f, 0.14f)),
            Geo.box("sill.towel", Vec3(0.18f, 0.012f, 0.08f), rgb(0xEDE6D6)).at(Vec3(-0.18f, 0.956f, 0.16f)),
        )
        // 江户站的熊手挂在观众房间的墙上、画框左边（门外）；回家那站挂在窗边
        val kumadeWall = if (home) Vec3(-0.9f, 0.95f, 0.04f) else Vec3(-0.78f, 0.95f, EdoPortal.Z - 0.02f)
        val kumadeHigh = Vec3(-0.21f, 1.83f, 0.08f)
        val kumade = kumade(p, slots).at(kumadeWall)
        g.addChild(kumade)
        p.guideSpot = Vec3(0.28f, 0.95f, 0.1f)
        p.guideYaw = 180f // 背对观众望窗外，和原作一样
        p.offerSpot = Vec3(0.1f, 1.2f, 0.35f)
        p.narratorSpot = Vec3(-0.9f, 2.05f, 0.05f)
        if (home) {
            val sun = Geo.sphere("view.sun", 0.16f, rgb(0xFF8A3D)).at(Vec3(-0.4f, 1.25f, -1.5f))
            g.addChild(sun)
            // 结尾三个小画框：首尔两只猫、布猫、青铜猫朝着观众
            val frames = listOf(
                Triple(Vec3(-1.45f, 1.45f, 0.35f), "night", rgb(0xC8A066)),
                Triple(Vec3(1.45f, 1.45f, 0.35f), "midnight", rgb(0xB3262B)),
                Triple(Vec3(0.45f, 2.4f, 0.05f), "dawn", rgb(0x5E6B4E)), // 让开挂高的熊手（x≈-0.2）
            ).mapIndexed { i, (at, t, c) ->
                Geo.group("awaken$i").at(at, Vec3(0f, if (at.x < 0) 35f else if (at.x > 0) -35f else 0f, 0f)).add(
                    frame("awaken$i.frame", 0.42f, 0.42f, Vec3.ZERO, t),
                    cat("awaken$i.cat", c, c, slots, AWAKEN_SLOTS[i], 0.2f, modelYaw = 0f, modelPitch = 0f, *AWAKEN_FALLBACK[i]).at(Vec3(0f, -0.19f, 0.04f)),
                ).also { it.enabled = false; g.addChild(it) }
            }
            p.reachAboveHead = true // 「把熊手举高，挂到窗子上面」：手要高过头
            p.reset = { kumade.at(kumadeWall); frames.forEach { it.enabled = false } }
            p.onAction = { a, _ -> if (a == "frames-awaken") frames.forEach { it.enabled = true; it.scale(0.01f) } }
            p.animate = { a, t, _, _ ->
                when (a) {
                    "kumade-high" -> { val k = min(1f, t / 1.5f); kumade.pos = kumadeWall + (kumadeHigh - kumadeWall) * k + Vec3(0f, 0.15f * sin(k * PI.toFloat()), 0f) }
                    "frames-awaken" -> { val k = min(1f, t / 1.2f); frames.forEach { it.scale(k) } }
                }
            }
        } else {
            // 伸手区域：窗口右半边，从窗面前 30 cm 到窗外 20 cm（手离头水平伸出 ≥ 0.45 m 才算）
            // 江户站是「把手伸进画里」：画心前后各 30 cm
            p.reachZone = OBox(Vec3(0f, EdoPortal.CY - 0.05f, EdoPortal.Z), Vec3(1f, 0f, 0f), Vec3(0f, 1f, 0f), Vec3(0f, 0f, 1f), halfW = 0.42f, halfH = 0.5f, halfD = 0.3f)
            portal!!
            p.portal = portal
            p.reset = { portal.setOpen(0f) }
            p.onAction = { a, _ -> if (a == "portal-open") portal.setOpen(0f) }
            p.animate = { a, t, _, _ -> if (a == "portal-open") portal.setOpen(((t - 3f) / 3f).coerceIn(0f, 1f)) }
        }
        finish(p)
        return p
    }

    // ---------------- 1 首尔老树 ----------------
    fun seoul(slots: ModelSlots, time: String): StationProps {
        val g = Geo.group("station.seoul")
        val p = StationProps("seoul", g)
        p.standOff = 0.9f
        g.addChild(frame("seoul.frame", 2.0f, 2.3f, Vec3(0f, 1.3f, -1.1f), time))
        val tree = Geo.group("joseon.tree")
        val treeModel = slots.load("joseon.old-tree", 2.5f)
        if (treeModel != null) tree.add(treeModel) else tree.add(
            Geo.cylinder("tree.trunk", 2.4f, 0.14f, rgb(0x4A3B2E)).at(Vec3(0f, 1.2f, -0.1f), Vec3(0f, 0f, 4f)),
            Geo.cylinder("tree.branchR", 0.9f, 0.05f, rgb(0x4A3B2E)).at(Vec3(0.32f, 1.95f, -0.1f), Vec3(0f, 0f, -55f)),
            Geo.cylinder("tree.branchL", 0.7f, 0.045f, rgb(0x4A3B2E)).at(Vec3(-0.26f, 1.62f, -0.1f), Vec3(0f, 0f, 50f)),
            Geo.sphere("tree.leaf1", 0.16f, rgb(0x6C8F3A)).at(Vec3(0.66f, 2.2f, -0.1f), scale = Vec3(1.3f, 0.6f, 1f)),
            Geo.sphere("tree.leaf2", 0.13f, rgb(0x7FA04A)).at(Vec3(-0.5f, 1.85f, -0.1f), scale = Vec3(1.3f, 0.6f, 1f)),
            Geo.sphere("tree.leaf3", 0.15f, rgb(0x6C8F3A)).at(Vec3(0.05f, 2.42f, -0.1f), scale = Vec3(1.4f, 0.6f, 1f)),
        )
        g.addChild(tree)
        g.addChild(Geo.sphere("seoul.moon", 0.11f, rgb(0xF3EED8)).at(Vec3(0.65f, 2.15f, -1.05f)))
        // 爬树的猫：有模型时把它竖起来贴在树干朝观众那面——先转 180°（头朝 -Z），再绕 X 转 +90°（头朝上、背朝观众）
        val tabby = slots.has("cat.joseon-tabby")
        val climberAt = if (tabby) Vec3(0.02f, 1.05f, 0.045f) else Vec3(0.02f, 1.2f, 0.13f)
        val climberRest = if (tabby) Vec3.ZERO else Vec3(-12f, 0f, 0f)
        val climber = cat("cat.seoul-climber", rgb(0xC8A066), rgb(0x9C7A48), slots, "cat.joseon-tabby", 0.3f, modelYaw = 180f, modelPitch = 90f)
            .at(climberAt, climberRest)
        val sitterAt = Vec3(0.38f, 0f, 0.12f)
        val sitterRest = if (tabby) Vec3(0f, -30f, 0f) else Vec3(-15f, -30f, 0f)
        val sitter = cat("cat.seoul-sitter", rgb(0xB89565), rgb(0x8C6A40), slots, "cat.joseon-tabby", 0.3f).at(sitterAt, sitterRest)
        g.add(climber, sitter)
        p.speakers["seoul-climber"] = climber; p.speakers["joseon-cat"] = climber
        p.speakers["seoul-sitter"] = sitter
        p.speakerHeights["seoul-climber"] = 0.38f; p.speakerHeights["joseon-cat"] = 0.38f
        p.speakerHeights["seoul-sitter"] = 0.4f
        val sparrows = (0..3).map { i ->
            Geo.group("sparrow$i").add(
                Geo.sphere("sparrow$i.body", 0.032f, rgb(0x8A6A4A)).at(Vec3.ZERO, scale = Vec3(1f, 0.85f, 1.3f)),
                Geo.sphere("sparrow$i.head", 0.02f, rgb(0x6B4E36)).at(Vec3(0f, 0.025f, 0.03f)),
                Geo.cone("sparrow$i.beak", 0.018f, 0.007f, rgb(0x3A3A3A)).at(Vec3(0f, 0.025f, 0.055f), Vec3(90f, 0f, 0f)),
            )
        }
        val perches = listOf(Vec3(0.55f, 2.28f, -0.05f), Vec3(0.75f, 2.26f, -0.08f), Vec3(-0.45f, 1.93f, -0.05f), Vec3(0.1f, 2.52f, -0.06f))
        sparrows.forEachIndexed { i, s -> g.addChild(s.at(perches[i], Vec3(0f, 160f, 0f))) }
        p.guideSpot = Vec3(-0.5f, 0f, 0.3f)
        p.guideYaw = 30f
        p.offerSpot = Vec3(0.1f, 1.15f, 0.55f)
        p.narratorSpot = Vec3(0f, 2.55f, -1.05f)
        val landing = sparrows[0]
        var flyFrom = perches[0]
        var flyTo = Vec3(0.12f, 1.12f, 0.8f)
        p.reset = {
            landing.pos = perches[0]
            climber.at(climberAt, climberRest); sitter.at(sitterAt, sitterRest)
        }
        p.onAction = { a, _ -> if (a == "sparrow-land" || a == "sparrow-return" || a == "climber-swat") flyFrom = landing.pos }
        p.animate = { a, t, s, f ->
            when (a) {
                "sparrow-land", "climber-swat" -> {
                    // 飞到朝上的那只手掌上；没有手部数据就飞到观众面前
                    val palm = f?.hands?.maxByOrNull { it.palmNormal.y }?.palm
                    if (palm != null) flyTo = s.toLocal(g, palm) + Vec3(0f, 0.04f, 0f)
                    val k = min(1f, t / 1.6f)
                    landing.pos = flyFrom + (flyTo - flyFrom) * k + Vec3(0f, 0.3f * sin(k * PI.toFloat()), 0f)
                    if (a == "climber-swat") climber.euler(climberRest.x, 0f, 15f * sin(t * 9f) * (1 - k))
                }
                "sparrow-return" -> {
                    val k = min(1f, t / 1.6f)
                    landing.pos = flyFrom + (perches[0] - flyFrom) * k + Vec3(0f, 0.25f * sin(k * PI.toFloat()), 0f)
                }
                "climber-look" -> climber.euler(climberRest.x, 0f, 20f * sin(t * 1.5f)) // 没有骨骼：整只在树干上左右摆
                "climber-cling" -> climber.pos = climberAt + Vec3(0f, 0.02f * min(1f, t / 2f), 0f)
                "sitter-up" -> sitter.at(sitterAt, sitterRest)
                "sitter-visitor" -> sitter.at(sitterAt, Vec3(0f, sitterRest.y * (1 - min(1f, t / 0.8f)), 0f))
            }
        }
        p.idle = { t -> sparrows.drop(1).forEachIndexed { i, s -> s.pos = perches[i + 1] + Vec3(0f, 0.01f * sin(t * 5f + i), 0f) } }
        finish(p)
        return p
    }

    // ---------------- 2 纽约绗缝架 ----------------
    fun newyork(slots: ModelSlots, time: String): StationProps {
        val g = Geo.group("station.newyork")
        val p = StationProps("newyork", g)
        p.standOff = 0.75f
        g.addChild(frame("ny.frame", 2.2f, 1.6f, Vec3(0f, 1.55f, -1.1f), time))
        val frameModel = slots.load("america.quilt-frame", 0.95f)
        if (frameModel != null) g.add(frameModel) else {
            for (sx in listOf(-0.72f, 0.72f)) for (sz in listOf(-0.47f, 0.47f)) {
                g.addChild(Geo.cylinder("qf.leg", 0.86f, 0.02f, rgb(0x7A5636)).at(Vec3(sx, 0.43f, sz)))
            }
            g.add(
                Geo.box("qf.railF", Vec3(1.56f, 0.04f, 0.04f), rgb(0x7A5636)).at(Vec3(0f, 0.86f, 0.47f)),
                Geo.box("qf.railB", Vec3(1.56f, 0.04f, 0.04f), rgb(0x7A5636)).at(Vec3(0f, 0.86f, -0.47f)),
            )
        }
        // 被面微微朝观众倾斜，方便描
        val quilt = Geo.group("quilt").at(Vec3(0f, 0.9f, 0f), Vec3(15f, 0f, 0f))
        val green = rgb(0x2F6B3A); val red = rgb(0xB3262B)
        val hearts = listOf(
            Geo.sphere("quilt.heart1", 0.03f, red).at(Vec3(0.45f, 0.008f, 0.22f), scale = Vec3(1f, 0.15f, 1f)),
            Geo.sphere("quilt.heart2", 0.03f, red).at(Vec3(-0.5f, 0.008f, -0.25f), scale = Vec3(1f, 0.15f, 1f)),
            Geo.sphere("quilt.heart3", 0.03f, red).at(Vec3(0.55f, 0.008f, -0.32f), scale = Vec3(1f, 0.15f, 1f)),
        )
        quilt.add(
            Geo.box("quilt.base", Vec3(1.4f, 0.014f, 0.92f), rgb(0xF3EBDD)),
            Geo.box("quilt.bF", Vec3(1.4f, 0.016f, 0.05f), green).at(Vec3(0f, 0.002f, 0.435f)),
            Geo.box("quilt.bB", Vec3(1.4f, 0.016f, 0.05f), green).at(Vec3(0f, 0.002f, -0.435f)),
            Geo.box("quilt.bL", Vec3(0.05f, 0.016f, 0.92f), green).at(Vec3(-0.675f, 0.002f, 0f)),
            Geo.box("quilt.bR", Vec3(0.05f, 0.016f, 0.92f), green).at(Vec3(0.675f, 0.002f, 0f)),
            Geo.cylinder("quilt.wheel", 0.006f, 0.11f, red).at(Vec3(0.42f, 0.01f, -0.18f)),
            *hearts.toTypedArray(),
        )
        for (i in 0..5) quilt.add(Geo.box("quilt.vine$i", Vec3(0.16f, 0.012f, 0.02f), green).at(Vec3(0.42f + 0.16f * cos(i * 1.05f), 0.009f, -0.18f + 0.16f * sin(i * 1.05f)), Vec3(0f, -i * 60f, 0f)))
        // 布猫：贴在被面上，侧身（头朝 +X）
        // 布猫：有模型（立体布偶）时侧躺在被面上，头朝 +X——先转 +90°，再绕 X 转 +90°（侧面朝上）；peel-off 时两层都转回 0，站起来
        val qModelLoaded = slots.has("cat.quilt-red")
        val qcatAt = if (qModelLoaded) Vec3(-0.12f, 0.06f, 0.0f) else Vec3(-0.12f, 0.012f, 0.05f)
        val qcat = Geo.group("quilt-cat").at(qcatAt)
        val qModel = if (qModelLoaded) cat("quilt-cat.m", red, red, slots, "cat.quilt-red", 0.28f, modelYaw = 90f, modelPitch = 90f) else null
        val qPitch = qModel?.findEntity("quilt-cat.m.pitch")
        val qYaw = qModel?.findEntity("quilt-cat.m.yaw")
        if (qModel != null) qcat.add(qModel) else qcat.add(
            Geo.box("qcat.body", Vec3(0.3f, 0.01f, 0.13f), red),
            Geo.box("qcat.head", Vec3(0.11f, 0.01f, 0.11f), red).at(Vec3(0.2f, 0f, -0.06f)),
            Geo.cone("qcat.earL", 0.05f, 0.025f, red).at(Vec3(0.17f, 0f, -0.14f), Vec3(-90f, 0f, 0f)),
            Geo.cone("qcat.earR", 0.05f, 0.025f, red).at(Vec3(0.235f, 0f, -0.14f), Vec3(-90f, 0f, 0f)),
            Geo.box("qcat.legF", Vec3(0.03f, 0.01f, 0.08f), red).at(Vec3(0.1f, 0f, 0.1f)),
            Geo.box("qcat.legB", Vec3(0.03f, 0.01f, 0.08f), red).at(Vec3(-0.1f, 0f, 0.1f)),
            Geo.box("qcat.tail", Vec3(0.14f, 0.01f, 0.025f), red).at(Vec3(-0.2f, 0f, -0.07f), Vec3(0f, -35f, 0f)),
        )
        quilt.addChild(qcat)
        g.addChild(quilt)
        // 路径 0：布猫外轮廓的针脚（被面坐标），从耳朵尖开始
        val outline = listOf(
            Vec3(0.17f, 0f, -0.2f), Vec3(0.25f, 0f, -0.2f), Vec3(0.28f, 0f, -0.1f), Vec3(0.27f, 0f, 0.0f), Vec3(0.18f, 0f, 0.1f),
            Vec3(0.1f, 0f, 0.17f), Vec3(0f, 0f, 0.1f), Vec3(-0.1f, 0f, 0.17f), Vec3(-0.19f, 0f, 0.09f), Vec3(-0.22f, 0f, 0.0f),
            Vec3(-0.33f, 0f, -0.05f), Vec3(-0.3f, 0f, -0.15f), Vec3(-0.15f, 0f, -0.08f), Vec3(0.0f, 0f, -0.08f), Vec3(0.12f, 0f, -0.1f),
        ).map { it + Vec3(-0.12f, 0.016f, 0.05f) }
        p.tracePaths += tracePath(quilt, "outline", outline)
        // 路径 1：空中的心形（站内坐标，胸口高度、离观众约 40 cm）
        val heartPts = (0 until 16).map { i ->
            val a = (i / 16f) * 2 * PI.toFloat()
            val x = 16 * sin(a) * sin(a) * sin(a)
            val y = 13 * cos(a) - 5 * cos(2 * a) - 2 * cos(3 * a) - cos(4 * a)
            Vec3(x * 0.007f, 1.22f + y * 0.007f, 0.32f)
        }
        p.tracePaths += tracePath(g, "heart", heartPts, r = 0.012f)
        p.speakers["quilt-cat"] = qcat
        p.speakerHeights["quilt-cat"] = 0.12f
        p.guideSpot = Vec3(0.9f, 0f, 0.35f)
        p.guideYaw = -40f
        p.offerSpot = Vec3(0.25f, 1.2f, 0.4f)
        p.narratorSpot = Vec3(0f, 2.45f, -1.05f)
        p.reset = {
            qcat.at(qcatAt); qPitch?.euler(90f, 0f, 0f); qYaw?.euler(0f, 90f, 0f)
            p.tracePaths.forEach { it.show(false) }; hearts.forEach { it.scale(Vec3(1f, 0.15f, 1f)) }
        }
        p.onAction = { a, _ ->
            when (a) {
                "stitches-show", "glow-path" -> p.tracePaths[0].show(true)
                "draw-heart", "draw-heart-auto" -> p.tracePaths[1].show(true)
                "heart-form" -> p.tracePaths[1].show(false)
            }
        }
        p.animate = { a, t, _, _ ->
            when (a) {
                "quilt-wiggle" -> qcat.at(qcatAt, Vec3(0f, 6f * sin(t * 10f) * (1 - min(1f, t / 2f)), 0f))
                "glow-path" -> p.tracePaths[0].done[0].enabled = (t * 3f).toInt() % 2 == 0
                "point-hearts" -> hearts.forEachIndexed { i, h -> val k = ((t - i * 0.6f) / 0.6f).coerceIn(0f, 1f); val s = 1f + 0.8f * sin(k * PI.toFloat()); h.scale(Vec3(s, 0.15f, s)) }
                "peel-off", "wave" -> {
                    val kk = if (a == "wave") 1f else min(1f, t / 1.5f)
                    val sway = if (a == "wave") 10f * sin(t * 6f) else 0f
                    if (qPitch != null && qYaw != null) {
                        // 立体布偶：从侧躺转成站姿、面朝观众，再往上往前浮（被面倾斜 15°，抵掉）
                        qPitch.euler(90f * (1 - kk), 0f, 0f); qYaw.euler(0f, 90f * (1 - kk) + sway, 0f)
                        qcat.at(qcatAt + Vec3(0f, 0.2f * kk, 0.25f * kk), Vec3(-15f * kk, 0f, 0f))
                    } else {
                        // 平贴的占位布猫：绕 X 转 +80°（耳朵朝上、正面朝观众）
                        qcat.at(qcatAt + Vec3(0f, 0.25f * kk, 0.25f * kk), Vec3(80f * kk, 0f, sway))
                    }
                }
                "draw-heart-auto" -> { val n = (t / 2f * p.tracePaths[1].done.size).toInt(); p.tracePaths[1].done.forEachIndexed { i, d -> d.enabled = i < n } }
            }
        }
        finish(p)
        return p
    }

    // ---------------- 3 伦敦玻璃展柜 ----------------
    fun london(slots: ModelSlots, time: String): StationProps {
        val g = Geo.group("station.london")
        val p = StationProps("london", g)
        p.standOff = 0.7f
        g.addChild(frame("ldn.frame", 2.2f, 1.8f, Vec3(0f, 1.45f, -1.2f), time))
        val sun = Geo.sphere("ldn.sun", 0.22f, rgb(0xFFB347)).at(Vec3(0f, 0.6f, -1.1f)).also { it.enabled = false }
        g.add(
            sun,
            Geo.box("ldn.pedestal", Vec3(0.55f, 0.95f, 0.55f), rgb(0x2E2E33)).at(Vec3(0f, 0.475f, 0f)),
            Geo.box("ldn.plaque", Vec3(0.22f, 0.07f, 0.01f), rgb(0xE8E2D0)).at(Vec3(0f, 0.8f, 0.28f)),
        )
        val vitrine = Geo.group("ldn.vitrine").at(Vec3(0f, 0.95f, 0f))
        val metal = rgb(0x9AA3A8)
        vitrine.add(Geo.box("glass", Vec3(0.5f, 0.55f, 0.5f), rgb(0xBFE3F0), opacity = 0.18f).at(Vec3(0f, 0.275f, 0f)))
        for (sx in listOf(-0.25f, 0.25f)) for (sz in listOf(-0.25f, 0.25f)) vitrine.addChild(Geo.box("edge", Vec3(0.012f, 0.55f, 0.012f), metal).at(Vec3(sx, 0.275f, sz)))
        vitrine.add(
            Geo.box("edgeTF", Vec3(0.5f, 0.012f, 0.012f), metal).at(Vec3(0f, 0.55f, 0.25f)),
            Geo.box("edgeTB", Vec3(0.5f, 0.012f, 0.012f), metal).at(Vec3(0f, 0.55f, -0.25f)),
            Geo.box("edgeTL", Vec3(0.012f, 0.012f, 0.5f), metal).at(Vec3(-0.25f, 0.55f, 0f)),
            Geo.box("edgeTR", Vec3(0.012f, 0.012f, 0.5f), metal).at(Vec3(0.25f, 0.55f, 0f)),
        )
        g.addChild(vitrine)
        val statueHome = Vec3(0f, 0.95f, 0f)
        val statueHands = Vec3(0f, 1.2f, 0.3f)
        val statue = Geo.group("ldn.statue").at(statueHome)
        // 猫像：优先 statue.gayer-anderson；还没有时先用青铜色的活猫 cat.bastet-bronze 顶上
        val bastetModel = slots.has("statue.gayer-anderson") || slots.has("cat.bastet-bronze")
        statue.addChild(cat("cat.bastet", rgb(0x5E6B4E), rgb(0x4B5640), slots, "statue.gayer-anderson", 0.42f, 0f, 0f, "cat.bastet-bronze"))
        if (!bastetModel) statue.add(
            Geo.sphere("bastet.earring", 0.008f, rgb(0xE5C15A)).at(Vec3(0.045f, 0.36f, 0.04f)),
            Geo.sphere("bastet.scarab", 0.016f, rgb(0xD4A73A)).at(Vec3(0f, 0.25f, 0.11f), scale = Vec3(1f, 1.3f, 0.5f)),
        )
        g.addChild(statue)
        p.speakers["bastet"] = statue; p.speakers["bastet-cat"] = statue
        p.speakerHeights["bastet"] = 0.62f; p.speakerHeights["bastet-cat"] = 0.62f
        p.guideSpot = Vec3(-0.62f, 0f, 0.3f)
        p.guideYaw = 35f
        p.offerSpot = Vec3(0.12f, 1.55f, 0.35f)
        p.narratorSpot = Vec3(0f, 2.5f, -1.15f)
        // 玻璃正面（朝观众那面）
        p.glass = OBox(Vec3(0f, 1.225f, 0.25f), Vec3(1f, 0f, 0f), Vec3(0f, 1f, 0f), Vec3(0f, 0f, 1f), halfW = 0.25f, halfH = 0.275f)
        var from = statueHome
        p.reset = { vitrine.enabled = true; vitrine.scale(1f); sun.enabled = false; statue.at(statueHome) }
        p.onAction = { a, _ ->
            from = statue.pos
            if (a == "glass-restore") vitrine.enabled = true
            if (a == "sun-rise") sun.enabled = true
        }
        p.animate = { a, t, _, _ ->
            when (a) {
                "glass-dissolve" -> { val k = min(1f, t / 0.8f); vitrine.scale(Vec3(1f, 1f - k, 1f)); if (k >= 1f) vitrine.enabled = false }
                "float-closer", "in-hands" -> {
                    // 猫像离开底座浮到观众胸前；in-hands 再慢慢转一圈
                    val k = min(1f, t / 2f)
                    statue.at(from + (statueHands - from) * k, Vec3(0f, if (a == "in-hands") 360f * min(1f, t / 8f) else 0f, 0f))
                }
                "sun-rise" -> { val k = min(1f, t / 3f); sun.pos = Vec3(0f, 0.6f + 1.4f * k, -1.1f) }
                "glass-restore" -> {
                    val k = min(1f, t / 1.5f)
                    statue.at(from + (statueHome - from) * k)
                    vitrine.scale(Vec3(1f, k.coerceAtLeast(0.01f), 1f))
                }
            }
        }
        finish(p)
        return p
    }

    fun generic(id: String, time: String): StationProps {
        val g = Geo.group("station.$id")
        g.addChild(frame("$id.frame", 1.6f, 1.2f, Vec3(0f, 1.4f, -0.8f), time))
        return StationProps(id, g).also { finish(it) }
    }
}
