package com.huozhan.kumade.lab

import kotlinx.coroutines.*
import org.junit.Assert.*
import org.junit.Test

class VoiceGatewayTest {
    private val recording = ShortArray(16000) { 72 }

    @Test fun adapterGetsExhibitAndAnIndependentBuffer() = runBlocking {
        val reply = answer(VoiceGateway { exhibit, cat, data ->
            assertEquals("edo-white-cat", exhibit)
            assertEquals("cat.ukiyo-white", cat)
            data.fill(98)
            data
        }, recording)
        assertEquals(98, reply!!.first().toInt())
        assertEquals(72, recording.first().toInt())
    }

    @Test fun emptySilentFailedAndSlowResponsesAreRecoverable() = runBlocking {
        assertNull(answer(VoiceGateway { _,_,_ -> shortArrayOf() }, recording))
        assertNull(answer(VoiceGateway { _,_,_ -> ShortArray(2000) }, recording))
        assertNull(answer(VoiceGateway { _,_,_ -> error("offline") }, recording))
        assertNull(answer(VoiceGateway { _,_,_ -> delay(500); recording }, recording, 35))
    }

    @Test fun leavingCancelsPendingReply() = runBlocking {
        val started = CompletableDeferred<Unit>()
        val task = launch {
            answer(VoiceGateway { _,_,_ -> started.complete(Unit); awaitCancellation() }, recording)
            fail("late playback")
        }
        withTimeout(1500) { started.await() }
        task.cancelAndJoin()
        assertTrue(task.isCancelled)
    }
}
