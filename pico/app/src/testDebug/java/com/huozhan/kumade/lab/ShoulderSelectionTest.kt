package com.huozhan.kumade.lab

import com.huozhan.kumade.gesture.Vec3
import org.junit.Assert.*
import org.junit.Test

class ShoulderSelectionTest {
    @Test fun opticalAxisOnlyControlsAcquisition() {
        assertFalse(ShoulderProjection.centered(Vec3(.4f, 0f, -1f)))
        assertFalse(ShoulderProjection.centered(Vec3(0f, .38f, -1f)))
        assertFalse(ShoulderProjection.centered(Vec3(0f, 0f, 1f)))
        assertTrue(ShoulderProjection.centered(Vec3(-.12f, .09f, -1.2f)))
        val a = Vec3(.1f, 0f, -1.2f)
        val b = Vec3(-.4f, 0f, -1.2f)
        val p = Perch(Vec3.ZERO)
        for (i in 0..20) p.observeFrame(listOf(b), null, i*.05, i*.05)
        assertEquals(Perch.Phase.WAIT, p.phase)
        for (i in 21..70) {
            val t = i * .05
            p.observeFrame(listOf(b,a), if (i < 35) a else b, t, t)
            p.tick(t)
        }
        assertEquals(Perch.Phase.RIDE, p.phase)
        assertEquals(a, p.position)
    }

    @Test fun crossingWithReorderedDetectionsKeepsBothSelections() {
        for (amber in listOf(false,true)) {
            val p = Perch(Vec3.ZERO)
            val phases = mutableSetOf<Perch.Phase>()
            for (i in 0..200) {
                val t = i * .05
                p.rehearsePair(t, 100.0+t, amber)
                val at = p.tick(100.0+t)
                phases.add(p.phase)
                if (t in 2.5..8.2) {
                    assertTrue(p.phase == Perch.Phase.RIDE || p.phase == Perch.Phase.HOLD)
                    assertTrue(at.distanceTo(visitor(t, amber)) < .115f)
                    assertTrue(at.distanceTo(visitor(t, !amber)) > .3f)
                }
            }
            assertTrue(phases.containsAll(Perch.Phase.values().toList()))
            assertEquals(Perch.Phase.REST, p.phase)
        }
    }

    @Test fun ambiguousCandidatesTriggerHoldThenRecall() {
        val p = Perch(Vec3.ZERO)
        val a = Vec3(.1f, 0f, -1.4f)
        for (i in 0..35) { p.observeFrame(listOf(a), a, i*.05, i*.05); p.tick(i*.05) }
        for (i in 36..48) {
            val d = Vec3(.02f,0f,0f)
            p.observeFrame(listOf(a-d,a+d), a+d, i*.05, i*.05)
            p.tick(i*.05)
            if (i == 40) assertEquals(Perch.Phase.HOLD, p.phase)
        }
        assertEquals(Perch.Phase.BACK,p.phase)
    }
}
