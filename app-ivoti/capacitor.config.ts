import type { CapacitorConfig } from "@capacitor/cli";

// IVOTI AUTO CLUBE — app dos sócios do clube
//
// O sistema mora em outro projeto (C:\Users\NeoTech\ivoti-auto-clube, na
// Vercel). Este app é só a casca de loja: abre a Área do Sócio do site, e quem
// ainda não entrou cai na tela de login. As telas mudam sem versão nova.
//
// appendUserAgent é como o site sabe que está dentro do app
// (src/components/dentro-do-app.ts, lá): não trocar sem trocar os dois.
const config: CapacitorConfig = {
  appId: process.env.APP_ID || "br.com.ivotiautoclub.app",
  appName: process.env.APP_NOME || "Ivoti Auto Clube",
  webDir: "www",
  appendUserAgent: "IvotiAutoClubeApp",
  server: {
    url: "https://ivotiautoclub.com.br/app",
    errorPath: "sem-internet.html",
    // Só o site do clube abre dentro do app; WhatsApp e Instagram abrem fora.
    allowNavigation: ["ivotiautoclub.com.br", "www.ivotiautoclub.com.br"],
    cleartext: false,
    androidScheme: "https",
  },
  android: {
    allowMixedContent: false,
    backgroundColor: "#09090b",
    // O plugin do teclado é só do iPhone (lá o texto passava por baixo do
    // relógio). No Android a margem é da MainActivity, e os dois brigariam.
    includePlugins: [],
  },
  ios: {
    backgroundColor: "#09090b",
  },
};

export default config;
