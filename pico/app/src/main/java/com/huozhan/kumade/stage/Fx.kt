package com.huozhan.kumade.stage

import com.huozhan.kumade.gesture.Vec3
import com.huozhan.kumade.stage.Geo.at
import com.huozhan.kumade.tour.TourStore
import com.pico.spatial.core.ecs.Entity
import com.pico.spatial.core.ecs.LoadType
import com.pico.spatial.core.ecs.ObjectAudioComponent
import com.pico.spatial.core.ecs.ParticleComponent
import com.pico.spatial.core.ecs.audio.AudioPlayerController
import com.pico.spatial.core.ecs.particle.ParticleBlendingMode
import com.pico.spatial.core.ecs.particle.ParticleColorGradient
import com.pico.spatial.core.ecs.particle.ParticleColorVaryingProperty
import com.pico.spatial.core.ecs.particle.ParticleEmissionLocation
import com.pico.spatial.core.ecs.particle.ParticleEmitterShape
import com.pico.spatial.core.ecs.particle.ParticleEmitterShapeType
import com.pico.spatial.core.ecs.particle.ParticleFloatProperty
import com.pico.spatial.core.ecs.particle.ParticleFloatVaryingProperty
import com.pico.spatial.core.ecs.particle.ParticleIntVaryingProperty
import com.pico.spatial.core.ecs.particle.ParticleMaterialType
import com.pico.spatial.core.ecs.particle.ParticlePropertyType
import com.pico.spatial.core.ecs.particle.ParticleVaryingPropertyType
import com.pico.spatial.core.ecs.resource.AudioResource
import com.pico.spatial.core.math.Color4
import com.pico.spatial.core.math.Vector3

/**
 * 特效：猫跨出画框时溅起的墨点（SDK 粒子），以及从猫身上发出来的空间音效（ObjectAudioComponent，
 * 声音跟着猫的位置走，转头能听出方向）。都是锦上添花：任何一步失败只记日志，不影响主流程。
 */
object Fx {
    private val live = mutableListOf<Pair<Entity, Float>>()

    /** 一次性的墨点：藏青到墨黑的小点，从 [at] 向四周溅开、往下落，1.5 秒后删掉。 */
    fun inkBurst(parent: Entity, at: Vec3, now: Float) =
        burst(parent, at, now, "墨点", Color4(0.04f, 0.05f, 0.12f, 1f), Color4(0.16f, 0.22f, 0.42f, 1f), 0.35f, 0.9f, -2.2f, 60, 90)

    /** 手势做对了：一小簇金色光点往上飘散。 */
    fun sparkle(parent: Entity, at: Vec3, now: Float) =
        burst(parent, at, now, "金光", Color4(1f, 0.78f, 0.3f, 1f), Color4(1f, 0.95f, 0.7f, 1f), 0.15f, 0.5f, 0.35f, 40, 60)

    private fun burst(
        parent: Entity, at: Vec3, now: Float, what: String, c0: Color4, c1: Color4,
        speedMin: Float, speedMax: Float, gravity: Float, countMin: Int, countMax: Int,
    ) {
        try {
            val e = Geo.group("fx.ink").at(at)
            val pc = ParticleComponent().apply {
                isEmitting = true
                isLoop = false
                emissionDuration = ParticleFloatProperty(ParticlePropertyType.CONSTANT, 0.15f, 0.15f)
                birthRateFull = ParticleFloatVaryingProperty(ParticleVaryingPropertyType.CONSTANT, 0f, 0f)
                mainBurstCount = ParticleIntVaryingProperty(ParticleVaryingPropertyType.RANDOM, countMin, countMax)
                mainBurstCycles = 1
                mainBurstStartTime = 0f
                mainBurstProbability = 1f
                mainBurstTime = -1f
                emitterShape = ParticleEmitterShape(
                    type = ParticleEmitterShapeType.SPHERE, size = Vector3(0.05f, 0.02f, 0.05f),
                    emissionLocation = ParticleEmissionLocation.VOLUME,
                )
                mainSimulation.apply {
                    maxParticleCount = 160
                    startColor = ParticleColorVaryingProperty(
                        ParticleVaryingPropertyType.RANDOM, c0, c1,
                    )
                    startSize = ParticleFloatVaryingProperty(ParticleVaryingPropertyType.RANDOM, 0.004f, 0.014f)
                    startSpeed = ParticleFloatVaryingProperty(ParticleVaryingPropertyType.RANDOM, speedMin, speedMax)
                    lifetime = ParticleFloatVaryingProperty(ParticleVaryingPropertyType.RANDOM, 0.5f, 1.1f)
                    emitSpreadingAngle = 80f
                    isMotionEnabled = true
                    acceleration = Vector3(0f, gravity, 0f)
                    isColorGradientEnabled = true
                    colorGradient = ParticleColorGradient(startColor = Color4(1f, 1f, 1f, 1f), endColor = Color4(1f, 1f, 1f, 0f))
                    material.materialType = ParticleMaterialType.DEFAULT_UNLIT
                    material.blendingMode = ParticleBlendingMode.ALPHA
                }
            }
            e.components.set(pc)
            parent.addChild(e)
            live += e to now + 1.6f
        } catch (t: Throwable) {
            TourStore.log("${what}粒子失败：${t.message}")
        }
    }

    /** 每帧调：删掉放完的粒子。 */
    fun update(now: Float) {
        val it = live.iterator()
        while (it.hasNext()) {
            val (e, end) = it.next()
            if (now >= end) { runCatching { e.removeFromParent(); e.destroy(true) }; it.remove() }
        }
    }

    private val audio = HashMap<String, AudioResource?>()
    private val players = HashMap<String, AudioPlayerController>()

    /** 新开一次夜场：上一次的粒子实体、音频资源和播放器都随旧场景释放了。 */
    fun reset() { live.clear(); audio.clear(); players.clear() }

    /** 从 [source] 的位置放 assets/sfx/<id>.wav。放成了返回 true（调用方就不再放立体声那一份）。 */
    fun soundAt(source: Entity, id: String): Boolean = try {
        val key = "${source.getName()}/$id"
        val p = players[key]?.takeIf { it.valid } ?: run {
            val res = audio.getOrPut(id) {
                runCatching { AudioResource.load(id, "asset://sfx/$id.wav", LoadType.FROM_ASSETS) }.getOrNull()
            } ?: return false
            if (!source.components.has(ObjectAudioComponent::class.java)) source.components.set(ObjectAudioComponent())
            source.prepareAudio(res).also { players[key] = it }
        }
        p.setLoop(false)
        p.seekTo(0)
        p.play()
    } catch (t: Throwable) {
        TourStore.log("空间音效 $id 失败：${t.message}")
        false
    }
}
