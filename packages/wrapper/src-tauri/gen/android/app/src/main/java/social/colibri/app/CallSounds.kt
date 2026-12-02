package social.colibri.app

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioManager
import android.media.SoundPool
import android.util.Base64
import java.io.File

object CallSounds {
  private var callPool: SoundPool? = null
  private var notificationPool: SoundPool? = null
  private val callIds = mutableMapOf<String, Int>()
  private val notificationIds = mutableMapOf<String, Int>()
  private val pendingPlays = mutableMapOf<Int, Pair<SoundPool, Float>>()

  private fun file(context: Context, name: String) =
    File(File(context.cacheDir, "sounds").apply { mkdirs() }, "${name.filter { it.isLetterOrDigit() || it == '-' || it == '_' }}.mp3")

  fun has(context: Context, name: String) = file(context, name).exists()

  fun store(context: Context, name: String, base64: String) {
    file(context, name).writeBytes(Base64.decode(base64, Base64.DEFAULT))
    callIds.remove(name)
    notificationIds.remove(name)
  }

  private fun pool(usage: Int): SoundPool =
    SoundPool.Builder()
      .setMaxStreams(4)
      .setAudioAttributes(
        AudioAttributes.Builder()
          .setUsage(usage)
          .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
          .build()
      )
      .build()
      .also { created ->
        created.setOnLoadCompleteListener { loaded, id, status ->
          val volume = pendingPlays.remove(id)?.second
          if (status == 0 && volume != null) loaded.play(id, volume, volume, 1, 0, 1f)
        }
      }

  private fun playFromPool(target: SoundPool, ids: MutableMap<String, Int>, name: String, sound: File, volume: Float) {
    val existing = ids[name]
    if (existing != null) {
      target.play(existing, volume, volume, 1, 0, 1f)
      return
    }
    val id = target.load(sound.path, 1)
    ids[name] = id
    pendingPlays[id] = target to volume
  }

  fun play(context: Context, name: String, volume: Float = 1f) {
    val level = volume.coerceIn(0f, 1f)
    if (level <= 0f) return
    val sound = file(context, name)
    if (!sound.exists()) return
    val audio = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager
    if (audio.ringerMode != AudioManager.RINGER_MODE_NORMAL) return
    if (CallService.inCall) {
      val target = callPool ?: pool(AudioAttributes.USAGE_VOICE_COMMUNICATION).also { callPool = it }
      playFromPool(target, callIds, name, sound, level)
      return
    }
    val target = notificationPool ?: pool(AudioAttributes.USAGE_NOTIFICATION).also { notificationPool = it }
    playFromPool(target, notificationIds, name, sound, level)
  }
}
