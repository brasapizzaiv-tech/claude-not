import type { CapacitorConfig } from "@capacitor/cli";

// MOTELLI VENDAS — APP DO VENDEDOR EXTERNO (sistema das distribuidoras)
//
// O sistema mora em outro projeto (C:\Users\NeoTech\distribuidora, publicado
// na Vercel como motelli-vendas). Este app é só a casca de loja: abre
// https://vendas.motelli.com.br/vendedor, que é a mesma tela do navegador.
// Toda melhoria nas telas chega sozinha, sem versão nova na loja.
//
// SEM INTERNET: a página guarda a si mesma no guardador do navegador
// (public/sw-vendedor.js da distribuidora) e os dados no IndexedDB. No
// Android, o Capacitor tenta buscar a página e, sem rede, deixa o WebView
// seguir, que pega a cópia guardada. No iPhone, o WKWebView só liga o
// guardador para os "App-Bound Domains" (WKAppBoundDomains no Info.plist,
// posto pelo scripts/patch-ios.mjs) — por isso o limitsNavigations abaixo.
// Na primeira vez sem internet (nada guardado ainda) aparece www/sem-internet.html.
const config: CapacitorConfig = {
  appId: process.env.APP_ID || "br.com.motelli.vendas",
  appName: process.env.APP_NOME || "Motelli Vendas",
  webDir: "www",
  server: {
    url: "https://vendas.motelli.com.br/vendedor",
    errorPath: "sem-internet.html",
    allowNavigation: ["vendas.motelli.com.br"],
    cleartext: false,
    androidScheme: "https",
  },
  ios: {
    limitsNavigationsToAppBoundDomains: true,
  },
  android: {
    allowMixedContent: false,
    backgroundColor: "#141413",
  },
};

export default config;
