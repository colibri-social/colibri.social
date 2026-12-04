import AVFoundation
import Foundation

final class NativeSoundPlayer: NSObject, AVAudioPlayerDelegate {
  private var sounds: [String: Data] = [:]
  private var playing = Set<AVAudioPlayer>()

  func store(name: String, base64: String) {
    guard let data = Data(base64Encoded: base64) else { return }

    sounds[name] = data
  }

  func play(name: String, volume: Float) {
    guard let data = sounds[name],
      let player = try? AVAudioPlayer(data: data)
    else { return }

    Self.prepareSessionOutsideCall()

    player.delegate = self
    player.volume = max(0, min(1, volume))
    playing.insert(player)

    if !player.play() { playing.remove(player) }
  }

  func audioPlayerDidFinishPlaying(_ player: AVAudioPlayer, successfully flag: Bool) {
    playing.remove(player)
  }

  func audioPlayerDecodeErrorDidOccur(_ player: AVAudioPlayer, error: Error?) {
    playing.remove(player)
  }

  private static func prepareSessionOutsideCall() {
    let session = AVAudioSession.sharedInstance()

    guard session.category == .soloAmbient else { return }

    try? session.setCategory(.ambient, options: [.mixWithOthers])
  }
}
