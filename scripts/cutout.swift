// Recorta o carro da foto usando o "subject lifting" do Vision (macOS 14+).
// Saída: PNG em escala de cinza do mesmo tamanho da entrada (branco = carro).
// Uso: swift scripts/cutout.swift <entrada.png> <saida-alpha.png>
import AppKit
import CoreImage
import Foundation
import UniformTypeIdentifiers
import Vision

let args = CommandLine.arguments
guard args.count == 3 else {
  FileHandle.standardError.write("uso: cutout.swift <in.png> <out-alpha.png>\n".data(using: .utf8)!)
  exit(1)
}
let inURL = URL(fileURLWithPath: args[1])
let outURL = URL(fileURLWithPath: args[2])
try? FileManager.default.createDirectory(at: outURL.deletingLastPathComponent(), withIntermediateDirectories: true)

guard let ciInput = CIImage(contentsOf: inURL) else { fatalError("não consegui ler \(inURL.path)") }
let handler = VNImageRequestHandler(ciImage: ciInput)
let request = VNGenerateForegroundInstanceMaskRequest()
try handler.perform([request])
guard let obs = request.results?.first else { fatalError("nenhum objeto encontrado") }
print("instâncias encontradas: \(obs.allInstances.count)")

let maskBuffer = try obs.generateScaledMaskForImage(forInstances: obs.allInstances, from: handler)
let mask = CIImage(cvPixelBuffer: maskBuffer)
print("máscara: \(Int(mask.extent.width))x\(Int(mask.extent.height)) / entrada: \(Int(ciInput.extent.width))x\(Int(ciInput.extent.height))")

let ctx = CIContext()
let gray = CGColorSpace(name: CGColorSpace.linearGray)!
try ctx.writePNGRepresentation(of: mask, to: outURL, format: .L8, colorSpace: gray)
print("ok -> \(outURL.path)")
