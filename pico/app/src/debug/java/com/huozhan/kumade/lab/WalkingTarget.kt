package com.huozhan.kumade.lab

import com.huozhan.kumade.gesture.Vec3
import com.huozhan.kumade.stage.Geo
import com.huozhan.kumade.stage.Geo.at
import com.huozhan.kumade.stage.Geo.rgb
import com.pico.spatial.core.ecs.Entity
import kotlin.math.sin

/** The test figure never appears in camera mode. Its shoulder keeps moving through a tracking gap. */
internal class WalkingTarget(parent: Entity, private val amber: Boolean) {
    private val torso = Geo.group("simulation")
    private val coat = if (amber) rgb(0xB15B20) else rgb(0x375C66)
    private val trim = if (amber) rgb(0xE29C47) else rgb(0x50818A)
    private val legs = List(2) {
        Geo.group("leg").apply {
            addChild(Geo.cylinder("trouser", .76f, .078f, rgb(0x223947))
                .at(Vec3(0f,-.36f,0f)))
            torso.addChild(this)
        }
    }
    private val arms = List(2) {
        Geo.group("arm").apply {
            addChild(Geo.sphere("sleeve", .068f, trim)
                .at(Vec3(0f,-.15f,0f), scale = Vec3(1f,3.23f,1f)))
            addChild(Geo.sphere("wrist", .047f, rgb(0xC7B396))
                .at(Vec3(0f,-.416f,0f), scale = Vec3(1f,2.5f,1f)))
            torso.addChild(this)
        }
    }
    init {
        parent.addChild(torso)
        torso.addChild(Geo.sphere("hips", .18f, rgb(0x223947))
            .at(Vec3(0f,-.58f,0f),scale = Vec3(1f,.78f,.65f)))
        torso.addChild(Geo.sphere("head", .102f, rgb(0xE0D2B8))
            .at(Vec3(0f,.156f,0f),scale = Vec3(.92f,1.26f,1f)))
        torso.addChild(Geo.cylinder("neck", .14f, .061f, rgb(0xBAA788)))
        torso.addChild(Geo.sphere("coat", .215f, coat)
            .at(Vec3(0f,-.32f,0f), scale = Vec3(.92f,1.65f,.61f)))
        torso.addChild(Geo.sphere("shoulders", .112f, trim)
            .at(Vec3(0f,-.088f,0f), scale = Vec3(2.12f,1f,1.06f)))
        torso.addChild(Geo.cylinder("collar", .033f, .083f, rgb(0xC5975D)).at(Vec3(0f,.008f,0f)))
    }

    fun update(t: Double, selected: Boolean) {
        torso.enabled = !selected || t <= 8.2
        if (!torso.enabled) return
        torso.at(visitor(t, amber) + Vec3(.166f,.017f,0f))
        arms.forEachIndexed { index, arm ->
            val sign = if (index == 0) -1f else 1f
            legs[index].at(Vec3(.088f * sign, -.58f, 0f),Vec3(-sign * 14f * sin(t.toFloat() * 5),0f,0f))
            arm.at(Vec3(.19f * sign,-.071f,0f), Vec3(sign * 21f * sin(t.toFloat() * 5),0f,sign * 5f))
        }
    }
}
