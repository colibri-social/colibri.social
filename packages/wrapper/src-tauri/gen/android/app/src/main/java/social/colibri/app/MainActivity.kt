package social.colibri.app

import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.media.AudioManager
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.view.MotionEvent
import android.view.inputmethod.InputMethodManager
import android.webkit.JavascriptInterface
import android.webkit.WebView
import androidx.activity.OnBackPressedCallback
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.core.graphics.Insets
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsAnimationCompat
import androidx.core.view.WindowInsetsCompat
import androidx.webkit.ScriptHandler
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import org.json.JSONException
import org.json.JSONObject

class MainActivity : TauriActivity() {
  private val handler = Handler(Looper.getMainLooper())
  private var lastBars: Insets = Insets.NONE
  private var lastNavButtons = false
  private var lastImeBottom: Int = -1
  private var committedImeBottom: Int = -1
  private var imeAnimating = false
  private var imeFrom: Int = 0
  private var barsScriptHandler: ScriptHandler? = null
  private var motionScriptHandler: ScriptHandler? = null
  private var pendingOpenCall = false
  @Volatile private var pendingLaunchTap = ""
  private var webView: WebView? = null
  private val frameRate by lazy { FrameRateBoost(this, handler) }

  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge(
      statusBarStyle = SystemBarStyle.dark(Color.TRANSPARENT),
      navigationBarStyle = SystemBarStyle.dark(Color.TRANSPARENT)
    )
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      window.isNavigationBarContrastEnforced = false
    }
    WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG)
    super.onCreate(savedInstanceState)
    pendingOpenCall = intent?.action == CallService.ACTION_OPEN_CALL
    pendingLaunchTap = intent?.let(::launchTapOf) ?: ""
  }

  private fun launchTapOf(intent: Intent): String? {
    if (intent.action != Intent.ACTION_MAIN) return null
    if (intent.getIntExtra("NotificationId", Int.MIN_VALUE) == Int.MIN_VALUE) return null
    val notification = intent.getStringExtra("LocalNotficationObject") ?: return null
    return try {
      JSONObject()
        .put("actionId", intent.getStringExtra("NotificationUserAction") ?: JSONObject.NULL)
        .put("notification", JSONObject(notification))
        .toString()
    } catch (_: JSONException) {
      null
    }
  }

  override fun onResume() {
    super.onResume()
    NotificationTray.activityResumed = true
    CallService.refresh(this)
    webView?.let(::registerMotionScript)
    webView?.evaluateJavascript(
      "window.dispatchEvent(new CustomEvent('colibri-mark-read-pending'));",
      null
    )
  }

  override fun onPause() {
    NotificationTray.activityResumed = false
    super.onPause()
  }

  override fun onNewIntent(intent: Intent) {
    setIntent(intent)
    super.onNewIntent(intent)
    if (intent.action == CallService.ACTION_OPEN_CALL) CallEvents.dispatch("open")
  }

  override fun dispatchTouchEvent(event: MotionEvent): Boolean {
    frameRate.onTouch(event)
    return super.dispatchTouchEvent(event)
  }

  override fun onWebViewCreate(webView: WebView) {
    this.webView = webView
    frameRate.attach(webView)
    CallEvents.attach(webView)
    CallAudioRoutes.onChange = CallEvents::routesChanged
    webView.addJavascriptInterface(CallBridge(), "__colibriCall")
    webView.addJavascriptInterface(WindowBridge(), "__colibriWindow")
    webView.addJavascriptInterface(HapticsBridge(webView), "__colibriHaptics")
    webView.addJavascriptInterface(
      NotificationActionsBridge(),
      "__colibriNotificationActions"
    )
    ReceiveFiles(this, webView).attach()
    registerBackHandler(webView)
    registerMotionScript(webView)
    if (pendingOpenCall) {
      pendingOpenCall = false
      handler.postDelayed({ CallEvents.dispatch("open") }, 1500L)
    }
    ViewCompat.setOnApplyWindowInsetsListener(webView) { _, insets ->
      val bars = insets.getInsets(
        WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout()
      )
      lastBars = bars
      lastNavButtons = insets.getInsets(WindowInsetsCompat.Type.tappableElement()).bottom > 0
      registerBarsScript(webView, bars)
      lastImeBottom = insets.getInsets(WindowInsetsCompat.Type.ime()).bottom
      if (!imeAnimating && lastImeBottom != committedImeBottom) {
        dispatchKeyboard(webView, lastImeBottom)
      }
      insets
    }
    ViewCompat.setWindowInsetsAnimationCallback(webView, object :
      WindowInsetsAnimationCompat.Callback(WindowInsetsAnimationCompat.Callback.DISPATCH_MODE_STOP) {
      override fun onPrepare(animation: WindowInsetsAnimationCompat) {
        if ((animation.typeMask and WindowInsetsCompat.Type.ime()) == 0) return
        imeAnimating = true
        imeFrom = maxOf(committedImeBottom, 0)
      }

      override fun onStart(
        animation: WindowInsetsAnimationCompat,
        bounds: WindowInsetsAnimationCompat.BoundsCompat
      ): WindowInsetsAnimationCompat.BoundsCompat {
        if ((animation.typeMask and WindowInsetsCompat.Type.ime()) != 0) {
          dispatchKeyboardStart(webView, imeFrom, maxOf(lastImeBottom, 0))
        }
        return bounds
      }

      override fun onProgress(
        insets: WindowInsetsCompat,
        runningAnimations: MutableList<WindowInsetsAnimationCompat>
      ): WindowInsetsCompat {
        if (!imeAnimating) return insets
        val imeBottom = insets.getInsets(WindowInsetsCompat.Type.ime()).bottom
        dispatchKeyboardProgress(webView, imeBottom)
        return insets
      }

      override fun onEnd(animation: WindowInsetsAnimationCompat) {
        if ((animation.typeMask and WindowInsetsCompat.Type.ime()) == 0) return
        imeAnimating = false
        dispatchKeyboard(webView, maxOf(lastImeBottom, 0))
      }
    })
    ViewCompat.requestApplyInsets(webView)
    for (delay in longArrayOf(250L, 750L, 1500L, 3000L)) {
      handler.postDelayed({
        registerBarsScript(webView, lastBars)
        if (!imeAnimating) dispatchKeyboard(webView, maxOf(lastImeBottom, 0))
      }, delay)
    }
  }

  private fun registerBackHandler(webView: WebView) {
    val callback = object : OnBackPressedCallback(true) {
      override fun handleOnBackPressed() {
        if (webView.canGoBack()) {
          webView.goBack()
          return
        }
        webView.evaluateJavascript(
          "window.__colibriBack ? window.__colibriBack() : false"
        ) { handled ->
          if (handled == "true") return@evaluateJavascript
          isEnabled = false
          onBackPressedDispatcher.onBackPressed()
          isEnabled = true
        }
      }
    }
    onBackPressedDispatcher.addCallback(this, callback)
  }

  private fun px(webView: WebView, value: Int): Float =
    value / webView.resources.displayMetrics.density

  private fun dispatchKeyboardStart(webView: WebView, from: Int, to: Int) {
    val safeBottom = if (to > 0) 0f else px(webView, lastBars.bottom)
    webView.evaluateJavascript(
      "document.documentElement.style.setProperty('--safe-area-bottom', '${safeBottom}px');" +
        "window.dispatchEvent(new CustomEvent('colibri-safe-area-change'));" +
        "window.dispatchEvent(new CustomEvent('colibri-keyboard-progress', { detail: { phase: 'start', from: ${px(webView, from)}, to: ${px(webView, to)} } }));",
      null
    )
  }

  private fun dispatchKeyboardProgress(webView: WebView, imeBottom: Int) {
    webView.evaluateJavascript(
      "window.dispatchEvent(new CustomEvent('colibri-keyboard-progress', { detail: { phase: 'progress', inset: ${px(webView, imeBottom)} } }));",
      null
    )
  }

  private fun dispatchKeyboard(webView: WebView, imeBottom: Int) {
    committedImeBottom = imeBottom
    val bottom = px(webView, imeBottom)
    val safeBottom = if (imeBottom > 0) 0f else px(webView, lastBars.bottom)
    webView.evaluateJavascript(
      "document.documentElement.style.setProperty('--keyboard-inset', '${bottom}px');" +
        "document.documentElement.style.setProperty('--safe-area-bottom', '${safeBottom}px');" +
        "window.dispatchEvent(new CustomEvent('colibri-safe-area-change'));" +
        "window.dispatchEvent(new CustomEvent('colibri-keyboard-inset', { detail: $bottom }));",
      null
    )
  }

  private fun registerBarsScript(webView: WebView, bars: Insets) {
    val script = """
      (function () {
        var s = document.documentElement.style;
        s.setProperty('--safe-area-top', '${px(webView, bars.top)}px');
        s.setProperty('--safe-area-bottom', '${if (lastImeBottom > 0) 0f else px(webView, bars.bottom)}px');
        s.setProperty('--safe-area-left', '${px(webView, bars.left)}px');
        s.setProperty('--safe-area-right', '${px(webView, bars.right)}px');
        if ($lastNavButtons) document.documentElement.dataset.navButtons = '';
        else delete document.documentElement.dataset.navButtons;
        window.dispatchEvent(new CustomEvent('colibri-safe-area-change'));
      })();
    """.trimIndent()
    if (WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
      barsScriptHandler?.remove()
      barsScriptHandler = WebViewCompat.addDocumentStartJavaScript(webView, script, setOf("*"))
    }
    webView.evaluateJavascript(script, null)
  }

  private fun animatorDurationScale(): Float {
    val scale = Settings.Global.getFloat(
      contentResolver,
      Settings.Global.ANIMATOR_DURATION_SCALE,
      1f
    )
    return if (scale.isFinite() && scale >= 0f) scale else 1f
  }

  private fun registerMotionScript(webView: WebView) {
    val scale = animatorDurationScale()
    val script = """
      (function () {
        var root = document.documentElement;
        var scale = $scale;
        var systemReduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
        root.style.setProperty('--motion-scale', String(scale));
        root.setAttribute('data-motion-scale', String(scale));
        if (scale === 0) root.setAttribute('data-reduced-motion', 'true');
        else if (!systemReduce) root.removeAttribute('data-reduced-motion');
        window.dispatchEvent(new CustomEvent('colibri-motion-scale', { detail: scale }));
      })();
    """.trimIndent()
    if (WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
      motionScriptHandler?.remove()
      motionScriptHandler = WebViewCompat.addDocumentStartJavaScript(webView, script, setOf("*"))
    }
    webView.evaluateJavascript(script, null)
  }

  private fun applyLightBars(light: Boolean) {
    val controller = WindowCompat.getInsetsController(window, window.decorView)
    controller.isAppearanceLightStatusBars = light
    controller.isAppearanceLightNavigationBars = light
  }

  private inner class WindowBridge {
    @JavascriptInterface
    fun setLightBars(light: Boolean) {
      handler.post { applyLightBars(light) }
    }

    @JavascriptInterface
    fun restartInput() {
      handler.post {
        val view = webView ?: return@post
        getSystemService(InputMethodManager::class.java)?.restartInput(view)
      }
    }
  }

  private inner class NotificationActionsBridge {
    @JavascriptInterface
    fun pendingMarkRead(): String = PendingMarkRead.peek(this@MainActivity)

    @JavascriptInterface
    fun ackMarkRead(channelUri: String) {
      PendingMarkRead.ack(this@MainActivity, channelUri)
    }

    @JavascriptInterface
    fun takeLaunchTap(): String = synchronized(this@MainActivity) {
      val tap = pendingLaunchTap
      pendingLaunchTap = ""
      tap
    }
  }

  private fun audioManager() = getSystemService(Context.AUDIO_SERVICE) as AudioManager

  private inner class CallBridge {
    @JavascriptInterface
    fun start(json: String) {
      handler.post { CallService.start(this@MainActivity, json) }
    }

    @JavascriptInterface
    fun update(json: String) {
      handler.post { CallService.update(this@MainActivity, json) }
    }

    @JavascriptInterface
    fun stop() {
      handler.post { CallService.stop(this@MainActivity) }
    }

    @JavascriptInterface
    fun routes(): String {
      if (!CallService.inCall) return "[]"

      return CallAudioRoutes.list(audioManager())
    }

    @JavascriptInterface
    fun setRoute(id: String) {
      handler.post {
        if (CallService.inCall) CallAudioRoutes.select(audioManager(), id)
      }
    }

    @JavascriptInterface
    fun hasSound(name: String): Boolean = CallSounds.has(this@MainActivity, name)

    @JavascriptInterface
    fun storeSound(name: String, base64: String) {
      CallSounds.store(this@MainActivity, name, base64)
    }

    @JavascriptInterface
    fun playSound(name: String) {
      handler.post { CallSounds.play(this@MainActivity, name) }
    }

    @JavascriptInterface
    fun playSoundAt(name: String, volume: Double) {
      handler.post { CallSounds.play(this@MainActivity, name, volume.toFloat()) }
    }
  }
}
