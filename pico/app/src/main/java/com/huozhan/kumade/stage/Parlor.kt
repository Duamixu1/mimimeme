package com.huozhan.kumade.stage

import com.huozhan.kumade.gesture.Vec3
import com.huozhan.kumade.stage.Geo.add
import com.huozhan.kumade.stage.Geo.at
import com.huozhan.kumade.stage.Geo.euler
import com.huozhan.kumade.stage.Geo.scale
import com.pico.spatial.core.ecs.Entity
import kotlin.math.sin

/** The near end of the quilt in america.js is the station's interaction surface. */
class Parlor(room: Entity) {
    private val sewing = (0..2).map { room.findEntity("sewer$it") to room.findEntity("needle$it") }
    private val rocker = room.findEntity("rocker")
    private val left = room.findEntity("knitLeft")
    private val right = room.findEntity("knitRight")
    init { room.findEntity("sleepingCat")?.enabled = false }
    val root = Geo.group("parlor").add(room.at(Vec3(0.20f, -0.74f, -0.04f)))
        .at(Vec3(0f, TABLE, 0f), Vec3(0f, -23f, 0f)).also { it.scale(TABLE / 0.74f) }

    fun animate(t: Float) {
        sewing.forEachIndexed { i, (body, hand) ->
            val phase = i * 1.6f
            val stitch = sin(t * 2.6f + phase).coerceAtLeast(0f)
            body?.euler(18f + 2.4f * sin(t * 0.7f + phase), 3f * sin(t * 0.31f + phase), 0f)
            hand?.euler(-69f - 16f * stitch, 7f + 3f * sin(t * 1.3f + phase), 0f)
        }
        val knit = 3.4f * sin(t * 4.2f)
        rocker?.euler(3.4f * sin(t * 1.1f), 0f, 0f)
        left?.euler(-43f - knit, -24f, 0f)
        right?.euler(-43f + knit, 24f, 0f)
    }

    companion object { const val TABLE = 1.048f }
}
