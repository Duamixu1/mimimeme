package com.huozhan.kumade.stage

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Path
import android.graphics.Shader
import com.huozhan.kumade.tour.TourStore
import com.pico.spatial.core.ecs.resource.TextureResource

/** 立体猫出画后露出的衬纸，按展品生成一次。原作贴图保留在前层。 */
internal fun galleryMat(white: Boolean): TextureResource? = try {
    val w = if (white) 512 else 600
    val paper = Bitmap.createBitmap(w, 800, Bitmap.Config.ARGB_8888)
    val c = Canvas(paper)
    val p = Paint(Paint.ANTI_ALIAS_FLAG)
    val colors = if (white) intArrayOf(0xff486b62.toInt(), 0xff284941.toInt(), 0xff102f2d.toInt())
        else intArrayOf(0xffbf5430.toInt(), 0xff942d1b.toInt(), 0xff581b18.toInt())
    p.shader = LinearGradient(0f, 0f, 0f, 800f, colors, null, Shader.TileMode.CLAMP)
    c.drawPaint(p)
    p.shader = null
    p.style = Paint.Style.STROKE
    p.strokeWidth = 2f
    p.color = 0x99f7cf83.toInt()
    c.drawRect(18f, 18f, w - 18f, 782f, p)
    c.drawRect(24f, 24f, w - 24f, 776f, p)
    c.clipRect(25f, 25f, w - 25f, 775f)
    if (white) {
        // 月下的两枝细竹，给蝴蝶和猫的视线留出中间的空隙。
        p.style = Paint.Style.FILL
        p.color = 0x35fff2c0
        c.drawCircle(332f, 170f, 93f, p)
        p.color = 0x740e3029
        val leaf = Path().apply {
            moveTo(0f, 0f)
            quadTo(36f, -22f, 98f, 14f)
            quadTo(52f, 4f, 0f, 0f)
        }
        for (i in 0..1) {
            c.save()
            c.translate(if (i == 0) 14f else 520f, if (i == 0) 72f else 280f)
            if (i == 1) c.scale(-0.76f, 0.76f)
            c.rotate(27f)
            repeat(4) { j ->
                p.strokeWidth = 5f - j
                c.drawLine(0f, 0f, 55f, 0f, p)
                c.translate(55f, 0f)
                c.rotate(7f)
                for (a in listOf(-58f, 28f, 62f)) {
                    c.save()
                    c.rotate(a + 3 * j)
                    c.drawPath(leaf, p)
                    c.restore()
                }
            }
            c.restore()
        }
    } else {
        // 放射状烫金线呼应海报中的圆环。
        c.translate(w / 2f, 456f)
        p.color = 0x43ffd077
        for (r in listOf(162f, 171f, 252f, 259f)) c.drawCircle(0f, 0f, r, p)
        repeat(48) { i ->
            c.rotate(7.5f)
            c.drawLine(0f, 178f, 0f, if (i % 2 == 0) 545f else 244f, p)
            if (i % 2 == 1) c.drawCircle(0f, 277f, 4.2f, p)
        }
    }
    TextureResource.create(paper)
} catch (e: Exception) {
    TourStore.log("画框衬纸使用底色 ${e.message}")
    null
}
