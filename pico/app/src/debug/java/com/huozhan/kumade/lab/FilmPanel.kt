package com.huozhan.kumade.lab

import android.content.Context
import android.graphics.SurfaceTexture
import android.media.MediaPlayer
import android.view.Surface
import android.view.TextureView
import androidx.compose.foundation.layout.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import com.huozhan.kumade.tour.TourStore
import com.huozhan.kumade.ui.*
import com.pico.spatial.ui.design.Text
import kotlinx.coroutines.delay

// The local film and player are both confined to src/debug.
private class Film(private val context: Context) : TextureView.SurfaceTextureListener {
    enum class State { OPENING, PLAYING, PAUSED, DONE, ERROR }
    var state by mutableStateOf(State.OPENING)
        private set
    var second by mutableIntStateOf(0)
        private set
    var length by mutableIntStateOf(0)
        private set
    private var foreground = false
    private var player: MediaPlayer? = null
    private var surface: Surface? = null
    private var disposed = false
    private var firstFrame = false

    fun foreground(active: Boolean) {
        foreground = active
        if (!active && state == State.PLAYING) toggle()
    }

    private fun fail() {
        releasePlayer()
        state = State.ERROR
        TourStore.log("导览短片无法播放")
    }

    private fun load() {
        val screen = surface ?: return
        releasePlayer()
        second = 0
        firstFrame = false
        state = State.OPENING
        runCatching {
            val video = MediaPlayer()
            player = video
            video.setSurface(screen)
            context.assets.openFd("film/edo.mp4").use {
                video.setDataSource(it.fileDescriptor, it.startOffset, it.length)
            }
            video.setOnErrorListener { source, _, _ ->
                if (source === player) fail()
                true
            }
            video.setOnCompletionListener {
                if (it === player) {
                    second = length
                    state = State.DONE
                    TourStore.log("导览短片结束")
                }
            }
            video.setOnPreparedListener {
                if (it === player) {
                    length = (it.duration + 500) / 1000
                    state = State.PAUSED
                    if (foreground) toggle()
                }
            }
            video.prepareAsync()
        }.onFailure { fail() }
    }

    fun toggle() {
        if (state == State.ERROR) { load(); return }
        val video = player ?: return
        runCatching {
            when (state) {
                State.PLAYING -> { video.pause(); state = State.PAUSED }
                State.PAUSED, State.DONE -> if (foreground) {
                    if (state == State.DONE) video.seekTo(0)
                    video.start()
                    state = State.PLAYING
                }
                else -> Unit
            }
            TourStore.log("导览短片 $state")
        }.onFailure { fail() }
    }

    fun progress() {
        if (state == State.PLAYING) player?.let { second = it.currentPosition / 1000 }
    }

    private fun releasePlayer() {
        val old = player
        player = null
        old?.release()
    }

    private fun detach() {
        releasePlayer()
        surface?.release()
        surface = null
    }

    fun close() {
        disposed = true
        detach()
    }

    override fun onSurfaceTextureAvailable(texture: SurfaceTexture, w: Int, h: Int) {
        if (disposed) return
        detach()
        surface = Surface(texture)
        load()
    }
    override fun onSurfaceTextureSizeChanged(texture: SurfaceTexture, w: Int, h: Int) = Unit
    override fun onSurfaceTextureDestroyed(texture: SurfaceTexture): Boolean {
        detach()
        return true
    }
    override fun onSurfaceTextureUpdated(texture: SurfaceTexture) {
        if (!firstFrame && !disposed) {
            firstFrame = true
            TourStore.log("导览短片首帧")
        }
    }
}

@Composable
internal fun FilmPanel() {
    val context = LocalContext.current.applicationContext
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    val film = remember(lifecycle) { Film(context) }
    DisposableEffect(film) {
        val observer = LifecycleEventObserver { _, _ ->
            film.foreground(lifecycle.currentState.isAtLeast(Lifecycle.State.STARTED))
        }
        lifecycle.addObserver(observer)
        onDispose { lifecycle.removeObserver(observer); film.close() }
    }
    LaunchedEffect(film, film.state) {
        while (film.state == Film.State.PLAYING) {
            film.progress()
            delay(250)
        }
    }
    Row(Modifier.fillMaxSize(), horizontalArrangement = Arrangement.spacedBy(24.dp),
        verticalAlignment = Alignment.CenterVertically) {
        AndroidView(factory = { TextureView(it).apply { surfaceTextureListener = film } },
            modifier = Modifier.fillMaxHeight().aspectRatio(1f))
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(18.dp)) {
            Text("白猫的夜行记", color = Gold, fontSize = 17.sp)
            Text("白猫出画", color = Paper, fontSize = 29.sp)
            Text("伸手和白猫打招呼。带回三份祝福，再和它一起拍手道谢。", color = Paper, fontSize = 18.sp)
            Text(when (film.state) {
                Film.State.OPENING -> "正在打开影片"
                Film.State.ERROR -> "影片暂时无法播放"
                else -> "${film.second} / ${film.length} 秒"
            }, color = Gold, fontSize = 17.sp)
            Pill(when (film.state) {
                Film.State.DONE -> "重播"
                Film.State.ERROR -> "重试"
                Film.State.PLAYING -> "暂停"
                else -> "播放"
            }, film::toggle, Modifier.fillMaxWidth(), primary = true, enabled = film.state != Film.State.OPENING)
            Text("模拟手势 · 后期配入应用音效", color = Paper.copy(alpha = .74f), fontSize = 14.sp)
        }
    }
}
