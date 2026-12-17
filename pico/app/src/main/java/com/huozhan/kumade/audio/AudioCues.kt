package com.huozhan.kumade.audio

import android.content.Context
import android.media.AudioAttributes
import android.media.MediaPlayer
import android.media.SoundPool
import com.huozhan.kumade.tour.TourStore

/**
 * 剧本里的 sfx / ambience / stamp。声音文件放在仓库根目录 `assets/sfx/<id>.(ogg|mp3|wav)`，
 * 构建时拷进 APK 的 assets/sfx/。有文件就播，没有就静音（只记日志一次）。
 * 目前是普通立体声；以后要做空间音频再换成 SDK 的 ObjectAudioComponent。
 */
object AudioCues {
    private var context: Context? = null
    private var files: Map<String, String> = emptyMap()
    private var pool: SoundPool? = null
    private val loaded = mutableMapOf<String, Int>()
    private var ambience: MediaPlayer? = null
    private val missingLogged = mutableSetOf<String>()

    fun init(ctx: Context) {
        context = ctx
        files = runCatching {
            ctx.assets.list("sfx")?.filter { it.substringAfterLast('.') in setOf("ogg", "mp3", "wav") }
                ?.associateBy { it.substringBeforeLast('.') }
        }.getOrNull() ?: emptyMap()
        if (files.isNotEmpty()) {
            pool = SoundPool.Builder().setMaxStreams(6)
                .setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_GAME).build()).build()
            pool!!.setOnLoadCompleteListener { _, sample, status ->
                if (status != 0) TourStore.log("音效解码失败：样本 $sample 状态 $status")
            }
            files.filterKeys { !it.startsWith("amb-") }.forEach { (id, f) ->
                runCatching {
                    ctx.assets.openFd("sfx/$f").use { fd ->
                        loaded[id] = pool!!.load(fd, 1).also { check(it != 0) }
                    }
                }.onFailure { TourStore.log("音效载入失败：$id ${it.message}") }
            }
        }
        TourStore.log("音效：${if (files.isEmpty()) "assets/sfx/ 里没有文件，全部静音" else "${files.size} 个文件"}")
    }

    fun has(id: String) = id in files

    /** 舞台接管的音效（从猫身上发出的空间声）：返回 true 就不再放这份立体声。 */
    var spatial: ((String) -> Boolean)? = null

    fun sfx(id: String?) {
        id ?: return
        if (spatial?.invoke(id) == true) return
        val sid = loaded[id]
        if (sid == null) { if (missingLogged.add(id)) TourStore.log("（静音）$id"); return }
        if (pool?.play(sid, 1f, 1f, 1, 0, 1f) == 0) TourStore.log("音效播放失败：$id")
    }

    fun ambience(id: String?) {
        stopAmbience()
        id ?: return
        val f = files[id] ?: run { if (missingLogged.add(id)) TourStore.log("（静音）环境声 $id"); return }
        val ctx = context ?: return
        val player = MediaPlayer()
        runCatching {
            ambience = player.apply {
                ctx.assets.openFd("sfx/$f").use { setDataSource(it.fileDescriptor, it.startOffset, it.length) }
                isLooping = true
                setVolume(0.5f, 0.5f)
                prepare(); start()
            }
        }.onFailure { player.release(); TourStore.log("环境声 $id 播放失败：${it.message}") }
    }

    fun stopAmbience() {
        ambience?.release()
        ambience = null
    }
}
