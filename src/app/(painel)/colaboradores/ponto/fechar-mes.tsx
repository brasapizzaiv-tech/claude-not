"use client";

// Fechar (ou reabrir) o mês de uma ou mais pessoas (migration 0258).
import { confirmar } from "@/components/dialogo";
import { BotaoAcao } from "@/components/enviar";
import { gravar } from "@/components/gravar";
import { fecharMes, reabrirMes } from "./actions";

export function FecharMes({ de, ate, pessoas, comProblema = 0, className = "btn-principal", children }: { de: string; ate: string; pessoas: string[]; comProblema?: number; className?: string; children: React.ReactNode }) {
  async function fechar() {
    const um = pessoas.length === 1;
    const alerta = comProblema ? `${um ? "Ainda tem dia" : comProblema === 1 ? "1 pessoa ainda tem dia" : `${comProblema} pessoas ainda têm dia`} com problema. ` : "";
    const ok = await confirmar(um ? "Fechar o mês dessa pessoa?" : `Fechar o mês de ${pessoas.length} pessoas?`, {
      detalhe: `${alerta}Fechado, ninguém mexe nas batidas nem nas justificativas desses dias, e o mês vai para o app para a pessoa assinar.`, okTexto: "Fechar o mês",
    });
    if (ok) await gravar(() => fecharMes(de, ate, pessoas));
  }
  return <BotaoAcao aoClicar={fechar} className={className}>{children}</BotaoAcao>;
}

export function ReabrirMes({ de, pessoa, className = "btn-secundario" }: { de: string; pessoa: string; className?: string }) {
  async function reabrir() {
    const ok = await confirmar("Reabrir o mês dessa pessoa?", { detalhe: "Volta a dar para mexer nas batidas e justificativas. Depois de corrigir, feche de novo; a pessoa assina de novo no app.", okTexto: "Reabrir" });
    if (ok) await gravar(() => reabrirMes(de, pessoa));
  }
  return <BotaoAcao aoClicar={reabrir} className={className}>Reabrir o mês</BotaoAcao>;
}
