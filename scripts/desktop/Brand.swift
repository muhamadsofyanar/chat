// Build local desktop icons at their target resolution, with no web fonts or network requests.
import AppKit

let base = URL(fileURLWithPath: CommandLine.arguments[1], isDirectory: true)
let icons = base.appendingPathComponent("ChatLoop.iconset")
try FileManager.default.createDirectory(at: icons, withIntermediateDirectories: true)

func render(_ size: Int) -> Data {
    let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: size, pixelsHigh: size,
        bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false,
        colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
    NSGraphicsContext.saveGraphicsState()
    let context = NSGraphicsContext(bitmapImageRep: rep)!
    NSGraphicsContext.current = context
    context.cgContext.scaleBy(x: CGFloat(size)/100, y: CGFloat(size)/100)
    let plate = NSBezierPath(roundedRect: NSMakeRect(6,6,88,88), xRadius: 21, yRadius: 21)
    NSGradient(starting: NSColor(srgbRed: 0.05, green: 0.24, blue: 0.68, alpha: 1),
               ending: NSColor(srgbRed: 0.16, green: 0.59, blue: 1, alpha: 1))!.draw(in: plate, angle: 70)
    let back = NSBezierPath(roundedRect: NSMakeRect(38,31,40,29), xRadius: 10, yRadius: 10)
    back.move(to: NSPoint(x: 62,y: 34))
    back.line(to: NSPoint(x: 74,y: 24))
    back.line(to: NSPoint(x: 74,y: 38))
    back.close()
    NSColor(srgbRed: 0.4, green: 0.92, blue: 0.95, alpha: 1).setFill()
    back.fill()
    let front = NSBezierPath(roundedRect: NSMakeRect(21,42,47,32), xRadius: 11, yRadius: 11)
    front.move(to: NSPoint(x: 26,y: 48))
    front.line(to: NSPoint(x: 26,y: 33))
    front.line(to: NSPoint(x: 41,y: 46))
    front.close()
    NSColor.white.setFill()
    front.fill()
    NSColor(srgbRed: 0.09, green: 0.39, blue: 0.86, alpha: 1).setFill()
    for i in 0..<3 {
        NSBezierPath(ovalIn: NSMakeRect(CGFloat(31+11*i),55,6,6)).fill()
    }
    NSGraphicsContext.restoreGraphicsState()
    return rep.representation(using: .png, properties: [:])!
}
var images: [Int:Data] = [:]
for dimension in [16,32,128,256,512] {
    for scale in [1,2] {
        let px = dimension * scale
        let data = images[px] ?? render(px)
        images[px] = data
        let suffix = scale == 1 ? "" : "@2x"
        try data.write(to: icons.appendingPathComponent("icon_\(dimension)x\(dimension)\(suffix).png"))
    }
}
let sizes = [16,32,48,64,128,256]
var ico = Data([0,0,1,0,UInt8(sizes.count),0])
var payload = Data()
for size in sizes {
    let png = images[size] ?? render(size)
    let n = UInt8(size % 256)
    ico.append(contentsOf: [n,n,0,0,1,0,32,0])
    for number in [png.count, 6+sizes.count*16+payload.count] {
        withUnsafeBytes(of: UInt32(number).littleEndian) { ico.append(contentsOf: $0) }
    }
    payload.append(png)
}
try (ico + payload).write(to: base.appendingPathComponent("ChatLoop.ico"))
