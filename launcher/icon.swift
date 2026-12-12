import AppKit

guard CommandLine.arguments.count == 2 else {
    fputs("用法：swift launcher/icon.swift Launcher.icns\n", stderr)
    exit(2)
}

let output = URL(fileURLWithPath: CommandLine.arguments[1])
let fm = FileManager.default
let set = output.deletingLastPathComponent().appendingPathComponent(UUID().uuidString + ".iconset")
let original = NSWorkspace.shared.icon(forFile: "/Applications/ChatGPT.app")
let mint = NSColor(srgbRed: 0.58, green: 1, blue: 0.93, alpha: 1)
let ocean = NSGradient(starting: NSColor(srgbRed: 0.02, green: 0.11, blue: 0.24, alpha: 1),
                       ending: NSColor(srgbRed: 0.02, green: 0.45, blue: 0.57, alpha: 1))!

func render(_ points: Int, _ density: Int) throws -> Data {
    let pixels = points * density
    guard let bitmap = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: pixels, pixelsHigh: pixels,
        bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB,
        bytesPerRow: 0, bitsPerPixel: 0) else { throw CocoaError(.fileWriteUnknown) }
    let size = CGFloat(points)
    bitmap.size = NSSize(width: size, height: size)
    guard let context = NSGraphicsContext(bitmapImageRep: bitmap) else { throw CocoaError(.fileWriteUnknown) }
    NSGraphicsContext.saveGraphicsState()
    defer { NSGraphicsContext.restoreGraphicsState() }
    NSGraphicsContext.current = context
    context.imageInterpolation = .high
    let cg = context.cgContext
    original.draw(in: NSRect(x: 0, y: 0, width: size, height: size))
    guard (bitmap.colorAt(x: pixels / 2, y: pixels / 2)?.alphaComponent ?? 0) > 0.5 else {
        throw CocoaError(.fileReadCorruptFile)
    }

    // Use the workshop's 24-point orbit mark, keeping the badge within the icon's safe area.
    let scale = size * (pixels < 48 ? 0.44 : 0.36) / 30
    cg.translateBy(x: size * 0.955 - 27 * scale, y: size * 0.045 + 27 * scale)
    cg.scaleBy(x: scale, y: -scale)
    let badge = NSBezierPath(ovalIn: NSRect(x: -3, y: -3, width: 30, height: 30))
    ocean.draw(in: badge, angle: -55)
    mint.setStroke()
    badge.lineWidth = 0.8
    badge.stroke()
    let planet = NSBezierPath(ovalIn: NSRect(x: 4.6, y: 4.6, width: 14.8, height: 14.8))
    planet.move(to: NSPoint(x: 4.7, y: 12.7))
    for (a,b,c,d,x,y): (CGFloat,CGFloat,CGFloat,CGFloat,CGFloat,CGFloat) in [
        (2.3,14.6,1.1,16.2,1.7,17.2), (2.8,19.3,10,16.7,13.8,14.8),
        (20.2,11.6,23.4,8.2,22.4,6.7), (21.8,5.8,20.1,5.9,17.4,6.8)
    ] {
        planet.curve(to: NSPoint(x: x, y: y), controlPoint1: NSPoint(x: a, y: b), controlPoint2: NSPoint(x: c, y: d))
    }
    planet.lineWidth = pixels < 64 ? 2.4 : 1.9
    planet.lineCapStyle = .round
    planet.stroke()
    guard let png = bitmap.representation(using: .png, properties: [:]) else { throw CocoaError(.fileWriteUnknown) }
    return png
}

try fm.createDirectory(at: set, withIntermediateDirectories: true)
defer { try? fm.removeItem(at: set) }
for points in [16,32,128,256,512] {
    for scale in [1,2] {
        let name = "icon_\(points)x\(points)" + (scale == 2 ? "@2x" : "") + ".png"
        try render(points, scale).write(to: set.appendingPathComponent(name))
    }
}
let tool = Process()
tool.executableURL = URL(fileURLWithPath: "/usr/bin/iconutil")
tool.arguments = ["-c", "icns", "-o", output.path, set.path]
try tool.run()
tool.waitUntilExit()
if tool.terminationStatus != 0 { throw CocoaError(.fileWriteUnknown) }
