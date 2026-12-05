package social.colibri.app

import android.app.Activity
import android.os.Build
import android.os.Handler
import android.view.Display
import android.view.MotionEvent
import android.view.View

class FrameRateBoost(private val activity: Activity, private val handler: Handler) {
  private var target: View? = null
  private var boosted = false
  private val release = Runnable { reset() }

  private val peakMode: Display.Mode? by lazy {
    val display = currentDisplay() ?: return@lazy null
    val active = display.mode
    display.supportedModes
      .filter { it.physicalWidth == active.physicalWidth && it.physicalHeight == active.physicalHeight }
      .maxByOrNull { it.refreshRate }
  }

  fun attach(view: View) {
    target = view
  }

  fun onTouch(event: MotionEvent) {
    val mode = peakMode ?: return
    if (mode.refreshRate <= BASELINE_HZ) return
    handler.removeCallbacks(release)
    if (!boosted) boost(mode)
    when (event.actionMasked) {
      MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> handler.postDelayed(release, HOLD_MS)
    }
  }

  private fun boost(mode: Display.Mode) {
    boosted = true
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.VANILLA_ICE_CREAM) {
      target?.requestedFrameRate = mode.refreshRate
      return
    }
    setPreferredMode(mode.modeId)
  }

  private fun reset() {
    if (!boosted) return
    boosted = false
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.VANILLA_ICE_CREAM) {
      target?.requestedFrameRate = View.REQUESTED_FRAME_RATE_CATEGORY_DEFAULT
      return
    }
    setPreferredMode(0)
  }

  private fun setPreferredMode(modeId: Int) {
    val window = activity.window ?: return
    val attributes = window.attributes
    if (attributes.preferredDisplayModeId == modeId) return
    attributes.preferredDisplayModeId = modeId
    window.attributes = attributes
  }

  @Suppress("DEPRECATION")
  private fun currentDisplay(): Display? {
    return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
      activity.display
    } else {
      activity.windowManager.defaultDisplay
    }
  }

  companion object {
    private const val BASELINE_HZ = 61f
    private const val HOLD_MS = 1500L
  }
}
