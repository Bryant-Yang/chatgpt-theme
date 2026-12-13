#!/bin/zsh
# Compile without the real Dock I/O. The test uses an in-memory list and a temporary home.
set -euo pipefail
cd "${0:A:h:h}"
dir=$(mktemp -d /tmp/tide-dock-tests.XXXXXX)
trap 'rm -rf "$dir"' EXIT
cat launcher/dock.swift > "$dir/main.swift"
cat >> "$dir/main.swift" <<'SWIFT'

let other:Tile = ["GUID":10,"tile-type":"file-tile"]
let originalTile:Tile = ["GUID":11,"tile-type":"file-tile","tile-data":[
    "bundle-identifier":"com.openai.codex","file-data":["_CFURLString":desktop.absoluteString],
    "dock-extra":true] as Tile]
var items = [other, originalTile]
var runningPID:pid_t = 123
var writes = 0
var reloads: [[Tile]] = []
@MainActor func apps() -> [Tile] { items }
@MainActor func apply(_ after:[Tile], replacing before:[Tile]) {
    precondition((items as NSArray).isEqual(to:before))
    if manager.fileExists(atPath:automatic.path) {
        // If the helper stops here, leave still needs the session owner.
        let pin = try! PropertyListDecoder().decode(DockPin.self,from:Data(contentsOf:automatic))
        precondition(pin.pid != nil && (runningPID == 0 || pin.pid == runningPID))
    }
    items = reloads.isEmpty ? after : reloads.removeFirst()
    writes += 1
}
@MainActor func isDesktop(_ pid:pid_t) -> Bool {
    pid == runningPID && (pid == 123 || pid == 456 || kill(pid,0) == 0)
}

defer { try? manager.removeItem(at:home) }
try manager.createDirectory(at:desktop,withIntermediateDirectories:true)
let contents = launcher.appendingPathComponent("Contents")
try manager.createDirectory(at:contents,withIntermediateDirectories:true)
let plist = try PropertyListSerialization.data(fromPropertyList:[
    "CFBundleIdentifier":"local.staratelier.chatgpt-launcher","CFBundlePackageType":"APPL"
],format:.xml,options:0)
try plist.write(to:contents.appendingPathComponent("Info.plist"))
try locked { try change("replace") }
let star = items[1]
let guid = star["GUID"] as! Int
try handoff(123,entering:true)
precondition(writes==1 && pointsTo(items[1],launcher))
try change("auto")
try handoff(456,entering:true)
precondition(writes==1)
try handoff(123,entering:true)
precondition(pointsTo(items[1],desktop) && items[1]["GUID"] as? Int == guid)
precondition((items[1]["tile-data"] as? Tile)?["dock-extra"] as? Bool == true)
try handoff(123,entering:true)
try handoff(123,entering:false)
precondition(writes==2)
runningPID=456
try handoff(456,entering:true)
try handoff(123,entering:false)
precondition(writes==2)
items.swapAt(0,1)
runningPID=0
try handoff(456,entering:false)
precondition(writes==3 && pointsTo(items[0],launcher) && items[1]["GUID"] as? Int == 10)
runningPID=123
try handoff(123,entering:true)
let active = items[0]
runningPID=0
for edited in [[other], [originalTile,other], [active,other,star]] {
    items=edited
    try handoff(123,entering:false)
    precondition(writes==4 && (items as NSArray).isEqual(to:edited))
}
items=[active,other]
try change("restore")
try handoff(123,entering:false)
precondition(writes==4 && pointsTo(items[0],desktop) && !manager.fileExists(atPath:automatic.path))

// A real, short-lived child exercises the one-off process exit notification.
@MainActor func watchShortSession() throws {
    let child=Process()
    child.executableURL=URL(fileURLWithPath:"/bin/sleep")
    child.arguments=["0.45"]
    try child.run()
    runningPID=child.processIdentifier
    try watch(runningPID)
    child.waitUntilExit()
}
items=[star,other]
try change("auto")
try watchShortSession()
precondition(writes==6 && pointsTo(items[0],launcher) && items[0]["GUID"] as? Int == guid)
try change("restore")
precondition((items as NSArray).isEqual(to:[originalTile,other]))

// An obsolete bookmark must be replaced without changing the saved tile.
func checkBookmark(_ tile:Tile, _ app:URL) throws {
    let book = (tile["tile-data"] as! Tile)["book"] as! Data
    var stale = false
    let resolved = try URL(resolvingBookmarkData:book,options:[.withoutUI,.withoutMounting],relativeTo:nil,bookmarkDataIsStale:&stale)
    precondition(!stale && resolved.resolvingSymlinksInPath().path==app.resolvingSymlinksInPath().path)
}
var oldTile = originalTile
var oldData = oldTile["tile-data"] as! Tile
oldData["book"] = try launcher.bookmarkData(options:.suitableForBookmarkFile)
oldTile["tile-data"] = oldData
items = [oldTile,other]
try change("replace")
try change("auto")
let launchTile = items[0]
let saved = try Data(contentsOf:original)
let extra:Tile = ["GUID":12,"tile-type":"file-tile"]
runningPID=123
let beforeRetry = writes
reloads = [[other,extra,launchTile]]
let entered = try handoff(123,entering:true)
precondition(entered == .confirmed && writes==beforeRetry+2 && pointsTo(items[2],desktop))
precondition((Array(items.prefix(2)) as NSArray).isEqual(to:[other,extra]))
let installed = items[2]
try checkBookmark(installed,desktop)
let unchanged = try Data(contentsOf:original)
precondition(saved == unchanged)
runningPID=0
reloads = [[installed,other,extra]]
let left = try handoff(123,entering:false)
precondition(left == .confirmed && writes==beforeRetry+4 && pointsTo(items[0],launcher))

// Even when the path already matches, Dock may have kept the wrong bookmark.
var mismatch = oldTile
mismatch["GUID"] = launchTile["GUID"]
mismatch["custom"] = "keep"
items = [other,mismatch]
reloads = [items]
runningPID=123
let beforeRepair = writes
let repaired = try handoff(123,entering:true)
precondition(repaired == .confirmed && writes==beforeRepair+2 && items[1]["custom"] as? String == "keep")
try checkBookmark(items[1],desktop)
runningPID=0
try handoff(123,entering:false)
try checkBookmark(items[1],launcher)

// A failed repair with a native pin still needs the exit notification.
items = [other,mismatch]
reloads = [items,items]
let beforeWatch = writes
try watchShortSession()
precondition(writes==beforeWatch+3 && pointsTo(items[1],launcher))
try checkBookmark(items[1],launcher)

// Respect an unpin or replacement during the reload, and stop after one retry.
runningPID=123
for changed in [[other], [other,originalTile], [other,launchTile,originalTile]] {
    items=[other,launchTile]
    reloads=[changed]
    let start = writes
    let switched = try handoff(123,entering:true)
    precondition(switched == .skipped && writes==start+1 && (items as NSArray).isEqual(to:changed))
}
items = [other,launchTile]
reloads = [items,items]
let start = writes
let switched = try handoff(123,entering:true)
let state = try PropertyListDecoder().decode(DockPin.self,from:Data(contentsOf:automatic))
precondition(switched == .skipped && writes==start+2 && state.pid==nil)
print("PASS: opt-in, metadata, stale bookmark, reload races, bounded retry, reorder, unpin, re-pin, restore and one-shot exit")
SWIFT
/usr/bin/swiftc -swift-version 6 -D DOCK_TEST "$dir/main.swift" -o "$dir/test"
TMPDIR="$dir" "$dir/test"
