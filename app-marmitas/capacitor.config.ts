import type { CapacitorConfig } from "@capacitor/cli";

// MOTELLI MARMITAS — quem pede marmita pelo convênio da empresa
//
// O app não nasce sabendo de que empresa ele é: abre a própria tela
// (`www/index.html`), a pessoa digita o código da empresa (Kern = KERN) e o app
// passa a carregar a página /marmitas dela. Um app só na loja serve a todos os
// convênios, e as telas mudam sem versão nova.
const config: CapacitorConfig = {
  appId: process.env.APP_ID || "br.com.motelli.marmitas",
  appName: process.env.APP_NOME || "Motelli Marmitas",
  webDir: "www",
  server: {
    // Só os NOSSOS domínios abrem dentro do app, com a ponte dos avisos.
    // A MESMA lista está em www/index.html (DOMINIOS).
    allowNavigation: ["brasarestaurante.com.br", "*.brasarestaurante.com.br", "motelli.com.br", "*.motelli.com.br"],
    errorPath: "sem-internet.html",
    cleartext: false,
    androidScheme: "https",
  },
  android: {
    allowMixedContent: false,
    backgroundColor: "#FFF8EF",
  },
  plugins: {
    // Com o app aberto, o iPhone também mostra o aviso.
    FirebaseMessaging: { presentationOptions: ["badge", "sound", "alert"] },
  },
};

export default config;
