import Foundation
import AppKit
import PDFKit
import Vision

// Preserve the position of each text fragment when the PDF stores columns separately.
// Coordinates stay inside the local importer and never enter the ledger.
struct Fragment: Encodable {
    let left: CGFloat
    let right: CGFloat
    let y: CGFloat
    let text: String
}

// Read a single file from stdin. No file names or merchant credentials are needed.
func recognise(_ image: CGImage) throws -> String {
    guard image.width * image.height < 32_000_000 else { exit(3) }
    let request = VNRecognizeTextRequest()
    request.recognitionLevel = .accurate
    request.recognitionLanguages = ["en-IN", "en-US"]
    request.usesLanguageCorrection = false
    try VNImageRequestHandler(cgImage: image).perform([request])
    let boxes = (request.results ?? []).sorted { $0.boundingBox.midY > $1.boundingBox.midY }
    var rows: [[VNRecognizedTextObservation]] = []
    for box in boxes {
        if let last = rows.last?.first, abs(last.boundingBox.midY-box.boundingBox.midY) < min(last.boundingBox.height, box.boundingBox.height)*0.6 {
            rows[rows.count-1].append(box)
        } else { rows.append([box]) }
    }
    return rows.map { row in row.sorted { $0.boundingBox.minX < $1.boundingBox.minX }
        .compactMap { $0.topCandidates(1).first?.string }.joined(separator: "\t") }.joined(separator: "\n")
}

let data = FileHandle.standardInput.readDataToEndOfFile()
guard data.count <= 10_485_760 else { exit(2) }
if data.starts(with: Data("%PDF-".utf8)) {
    guard let doc = PDFDocument(data: data), !doc.isLocked, doc.allowsCopying, doc.pageCount <= 30 else { exit(3) }
    if CommandLine.arguments.contains("--layout") {
        var pages: [[Fragment]] = []
        for i in 0..<doc.pageCount {
            autoreleasepool {
                guard let page = doc.page(at: i),
                      let selection = page.selection(for: page.bounds(for: .mediaBox)) else { exit(3) }
                let lines = selection.selectionsByLine()
                guard lines.count <= 2000 else { exit(3) }
                pages.append(lines.compactMap { line in
                    let bounds = line.bounds(for: page)
                    guard let text = line.string?.trimmingCharacters(in: .whitespacesAndNewlines),
                          !text.isEmpty else { return nil }
                    return Fragment(left: bounds.minX, right: bounds.maxX, y: bounds.midY, text: text)
                })
            }
        }
        let encoded = try JSONEncoder().encode(pages)
        guard encoded.count <= 2 * 1024 * 1024 else { exit(3) }
        FileHandle.standardOutput.write(encoded)
        exit(0)
    }
    for i in 0..<doc.pageCount {
        try autoreleasepool {
            guard let page = doc.page(at: i) else { return }
            if let text = page.string, text.count > 40, !CommandLine.arguments.contains("--ocr") {
                print(text)
            } else if let image = page.thumbnail(of: NSSize(width: 1800, height: 2400), for: .mediaBox)
                .cgImage(forProposedRect: nil, context: nil, hints: nil) {
                print(try recognise(image))
            }
        }
    }
} else {
    guard let source=CGImageSourceCreateWithData(data as CFData,nil),
        let image=CGImageSourceCreateThumbnailAtIndex(source,0,[
            kCGImageSourceCreateThumbnailFromImageAlways:true, kCGImageSourceCreateThumbnailWithTransform:true,
            kCGImageSourceThumbnailMaxPixelSize:4096] as CFDictionary) else { exit(3) }
    print(try recognise(image))
}
