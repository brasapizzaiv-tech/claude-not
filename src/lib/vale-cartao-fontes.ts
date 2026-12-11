// Letras do cartão do vale-presente: as mesmas do site do restaurante (Bitter
// nos títulos, Karla no texto miúdo). O Next baixa na publicação e serve do
// nosso endereço; o cartão é desenhado num canvas, então quem desenha pede a
// letra pelo nome que sai daqui (ver vale-cartao-imagem.ts).
import { Bitter, Karla } from "next/font/google";

export const bitter = Bitter({ subsets: ["latin"], style: ["normal", "italic"], display: "swap", preload: false });
export const karla = Karla({ subsets: ["latin"], display: "swap", preload: false });
