# O app do relógio (Apple Watch) dentro do app do aluno — roda no CI, num Mac,
# depois do saude-ios.rb (03/12/2026, pedido do Rafael).
#
# Cria o alvo "TeimoFitRelogio" (watchOS 10+, um alvo só, SwiftUI), com os
# arquivos de ios/App/Relogio, o ícone da marca e a permissão do HealthKit
# (a sessão de treino que deixa a tela acesa e grava no Saúde), e embute no
# app do iPhone (pasta Watch do .app). Só quando o perfil do relógio existe
# (TEM_PERFIL_RELOGIO=1, ver o passo "Relógio" do workflow): sem ele o app
# sai igual, só sem o app do relógio.
#
# Usa a gem xcodeproj (a mesma dos outros scripts). Pode rodar de novo.
require "xcodeproj"
require "fileutils"
require "json"

if ENV["TEM_PERFIL_RELOGIO"] != "1"
  puts "sem o perfil do relógio: app sem o app do Apple Watch"
  exit 0
end

raiz = File.join(__dir__, "..")
ios = File.join(raiz, "ios", "App")
projeto = Xcodeproj::Project.open(File.join(ios, "App.xcodeproj"))
app = projeto.targets.find { |t| t.name == "App" } or abort("alvo App não encontrado")

relogio_id = ENV.fetch("RELOGIO_ID")
perfil = ENV.fetch("IOS_PROFILE_RELOGIO_NAME")
time = ENV.fetch("APPLE_TEAM_ID")
app_id = ENV.fetch("APP_ID")
versao = ENV.fetch("APP_VERSION_NAME", "1.0.0")
build = ENV.fetch("APP_VERSION_CODE", "1")
nome = "TeimoFitRelogio"
pasta_disco = File.join(ios, "Relogio")

# Ícone: o mesmo 1024 da marca (sem transparência), num catálogo do relógio.
icone = File.join(raiz, "..", "public", "icons", "teimofit-aluno-1024.png")
catalogo = File.join(pasta_disco, "Assets.xcassets")
conjunto = File.join(catalogo, "AppIcon.appiconset")
FileUtils.mkdir_p(conjunto)
File.write(File.join(catalogo, "Contents.json"), JSON.pretty_generate({ info: { author: "xcode", version: 1 } }))
FileUtils.cp(icone, File.join(conjunto, "AppIcon.png")) if File.exist?(icone)
File.write(File.join(conjunto, "Contents.json"), JSON.pretty_generate({
  images: [{ filename: "AppIcon.png", idiom: "universal", platform: "watchos", size: "1024x1024" }],
  info: { author: "xcode", version: 1 },
}))

# Permissões: a do HealthKit e, se o perfil traz, a lista de acessos especiais
# vazia (como o saude-ios.rb faz no app do iPhone).
pasta_perfis = File.join(Dir.home, "Library", "MobileDevice", "Provisioning Profiles")
conteudo = Dir[File.join(pasta_perfis, "*.mobileprovision")]
  .map { |f| File.binread(f) }
  .find { |b| b.include?("<string>#{perfil}</string>") } || ""
direitos = File.join(pasta_disco, "Relogio.entitlements")
texto = File.read(direitos)
if conteudo.include?("com.apple.developer.healthkit.access") && !texto.include?("healthkit.access")
  texto = texto.sub("</dict>\n</plist>", "\t<key>com.apple.developer.healthkit.access</key>\n\t<array/>\n</dict>\n</plist>")
  File.write(direitos, texto)
end

alvo = projeto.targets.find { |t| t.name == nome }
unless alvo
  alvo = projeto.new_target(:application, nome, :watchos, "10.0", nil, :swift)
  grupo = projeto.main_group.find_subpath("Relogio", true)
  grupo.set_source_tree("<group>")
  grupo.set_path("Relogio")
  %w[RelogioApp.swift Treino.swift Ordem.swift].each do |arquivo|
    alvo.source_build_phase.add_file_reference(grupo.new_reference(arquivo))
  end
  alvo.resources_build_phase.add_file_reference(grupo.new_reference("Assets.xcassets"))
  grupo.new_reference("Info.plist")
  grupo.new_reference("Relogio.entitlements")
end

alvo.build_configurations.each do |c|
  s = c.build_settings
  s["PRODUCT_BUNDLE_IDENTIFIER"] = relogio_id
  s["PRODUCT_NAME"] = "$(TARGET_NAME)"
  s["INFOPLIST_FILE"] = "Relogio/Info.plist"
  s["GENERATE_INFOPLIST_FILE"] = "NO"
  s["APP_DO_IPHONE"] = app_id
  s["SDKROOT"] = "watchos"
  s["SUPPORTED_PLATFORMS"] = "watchos watchsimulator"
  s["TARGETED_DEVICE_FAMILY"] = "4"
  s["WATCHOS_DEPLOYMENT_TARGET"] = "10.0"
  s["SWIFT_VERSION"] = "5.0"
  s["SKIP_INSTALL"] = "YES"
  s["ASSETCATALOG_COMPILER_APPICON_NAME"] = "AppIcon"
  s["LD_RUNPATH_SEARCH_PATHS"] = ["$(inherited)", "@executable_path/Frameworks"]
  # A App Store exige a mesma versão do app que leva o relógio.
  s["MARKETING_VERSION"] = versao
  s["CURRENT_PROJECT_VERSION"] = build
  s["CODE_SIGN_ENTITLEMENTS"] = "Relogio/Relogio.entitlements"
  s["CODE_SIGN_STYLE"] = "Manual"
  s["DEVELOPMENT_TEAM"] = time
  s["PROVISIONING_PROFILE_SPECIFIER"] = perfil
  s["CODE_SIGN_IDENTITY[sdk=watchos*]"] = "Apple Distribution"
  s.delete("CODE_SIGN_IDENTITY")
  s.delete("IPHONEOS_DEPLOYMENT_TARGET")
end

# O app do iPhone depende do relógio e leva ele dentro (pasta Watch do .app).
app.add_dependency(alvo) unless app.dependencies.any? { |d| d.target == alvo }
fase = app.copy_files_build_phases.find { |f| f.name == "Embed Watch Content" }
unless fase
  fase = app.new_copy_files_build_phase("Embed Watch Content")
  fase.symbol_dst_subfolder_spec = :products_directory
  fase.dst_path = "$(CONTENTS_FOLDER_PATH)/Watch"
  # Logo depois dos Recursos, como o Xcode faz (depois dos scripts dos Pods
  # dá "Cycle inside App").
  app.build_phases.delete(fase)
  app.build_phases.insert(app.build_phases.index(app.resources_build_phase) + 1, fase)
end
unless fase.files_references.include?(alvo.product_reference)
  arquivo = fase.add_file_reference(alvo.product_reference)
  arquivo.settings = { "ATTRIBUTES" => ["RemoveHeadersOnCopy"] }
end

projeto.save
puts "ok app do relógio #{nome} (#{relogio_id}) embutido no app, perfil \"#{perfil}\""
