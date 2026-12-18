package com.huozhan.kumade.lab

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.PackageManager
import android.media.*
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import com.huozhan.kumade.ui.*
import com.pico.spatial.ui.design.Text
import kotlinx.coroutines.*
import java.util.concurrent.atomic.AtomicBoolean

private const val RATE = 16000
private const val PCM = AudioFormat.ENCODING_PCM_16BIT

/** Signed mono PCM16, 16 kHz. The future adapter returns speech in the same format. */
internal fun interface VoiceGateway {
    suspend fun reply(exhibit: String, character: String, pcm: ShortArray): ShortArray
}

internal suspend fun answer(gateway: VoiceGateway, data: ShortArray, timeoutMs: Long = 15_000): ShortArray? {
    require(data.size in RATE / 4..RATE * 10)
    return try {
        withTimeoutOrNull(timeoutMs) {
            withContext(Dispatchers.IO) {
                gateway.reply("edo-white-cat", "cat.ukiyo-white", data.copyOf())
            }.takeIf { it.size in RATE / 10..RATE * 45 && it.any { s -> kotlin.math.abs(s.toInt()) > 48 } }
        }
    } catch (e: CancellationException) {
        throw e
    } catch (_: Exception) {
        null
    }
}

@Composable
internal fun VoicePanel(gateway: VoiceGateway? = null, onBack: () -> Unit) {
    val context = LocalContext.current
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    val scope = rememberCoroutineScope()
    var job by remember { mutableStateOf<Job?>(null) }
    val stop = remember { AtomicBoolean(false) }
    var recording by remember { mutableStateOf(false) }
    var audio by remember { mutableStateOf<ShortArray?>(null) }
    var message by remember { mutableStateOf(if (gateway == null) "仅本机试音  ·  最长 10 秒" else "录音将发给对话服务  ·  最长 10 秒") }

    fun clear() {
        stop.set(true)
        job?.cancel()
        job = null
        recording = false
        audio = null
        message = "已结束试音"
    }
    DisposableEffect(lifecycle) {
        val observer = LifecycleEventObserver { _, e -> if (e == Lifecycle.Event.ON_STOP) clear() }
        lifecycle.addObserver(observer)
        onDispose { lifecycle.removeObserver(observer); clear() }
    }
    fun runAudio(action: suspend () -> Unit) {
        if (job != null) return
        val next = scope.launch(start = CoroutineStart.LAZY) {
            try {
                action()
            } catch (e: CancellationException) {
                throw e
            } catch (_: Exception) {
                message = "音频不可用，请检查设备后重试"
            } finally {
                if (isActive) { job = null; recording = false }
            }
        }
        job = next
        next.start()
    }
    fun start() = runAudio {
        audio = null
        stop.set(false)
        recording = true
        message = "正在听…"
        val data = withContext(Dispatchers.IO) { record(context, stop) }
        recording = false
        if (data.size < RATE / 4) {
            message = "录音太短，再试一次"
        } else if (data.none { kotlin.math.abs(it.toInt()) > 48 }) {
            message = "没有收到声音，请检查麦克风"
        } else if (gateway == null) {
            audio = data
            message = "已录制 %.1f 秒  ·  对话服务未连接".format(data.size / RATE.toFloat())
        } else {
            message = "白猫在听"
            val speech = answer(gateway, data)
            if (speech == null) {
                audio = data
                message = "暂未收到回答，可回听或重录"
                return@runAudio
            }
            audio = speech
            message = "白猫在回答"
            withContext(Dispatchers.IO) { play(speech) }
            message = "白猫说完了"
        }
    }
    val permission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) {
        if (it && lifecycle.currentState.isAtLeast(Lifecycle.State.STARTED)) start()
        else if (!it) message = "没有麦克风权限，可返回看视频"
    }
    Text("江户  /  白猫", color = Gold, fontSize = 16.sp)
    Text("录音回听", color = Paper, fontSize = 32.sp)
    Text(message, color = Paper, fontSize = 16.sp)
    Pill(if (recording) "结束录音" else "开始录音", {
        if (recording) stop.set(true)
        else if (ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) ==
            PackageManager.PERMISSION_GRANTED) start()
        else permission.launch(Manifest.permission.RECORD_AUDIO)
    }, Modifier.fillMaxWidth(), primary = true, enabled = recording || job == null)
    Pill("回听", {
        audio?.let { samples -> runAudio {
            message = "正在回听"
            withContext(Dispatchers.IO) { play(samples) }
            message = "回听结束"
        } }
    }, Modifier.fillMaxWidth(), enabled = audio != null && job == null)
    Pill("返回", { clear(); onBack() }, Modifier.fillMaxWidth())
}

@SuppressLint("MissingPermission")
private suspend fun record(context: Context, stop: AtomicBoolean): ShortArray {
    check(ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) ==
        PackageManager.PERMISSION_GRANTED)
    val mono = AudioFormat.CHANNEL_IN_MONO
    val buffer = AudioRecord.getMinBufferSize(RATE, mono, PCM)
    require(buffer > 0)
    val source = AudioRecord(MediaRecorder.AudioSource.MIC, RATE, mono, PCM, maxOf(buffer, 4096))
    try {
        source.startRecording()
        check(source.recordingState == AudioRecord.RECORDSTATE_RECORDING)
        val data = ShortArray(RATE * 10)
        val deadline = monotonic() + 10
        var n = 0
        while (!stop.get() && n < data.size && monotonic() < deadline) {
            currentCoroutineContext().ensureActive()
            val read = source.read(data, n, minOf(640, data.size - n), AudioRecord.READ_NON_BLOCKING)
            check(read >= 0)
            if (read == 0) delay(12) else n += read
        }
        return data.copyOf(n)
    } finally {
        runCatching { source.stop() }
        source.release()
    }
}

private suspend fun play(samples: ShortArray) {
    val track = AudioTrack.Builder()
        .setAudioFormat(AudioFormat.Builder().setSampleRate(RATE).setEncoding(PCM)
            .setChannelMask(AudioFormat.CHANNEL_OUT_MONO).build())
        .setTransferMode(AudioTrack.MODE_STATIC).setBufferSizeInBytes(samples.size * 2).build()
    try {
        check(track.write(samples, 0, samples.size) == samples.size)
        track.play()
        delay(samples.size * 1000L / RATE + 80)
    } finally {
        track.release()
    }
}
