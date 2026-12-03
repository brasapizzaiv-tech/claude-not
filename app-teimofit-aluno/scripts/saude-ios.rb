# Saúde no iPhone (roda no CI, num Mac, depois do treino-ao-vivo-ios.rb).
#
# 1) Põe o SaudePlugin.swift no alvo App. SEMPRE: o MainViewController
#    registra o plugin, e sem o arquivo o app não compila.
# 2) Só quando o perfil do app com HealthKit existe (TEM_SAUDE=1, ver o passo
#    "Saúde" do workflow e o perfil-extensao-ios.mjs): liga a permissão
#    com.apple.developer.healthkit no App.entitlements e troca o perfil do
#    alvo App pelo perfil com HealthKit (IOS_PROFILE_SAUDE_NAME).
#    Sem ele o app sai igual, só sem o Saúde: o plugin responde que não
#    conseguiu e a tela do treino não oferece mais.
#
# Usa a gem xcodeproj (a mesma do firebase-ios.rb). Pode rodar de novo.
require "xcodeproj"

raiz = File.join(__dir__, "..")
projeto = Xcodeproj::Project.open(File.join(raiz, "ios", "App", "App.xcodeproj"))
app = projeto.targets.find { |t| t.name == "App" } or abort("alvo App não encontrado")
grupo = projeto.main_group["App"] or abort("grupo App não encontrado")

ref = grupo.files.find { |f| f.path == "SaudePlugin.swift" } || grupo.new_reference("SaudePlugin.swift")
app.source_build_phase.add_file_reference(ref) unless app.source_build_phase.files_references.include?(ref)
puts "ok SaudePlugin.swift no alvo App"

if ENV["TEM_SAUDE"] != "1"
  projeto.save
  puts "sem o perfil com HealthKit: app sem o Saúde"
  exit 0
end

perfil = ENV.fetch("IOS_PROFILE_SAUDE_NAME")
app.build_configurations.each do |c|
  c.build_settings["PROVISIONING_PROFILE_SPECIFIER"] = perfil
end
projeto.save
puts "ok alvo App assinado com o perfil \"#{perfil}\""

# O que o Xcode põe ao ligar a capacidade HealthKit: a permissão e, se o
# perfil traz, a lista de acessos especiais vazia (prontuário médico não é
# usado). Permissão que o perfil não tem quebra a assinatura: por isso olha
# o perfil instalado antes.
pasta = File.join(Dir.home, "Library", "MobileDevice", "Provisioning Profiles")
conteudo = Dir[File.join(pasta, "*.mobileprovision")]
  .map { |f| File.binread(f) }
  .find { |b| b.include?("<string>#{perfil}</string>") } || ""
com_acesso = conteudo.include?("com.apple.developer.healthkit.access")
arquivo = File.join(raiz, "ios", "App", "App", "App.entitlements")
texto = File.read(arquivo)
unless texto.include?("com.apple.developer.healthkit</key>")
  linhas = "\t<key>com.apple.developer.healthkit</key>\n\t<true/>\n"
  linhas += "\t<key>com.apple.developer.healthkit.access</key>\n\t<array/>\n" if com_acesso
  texto = texto.sub("</dict>\n</plist>", "#{linhas}</dict>\n</plist>")
  File.write(arquivo, texto)
end
abort("não consegui pôr o HealthKit no App.entitlements") unless File.read(arquivo).include?("com.apple.developer.healthkit</key>")
puts "ok HealthKit no App.entitlements"
