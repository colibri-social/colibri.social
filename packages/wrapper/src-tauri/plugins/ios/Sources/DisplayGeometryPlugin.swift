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
  private var hingePartiallyOpen: Bool?

  private static let bridgeSource = """
    window.__colibriDisplayGeometry = function (geometry) {
      window.__colibriDisplayGeometryLast = geometry;
      window.dispatchEvent(new CustomEvent('colibri-display-geometry', { detail: geometry }));
    };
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
          UIHingeInteraction { [weak self] _, update in
            self?.hingeChanged(update.hinge?.status)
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

    matchBackdrop()
    schedule()
  }

  private func matchBackdrop() {
    guard let webview = trackedWebView, let color = webview.underPageBackgroundColor else { return }

    webview.isOpaque = false
    webview.backgroundColor = color
    webview.scrollView.backgroundColor = color

    var ancestor = webview.superview

    while let view = ancestor {
      view.backgroundColor = color
      ancestor = view.superview
    }

    webview.window?.backgroundColor = color
  }

  @available(iOS 27.1, *)
  private func hingeChanged(_ status: UIHinge.Status?) {
    switch status {
    case .partiallyOpen:
      hingePartiallyOpen = true
    case .closed, .fullyOpen:
      hingePartiallyOpen = false
    default:
      hingePartiallyOpen = nil
    }

    schedule()

    for delay in [0.3, 1.0] {
      DispatchQueue.main.asyncAfter(deadline: .now() + delay) { [weak self] in
        self?.schedule()
      }
    }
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

    let partiallyOpen = hingePartiallyOpen

    return MainActor.assumeIsolated {
      webview.reservedRegions(kind: .division, options: .includeInactive).filter { region in
        partiallyOpen ?? region.isActive
      }.map { region in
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

    matchBackdrop()

    let insets = webview.safeAreaInsets
    let bounds = webview.bounds
    let geometry: [String: Any] = [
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
      "occlusions": occlusions(in: webview),
      "regularWidth": webview.traitCollection.horizontalSizeClass == .regular,
    ]

    guard let data = try? JSONSerialization.data(withJSONObject: geometry, options: [.sortedKeys]),
      let payload = String(data: data, encoding: .utf8)
    else { return }

    if payload == lastPayload { return }
    lastPayload = payload

    webview.evaluateJavaScript(
      "window.__colibriDisplayGeometry && window.__colibriDisplayGeometry(\(payload));"
    )
  }
}

@_cdecl("init_plugin_display_geometry")
func initDisplayGeometryPlugin() -> Plugin {
  return DisplayGeometryPlugin()
}
