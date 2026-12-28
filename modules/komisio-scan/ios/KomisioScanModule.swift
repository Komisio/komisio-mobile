import ExpoModulesCore
import AVFoundation
import UIKit

public final class KomisioScanModule: Module {
  public func definition() -> ModuleDefinition {
    Name("KomisioScan")
    AsyncFunction("analyze") { (uri: String) async throws -> String in
      guard let url = URL(string: uri), url.isFileURL,
            let cache = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask).first,
            url.resolvingSymlinksInPath().path.hasPrefix(cache.resolvingSymlinksInPath().path + "/")
      else { throw ScanError.invalidClip }
      return try await analyzeClip(url)
    }
  }
}

private enum ScanError: Error { case invalidClip }

private struct Frames: Encodable { let seconds: Double; let images: [String] }

// A small monochrome preview lets us compare edge contrast within each time window.
private func contrast(_ image: CGImage) -> Int {
  let n = 96
  var pixels = [UInt8](repeating: 0, count: n*n)
  pixels.withUnsafeMutableBytes { raw in
    let ctx = CGContext(data: raw.baseAddress, width: n, height: n, bitsPerComponent: 8,
                        bytesPerRow: n, space: CGColorSpaceCreateDeviceGray(), bitmapInfo: 0)
    ctx?.draw(image, in: CGRect(x: 0, y: 0, width: n, height: n))
  }
  var total = 0
  for y in 12..<84 {
    for x in 12..<84 {
      let i = y*n+x
      total += abs(2*Int(pixels[i]) - Int(pixels[i-1]) - Int(pixels[i+1]))
      total += abs(2*Int(pixels[i]) - Int(pixels[i-n]) - Int(pixels[i+n]))
    }
  }
  return total
}

private func analyzeClip(_ url: URL) async throws -> String {
  let asset = AVURLAsset(url: url)
  let seconds = try await asset.load(.duration).seconds
  guard seconds.isFinite, seconds > 0, seconds < 12 else { throw ScanError.invalidClip }
  let generator = AVAssetImageGenerator(asset: asset)
  generator.appliesPreferredTrackTransform = true
  generator.maximumSize = CGSize(width: 1440, height: 1440)
  generator.requestedTimeToleranceBefore = CMTime(seconds: 0.08, preferredTimescale: 600)
  generator.requestedTimeToleranceAfter = generator.requestedTimeToleranceBefore
  var frames = [CGImage]()
  let windows = min(3,max(1,Int(ceil(seconds / 3))))
  for window in 0..<windows {
    var best: CGImage?
    var score = -1
    for fraction in [0.23, 0.48, 0.69, 0.85] {
      let t = seconds * (Double(window) + fraction) / Double(windows)
      let time = CMTime(seconds: t, preferredTimescale: 600)
      guard let frame = try? await generator.image(at: time).image else { continue }
      let quality = contrast(frame)
      if quality > score { score = quality; best = frame }
    }
    if let best { frames.append(best) }
  }
  var images = [String]()
  for frame in frames {
    let image = UIImage(cgImage: frame)
    for quality: CGFloat in [0.86, 0.72, 0.55, 0.38] {
      if let data = image.jpegData(compressionQuality: quality), data.count <= 524288 {
        images.append(data.base64EncodedString())
        break
      }
    }
  }
  guard !images.isEmpty else { throw ScanError.invalidClip }
  return String(decoding: try JSONEncoder().encode(Frames(seconds: seconds, images: images)), as: UTF8.self)
}
