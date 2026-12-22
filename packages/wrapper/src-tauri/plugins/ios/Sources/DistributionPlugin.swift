import SwiftRs
import Tauri
import UIKit

#if canImport(MarketplaceKit)
  import MarketplaceKit
#endif

class DistributionPlugin: Plugin {
  @objc public func isStore(_ invoke: Invoke) {
    Task {
      invoke.resolve(["store": await Self.installedFromStore()])
    }
  }

  private static func installedFromStore() async -> Bool {
    #if canImport(MarketplaceKit)
      if #available(iOS 17.4, *) {
        guard let distributor = try? await AppDistributor.current else { return true }

        switch distributor {
        case .marketplace, .web:
          return false
        default:
          return true
        }
      }
    #endif

    return true
  }
}

@_cdecl("init_plugin_distribution")
func initDistributionPlugin() -> Plugin {
  return DistributionPlugin()
}
