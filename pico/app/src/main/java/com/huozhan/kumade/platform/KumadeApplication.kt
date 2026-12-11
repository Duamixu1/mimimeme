package com.huozhan.kumade.platform

import android.app.Application
import com.huozhan.kumade.mainApp
import com.huozhan.kumade.tour.TourStore
import com.pico.spatial.ui.foundation.dsl.launch
import com.pico.spatial.ui.platform.stub.SpatialLaunchActivity

class KumadeApplication : Application() {
    override fun onCreate() {
        super.onCreate()
        TourStore.init(this)
        DebugCommandReceiver.registerIfDebuggable(this)
        launch(::mainApp)
    }
}

class LaunchActivity : SpatialLaunchActivity()
