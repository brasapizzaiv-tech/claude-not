"use client";
import { Icone } from "@/components/icone";
import { avisar, confirmar, perguntar } from "@/components/dialogo";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { BotaoAcao } from "@/components/enviar";
import { excluirComanda, removerBuffetComanda, virarLivreComanda, marcarContaPedida } from "../../actions";

// O "×" da linha do buffet: pede o motivo, que fica registrado em Cancelados.
export function ExcluirBuffet({ comandaId, valor }: { comandaId: string; valor: number }) {
  const router = useRouter();
  const texto = valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  return (
    <BotaoAcao
      aoClicar={async () => {
        const motivo = await perguntar(`Excluir o buffet de ${texto} desta comanda?`, "", {
          detalhe: "Escreva o motivo. Ele fica registrado em Cancelados.",
          obrigatorio: true,
          perigo: true,
          okTexto: "Excluir o buffet",
        });
        if (motivo == null) return;
        if (motivo.trim().length < 3) {
          void avisar("Informe o motivo (pelo menos 3 letras).");
          return;
        }
        const r = await removerBuffetComanda(comandaId, motivo);
        if (!r.ok) {
          void avisar(r.mensagem);
          return;
        }
        // Cupom da balança que ficou vazio é apagado: volta pro caixa.
        if (r.apagada) router.replace("/salao/caixa");
        else router.refresh();
      }}
      aria-label="Excluir o buffet"
      className="flex h-11 w-11 items-center justify-center rounded-controle text-texto-fraco hover:bg-urgente-fundo hover:text-urgente-texto"
    >
      ×
    </BotaoAcao>
  );
}

export function AcoesComanda({
  comandaId, livre, temBuffet, contaPedida = false, contaPedidaPor = null,
}: {
  comandaId: string; livre?: boolean; temBuffet?: boolean;
  contaPedida?: boolean; contaPedidaPor?: string | null;
}) {
  const [p, start] = useTransition();
  const router = useRouter();

  // Cliente pesou e depois resolveu comer à vontade: o valor do peso vira o
  // do buffet livre do dia. Nada é apagado — a nota sai com o valor certo.
  const virarLivre = async () => {
    if (!await confirmar("Trocar o valor do peso pelo BUFFET LIVRE do dia?")) return;
    start(async () => {
      const r = await virarLivreComanda(comandaId);
      if (!r.ok) { void avisar(r.mensagem); return; }
      router.refresh();
    });
  };

  // Marca que a mesa chamou pra fechar. Pinta a mesa no mapa da tela inicial.
  const conta = (pedida: boolean) => {
    start(async () => {
      const r = await marcarContaPedida(comandaId, pedida);
      if (!r.ok) { void avisar(r.mensagem); return; }
      router.refresh();
    });
  };

  const excluir = async () => {
    const motivo = await perguntar("Motivo da exclusão da comanda (obrigatório):", "", { perigo: true, okTexto: "Excluir a comanda", obrigatorio: true });
    if (motivo == null) return;
    if (motivo.trim().length < 3) {
      void avisar("Informe o motivo (pelo menos 3 caracteres).");
      return;
    }
    start(async () => {
      const fd = new FormData();
      fd.set("id", comandaId);
      fd.set("motivo", motivo.trim());
      // Quando exclui, a ação redireciona pro salão e nunca volta aqui; se
      // voltar, é porque recusou — e o motivo precisa aparecer.
      const r = await excluirComanda(fd);
      if (r && !r.ok) void avisar(r.mensagem);
    });
  };

  return (
    <div className="nao-imprimir flex flex-wrap gap-2">
      {contaPedida ? (
        <div className="flex w-full flex-wrap items-center justify-between gap-2 rounded-controle bg-destaque px-3 py-1.5">
          <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-texto-marca-pilula">
            <Icone nome="cupom" tamanho={15} /> Conta pedida{contaPedidaPor ? `, marcou ${contaPedidaPor}` : ""}
          </span>
          <button onClick={() => conta(false)} disabled={p} className="btn-mini">Desmarcar</button>
        </div>
      ) : (
        <button
          onClick={() => conta(true)}
          disabled={p}
          className="min-h-11 rounded-controle border border-borda-forte px-4 text-sm font-medium text-texto-suave transition hover:bg-superficie-suave disabled:opacity-60"
        >
          <span className="inline-flex items-center gap-1.5">
            <Icone nome="cupom" tamanho={15} /> Marcar que pediu a conta
          </span>
        </button>
      )}

      {temBuffet && !livre && (
        <button
          onClick={virarLivre}
          disabled={p}
          className="btn-principal min-h-11 px-4 text-sm"
        >
          <Icone nome="salao" tamanho={15} className="mr-1.5" /> Virar buffet livre
        </button>
      )}
      <button
        onClick={excluir}
        disabled={p}
        className="rounded-controle border border-red-300 px-4 py-2 text-sm font-medium text-urgente-texto hover:bg-red-50 disabled:opacity-60 dark:border-red-900 dark:hover:bg-red-950/40"
      >
        {p ? "Aguarde..." : <span className="inline-flex items-center justify-center gap-1.5"><Icone nome="lixeira" tamanho={14} /> Excluir comanda</span>}
      </button>
    </div>
  );
}
