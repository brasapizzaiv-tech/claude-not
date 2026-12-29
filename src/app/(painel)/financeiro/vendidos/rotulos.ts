// Fora do arquivo "use client": a página (no servidor) também lê estes valores.
export type Agrupar = "produto" | "categoria" | "turno" | "forma" | "garcom" | "origem";
export const ROTULO: Record<Agrupar, string> = { produto: "Produto", categoria: "Categoria", turno: "Turno", forma: "Forma de pagamento", garcom: "Garçom", origem: "Origem" };
export const AGRUPAR = Object.keys(ROTULO) as Agrupar[];
