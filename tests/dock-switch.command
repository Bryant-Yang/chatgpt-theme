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
@MainActor func apps() -> [Tile] { items }
@MainActor func apply(_ after:[Tile], replacing before:[Tile]) {
    precondition((items as NSArray).isEqual(to:before))
    items = after
    writes += 1
}
@MainActor func isDesktop(_ pid:pid_t) -> Bool {
    pid == runningPID && (pid == 123 || pid == 456 || kill(pid,0) == 0)
}

defer { try? manager.removeItem(at:home) }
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
items=[star,other]
try change("auto")
let child=Process()
child.executableURL=URL(fileURLWithPath:"/bin/sleep")
child.arguments=["0.45"]
try child.run()
runningPID=child.processIdentifier
try watch(runningPID)
child.waitUntilExit()
precondition(writes==6 && pointsTo(items[0],launcher) && items[0]["GUID"] as? Int == guid)
try change("restore")
precondition((items as NSArray).isEqual(to:[originalTile,other]))
print("PASS: opt-in, native metadata, duplicate/stale events, reorder, unpin, re-pin, manual restore and one-shot exit")
SWIFT
/usr/bin/swiftc -swift-version 6 -D DOCK_TEST "$dir/main.swift" -o "$dir/test"
"$dir/test"
