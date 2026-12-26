"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { avisar, confirmar, perguntar } from "@/components/dialogo";
import { BotaoAcao, Enviar } from "@/components/enviar";
import { QuadroJanela } from "@/components/janela";
import { excluirComanda, fecharComandaPaga, trocarMesaComanda, virarLivreComanda } from "../../actions";
import type { Comanda } from "./comanda";

/** "Fechar comanda": só para a que já está toda paga e ficou aberta. */
export function FecharPaga({ id, className, disabled }: { id: string; className: string; disabled?: boolean }) {
  return (
    <form action={fecharComandaPaga}>
      <input type="hidden" name="id" value={id} />
      <Enviar disabled={disabled} className={className}>Fechar comanda</Enviar>
    </form>
  );
}

export function TrocarMesa({ comanda, mesas, aoFechar }: { comanda: Comanda; mesas: string[]; aoFechar: () => void }) {
  const [busca, setBusca] = useState("");
  const q = busca.trim().toLowerCase();
  // "5" acha a Mesa 5 (e não a 15 e a 25).
  const lista = !q ? mesas : mesas.filter((m) => (/^\d+$/.test(q) ? m === `Mesa ${Number(q)}` : m.toLowerCase().includes(q)));
  async function trocar(mesa: string) {
    const r = await trocarMesaComanda(comanda.id, mesa).catch(() => ({ ok: false as const, mensagem: "Sem conexão. Confira a internet e tente de novo." }));
    if (!r.ok) { void avisar(r.mensagem); return; }
    aoFechar();
  }
  return (
    <QuadroJanela titulo="Para qual mesa?" sobre={`Comanda ${comanda.numero}${comanda.mesa ? ` · está em ${comanda.mesa}` : ""}`} onFechar={aoFechar} largura="g" fundoFecha>
      <p className="mb-3 text-sm text-texto-suave">Vai a comanda inteira: itens, observação e atenção.</p>
      <input
        aria-label="Número da mesa"
        value={busca}
        onChange={(e) => setBusca(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter" && lista.length === 1) { e.preventDefault(); void trocar(lista[0]); } }}
        placeholder="Número da mesa"
        inputMode="numeric"
        className="campo mb-3 w-full sm:max-w-60"
      />
      <div className="grid grid-cols-[repeat(auto-fill,minmax(92px,1fr))] gap-2">
        {lista.map((m) => <BotaoAcao key={m} aoClicar={() => trocar(m)} className="btn-mini w-full !text-sm">{m}</BotaoAcao>)}
      </div>
      {lista.length === 0 && <p className="py-4 text-sm text-texto-suave">Não existe essa mesa. Confira o número.</p>}
    </QuadroJanela>
  );
}

function Opcao({ titulo, texto, children }: { titulo: string; texto: string; children: React.ReactNode }) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 border-t border-borda py-3.5 first:border-0">
      <div className="min-w-0 flex-1 basis-56">
        <p className="font-semibold text-texto">{titulo}</p>
        <p className="text-sm text-texto-suave">{texto}</p>
      </div>
      {children}
    </li>
  );
}

export function MaisOpcoes({ comanda, temBuffet, soFaltaFechar, liberarSaida, aoFechar }: { comanda: Comanda; temBuffet: boolean; soFaltaFechar: boolean; liberarSaida: () => void; aoFechar: () => void }) {
  const router = useRouter();
  // Cliente pesou e depois resolveu comer à vontade: o valor do peso vira o do
  // buffet livre do dia. Nada é apagado, a nota sai com o valor certo.
  async function virarLivre() {
    if (!await confirmar("Trocar o valor do peso pelo buffet livre do dia?", { okTexto: "Virar buffet livre" })) return;
    const r = await virarLivreComanda(comanda.id);
    if (!r.ok) { void avisar(r.mensagem); return; }
    aoFechar();
    router.refresh();
  }
  async function excluir() {
    const motivo = await perguntar(`Excluir a comanda ${comanda.numero}? Escreva o motivo.`, "", { detalhe: "Some com todos os itens e não volta. O motivo fica registrado em Cancelados.", perigo: true, okTexto: "Excluir a comanda", obrigatorio: true });
    if (motivo == null) return;
    if (motivo.trim().length < 3) { void avisar("Informe o motivo (pelo menos 3 letras)."); return; }
    const fd = new FormData();
    fd.set("id", comanda.id);
    fd.set("motivo", motivo.trim());
    liberarSaida();
    // Quando exclui, a ação leva para o salão e não volta aqui. Se voltar, é
    // porque recusou, e o motivo precisa aparecer.
    const r = await excluirComanda(fd);
    if (r && !r.ok) void avisar(r.mensagem);
  }
  return (
    <QuadroJanela titulo="Mais opções" sobre={`Comanda ${comanda.numero}`} onFechar={aoFechar} fundoFecha>
      <ul>
        <Opcao titulo="Buffet livre" texto={comanda.livre ? "Esta comanda já é buffet livre." : temBuffet ? "O cliente pesou e resolveu comer à vontade." : "Só para comanda que passou na balança."}>
          <BotaoAcao aoClicar={virarLivre} disabled={!temBuffet || comanda.livre} className="btn-mini">Virar buffet livre</BotaoAcao>
        </Opcao>
        <Opcao titulo="Fechar comanda já paga" texto={soFaltaFechar ? "Tudo já foi pago no caixa." : "Só quando não falta nada para receber."}>
          <FecharPaga id={comanda.id} disabled={!soFaltaFechar} className="btn-mini" />
        </Opcao>
        <Opcao titulo="Excluir comanda" texto="Pede o motivo. Comanda com pagamento não pode ser excluída.">
          <BotaoAcao aoClicar={excluir} className="btn-mini btn-perigo">Excluir comanda</BotaoAcao>
        </Opcao>
      </ul>
    </QuadroJanela>
  );
}
