/* The icon in every size, out of windows/loot-split.ico's 256 picture on the rounded square a Mac uses: swift mac/icon.swift in.ico out.iconset */
import AppKit
let a = CommandLine.arguments, from = NSImage(contentsOfFile: a[1])!; try! FileManager.default.createDirectory(atPath: a[2], withIntermediateDirectories: true)
for (name, px) in [("16x16", 16), ("16x16@2x", 32), ("32x32", 32), ("32x32@2x", 64), ("128x128", 128), ("128x128@2x", 256), ("256x256", 256), ("256x256@2x", 512), ("512x512", 512), ("512x512@2x", 1024)] {
    let r = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: px, pixelsHigh: px, bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!, s = CGFloat(px)
    NSGraphicsContext.saveGraphicsState(); let g = NSGraphicsContext(bitmapImageRep: r)!; g.imageInterpolation = .high; NSGraphicsContext.current = g
    let box = NSRect(x: s * 0.098, y: s * 0.098, width: s * 0.804, height: s * 0.804); NSBezierPath(roundedRect: box, xRadius: s * 0.18, yRadius: s * 0.18).addClip()
    NSGradient(starting: NSColor(red: 0.20, green: 0.15, blue: 0.10, alpha: 1), ending: NSColor(red: 0.09, green: 0.07, blue: 0.05, alpha: 1))!.draw(in: box, angle: -90)
    from.draw(in: box.insetBy(dx: s * 0.09, dy: s * 0.09)); NSGraphicsContext.restoreGraphicsState()
    try! r.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: a[2] + "/icon_" + name + ".png"))
}
