import AppKit

@MainActor
final class TideLauncher: NSObject, NSApplicationDelegate {
    private let desktop = URL(fileURLWithPath: "/Applications/ChatGPT.app", isDirectory: true)
    private let service = FileManager.default.homeDirectoryForCurrentUser
        .appendingPathComponent("Library/Services/TideAtelier.app", isDirectory: true)

    private var isRunning: Bool {
        NSRunningApplication.runningApplications(withBundleIdentifier: "com.openai.codex")
            .contains { !$0.isTerminated && $0.bundleURL?.path == desktop.path }
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        Task { @MainActor in
            defer { NSApp.terminate(nil) }
            do {
                guard Bundle(url: desktop)?.bundleIdentifier == "com.openai.codex" else {
                    throw CocoaError(.fileNoSuchFile, userInfo: [NSFilePathErrorKey: desktop.path])
                }
                // Reopening a running app must not replace its renderer, timer or audio.
                if isRunning {
                    try await reopen()
                    return
                }
                let (code, message) = try await startTheme()
                if code != 0 {
                    if isRunning && message.contains("ChatGPT 已运行") {
                        try await reopen()
                    } else {
                        report(message)
                    }
                }
            } catch {
                report(error.localizedDescription)
            }
        }
    }

    private func reopen() async throws {
        let options = NSWorkspace.OpenConfiguration()
        options.activates = true
        options.createsNewApplicationInstance = false
        _ = try await NSWorkspace.shared.openApplication(at: desktop, configuration: options)
    }

    private func startTheme() async throws -> (Int32, String) {
        let manager = FileManager.default
        let candidates = [desktop.path + "/Contents/Resources/node", "/opt/homebrew/bin/node", "/usr/local/bin/node"]
        guard let bundle = Bundle(url: service), bundle.bundleIdentifier == "local.staratelier.chatgpt-service",
              let resources = bundle.resourceURL, let node = candidates.first(where: manager.isExecutableFile(atPath:)) else {
            throw CocoaError(.fileNoSuchFile, userInfo: [NSFilePathErrorKey: service.path])
        }
        let process = Process(), output = Pipe()
        process.executableURL = URL(fileURLWithPath: node)
        process.arguments = [resources.appendingPathComponent("scripts/atelier.mjs").path, "start"]
        let allowed = ["HOME","USER","LOGNAME","SHELL","TMPDIR","LANG","LC_ALL","LC_CTYPE","SSH_AUTH_SOCK","__CF_USER_TEXT_ENCODING"]
        var env = ProcessInfo.processInfo.environment.filter { allowed.contains($0.key) }
        env["PATH"] = "/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
        process.environment = env
        process.currentDirectoryURL = resources
        process.standardInput = FileHandle.nullDevice
        process.standardOutput = output
        process.standardError = output
        try process.run()
        return await Task.detached {
            let bytes = output.fileHandleForReading.readDataToEndOfFile()
            process.waitUntilExit()
            return (process.terminationStatus, String(decoding: bytes, as: UTF8.self).trimmingCharacters(in: .whitespacesAndNewlines))
        }.value
    }

    private func report(_ detail: String) {
        let alert = NSAlert()
        alert.messageText = "未能打开 ChatGPT 星潮"
        alert.informativeText = detail + "\n\n请检查 ChatGPT 和星潮菜单服务是否已安装。仍可从「应用程序」打开原版 ChatGPT。"
        alert.addButton(withTitle: "知道了")
        NSApp.activate(ignoringOtherApps: true)
        alert.runModal()
    }
}

let launcher = TideLauncher()
let app = NSApplication.shared
app.delegate = launcher
app.run()
