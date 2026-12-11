package com.huozhan.kumade.stage

import android.util.Log
import com.huozhan.kumade.gesture.Vec3
import com.pico.spatial.core.ecs.Entity
import com.pico.spatial.core.ecs.ModelEntity
import com.pico.spatial.core.ecs.TransformComponent
import com.pico.spatial.core.ecs.resource.BlendingMode
import com.pico.spatial.core.ecs.resource.MeshResource
import com.pico.spatial.core.ecs.resource.UnlitMaterial
import com.pico.spatial.core.math.Color4
import com.pico.spatial.core.math.EulerAngles
import com.pico.spatial.core.math.Vector3

/** 占位几何体的小工具。全部用 UnlitMaterial：不依赖 IBL / 灯光，模拟器和真机看起来一样。 */
object Geo {
    fun rgb(hex: Long, a: Float = 1f) = Color4(
        ((hex shr 16) and 0xFF) / 255f, ((hex shr 8) and 0xFF) / 255f, (hex and 0xFF) / 255f, a,
    )

    // 网格和材质按参数缓存：同样的球、同样的颜色只建一次。五站几百个占位件，全新建会把主线程卡过 5 秒（ANR）。
    private val meshes = HashMap<String, MeshResource>()
    private val materials = HashMap<String, UnlitMaterial>()

    private fun mesh(key: String, make: () -> MeshResource) = meshes.getOrPut(key, make)

    fun mat(color: Color4, opacity: Float = 1f): UnlitMaterial =
        materials.getOrPut("${color.red},${color.green},${color.blue},${color.alpha},$opacity") {
            UnlitMaterial.create(if (opacity < 1f) BlendingMode.TRANSPARENT else BlendingMode.OPAQUE).apply {
                setBaseColor(color)
                if (opacity < 1f) setOpacity(opacity)
            }
        }

    fun group(name: String) = Entity().apply { setName(name); components.set(TransformComponent()) }

    fun box(name: String, size: Vec3, color: Color4, opacity: Float = 1f) =
        model(name, mesh("box$size") { MeshResource.createBox(Vector3(size.x, size.y, size.z), 0f) }, color, opacity)

    fun sphere(name: String, r: Float, color: Color4, opacity: Float = 1f) =
        model(name, mesh("sphere$r") { MeshResource.createSphere(r) }, color, opacity)

    /** 轴沿 Y。 */
    fun cylinder(name: String, height: Float, r: Float, color: Color4) =
        model(name, mesh("cyl$height,$r") { MeshResource.createCylinder(height, r) }, color)

    fun cone(name: String, height: Float, r: Float, color: Color4) =
        model(name, mesh("cone$height,$r") { MeshResource.createCone(height, r) }, color)

    private fun model(name: String, mesh: MeshResource, color: Color4, opacity: Float = 1f): Entity =
        ModelEntity(mesh, mat(color, opacity)).apply {
            setName(name)
            if (!components.has(TransformComponent::class.java)) components.set(TransformComponent())
        }

    fun Entity.at(p: Vec3, euler: Vec3 = Vec3.ZERO, scale: Vec3? = null): Entity {
        val t = components[TransformComponent::class.java] ?: TransformComponent().also { components.set(it) }
        t.setPosition(Vector3(p.x, p.y, p.z))
        t.setEulerAngles(EulerAngles(euler.x, euler.y, euler.z))
        scale?.let { t.setScaleVector(Vector3(it.x, it.y, it.z)) }
        return this
    }

    fun Entity.add(vararg children: Entity): Entity { children.forEach { addChild(it) }; return this }

    var Entity.pos: Vec3
        get() = components[TransformComponent::class.java]?.position?.let { Vec3(it.x, it.y, it.z) } ?: Vec3.ZERO
        set(v) { components[TransformComponent::class.java]?.setPosition(Vector3(v.x, v.y, v.z)) }

    fun Entity.euler(x: Float, y: Float, z: Float) {
        components[TransformComponent::class.java]?.setEulerAngles(EulerAngles(x, y, z))
    }

    fun Entity.scale(s: Float) = scale(Vec3(s, s, s))
    fun Entity.scale(s: Vec3) {
        components[TransformComponent::class.java]?.setScaleVector(Vector3(s.x, s.y, s.z))
    }

    fun safe(what: String, f: () -> Unit) = try { f() } catch (e: Exception) { Log.e("Kumade", "$what 失败", e) }
}
