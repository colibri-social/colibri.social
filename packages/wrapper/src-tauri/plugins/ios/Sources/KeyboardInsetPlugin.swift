import SwiftRs
import Tauri
import UIKit
import WebKit

class KeyboardInsetPlugin: Plugin {
  private weak var trackedWebView: WKWebView?
  private weak var trackedScrollView: UIScrollView?
  private let probeView = UIView(frame: CGRect(x: 0, y: 0, width: 1, height: 1))
  private var lastDispatchedInset: CGFloat = -1
  private var isResettingScroll = false
  private var oneWayLatency: CFTimeInterval = 0.004
  private let keyboardTracker = UIView()
  private var resyncGeneration = 0

  private static let bridgeSource = """
    window.__colibriKeyboardInset = function (inset, duration, mass, stiffness, damping, velocity, latency) {
      window.dispatchEvent(new CustomEvent('colibri-keyboard-inset', {
        detail: {
          inset: inset,
          duration: duration,
          mass: mass,
          stiffness: stiffness,
          damping: damping,
          velocity: velocity,
          latency: latency,
          at: performance.now()
        }
      }));
    };
    """

  override func load(webview: WKWebView) {
    trackedWebView = webview
    webview.scrollView.isScrollEnabled = false
    webview.scrollView.bounces = false
    trackedScrollView = webview.scrollView
    webview.scrollView.addObserver(
      self, forKeyPath: #keyPath(UIScrollView.contentOffset), options: [.new], context: nil)
    webview.addObserver(self, forKeyPath: #keyPath(UIView.bounds), options: [.new], context: nil)

    probeView.isUserInteractionEnabled = false
    probeView.backgroundColor = .clear
    webview.superview?.addSubview(probeView)
    attachKeyboardTracker()
    hideAccessoryBar(in: webview)

    webview.configuration.userContentController.addUserScript(
      WKUserScript(
        source: Self.bridgeSource,
        injectionTime: .atDocumentStart,
        forMainFrameOnly: true
      ))

    NotificationCenter.default.addObserver(
      self,
      selector: #selector(handleKeyboardFrameChange(_:)),
      name: UIResponder.keyboardWillChangeFrameNotification,
      object: nil
    )

    NotificationCenter.default.addObserver(
      self,
      selector: #selector(handleKeyboardFrameSettled(_:)),
      name: UIResponder.keyboardDidChangeFrameNotification,
      object: nil
    )
  }

  private func hideAccessoryBar(in webview: WKWebView) {
    guard
      let content = webview.scrollView.subviews.first(where: {
        NSStringFromClass(type(of: $0)).hasPrefix("WKContent")
      })
    else { return }

    let base: AnyClass = type(of: content)
    let name = "\(NSStringFromClass(base))_ColibriNoAccessory"

    if let existing = NSClassFromString(name) {
      object_setClass(content, existing)

      return
    }

    let selector = #selector(getter: UIResponder.inputAccessoryView)
    let block: @convention(block) (AnyObject) -> UIView? = { _ in nil }

    guard let method = class_getInstanceMethod(UIView.self, selector),
      let subclass = objc_allocateClassPair(base, name, 0)
    else { return }

    class_addMethod(
      subclass, selector, imp_implementationWithBlock(block),
      method_getTypeEncoding(method))

    objc_registerClassPair(subclass)
    object_setClass(content, subclass)
  }

  deinit {
    NotificationCenter.default.removeObserver(self)
    trackedScrollView?.removeObserver(self, forKeyPath: #keyPath(UIScrollView.contentOffset))
    trackedWebView?.removeObserver(self, forKeyPath: #keyPath(UIView.bounds))
  }

  override func observeValue(
    forKeyPath keyPath: String?, of object: Any?, change: [NSKeyValueChangeKey: Any]?,
    context: UnsafeMutableRawPointer?
  ) {
    if keyPath == #keyPath(UIView.bounds), object as? WKWebView === trackedWebView {
      resyncAfterResize()
      return
    }

    guard !isResettingScroll,
      keyPath == #keyPath(UIScrollView.contentOffset),
      let scrollView = object as? UIScrollView,
      scrollView.contentOffset != .zero
    else { return }
    isResettingScroll = true
    scrollView.contentOffset = .zero
    isResettingScroll = false
  }

  private func overlap(for endFrame: CGRect) -> CGFloat? {
    guard let webView = trackedWebView,
      let superview = webView.superview,
      webView.window != nil
    else { return nil }

    let fullBounds = superview.bounds
    let keyboardFrameInSuperview =
      webView.window?.windowScene.map { superview.convert(endFrame, from: $0.screen.coordinateSpace) }
      ?? superview.convert(endFrame, from: nil)
    let overlayOwnsKeyboard = webView.window?.rootViewController?.presentedViewController != nil

    return overlayOwnsKeyboard || endFrame.height <= 0
      ? 0
      : min(
        fullBounds.height,
        max(0, fullBounds.maxY - keyboardFrameInSuperview.minY)
      )
  }

  private func attachKeyboardTracker() {
    guard let superview = trackedWebView?.superview, keyboardTracker.superview !== superview
    else { return }

    keyboardTracker.removeFromSuperview()
    keyboardTracker.isUserInteractionEnabled = false
    keyboardTracker.isHidden = true
    keyboardTracker.translatesAutoresizingMaskIntoConstraints = false
    superview.addSubview(keyboardTracker)

    let guide = superview.keyboardLayoutGuide

    if #available(iOS 17.0, *) {
      guide.usesBottomSafeArea = false
    }

    NSLayoutConstraint.activate([
      keyboardTracker.leadingAnchor.constraint(equalTo: superview.leadingAnchor),
      keyboardTracker.widthAnchor.constraint(equalToConstant: 1),
      keyboardTracker.heightAnchor.constraint(equalToConstant: 1),
      keyboardTracker.bottomAnchor.constraint(equalTo: guide.topAnchor),
    ])
  }

  private func liveOverlap() -> CGFloat? {
    guard let webView = trackedWebView,
      let superview = webView.superview,
      webView.window != nil
    else { return nil }

    attachKeyboardTracker()

    if webView.window?.rootViewController?.presentedViewController != nil { return 0 }

    let bounds = superview.bounds
    let covered = min(bounds.height, max(0, bounds.maxY - keyboardTracker.frame.maxY))

    if #available(iOS 17.0, *) { return covered }

    return covered <= superview.safeAreaInsets.bottom + 1 ? 0 : covered
  }

  private func resyncAfterResize() {
    resyncGeneration += 1

    let generation = resyncGeneration

    for delay in [0.3, 1.0] {
      DispatchQueue.main.asyncAfter(deadline: .now() + delay) { [weak self] in
        guard let self = self,
          generation == self.resyncGeneration,
          let overlap = self.liveOverlap()
        else { return }

        self.dispatch(
          overlap, duration: 0, mass: 0, stiffness: 0, damping: 0, velocity: 0, force: true)
      }
    }
  }

  @objc private func handleKeyboardFrameSettled(_ notification: Notification) {
    guard let overlap = liveOverlap() else { return }

    dispatch(overlap, duration: 0, mass: 0, stiffness: 0, damping: 0, velocity: 0)
  }

  @objc private func handleKeyboardFrameChange(_ notification: Notification) {
    guard let webView = trackedWebView,
      let superview = webView.superview,
      let userInfo = notification.userInfo,
      let endFrameValue = userInfo[UIResponder.keyboardFrameEndUserInfoKey] as? NSValue
    else { return }

    let endFrame = endFrameValue.cgRectValue

    guard let overlap = overlap(for: endFrame) else { return }

    if probeView.superview !== superview {
      probeView.removeFromSuperview()
      superview.addSubview(probeView)
    }

    probeView.layer.removeAllAnimations()
    probeView.frame = CGRect(x: 0, y: overlap, width: 1, height: 1)

    let reported =
      (userInfo[UIResponder.keyboardAnimationDurationUserInfoKey] as? NSNumber)?.doubleValue ?? 0.25
    var duration = max(reported, 0.05)
    var mass = 0.0
    var stiffness = 0.0
    var damping = 0.0
    var velocity = 0.0

    if let spring = probeView.layer.animation(forKey: "position") as? CASpringAnimation {
      duration = max(spring.duration, 0.05)
      mass = Double(spring.mass)
      stiffness = Double(spring.stiffness)
      damping = Double(spring.damping)
      velocity = Double(spring.initialVelocity)
    }

    probeView.layer.removeAllAnimations()

    dispatch(
      overlap,
      duration: duration,
      mass: mass,
      stiffness: stiffness,
      damping: damping,
      velocity: velocity
    )
  }

  private func dispatch(
    _ value: CGFloat, duration: Double, mass: Double, stiffness: Double, damping: Double,
    velocity: Double, force: Bool = false
  ) {
    let rounded = (value * 100).rounded() / 100
    if rounded == lastDispatchedInset && !force { return }
    lastDispatchedInset = rounded

    var script = "window.__colibriKeyboardInset && window.__colibriKeyboardInset("
    script += String(Double(rounded)) + ", "
    script += String(duration * 1000) + ", "
    script += String(mass) + ", "
    script += String(stiffness) + ", "
    script += String(damping) + ", "
    script += String(velocity) + ", "
    script += String(oneWayLatency * 1000) + ");"

    let sentAt = CACurrentMediaTime()
    trackedWebView?.evaluateJavaScript(script) { [weak self] _, _ in
      guard let self = self else { return }
      let sample = max(0.0005, min((CACurrentMediaTime() - sentAt) / 2, 0.05))
      self.oneWayLatency = self.oneWayLatency * 0.7 + sample * 0.3
    }
  }
}

@_cdecl("init_plugin_keyboard_inset")
func initPlugin() -> Plugin {
  return KeyboardInsetPlugin()
}
