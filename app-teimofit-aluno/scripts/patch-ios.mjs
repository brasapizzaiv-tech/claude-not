// Ajusta o projeto iOS gerado pelo `cap add ios` (roda no CI, num Mac, depois
// do sync): texto de permissão da câmera, versão,
// identificador, assinatura manual (perfil da App Store) e ícone.
// Idempotente — pode rodar de novo.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ios = path.join(raiz, "ios", "App");
const plist = path.join(ios, "App", "Info.plist");
const pbx = path.join(ios, "App.xcodeproj", "project.pbxproj");

const appId = process.env.APP_ID || "br.com.teimofit.aluno";
const nome = process.env.APP_NOME || "TeimoFit";
const versionName = process.env.APP_VERSION_NAME || "1.0.0";
const versionCode = process.env.APP_VERSION_CODE || "1";
const teamId = process.env.APPLE_TEAM_ID || "";
const perfil = process.env.IOS_PROFILE_NAME || "TeimoFit Aluno App Store";

// ---------------------------------------------------------------------------
// 1) Info.plist — o que a App Store exige declarar em texto, na língua do
// usuário. O da câmera tem que combinar com o aviso que o app mostra.
// ---------------------------------------------------------------------------
const chaves = {
  CFBundleDisplayName: nome,
  // 02/12/2026: a câmera também tira a foto da regulagem da máquina, que o
  // aluno guarda no exercício ("Minha regulagem") — o texto antigo dizia
  // que nenhuma foto era gravada.
  // 07/12/2026: e grava o vídeo do "Me gravar" (o professor confere a execução).
  NSCameraUsageDescription: "Para ler o QR code de entrada que a sua professora mostra e, se você quiser, tirar a foto da regulagem da máquina e gravar o vídeo do exercício (Me gravar) para o professor conferir a execução.",
  // 07/12/2026: gravar vídeo pela câmera também liga o microfone. Sem este
  // texto o iPhone fechava o app no "Me gravar" → Câmera (aviso do Rafael).
  // Só o vídeo do celular usa: o som não sobe (só umas fotos do vídeo).
  NSMicrophoneUsageDescription: "A câmera do iPhone grava o som junto com o vídeo do exercício (Me gravar). O som não é enviado: só algumas fotos do vídeo vão para o seu professor.",
  // 03/12/2026: o treino no app Saúde (SaudePlugin.swift). Sem estes dois
  // textos o iPhone fecha o app na hora de perguntar. A pergunta só aparece
  // quando o aluno toca em "Ligar o Saúde" no fim do treino.
  NSHealthUpdateUsageDescription: "Para gravar no app Saúde os treinos que você termina no TeimoFit (musculação, com início, fim e duração).",
  NSHealthShareUsageDescription: "Para mostrar no fim do treino os batimentos e as calorias que o seu relógio gravou durante o treino, e para não gravar de novo um treino que o relógio já gravou.",
};
let p = fs.readFileSync(plist, "utf8");
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
for (const [k, v] of Object.entries(chaves)) {
  const re = new RegExp(`<key>${k}</key>\\s*<string>[^<]*</string>`);
  const linha = `<key>${k}</key>\n\t<string>${esc(v)}</string>`;
  p = re.test(p) ? p.replace(re, linha) : p.replace("</dict>\n</plist>", `\t${linha}\n</dict>\n</plist>`);
}
// Avisos no celular: deixa o iOS acordar o app pra entregar a notificação.
if (!p.includes("<key>UIBackgroundModes</key>")) {
  p = p.replace("</dict>\n</plist>", "\t<key>UIBackgroundModes</key>\n\t<array>\n\t\t<string>remote-notification</string>\n\t</array>\n</dict>\n</plist>");
}
// Treino ao vivo (02/12/2026): o app pode ligar Live Activity (tela
// bloqueada + Dynamic Island). O desenho mora na extensão TreinoAoVivo.
if (!p.includes("<key>NSSupportsLiveActivities</key>")) {
  p = p.replace("</dict>\n</plist>", "\t<key>NSSupportsLiveActivities</key>\n\t<true/>\n</dict>\n</plist>");
}
// "Sem criptografia própria" (evita a pergunta de exportação a cada envio).
if (!p.includes("<key>ITSAppUsesNonExemptEncryption</key>")) {
  p = p.replace("</dict>\n</plist>", "\t<key>ITSAppUsesNonExemptEncryption</key>\n\t<false/>\n</dict>\n</plist>");
}
// Só retrato no iPhone (o app é de celular na mão, e orientação livre exige
// capturas de tela a mais na loja).
p = p.replace(
  /<key>UISupportedInterfaceOrientations<\/key>\s*<array>[\s\S]*?<\/array>/,
  "<key>UISupportedInterfaceOrientations</key>\n\t<array>\n\t\t<string>UIInterfaceOrientationPortrait</string>\n\t</array>",
);
fs.writeFileSync(plist, p);
console.log("ok Info.plist");

// ---------------------------------------------------------------------------
// 2) project.pbxproj — identificador, versão, só iPhone, e assinatura MANUAL
// com o perfil da App Store (os Pods ficam de fora: só o alvo App tem
// PROVISIONING_PROFILE_SPECIFIER, que é o que o `cap add` gera).
// ---------------------------------------------------------------------------
let g = fs.readFileSync(pbx, "utf8");
g = g.replace(/PRODUCT_BUNDLE_IDENTIFIER = [^;]+;/g, `PRODUCT_BUNDLE_IDENTIFIER = ${appId};`)
     .replace(/MARKETING_VERSION = [^;]+;/g, `MARKETING_VERSION = ${versionName};`)
     .replace(/CURRENT_PROJECT_VERSION = [^;]+;/g, `CURRENT_PROJECT_VERSION = ${versionCode};`)
     .replace(/TARGETED_DEVICE_FAMILY = "1,2";/g, `TARGETED_DEVICE_FAMILY = 1;`);
if (teamId) {
  // Cada bloco de buildSettings do alvo App tem CODE_SIGN_STYLE; trocamos por
  // manual + time + perfil + identidade. Só onde já existe CODE_SIGN_STYLE
  // (alvo App), nunca nos Pods.
  g = g.replace(/CODE_SIGN_STYLE = Automatic;/g, () =>
    [
      `CODE_SIGN_STYLE = Manual;`,
      `\t\t\t\tDEVELOPMENT_TEAM = ${teamId};`,
      `\t\t\t\tPROVISIONING_PROFILE_SPECIFIER = "${perfil}";`,
      `\t\t\t\t"CODE_SIGN_IDENTITY[sdk=iphoneos*]" = "Apple Distribution";`,
    ].join("\n"),
  );
}
fs.writeFileSync(pbx, g);
console.log("ok projeto:", appId, versionName, `(${versionCode})`, teamId ? "assinatura manual" : "sem time (assinatura automática)");

// ---------------------------------------------------------------------------
// 3) Ícone: o PNG 1024×1024 sem transparência (gerado por scripts/teimofit-graficos.mjs).
// ---------------------------------------------------------------------------
const icone = path.join(raiz, "..", "public", "icons", "teimofit-aluno-1024.png");
const conjunto = path.join(ios, "App", "Assets.xcassets", "AppIcon.appiconset");
if (fs.existsSync(icone) && fs.existsSync(conjunto)) {
  for (const f of fs.readdirSync(conjunto)) if (f.endsWith(".png")) fs.rmSync(path.join(conjunto, f));
  fs.copyFileSync(icone, path.join(conjunto, "AppIcon-1024.png"));
  fs.writeFileSync(path.join(conjunto, "Contents.json"), JSON.stringify({
    images: [{ filename: "AppIcon-1024.png", idiom: "universal", platform: "ios", size: "1024x1024" }],
    info: { author: "xcode", version: 1 },
  }, null, 2) + "\n");
  console.log("ok ícone");
} else {
  console.log("ícone não encontrado, mantém o padrão");
}
