package com.huozhan.kumade.stage

import com.huozhan.kumade.gesture.Vec3
import com.huozhan.kumade.stage.Geo.add
import com.huozhan.kumade.stage.Geo.at
import com.huozhan.kumade.stage.Geo.rgb
import com.huozhan.kumade.tour.TourStore
import com.pico.spatial.core.ecs.Entity
import com.pico.spatial.core.ecs.ModelComponent
import com.pico.spatial.core.ecs.PortalComponent
import com.pico.spatial.core.ecs.PortalCrossableComponent
import com.pico.spatial.core.ecs.PortalWorldComponent
import com.pico.spatial.core.ecs.resource.MeshResource
import com.pico.spatial.core.ecs.resource.PortalMaterial
import com.pico.spatial.core.ecs.resource.UnlitMaterial

/**
 * 江户站的高光：观众房间的墙上挂着广重原作 → 原作淡去，画框变成一扇门（SDK 的 Portal），
 * 门里是 1857 年吉原那间二楼 → 观众把手伸进画里，白猫跨过画框走出来，站在画框下沿的木台上蹭手 →
 * 跳回画里去下一站。
 *
 * 结构（SDK 的要求）：
 * - [world] 挂 PortalWorldComponent，屋子（格子窗、窗台、窗外远景）和白猫都放在它下面，只在门里看得见；
 * - 门面是 world 的兄弟（同一个站 group 下），挂 PortalMaterial + PortalComponent；
 * - 白猫挂 PortalCrossableComponent，走过门面那一刻引擎把它画到门外来。
 *
 * 门建不起来时 [real] 为 false：world 就是普通 group，原作淡去后屋子照常可见。
 *
 * 站内坐标同 [StationProps]：原点在地面，观众在 +Z 面朝 -Z。画框立在 z = [Z]。
 */
class EdoPortal(slots: ModelSlots, station: Entity) {
    companion object {
        /** 原作 1345 × 2000（大都会 JP60），画心按这个比例放大到 0.8 m 宽。 */
        const val W = 0.80f
        const val H = 1.19f
        /** 画心中心高度：窗台（0.95 m）落在画心下部，和原作构图一致。 */
        const val CY = 1.36f
        const val Z = 0.30f
        /** 画框下沿凸出的木台：猫从画里走出来站在这里。 */
        const val LEDGE_DEPTH = 0.26f
        val LEDGE_TOP = Vec3(0.12f, CY - H / 2, Z + 0.12f)
    }

    val world: Entity = Geo.group("edo.world")
    val frame: Entity = Geo.group("edo.frame").at(Vec3(0f, CY, Z))
    var real = false
        private set
    private val print: Entity
    private val printMat: UnlitMaterial
    private var open = 0f

    init {
        station.addChild(world)
        val (p, m) = Geo.picture("edo.print", W, H, slots.texture("art/edo-white-cat.jpg"), rgb(0xD9C7A3))
        print = p.at(Vec3(0f, 0f, 0.004f))
        printMat = m
        val b = 0.06f
        val wood = rgb(0x5A3A24)
        frame.add(
            print,
            Geo.box("edo.frame.top", Vec3(W + 2 * b, b, 0.06f), wood).at(Vec3(0f, H / 2 + b / 2, 0f)),
            Geo.box("edo.frame.left", Vec3(b, H, 0.06f), wood).at(Vec3(-W / 2 - b / 2, 0f, 0f)),
            Geo.box("edo.frame.right", Vec3(b, H, 0.06f), wood).at(Vec3(W / 2 + b / 2, 0f, 0f)),
            // 下沿做成一块凸出的木台（像床の間的地板），猫走出来站在上面
            Geo.box("edo.frame.ledge", Vec3(W + 2 * b, 0.035f, LEDGE_DEPTH), wood)
                .at(Vec3(0f, -H / 2 - 0.0175f, LEDGE_DEPTH / 2 - 0.03f)),
        )
        station.addChild(frame)
        // 门面：和 world 同在站 group 下（兄弟），不能放进 world 或 frame 里
        try {
            world.components.set(PortalWorldComponent())
            val door = Geo.group("edo.door").at(Vec3(0f, CY, Z))
            door.components.set(ModelComponent(MeshResource.createPlane(W, H, 0f), PortalMaterial()))
            door.components.set(PortalComponent(world, true, false, true, true))
            station.addChild(door)
            real = true
            TourStore.log("江户传送门：已建（画心 ${W}×${H} m）")
        } catch (e: Throwable) {
            runCatching { world.components.remove(PortalWorldComponent::class.java) }
            TourStore.log("江户传送门建不起来，退回普通布景：${e.message}")
        }
    }

    /** 0 = 原作完全盖住门，1 = 原作淡没、门开了。 */
    fun setOpen(k: Float) {
        open = k.coerceIn(0f, 1f)
        val a = 1f - open
        printMat.setOpacity(a)
        print.enabled = a > 0.01f
    }

    val isOpen get() = open > 0.5f

    /** 把猫放进画里（能跨出门）。 */
    fun adopt(cat: Entity) {
        cat.setParent(world)
        if (real && !cat.components.has(PortalCrossableComponent::class.java)) cat.components.set(PortalCrossableComponent())
    }

    /** 猫去别的站：摘掉跨门组件。 */
    fun release(cat: Entity) {
        runCatching { cat.components.remove(PortalCrossableComponent::class.java) }
    }
}
