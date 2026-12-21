# Põe a MainViewController.swift (gesto de voltar do iPhone) entre os arquivos
# compilados do alvo App. Roda no CI, num Mac, depois do patch-ios.mjs. Usa a
# gem xcodeproj, que vem junto com o CocoaPods. Pode rodar de novo.
require "xcodeproj"

projeto = Xcodeproj::Project.open(File.join(__dir__, "..", "ios", "App", "App.xcodeproj"))
alvo = projeto.targets.find { |t| t.name == "App" } or abort("alvo App não encontrado")
grupo = projeto.main_group["App"] or abort("grupo App não encontrado")

arquivo = "MainViewController.swift"
if grupo.files.none? { |f| f.path == arquivo }
  ref = grupo.new_reference(arquivo)
  alvo.source_build_phase.add_file_reference(ref)
  projeto.save
end
puts "ok #{arquivo} no projeto"
