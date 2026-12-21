# Motelli Marmitas (app de quem pede marmita pelo convênio)

Casca Capacitor irmã do Motelli Equipe. A tela de entrada (`www/index.html`)
pede o **código da empresa** (Kern = `KERN`, em `mkt_config.codigoApp`), que vira
endereço em `motelli.com.br/api/convenio/ativar`; daí em diante o app abre a
página `/marmitas` da empresa. O código `DEMO` abre uma empresa inventada
(`public/marmitas-demo.js`), sem falar com o servidor: serve para as lojas
revisarem e para mostrar a quem quer contratar.

- Identificador: `br.com.motelli.marmitas` (pra sempre depois de publicado).
- Builds: `.github/workflows/app-marmitas.yml` (APK de teste no release
  `app-marmitas` + .aab assinado) e `app-marmitas-ios.yml`.
- Segredos que faltam criar: `FIREBASE_MARMITAS_ANDROID_JSON_B64`,
  `FIREBASE_MARMITAS_IOS_PLIST_B64` (projeto "motelli" do Firebase) e
  `IOS_PROFILE_MARMITAS_BASE64` (perfil "Motelli Marmitas App Store"). Sem o do
  Android o app compila, só não recebe avisos; sem os do iPhone o build é pulado.
- Câmera: não há permissão declarada; a foto é tirada pelo app de câmera do celular.
- Ícones: `node app-marmitas/scripts/graficos.mjs`.
