import SwiftRs
import Tauri
import UIKit
import WebKit

private final class GeometryObserverView: UIView {
  var onChange: (() -> Void)?

  override func layoutSubviews() {
    super.layoutSubviews()
    onChange?()
  }

  override func safeAreaInsetsDidChange() {
    super.safeAreaInsetsDidChange()
    onChange?()
  }

  override func hitTest(_ point: CGPoint, with event: UIEvent?) -> UIView? {
    return nil
  }
}

class DisplayGeometryPlugin: Plugin {
  private weak var trackedWebView: WKWebView?
  private let observerView = GeometryObserverView(frame: .zero)
  private var lastPayload = ""
  private var pending = false

  private static let bridgeSource = """
    window.__colibriDisplayGeometry = function (geometry) {
      window.__colibriDisplayGeometryLast = geometry;
      window.dispatchEvent(new CustomEvent('colibri-display-geometry', { detail: geometry }));
    };
    window.__colibriResizeCount = 0;
    window.__colibriViewportResizeCount = 0;
    window.addEventListener('resize', function () { window.__colibriResizeCount += 1; });
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', function () { window.__colibriViewportResizeCount += 1; });
    }
    """

  private static let probeSource = """
    (function () {
      var probe = document.getElementById('__colibri-geometry-probe');
      if (!probe) {
        probe = document.createElement('div');
        probe.id = '__colibri-geometry-probe';
        probe.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
        document.documentElement.appendChild(probe);
      }
      var style = getComputedStyle(probe);
      var root = getComputedStyle(document.documentElement);
      return JSON.stringify({
        inner: [window.innerWidth, window.innerHeight],
        client: [document.documentElement.clientWidth, document.documentElement.clientHeight],
        visual: window.visualViewport ? [window.visualViewport.width, window.visualViewport.height] : null,
        resizes: window.__colibriResizeCount,
        viewportResizes: window.__colibriViewportResizeCount,
        env: [style.paddingTop, style.paddingRight, style.paddingBottom, style.paddingLeft],
        vars: ['--safe-area-top', '--safe-area-right', '--safe-area-bottom', '--safe-area-left'].map(function (name) { return root.getPropertyValue(name).trim(); }),
        agent: navigator.userAgent
      });
    })();
    """

  override func load(webview: WKWebView) {
    trackedWebView = webview

    webview.configuration.userContentController.addUserScript(
      WKUserScript(
        source: Self.bridgeSource,
        injectionTime: .atDocumentStart,
        forMainFrameOnly: true
      ))

    observerView.isUserInteractionEnabled = false
    observerView.backgroundColor = .clear
    observerView.frame = webview.bounds
    observerView.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    observerView.onChange = { [weak self] in self?.schedule() }

    if #available(iOS 26.0, *) {
      MainActor.assumeIsolated {
        observerView.cornerConfiguration = .uniformCorners(radius: .containerConcentric())
      }
    }

    webview.addSubview(observerView)

    webview.addObserver(self, forKeyPath: #keyPath(UIView.bounds), options: [.new], context: nil)
    webview.addObserver(self, forKeyPath: #keyPath(WKWebView.isLoading), options: [.new], context: nil)

    schedule()

    if #available(iOS 27.1, *) {
      MainActor.assumeIsolated {
        observerView.addInteraction(
          UIHingeInteraction { [weak self] _, _ in
            self?.schedule()
          })
      }
    }
  }

  deinit {
    trackedWebView?.removeObserver(self, forKeyPath: #keyPath(UIView.bounds))
    trackedWebView?.removeObserver(self, forKeyPath: #keyPath(WKWebView.isLoading))
  }

  override func observeValue(
    forKeyPath keyPath: String?, of object: Any?, change: [NSKeyValueChangeKey: Any]?,
    context: UnsafeMutableRawPointer?
  ) {
    if keyPath == #keyPath(WKWebView.isLoading), trackedWebView?.isLoading == false {
      lastPayload = ""
    }

    schedule()
  }

  private func schedule() {
    if pending { return }
    pending = true

    DispatchQueue.main.async { [weak self] in
      guard let self = self else { return }
      self.pending = false
      self.publish()
    }
  }

  private func creases(in webview: WKWebView) -> [[String: Double]] {
    guard #available(iOS 27.1, *) else { return [] }

    return MainActor.assumeIsolated {
      webview.reservedRegions(kind: .division).filter { $0.isActive }.map { region in
        return [
          "x": Double(region.frame.minX),
          "y": Double(region.frame.minY),
          "width": Double(region.frame.width),
          "height": Double(region.frame.height),
        ]
      }
    }
  }

  private func corners() -> [String: Double] {
    guard #available(iOS 26.0, *) else { return [:] }

    return MainActor.assumeIsolated {
      return [
        "topLeft": Double(observerView.effectiveRadius(corner: .topLeft)),
        "topRight": Double(observerView.effectiveRadius(corner: .topRight)),
        "bottomLeft": Double(observerView.effectiveRadius(corner: .bottomLeft)),
        "bottomRight": Double(observerView.effectiveRadius(corner: .bottomRight)),
      ]
    }
  }

  private func occlusions(in webview: WKWebView) -> [[String: Double]] {
    guard #available(iOS 27.1, *) else { return [] }

    return MainActor.assumeIsolated {
      webview.reservedRegions(kind: .occlusion).filter { $0.isActive }.map { region in
        return [
          "x": Double(region.frame.minX),
          "y": Double(region.frame.minY),
          "width": Double(region.frame.width),
          "height": Double(region.frame.height),
        ]
      }
    }
  }

  private func publish() {
    guard let webview = trackedWebView, webview.window != nil else { return }

    let insets = webview.safeAreaInsets
    let bounds = webview.bounds
    var geometry: [String: Any] = [
      "width": Double(bounds.width),
      "height": Double(bounds.height),
      "safeArea": [
        "top": Double(insets.top),
        "right": Double(insets.right),
        "bottom": Double(insets.bottom),
        "left": Double(insets.left),
      ],
      "creases": creases(in: webview),
      "corners": corners(),
      "regularWidth": webview.traitCollection.horizontalSizeClass == .regular,
    ]

    geometry["occlusions"] = occlusions(in: webview)

    guard let data = try? JSONSerialization.data(withJSONObject: geometry, options: [.sortedKeys]),
      let payload = String(data: data, encoding: .utf8)
    else { return }

    if payload == lastPayload { return }
    lastPayload = payload

    NSLog("[colibri-geometry] native %@", payload)

    webview.evaluateJavaScript(
      "window.__colibriDisplayGeometry && window.__colibriDisplayGeometry(\(payload));"
    ) { _, _ in
      DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) {
        webview.evaluateJavaScript(Self.probeSource) { result, _ in
          NSLog("[colibri-geometry] web %@", (result as? String) ?? "unavailable")
        }
      }
    }
  }
}

@_cdecl("init_plugin_display_geometry")
func initDisplayGeometryPlugin() -> Plugin {
  return DisplayGeometryPlugin()
}
