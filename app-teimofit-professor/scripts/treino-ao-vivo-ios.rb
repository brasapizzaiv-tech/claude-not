# Treino ao vivo no iPhone (roda no CI, num Mac, depois do firebase-ios.rb).
#
# 1) Põe no alvo App o plugin (TreinoAoVivoPlugin.swift) e o tipo dos dados
#    (TreinoAtributos.swift). Sempre: o MainViewController registra o plugin.
# 2) Cria a extensão "TreinoAoVivo" (o desenho da Live Activity na tela
#    bloqueada e na Dynamic Island) e embute no app — só quando o perfil de
#    assinatura dela existe (TEM_PERFIL_EXT=1, ver perfil-extensao-ios.mjs).
#    Sem perfil o app sai igual, só sem a Live Activity (a tela acesa vale).
#
# Usa a gem xcodeproj (a mesma do firebase-ios.rb). Pode rodar de novo.
require "xcodeproj"

raiz = File.join(__dir__, "..")
projeto = Xcodeproj::Project.open(File.join(raiz, "ios", "App", "App.xcodeproj"))
app = projeto.targets.find { |t| t.name == "App" } or abort("alvo App não encontrado")
grupo = projeto.main_group["App"] or abort("grupo App não encontrado")

def referencia(grupo, nome)
  grupo.files.find { |f| f.path == nome } || grupo.new_reference(nome)
end

def compilar(alvo, ref)
  return if alvo.source_build_phase.files_references.include?(ref)
  alvo.source_build_phase.add_file_reference(ref)
end

atributos = referencia(grupo, "TreinoAtributos.swift")
plugin = referencia(grupo, "TreinoAoVivoPlugin.swift")
compilar(app, atributos)
compilar(app, plugin)
# O app ainda abre no iOS 13: ActivityKit (16.1) e AppIntents (16) entram
# como "fracos", senão o app nem abre num iPhone antigo.
app.build_configurations.each do |c|
  flags = Array(c.build_settings["OTHER_LDFLAGS"] || ["$(inherited)"])
  %w[ActivityKit AppIntents].each do |fw|
    flags += ["-weak_framework", fw] unless flags.each_cons(2).include?(["-weak_framework", fw])
  end
  c.build_settings["OTHER_LDFLAGS"] = flags
end
puts "ok plugin TreinoAoVivo no alvo App"

if ENV["TEM_PERFIL_EXT"] != "1"
  projeto.save
  puts "sem o perfil da extensão: app sem a Live Activity (tela acesa continua valendo)"
  exit 0
end

ext_id = ENV.fetch("EXT_ID")
perfil = ENV.fetch("IOS_PROFILE_EXT_NAME")
time = ENV.fetch("APPLE_TEAM_ID")
versao = ENV.fetch("APP_VERSION_NAME", "1.0.0")
build = ENV.fetch("APP_VERSION_CODE", "1")
nome = "TreinoAoVivo"

ext = projeto.targets.find { |t| t.name == nome }
unless ext
  ext = projeto.new_target(:app_extension, nome, :ios, "18.0", nil, :swift)
  pasta = projeto.main_group.find_subpath(nome, true)
  pasta.set_source_tree("<group>")
  pasta.set_path(nome)
  compilar(ext, pasta.new_reference("TreinoAoVivoWidget.swift"))
  pasta.new_reference("Info.plist")
  compilar(ext, atributos)
end

ext.build_configurations.each do |c|
  s = c.build_settings
  s["PRODUCT_BUNDLE_IDENTIFIER"] = ext_id
  s["PRODUCT_NAME"] = "$(TARGET_NAME)"
  s["INFOPLIST_FILE"] = "#{nome}/Info.plist"
  s["GENERATE_INFOPLIST_FILE"] = "NO"
  s["SWIFT_VERSION"] = "5.0"
  s["TARGETED_DEVICE_FAMILY"] = "1"
  # iOS 18+ (03/12/2026): o desenho do Apple Watch (supplementalActivityFamilies)
  # é do iOS 18 e o WidgetBundle não aceita escolher por versão.
  s["IPHONEOS_DEPLOYMENT_TARGET"] = "18.0"
  # A App Store exige a mesma versão do app que leva a extensão.
  s["MARKETING_VERSION"] = versao
  s["CURRENT_PROJECT_VERSION"] = build
  s["SKIP_INSTALL"] = "YES"
  s["APPLICATION_EXTENSION_API_ONLY"] = "YES"
  s["LD_RUNPATH_SEARCH_PATHS"] = ["$(inherited)", "@executable_path/Frameworks", "@executable_path/../../Frameworks"]
  # Mesma assinatura do app (manual, certificado de distribuição), com o
  # perfil dela.
  s["CODE_SIGN_STYLE"] = "Manual"
  s["DEVELOPMENT_TEAM"] = time
  s["PROVISIONING_PROFILE_SPECIFIER"] = perfil
  s["CODE_SIGN_IDENTITY[sdk=iphoneos*]"] = "Apple Distribution"
  s.delete("CODE_SIGN_IDENTITY")
end

# O app depende da extensão e leva ela dentro (pasta PlugIns do .app).
app.add_dependency(ext) unless app.dependencies.any? { |d| d.target == ext }
fase = app.copy_files_build_phases.find { |f| f.name == "Embed Foundation Extensions" }
unless fase
  fase = app.new_copy_files_build_phase("Embed Foundation Extensions")
  fase.symbol_dst_subfolder_spec = :plug_ins
  # Logo depois dos Recursos, como o Xcode faz: depois das fases de script
  # dos Pods dá "Cycle inside App".
  app.build_phases.delete(fase)
  app.build_phases.insert(app.build_phases.index(app.resources_build_phase) + 1, fase)
end
unless fase.files_references.include?(ext.product_reference)
  arquivo = fase.add_file_reference(ext.product_reference)
  arquivo.settings = { "ATTRIBUTES" => ["RemoveHeadersOnCopy"] }
end

projeto.save
puts "ok extensão #{nome} (#{ext_id}) embutida no app, perfil \"#{perfil}\""
