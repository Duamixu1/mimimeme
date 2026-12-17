package com.huozhan.kumade.lab

import android.content.Context
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import com.pico.spatial.ui.foundation.dsl.SpatialAppScope

/** 实验入口只在调试包注册。 */
internal object Lab {
    const val visible = false
    fun register(scope: SpatialAppScope) = Unit
    @Composable fun Entry(enabled: Boolean) = Unit
    @Composable fun Panel(modifier: Modifier) = Unit
    fun preview(context: Context, arg: String?) = Unit
}
