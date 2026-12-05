import AVFoundation
import UIKit

final class CallAudioRouter {
  private static let speaker = "speaker"
  private static let earpiece = "earpiece"

  private static let externalKinds: [AVAudioSession.Port: String] = [
    .bluetoothHFP: "bluetooth",
    .bluetoothLE: "bluetooth",
    .headsetMic: "wired",
    .usbAudio: "usb",
    .carAudio: "car",
  ]

  private let changed: (String) -> Void
  private var speakerPreferred = true
  private var observer: NSObjectProtocol?

  init(changed: @escaping (String) -> Void) {
    self.changed = changed

    observer = NotificationCenter.default.addObserver(
      forName: AVAudioSession.routeChangeNotification,
      object: nil,
      queue: .main
    ) { [weak self] _ in
      guard let self = self else { return }

      self.changed(self.routesJson())
    }
  }

  deinit {
    if let observer = observer {
      NotificationCenter.default.removeObserver(observer)
    }
  }

  func configure() {
    var options: AVAudioSession.CategoryOptions = speakerPreferred ? [.defaultToSpeaker] : []

    if #available(iOS 26.0, *) {
      options.insert(.allowBluetoothHFP)
    } else {
      options.insert(.allowBluetooth)
    }

    try? AVAudioSession.sharedInstance().setCategory(
      .playAndRecord,
      mode: .voiceChat,
      options: options
    )
  }

  func reset() {
    speakerPreferred = true
  }

  private func activeId(_ session: AVAudioSession) -> String? {
    switch session.currentRoute.outputs.first?.portType {
    case .builtInSpeaker:
      return Self.speaker
    case .builtInReceiver:
      return Self.earpiece
    default:
      return session.currentRoute.inputs.first?.uid
    }
  }

  private static func route(id: String, kind: String, name: String?, active: Bool)
    -> [String: Any]
  {
    return [
      "id": id,
      "kind": kind,
      "name": name ?? NSNull(),
      "active": active,
    ]
  }

  func routesJson() -> String {
    let session = AVAudioSession.sharedInstance()
    let active = activeId(session)
    var routes: [[String: Any]] = []

    routes.append(Self.route(id: Self.speaker, kind: Self.speaker, name: nil, active: active == Self.speaker))

    if UIDevice.current.userInterfaceIdiom == .phone {
      routes.append(
        Self.route(id: Self.earpiece, kind: Self.earpiece, name: nil, active: active == Self.earpiece))
    }

    for port in session.availableInputs ?? [] {
      guard let kind = Self.externalKinds[port.portType] else { continue }

      routes.append(Self.route(id: port.uid, kind: kind, name: port.portName, active: active == port.uid))
    }

    guard let data = try? JSONSerialization.data(withJSONObject: routes),
      let json = String(data: data, encoding: .utf8)
    else { return "[]" }

    return json
  }

  private func builtInMic(_ session: AVAudioSession) -> AVAudioSessionPortDescription? {
    return session.availableInputs?.first { $0.portType == .builtInMic }
  }

  func select(_ id: String) {
    let session = AVAudioSession.sharedInstance()

    switch id {
    case Self.speaker:
      speakerPreferred = true
      configure()
      try? session.setPreferredInput(builtInMic(session))
      try? session.overrideOutputAudioPort(.speaker)
    case Self.earpiece:
      speakerPreferred = false
      configure()
      try? session.setPreferredInput(builtInMic(session))
      try? session.overrideOutputAudioPort(.none)
    default:
      guard let port = session.availableInputs?.first(where: { $0.uid == id }) else { return }

      try? session.overrideOutputAudioPort(.none)
      try? session.setPreferredInput(port)
    }

    changed(routesJson())
  }
}
