package social.colibri.app

import android.content.Context
import android.media.AudioDeviceCallback
import android.media.AudioDeviceInfo
import android.media.AudioManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import org.json.JSONArray
import org.json.JSONObject

object CallAudioRoutes {
  private const val SPEAKER = "speaker"
  private const val EARPIECE = "earpiece"

  private val automaticOrder = listOf(
    AudioDeviceInfo.TYPE_BLE_HEADSET,
    AudioDeviceInfo.TYPE_BLUETOOTH_SCO,
    AudioDeviceInfo.TYPE_WIRED_HEADSET,
    AudioDeviceInfo.TYPE_WIRED_HEADPHONES,
    AudioDeviceInfo.TYPE_USB_HEADSET,
    AudioDeviceInfo.TYPE_BUILTIN_SPEAKER,
  )

  private val headsetTypes = setOf(
    AudioDeviceInfo.TYPE_BLE_HEADSET,
    AudioDeviceInfo.TYPE_BLUETOOTH_SCO,
    AudioDeviceInfo.TYPE_WIRED_HEADSET,
    AudioDeviceInfo.TYPE_WIRED_HEADPHONES,
    AudioDeviceInfo.TYPE_USB_HEADSET,
  )

  @Volatile
  private var chosen: String? = null
  private var callback: AudioDeviceCallback? = null
  var onChange: (() -> Unit)? = null

  private fun kindOf(type: Int): String? {
    return when (type) {
      AudioDeviceInfo.TYPE_BUILTIN_SPEAKER -> SPEAKER
      AudioDeviceInfo.TYPE_BUILTIN_EARPIECE -> EARPIECE
      AudioDeviceInfo.TYPE_BLUETOOTH_SCO,
      AudioDeviceInfo.TYPE_BLE_HEADSET,
      AudioDeviceInfo.TYPE_BLE_SPEAKER,
      AudioDeviceInfo.TYPE_HEARING_AID -> "bluetooth"
      AudioDeviceInfo.TYPE_WIRED_HEADSET,
      AudioDeviceInfo.TYPE_WIRED_HEADPHONES -> "wired"
      AudioDeviceInfo.TYPE_USB_HEADSET,
      AudioDeviceInfo.TYPE_USB_DEVICE -> "usb"
      else -> null
    }
  }

  private fun route(id: String, kind: String, name: String?, active: Boolean): JSONObject {
    return JSONObject()
      .put("id", id)
      .put("kind", kind)
      .put("name", name ?: JSONObject.NULL)
      .put("active", active)
  }

  private fun deviceName(device: AudioDeviceInfo, kind: String): String? {
    if (kind == SPEAKER || kind == EARPIECE) return null

    return device.productName?.toString()?.takeIf { it.isNotBlank() }
  }

  private fun legacySpeakerOn(audio: AudioManager): Boolean {
    @Suppress("DEPRECATION")
    return audio.isSpeakerphoneOn
  }

  fun list(audio: AudioManager): String {
    val routes = JSONArray()

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      val active = audio.communicationDevice?.id
      val seen = mutableSetOf<String>()

      for (device in audio.availableCommunicationDevices) {
        val kind = kindOf(device.type) ?: continue
        val id = device.id.toString()

        if (!seen.add(id)) continue

        routes.put(route(id, kind, deviceName(device, kind), device.id == active))
      }

      return routes.toString()
    }

    val speaker = legacySpeakerOn(audio)

    routes.put(route(SPEAKER, SPEAKER, null, speaker))
    routes.put(route(EARPIECE, EARPIECE, null, !speaker))

    return routes.toString()
  }

  fun select(audio: AudioManager, id: String): Boolean {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      val device = audio.availableCommunicationDevices.firstOrNull { it.id.toString() == id }
        ?: return false

      chosen = id

      return audio.setCommunicationDevice(device).also { onChange?.invoke() }
    }

    if (id != SPEAKER && id != EARPIECE) return false

    chosen = id

    @Suppress("DEPRECATION")
    audio.isSpeakerphoneOn = id == SPEAKER
    onChange?.invoke()

    return true
  }

  fun apply(audio: AudioManager) {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      val devices = audio.availableCommunicationDevices
      val picked = chosen?.let { id -> devices.firstOrNull { it.id.toString() == id } }

      val device = picked ?: automaticOrder.firstNotNullOfOrNull { type ->
        devices.firstOrNull { it.type == type }
      }

      if (picked == null) chosen = null
      if (device != null) audio.setCommunicationDevice(device)

      return
    }

    val headset = audio.getDevices(AudioManager.GET_DEVICES_OUTPUTS).any {
      it.type in headsetTypes
    }

    @Suppress("DEPRECATION")
    audio.isSpeakerphoneOn = when {
      headset -> false
      chosen != null -> chosen == SPEAKER
      else -> true
    }
  }

  fun watch(audio: AudioManager) {
    if (callback != null) return

    val watcher = object : AudioDeviceCallback() {
      override fun onAudioDevicesAdded(added: Array<out AudioDeviceInfo>) {
        if (added.any { it.type in headsetTypes }) chosen = null

        apply(audio)
        onChange?.invoke()
      }

      override fun onAudioDevicesRemoved(removed: Array<out AudioDeviceInfo>) {
        if (removed.any { it.id.toString() == chosen }) chosen = null

        apply(audio)
        onChange?.invoke()
      }
    }

    callback = watcher
    audio.registerAudioDeviceCallback(watcher, Handler(Looper.getMainLooper()))
  }

  fun unwatch(audio: AudioManager) {
    callback?.let { audio.unregisterAudioDeviceCallback(it) }
    callback = null
    chosen = null
    onChange?.invoke()
  }
}
