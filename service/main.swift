import AppKit

// Keep the entire alert and restart flow on AppKit's main actor, including
// continuations after the asynchronous Node preflight.
@MainActor
final class TideService: NSObject, NSApplicationDelegate {
    private var busy = false
    private let desktop = "/Applications/ChatGPT.app"
    private let path = "/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"

    func applicationDidFinishLaunching(_ notification: Notification) {
        NSApp.servicesProvider = self
        DispatchQueue.main.asyncAfter(deadline: .now() + 15) {
            if !self.busy { NSApp.terminate(nil) }
        }
    }

    @objc nonisolated func openTide(_ board: NSPasteboard, userData: String?, error: AutoreleasingUnsafeMutablePointer<NSString?>) {
        perform("panel")
    }

    @objc nonisolated func restoreTide(_ board: NSPasteboard, userData: String?, error: AutoreleasingUnsafeMutablePointer<NSString?>) {
        perform("remove")
    }

    // Finish the Services request before opening a modal window.
    private nonisolated func perform(_ action: String) {
        Task { @MainActor in
            guard !busy else { return }
            busy = true
            defer { NSApp.terminate(nil) }
            do {
                let (status, message) = try await run(action)
                if status == 75 && action == "panel" {
                    try await restartWithConsent()
                } else if status != 0 {
                    show("操作未完成", message)
                } else if action == "remove" && message.contains("没有运行") {
                    show("当前已是默认外观", "此窗口没有加载星潮主题。")
                }
            } catch {
                show("星潮工坊", error.localizedDescription)
            }
        }
    }

    @discardableResult private func show(_ title: String, _ text: String, confirm: Bool = false) -> Bool {
        let alert = NSAlert()
        alert.messageText = title
        alert.informativeText = text
        alert.icon = NSImage(systemSymbolName: "moon.stars.fill", accessibilityDescription: "星潮")
        if confirm {
            alert.addButton(withTitle: "重新打开并启用")
            alert.addButton(withTitle: "取消").keyEquivalent = "\u{1b}"
            alert.buttons[0].keyEquivalent = ""
            alert.buttons[0].hasDestructiveAction = true
        } else {
            alert.addButton(withTitle: "好")
        }
        NSApp.activate(ignoringOtherApps: true)
        return alert.runModal() == .alertFirstButtonReturn
    }

    private func restartWithConsent() async throws {
        let apps = NSRunningApplication.runningApplications(withBundleIdentifier: "com.openai.codex")
        guard apps.count == 1, let app = apps.first, app.bundleURL?.path == desktop else {
            show("无法确认要重新打开的窗口", "请保存工作，正常退出 ChatGPT，再从主题目录运行 start-theme.command。")
            return
        }
        guard show("重新打开 ChatGPT 并启用星潮？",
                   "本次是从普通入口启动的。请先保存工作，等所有任务完成。确认后将正常退出 ChatGPT，使用原账号重新打开并显示星潮工坊。",
                   confirm: true) else { return }
        guard app.isTerminated || app.terminate() else {
            show("未能退出 ChatGPT", "当前窗口已保留。保存工作后请再试一次。")
            return
        }
        for _ in 0..<160 {
            if app.isTerminated {
                let (code, text) = try await run("panel")
                if code != 0 { show("星潮未能启动", text) }
                return
            }
            try await Task.sleep(nanoseconds: 250_000_000)
        }
        show("已取消重新打开", "ChatGPT 仍在运行。星潮不会强制结束它。")
    }

    private func run(_ action: String) async throws -> (Int32, String) {
        let node = [desktop + "/Contents/Resources/node", "/opt/homebrew/bin/node", "/usr/local/bin/node"]
            .first { FileManager.default.isExecutableFile(atPath: $0) }
        guard let node, let resources = Bundle.main.resourceURL else {
            throw CocoaError(.fileNoSuchFile)
        }
        let proc = Process(), pipe = Pipe()
        proc.executableURL = URL(fileURLWithPath: node)
        proc.arguments = [resources.appendingPathComponent("scripts/atelier.mjs").path, action]
        var env = ProcessInfo.processInfo.environment
        env["PATH"] = path
        for key in ["NODE_OPTIONS", "NODE_PATH", "TIDE_TEST_ROOT", "ELECTRON_RUN_AS_NODE"] { env.removeValue(forKey: key) }
        proc.environment = env
        proc.currentDirectoryURL = resources
        proc.standardOutput = pipe
        proc.standardError = pipe
        proc.standardInput = FileHandle.nullDevice
        try proc.run()
        return await Task.detached {
            let data = pipe.fileHandleForReading.readDataToEndOfFile()
            proc.waitUntilExit()
            return (proc.terminationStatus, String(decoding: data, as: UTF8.self).trimmingCharacters(in: .whitespacesAndNewlines))
        }.value
    }
}

let service = TideService()
let app = NSApplication.shared
app.delegate = service
app.run()
