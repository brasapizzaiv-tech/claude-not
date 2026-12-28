import { perguntar } from "@/components/dialogo";

/** Pergunta a mesa de uma reserva. null = desistiu; vazio = tirar a mesa. */
export function pedirMesa(r: { nome: string; mesa: string | null }, temMapa: boolean): Promise<string | null> {
  return perguntar(`Mesa de ${r.nome}`, r.mesa ?? "", {
    detalhe: temMapa ? "O mapa do salão já está montado. Escrever a mesa aqui não muda o mapa." : "Uma ou mais. Por exemplo: 12 ou 36 a 39.",
    okTexto: "Salvar mesa",
  });
}
