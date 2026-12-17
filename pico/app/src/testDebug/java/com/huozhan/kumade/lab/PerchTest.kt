package com.huozhan.kumade.lab

import com.huozhan.kumade.gesture.Vec3
import org.junit.Assert.*
import org.junit.Test

class PerchTest {
    private val p = Perch(Vec3.ZERO)
    private val shoulder = Vec3(.1f, .15f, -1.5f)

    private fun feed(t: Double, point: Vec3 = shoulder) {
        p.observe(point, t, t)
        p.tick(t)
    }

    private fun land() {
        for (i in 0..30) feed(i * .05)
        assertEquals(Perch.Phase.RIDE, p.phase)
        assertEquals(shoulder, p.position)
    }

    @Test fun staleAndRepeatedFramesCannotLaunch() {
        repeat(30) { p.observe(shoulder, 1.0, 1.0 + it * .05) }
        p.tick(2.0)
        assertEquals(Perch.Phase.WAIT, p.phase)
        p.observe(shoulder, 1.5, 2.0)
        p.observe(Vec3(Float.NaN,0f,0f), 2.0, 2.0)
        assertNull(p.marker)
    }

    @Test fun followsMotionAndSurvivesBriefOcclusion() {
        land()
        for (i in 1..15) feed(1.5 + i * .05, shoulder + Vec3(i*.025f,0f,0f))
        val here = p.tick(2.46)
        assertEquals(.475f, here.x, .06f)
        assertEquals(Perch.Phase.HOLD, p.phase)
        feed(2.5, here)
        assertEquals(Perch.Phase.RIDE, p.phase)
    }

    @Test fun distantReplacementDoesNotStealCat() {
        land()
        for (i in 1..10) feed(1.5 + i * .05, Vec3(1f, 0f, 0f))
        assertEquals(Perch.Phase.BACK, p.phase)
        feed(3.0)
        assertEquals(Perch.Phase.REST, p.phase)
        assertEquals(Vec3.ZERO, p.position)
    }

    @Test fun recallDuringJumpAndRestart() {
        for (i in 0..12) feed(i * .05)
        assertEquals(Perch.Phase.JUMP, p.phase)
        assertTrue(p.position.y > shoulder.y)
        val previous = p.position
        p.recall(.6)
        assertEquals(previous,p.tick(.6))
        assertEquals(p.home, p.tick(1.6))
        p.reset()
        land()
    }

    @Test fun recordedPhasesIncludeRecoveryAndReturn() {
        val phases = mutableListOf<Perch.Phase>()
        for (i in 0..205) {
            val t = i * .05
            rehearsal(t)?.let { p.observe(it,t,t) }
            p.tick(t)
            if (phases.lastOrNull() != p.phase) phases.add(p.phase)
        }
        assertEquals("WAIT AIM JUMP RIDE HOLD RIDE HOLD BACK REST",phases.joinToString(" "))
    }

    private fun packet() = FloatArray(32).apply {
        this[0] = 2f
        this[1] = .9f
        this[2] = 115.2f
        this[3] = 128f
        this[7] = -.2f
        this[10] = 140.8f
        this[11] = 128f
        this[15] = .2f
        this[18] = .5f
        this[22] = .5f
        for (i in 24..27) this[i] = 256f
        this[28] = 13f
        this[30] = 500000000f
    }
    @Test fun rightShoulderFromHalfScaleCropAtTwoMeters() {
        val s = checkNotNull(ShoulderProjection.inCamera(packet()))
        assertEquals(-.2f, s.x, .001f)
        assertEquals(-2f, s.z, .001f)
        assertEquals(0f, s.y, .001f)
    }
    @Test fun turnAndTranslateIntoStage() {
        val m = floatArrayOf(0f,0f,1f,1f, 0f,1f,0f,1.6f, -1f,0f,0f,2f, 0f,0f,0f,1f)
        val s = ShoulderProjection.inStage(Vec3(-.2f,0f,-2f),m)
        assertEquals(-1f,s.x,.001f)
        assertEquals(1.635f,s.y,.001f)
        assertEquals(2.2f,s.z,.001f)
    }
    @Test fun unreliablePacketsStayOffStage() {
        for (i in listOf(0,1,18,24,25)) assertNull(ShoulderProjection.inCamera(packet().apply { this[i]=0f }))
        assertNull(ShoulderProjection.inCamera(packet().apply { this[5] = -1f }))
        assertNull(ShoulderProjection.inCamera(packet().apply { this[2] = this[10] }))
        assertNull(ShoulderProjection.inCamera(packet().apply { this[17] = Float.NaN }))
    }
    @Test fun rejectsStaleCalibrationTime() {
        assertEquals(13.5, checkNotNull(ShoulderProjection.capture(packet(),13.6)),.001)
        assertNull(ShoulderProjection.capture(packet(),14.0))
        assertNull(ShoulderProjection.capture(packet(),13.0))
    }
}
