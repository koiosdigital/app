import UIKit
import Security
import Capacitor

class MainViewController: CAPBridgeViewController {

    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(KoiosVault())
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        // Native edge-swipe back, driven by the SPA's history entries
        webView?.allowsBackForwardNavigationGestures = true
        disableForwardGesture()
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        // WebKit may (re)create its edge recognizers after viewDidLoad
        disableForwardGesture()
    }

    // allowsBackForwardNavigationGestures has no back-only mode; kill the
    // right-edge (forward) recognizer so back can't be undone by a swipe
    private func disableForwardGesture() {
        for recognizer in webView?.gestureRecognizers ?? [] {
            if let edge = recognizer as? UIScreenEdgePanGestureRecognizer, edge.edges == .right {
                edge.isEnabled = false
            }
        }
    }

}

@objc(KoiosVault)
final class KoiosVault: CAPPlugin, CAPBridgedPlugin {
    let identifier = "KoiosVault"
    let jsName = "KoiosVault"
    let pluginMethods = ["get", "set", "remove", "updatesEnabled"].compactMap {
        CAPPluginMethod(name: $0, returnType: CAPPluginReturnPromise)
    }
    private let keys: Set<String> = [
        "access_token", "refresh_token", "id_token", "vestaboard_access_token",
        "vestaboard_refresh_token", "vestaboard_expires_at", "vestaboard_email"
    ]

    @objc func updatesEnabled(_ call: CAPPluginCall) {
        let config = bridge?.config.getPluginConfig("LiveUpdate")
        let enabled = !(config?.getString("publicKey") ?? "").isEmpty &&
            config?.getString("autoUpdateStrategy") == "background"
        call.resolve(["enabled": enabled])
    }

    private func query(_ call: CAPPluginCall) -> [String: Any]? {
        guard let key = call.getString("key"), keys.contains(key) else {
            call.reject("Invalid credential name")
            return nil
        }
        let service = bridge?.config.serverURL.host == "localhost"
            ? "net.koiosdigital.app.credentials" : "net.koiosdigital.app.credentials.dev"
        return [kSecClass as String: kSecClassGenericPassword,
                kSecAttrService as String: service,
                kSecAttrAccount as String: key]
    }

    @objc func get(_ call: CAPPluginCall) {
        guard var q = query(call) else { return }
        q[kSecReturnData as String] = true
        var item: CFTypeRef?
        let status = SecItemCopyMatching(q as CFDictionary, &item)
        if status == errSecItemNotFound { call.resolve(["value": NSNull()]); return }
        guard status == errSecSuccess, let bytes = item as? Data,
              let value = String(data: bytes, encoding: .utf8) else {
            call.reject("Keychain read failed (\(status))")
            return
        }
        call.resolve(["value": value])
    }

    @objc func set(_ call: CAPPluginCall) {
        guard let q = query(call) else { return }
        guard let value = call.getString("value") else { call.reject("Missing value"); return }
        let attrs: [String: Any] = [
            kSecAttrAccessible as String: kSecAttrAccessibleWhenUnlockedThisDeviceOnly,
            kSecValueData as String: Data(value.utf8)
        ]
        var status = SecItemUpdate(q as CFDictionary, attrs as CFDictionary)
        if status == errSecItemNotFound {
            status = SecItemAdd(q.merging(attrs) { _, new in new } as CFDictionary, nil)
        }
        guard status == errSecSuccess else { call.reject("Keychain write failed (\(status))"); return }
        call.resolve()
    }

    @objc func remove(_ call: CAPPluginCall) {
        guard let q = query(call) else { return }
        let status = SecItemDelete(q as CFDictionary)
        guard status == errSecSuccess || status == errSecItemNotFound else {
            call.reject("Keychain delete failed (\(status))")
            return
        }
        call.resolve()
    }
}
