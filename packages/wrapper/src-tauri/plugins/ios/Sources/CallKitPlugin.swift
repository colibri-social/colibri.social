import Tauri
import UIKit
import WebKit

class CallKitPlugin: Plugin, WKScriptMessageHandler {
  private weak var trackedWebView: WKWebView?

  private lazy var router = CallAudioRouter { [weak self] json in
    self?.pushRoutes(json)
  }

  private lazy var calls = CallKitController(router: router) { [weak self] action in
    self?.dispatch(action)
  }

  private let sounds = NativeSoundPlayer()

  private static let handlerName = "colibriCall"

  private static let bridgeSource = """
    (function () {
      var post = function (message) {
        window.webkit.messageHandlers.colibriCall.postMessage(message);
      };
      var stored = new Set();
      var routes = '[]';
      window.__colibriCallRoutes = function (json) {
        routes = json;
        window.dispatchEvent(new CustomEvent('colibri-call-route'));
      };
      window.__colibriCall = {
        start: function (json) { post({ kind: 'start', info: json }); },
        update: function (json) { post({ kind: 'update', info: json }); },
        stop: function () { post({ kind: 'stop' }); },
        routes: function () { return routes; },
        refreshRoutes: function () { post({ kind: 'routes' }); },
        setRoute: function (id) { post({ kind: 'setRoute', id: id }); },
        hasSound: function (name) { return stored.has(name); },
        storeSound: function (name, base64) {
          stored.add(name);
          post({ kind: 'storeSound', name: name, data: base64 });
        },
        playSound: function (name) { post({ kind: 'playSound', name: name, volume: 1 }); },
        playSoundAt: function (name, volume) {
          post({ kind: 'playSound', name: name, volume: volume });
        }
      };
    })();
    """

  override func load(webview: WKWebView) {
    trackedWebView = webview

    let content = webview.configuration.userContentController

    content.add(self, name: Self.handlerName)

    content.addUserScript(
      WKUserScript(
        source: Self.bridgeSource,
        injectionTime: .atDocumentStart,
        forMainFrameOnly: true
      ))

    webview.evaluateJavaScript(Self.bridgeSource, completionHandler: nil)
  }

  func userContentController(
    _ userContentController: WKUserContentController, didReceive message: WKScriptMessage
  ) {
    guard let body = message.body as? [String: Any],
      let kind = body["kind"] as? String
    else { return }

    if kind == "stop" {
      calls.stop()

      return
    }

    if kind == "routes" {
      pushRoutes(router.routesJson())

      return
    }

    if kind == "setRoute" {
      guard let id = body["id"] as? String else { return }

      router.select(id)

      return
    }

    if kind == "storeSound" {
      guard let name = body["name"] as? String, let data = body["data"] as? String
      else { return }

      sounds.store(name: name, base64: data)

      return
    }

    if kind == "playSound" {
      guard let name = body["name"] as? String else { return }

      let volume = (body["volume"] as? NSNumber)?.floatValue ?? 1

      sounds.play(name: name, volume: volume)

      return
    }

    guard let json = body["info"] as? String,
      let data = json.data(using: .utf8),
      let info = try? JSONDecoder().decode(CallInfo.self, from: data)
    else { return }

    if kind == "start" {
      calls.start(info)
    } else if kind == "update" {
      calls.update(info)
    }
  }

  private func pushRoutes(_ json: String) {
    guard let data = try? JSONSerialization.data(withJSONObject: [json]),
      let literal = String(data: data, encoding: .utf8)
    else { return }

    let script = "window.__colibriCallRoutes && window.__colibriCallRoutes(\(literal)[0]);"

    trackedWebView?.evaluateJavaScript(script, completionHandler: nil)
  }

  private func dispatch(_ action: String) {
    let script =
      "window.dispatchEvent(new CustomEvent('colibri-call-action', { detail: '\(action)' }));"

    trackedWebView?.evaluateJavaScript(script, completionHandler: nil)
  }
}

@_cdecl("init_plugin_call_kit")
func initCallKitPlugin() -> Plugin {
  return CallKitPlugin()
}
