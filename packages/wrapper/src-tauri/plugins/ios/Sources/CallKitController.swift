import AVFoundation
import CallKit
import Foundation

struct CallInfo: Decodable {
  let title: String
  let subtitle: String
  let muted: Bool
  let deafened: Bool
  let startedAt: Double
}

final class CallKitController: NSObject, CXProviderDelegate {
  private let provider: CXProvider
  private let controller = CXCallController()
  private let emit: (String) -> Void
  private var callId: UUID?
  private var latest: CallInfo?
  private var webMuted = false
  private var endedByWeb = Set<UUID>()

  init(emit: @escaping (String) -> Void) {
    self.emit = emit

    let configuration = CXProviderConfiguration()

    configuration.supportsVideo = true
    configuration.maximumCallGroups = 1
    configuration.maximumCallsPerCallGroup = 1
    configuration.supportedHandleTypes = [.generic]
    configuration.includesCallsInRecents = false

    provider = CXProvider(configuration: configuration)

    super.init()

    provider.setDelegate(self, queue: nil)
  }

  func start(_ info: CallInfo) {
    if callId != nil {
      update(info)

      return
    }

    let id = UUID()

    callId = id
    latest = info
    webMuted = info.muted

    let action = CXStartCallAction(
      call: id,
      handle: CXHandle(type: .generic, value: info.title)
    )

    controller.request(CXTransaction(action: action)) { [weak self] error in
      guard error != nil, let self = self, self.callId == id else { return }

      self.callId = nil
      self.latest = nil
    }
  }

  func update(_ info: CallInfo) {
    guard let id = callId else {
      start(info)

      return
    }

    latest = info
    provider.reportCall(with: id, updated: Self.callUpdate(info))

    guard info.muted != webMuted else { return }

    webMuted = info.muted

    let action = CXSetMutedCallAction(call: id, muted: info.muted)

    controller.request(CXTransaction(action: action)) { _ in }
  }

  func stop() {
    guard let id = callId else { return }

    callId = nil
    latest = nil
    endedByWeb.insert(id)

    let action = CXEndCallAction(call: id)

    controller.request(CXTransaction(action: action)) { [weak self] error in
      guard error != nil, let self = self else { return }

      self.endedByWeb.remove(id)
      self.provider.reportCall(with: id, endedAt: nil, reason: .remoteEnded)
    }
  }

  func providerDidReset(_ provider: CXProvider) {
    guard callId != nil else { return }

    callId = nil
    latest = nil
    emit("leave")
  }

  func provider(_ provider: CXProvider, perform action: CXStartCallAction) {
    Self.configureAudioSession()
    action.fulfill()

    guard action.callUUID == callId, let info = latest else { return }

    let connectedAt = Date(timeIntervalSince1970: info.startedAt / 1000)

    provider.reportOutgoingCall(with: action.callUUID, connectedAt: connectedAt)
    provider.reportCall(with: action.callUUID, updated: Self.callUpdate(info))
  }

  func provider(_ provider: CXProvider, perform action: CXSetMutedCallAction) {
    action.fulfill()

    guard action.callUUID == callId, action.isMuted != webMuted else { return }

    webMuted = action.isMuted
    emit("mute")
  }

  func provider(_ provider: CXProvider, perform action: CXSetHeldCallAction) {
    action.fulfill()
  }

  func provider(_ provider: CXProvider, perform action: CXEndCallAction) {
    action.fulfill()

    if endedByWeb.remove(action.callUUID) != nil { return }

    guard action.callUUID == callId else { return }

    callId = nil
    latest = nil
    emit("leave")
  }

  private static func callUpdate(_ info: CallInfo) -> CXCallUpdate {
    let update = CXCallUpdate()

    update.remoteHandle = CXHandle(type: .generic, value: info.title)

    update.localizedCallerName =
      info.subtitle.isEmpty ? info.title : "\(info.title) · \(info.subtitle)"

    update.hasVideo = false
    update.supportsHolding = false
    update.supportsGrouping = false
    update.supportsUngrouping = false
    update.supportsDTMF = false

    return update
  }

  private static func configureAudioSession() {
    var options: AVAudioSession.CategoryOptions = [.defaultToSpeaker]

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
}
