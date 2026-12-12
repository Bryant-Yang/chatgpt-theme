import AppKit

typealias Tile = [String:Any]
let manager = FileManager.default
#if DOCK_TEST
let home = manager.temporaryDirectory.appendingPathComponent(UUID().uuidString)
#else
let home = manager.homeDirectoryForCurrentUser
#endif
let launcher = home.appendingPathComponent("Applications/ChatGPT 星潮.app", isDirectory: true)
let desktop = URL(fileURLWithPath: "/Applications/ChatGPT.app", isDirectory: true)
let support = home.appendingPathComponent("Library/Application Support/TideAtelier")
let original = support.appendingPathComponent("OriginalDockTile.plist")
let automatic = support.appendingPathComponent("AutomaticDockPin.plist")
let domain = "com.apple.dock" as CFString
let key = "persistent-apps" as CFString

func fail(_ message: String) -> Never {
    FileHandle.standardError.write(Data((message+"\n").utf8))
    exit(1)
}

func pointsTo(_ tile: Tile, _ app: URL) -> Bool {
    guard let data = tile["tile-data"] as? Tile, let file = data["file-data"] as? Tile,
          let raw = file["_CFURLString"] as? String else { return false }
    return URL(string: raw)?.path == app.path || raw == app.path
}

#if !DOCK_TEST
@MainActor
func apps() -> [Tile] {
    guard CFPreferencesAppSynchronize(domain),
          let list = CFPreferencesCopyAppValue(key,domain) as? [Tile] else {
        fail("无法读取 Dock 固定项，未修改。")
    }
    return list
}

@MainActor
func apply(_ after: [Tile], replacing before: [Tile]) {
    guard (apps() as NSArray).isEqual(to:before) else { fail("Dock 刚发生变化，请重试。") }
    CFPreferencesSetAppValue(key,after as CFArray,domain)
    guard (apps() as NSArray).isEqual(to:after) else { fail("Dock 未能确认变更。") }
    for app in NSRunningApplication.runningApplications(withBundleIdentifier:"com.apple.dock")
        where app.executableURL?.path == "/System/Library/CoreServices/Dock.app/Contents/MacOS/Dock" {
        app.terminate()
    }
}

func isDesktop(_ pid: pid_t) -> Bool {
    guard kill(pid,0) == 0, let app = NSRunningApplication(processIdentifier:pid) else { return false }
    return !app.isTerminated && app.bundleIdentifier == "com.openai.codex" && app.bundleURL?.path == desktop.path
}
#endif

func nativeTile() throws -> Tile {
    let backup = try Data(contentsOf:original)
    guard let tile = try PropertyListSerialization.propertyList(from:backup,format:nil) as? Tile,
          pointsTo(tile,desktop) else { fail("原版固定项备份不匹配，未修改 Dock。") }
    return tile
}

func launcherTile(guid: Int) throws -> Tile {
    guard Bundle(url:launcher)?.bundleIdentifier == "local.staratelier.chatgpt-launcher" else {
        fail("未找到星潮启动器，保留原版固定项。")
    }
    return ["GUID":guid, "tile-type":"file-tile", "tile-data":[
        "book":try launcher.bookmarkData(options:.suitableForBookmarkFile),
        "file-data":["_CFURLString":launcher.absoluteString,"_CFURLStringType":15],
        "bundle-identifier":"local.staratelier.chatgpt-launcher",
        "file-label":"ChatGPT 星潮", "file-type":41
    ] as Tile]
}

// A managed tile follows a drag. A newly pinned app has a different GUID.
// A late exit from an older session must never take over a newer session.
struct DockPin: Codable {
    let guid: Int
    var pid: pid_t?

    func save() throws {
        try PropertyListEncoder().encode(self).write(to:automatic,options:.atomic)
    }

    func index(in list: [Tile]) -> Int? {
        let matches = list.indices.filter { pointsTo(list[$0],desktop) || pointsTo(list[$0],launcher) }
        guard matches.count == 1, let index = matches.first, list[index]["GUID"] as? Int == guid else { return nil }
        return index
    }
}

@discardableResult
@MainActor
func handoff(_ pid: pid_t, entering: Bool) throws -> Bool {
    guard manager.fileExists(atPath:automatic.path) else { return false }
    var pin = try PropertyListDecoder().decode(DockPin.self,from:Data(contentsOf:automatic))
    guard entering ? isDesktop(pid) : (pin.pid == pid && !isDesktop(pid)) else { return false }
    let before = apps()
    guard let index = pin.index(in:before) else { return false }
    var after = before
    if entering {
        if pointsTo(before[index],launcher) {
            after[index] = try nativeTile()
            after[index]["GUID"] = pin.guid
        }
        pin.pid = pid
    } else {
        guard pointsTo(before[index],desktop) else { return false }
        after[index] = try launcherTile(guid:pin.guid)
        pin.pid = nil
    }
    try pin.save()
    if !(after as NSArray).isEqual(to:before) { apply(after,replacing:before) }
    return true
}

// Never restore an entire Dock snapshot. Keep edits, reordering and other pins intact.
@MainActor
func change(_ action: String) throws {
    let before = apps()
    var after = before
    let pin = before.firstIndex { pointsTo($0,launcher) }
    let native = before.firstIndex { pointsTo($0,desktop) }
    if action == "auto" {
        guard let pin, native == nil, let guid = before[pin]["GUID"] as? Int else {
            fail("请先用 replace 将原版固定项换成星潮，并只保留这一个入口。")
        }
        _ = try nativeTile()
        try DockPin(guid:guid).save()
        print("已为当前星潮固定项启用自动切换。")
        return
    }
    if manager.fileExists(atPath:automatic.path) { try manager.removeItem(at:automatic) }
    switch action {
    case "restore":
        guard let pin else { print("已停用自动切换，保留当前 Dock。"); return }
        if native != nil {
            after.remove(at:pin)
        } else {
            after[pin] = try nativeTile()
        }
    case "replace", "beside":
        guard pin == nil else { print("Dock 已固定星潮入口。"); return }
        guard let native else { fail("未找到原版固定项，未修改 Dock。") }
        let tile = try launcherTile(guid:Int.random(in:1...Int(Int32.max)))
        let backup = try PropertyListSerialization.data(fromPropertyList:before[native],format:.binary,options:0)
        try backup.write(to:original,options:.atomic)
        guard try Data(contentsOf:original) == backup else { fail("未能验证备份，未修改 Dock。") }
        if action == "replace" { after[native] = tile }
        else { after.insert(tile,at:native+1) }
    default:
        fail("无效的 Dock 操作。")
    }
    apply(after,replacing:before)
    print(action == "restore" ? "已还原 Dock 入口。" : "已固定 ChatGPT 星潮。")
}

@MainActor
func locked(_ operation: () throws -> Void) throws {
    try manager.createDirectory(at:support,withIntermediateDirectories:true,attributes:[.posixPermissions:0o700])
    let fd = open(support.path,O_RDONLY | O_DIRECTORY | O_NOFOLLOW)
    guard fd >= 0 else { fail("无法打开星潮设置目录。") }
    defer { close(fd) }
    guard flock(fd,LOCK_EX) == 0 else { fail("无法锁定星潮设置目录。") }
    try operation()
}

// Bridge a session opened before the controller update. Subsequent launches
// already have a child-process exit notification and need no watcher.
@MainActor
func watch(_ pid: pid_t) throws {
    guard isDesktop(pid) else { fail("没有找到对应的 ChatGPT 进程。") }
    let ended = DispatchSemaphore(value:0)
    let source = DispatchSource.makeProcessSource(identifier:pid,eventMask:.exit,queue:.global())
    source.setEventHandler { @Sendable in ended.signal() }
    source.setRegistrationHandler { @Sendable in if kill(pid,0) != 0 { ended.signal() } }
    source.activate()
    defer { source.cancel() }
    var switched = false
    try locked { switched = try handoff(pid,entering:true) }
    guard switched else { return }
    ended.wait()
    try locked { _ = try handoff(pid,entering:false) }
}

#if !DOCK_TEST
do {
    let args = CommandLine.arguments
    if args.count == 2 && ["auto","restore","replace","beside"].contains(args[1]) {
        try locked { try change(args[1]) }
    } else if args.count == 3, ["enter","leave","watch"].contains(args[1]), let pid = pid_t(args[2]), pid > 1 {
        if args[1] == "watch" { try watch(pid) }
        else { try locked { _ = try handoff(pid,entering:args[1]=="enter") } }
    } else {
        fail("用法：swift launcher/dock.swift auto|replace|beside|restore")
    }
} catch { fail(error.localizedDescription) }
#endif
