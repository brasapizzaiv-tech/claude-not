"use client";

import { useState } from "react";
import { BotaoAcao } from "@/components/enviar";
import { Icone } from "@/components/icone";
import { confirmar } from "@/components/dialogo";
import { desligarConexao } from "./actions";

export type Conexao = { id: string; quem: string; onde: string; desde: string; uso: string | null };

const dataBr = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
function haQuanto(iso: string | null): string {
  if (!iso) return "ainda não usou";
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  if (min < 10) return "usou agora há pouco";
  if (min < 60) return `usou há ${min} min`;
  const h = Math.round(min / 60);
  if (h < 48) return `usou há ${h} h`;
  return `usou em ${dataBr(iso)}`;
}

const PASSOS = [
  "Abra o Claude (no navegador, no computador ou no celular) com a sua conta.",
  "Vá em Configurações → Conectores e clique em “Adicionar conector personalizado”.",
  "Dê o nome Motelli, cole o endereço acima e salve.",
  "Clique em Conectar: abre o sistema, entre com o login do dono e clique em Permitir.",
  "Pronto: pergunte ao Claude, por exemplo, “quanto vendemos na semana passada?”.",
];

export function ConectorClient({ endereco, conexoes, consultas30, acoes30 }: { endereco: string; conexoes: Conexao[]; consultas30: number; acoes30: number }) {
  const [copiado, setCopiado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  function copiar() {
    navigator.clipboard.writeText(endereco).then(() => {
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2000);
    });
  }

  async function desligar(c: Conexao) {
    if (!(await confirmar(`Desligar o Claude de ${c.quem}?`, { detalhe: "Ele para de usar o sistema na hora. Para voltar, é só conectar de novo.", okTexto: "Desligar" }))) return;
    setErro(null);
    const r = await desligarConexao(c.id);
    if (r.erro) setErro(r.erro);
  }

  return (
    <div className="pagina">
      <h1 className="titulo-pagina mb-5">Conector do Claude</h1>
      {erro && (
        <p role="alert" className="pilula pilula-urgente mb-4">
          {erro}
        </p>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="cartao space-y-4 p-5">
          <div className="flex items-center gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-controle bg-destaque text-texto-marca-pilula">
              <Icone nome="brilho" tamanho={18} />
            </span>
            <div className="min-w-0">
              <p className="font-semibold text-texto">Pergunte ao Claude sobre o restaurante</p>
              <p className="text-sm text-texto-suave">Quem assina o Claude liga o sistema nele e pergunta do jeito que quiser: relatórios, listas, comparações.</p>
            </div>
          </div>
          <div className="space-y-1">
            <p className="rotulo">Endereço do conector</p>
            <div className="flex flex-wrap items-center gap-2">
              <code className="min-w-0 break-all rounded-controle bg-superficie-suave px-3 py-2 text-sm text-texto">{endereco}</code>
              <button type="button" onClick={copiar} className="btn-mini">
                <Icone nome={copiado ? "ok" : "copiar"} tamanho={16} /> {copiado ? "Copiado" : "Copiar"}
              </button>
            </div>
          </div>
          <ol className="list-decimal space-y-1 pl-5 text-sm text-texto-suave">
            {PASSOS.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ol>
        </section>

        <section className="cartao space-y-3 p-5">
          <p className="rotulo">O que o Claude pode fazer</p>
          <ul className="space-y-3 text-sm text-texto-suave">
            <li className="flex gap-2">
              <Icone nome="ver" tamanho={16} className="mt-0.5 shrink-0" />
              <span>
                <strong className="text-texto">Consultar</strong>: vendas, caixa, delivery, estoque, compras, equipe e o financeiro (contas a pagar, resultado do mês e
                fechamentos do caixa).
              </span>
            </li>
            <li className="flex gap-2">
              <Icone nome="cadeado" tamanho={16} className="mt-0.5 shrink-0" />
              <span>
                <strong className="text-texto">Preparar tarefas</strong> (as mesmas do botão Ajuda): ele manda um link e a tarefa só acontece quando você abre no sistema e
                clica em Confirmar, em até 15 minutos.
              </span>
            </li>
            <li className="flex gap-2">
              <Icone nome="proibido" tamanho={16} className="mt-0.5 shrink-0" />
              <span>Não vê senhas nem telefone, CPF, endereço ou e-mail dos clientes. Só o login do dono liga.</span>
            </li>
          </ul>
          <p className="text-xs text-texto-fraco">As conversas ficam na conta do Claude de quem conectou. O sistema guarda só qual consulta foi feita e quando.</p>
        </section>
      </div>

      <section className="cartao mt-4 space-y-3 p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="rotulo">Conexões ligadas</p>
          <p className="text-xs text-texto-fraco">
            Últimos 30 dias: <span className="font-numero">{consultas30.toLocaleString("pt-BR")}</span> {consultas30 === 1 ? "pedido" : "pedidos"} ·{" "}
            <span className="font-numero">{acoes30.toLocaleString("pt-BR")}</span> {acoes30 === 1 ? "tarefa confirmada" : "tarefas confirmadas"}
          </p>
        </div>
        {conexoes.length === 0 ? (
          <p className="text-sm text-texto-suave">Nenhum Claude ligado ainda. Siga os passos acima para conectar.</p>
        ) : (
          <ul className="divide-y divide-borda text-sm">
            {conexoes.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <div className="min-w-0">
                  <p className="font-semibold text-texto">
                    {c.quem} · {c.onde}
                  </p>
                  <p className="text-xs text-texto-fraco">
                    Ligado em {dataBr(c.desde)} · {haQuanto(c.uso)}
                  </p>
                </div>
                <BotaoAcao aoClicar={() => desligar(c)} className="btn-mini">
                  Desligar
                </BotaoAcao>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
