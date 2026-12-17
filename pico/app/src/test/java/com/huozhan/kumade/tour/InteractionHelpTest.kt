package com.huozhan.kumade.tour

import com.huozhan.kumade.script.GestureKind
import com.huozhan.kumade.script.Script
import com.huozhan.kumade.stage.lookAt
import com.huozhan.kumade.stage.lostHandLift
import java.io.File
import org.junit.Assert.*
import org.junit.Test

class InteractionHelpTest {
    private fun help(seconds: Double, hands: Int = 0, allowed: Boolean = true,
        kind: GestureKind = GestureKind.REACH, open: Boolean = false) =
        interactionHelp(kind, seconds, hands, allowed, open, false, false, false, false)

    @Test fun guidanceIsProgressive() {
        assertNull(help(2.99).instruction)
        assertTrue(help(3.0).instruction!!.contains("眼前"))
        assertTrue(help(8.0).instruction!!.contains("胸前"))
        assertFalse(help(14.99).highlightDemo)
        assertTrue(help(15.0).highlightDemo)
        assertTrue(help(15.0, 1).highlightDemo)
    }

    @Test fun unavailablePermissionOffersDemoImmediately() {
        assertTrue(help(0.0, allowed = false).highlightDemo)
        assertTrue(help(0.0, allowed = false).instruction!!.contains("未开启"))
        assertFalse(help(0.0, 1, false).highlightDemo)
    }

    @Test fun returningHandClearsMissingHandHint() {
        assertNull(help(4.0, 1).instruction)
        assertTrue(help(9.0, 1, kind = GestureKind.PALM_UP).instruction!!.contains("手指"))
        assertTrue(help(9.0, 1, kind = GestureKind.PALM_UP, open = true).instruction!!.contains("手心"))
        assertTrue(help(9.0, 1, kind = GestureKind.CLAP).instruction!!.contains("两只手"))
    }

    @Test fun demoOfferDoesNotAdvanceTour() {
        val engine = TourEngine(Script.parse(File("src/main/assets/gallery/tour.json").readText()))
        engine.start(0.0)
        engine.tick(0.8)
        engine.tick(16.0)
        assertEquals("noir-reach",engine.waiting?.beat?.id)
        engine.tick(31.0)
        assertEquals(TourEngine.PlayMode.FORCED,engine.playMode)
        assertEquals("noir-reach",engine.playing?.id)
    }

    @Test fun gazeHasDeadBandAndDoesNotSnapOnDropout() {
        assertEquals("watch-right",lookAt(.06f, "watch-center"))
        assertEquals("watch-right",lookAt(.04f, "watch-right"))
        assertEquals("watch-center",lookAt(.04f, "watch-center"))
        assertEquals("watch-center",lookAt(.02f, "watch-right"))
        assertEquals("watch-left",lookAt(null, "watch-left"))
    }

    @Test fun butterflyWaitsThroughShortOcclusion() {
        assertEquals(0f,lostHandLift(.30f),0f)
        assertEquals(.5f,lostHandLift(.595f),.001f)
        assertEquals(1f,lostHandLift(1f),0f)
    }
}
