"use client";

// O cliente escolhido na lista: cashback, endereços de entrega, cadastro e as
// compras de antes do sistema.
import { useEffect, useState } from "react";
import { BotaoAcao } from "@/components/enviar";
import { Icone } from "@/components/icone";
import { PainelAoLado } from "@/components/painel-ao-lado";
import { textoEndereco, type EnderecoCliente } from "@/lib/cliente-enderecos";
import { dataBR, type HistoricoDeFora } from "@/lib/clientes-tela";
import { enderecosDoCadastro } from "./actions";
import type { Cliente } from "./client";

export const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

function Dado({ nome, children }: { nome: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-1 text-[15px]">
      <dt className="shrink-0 text-texto-suave">{nome}</dt>
      <dd className="min-w-0 text-right font-semibold text-texto [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}
const BLOCO = "border-t border-borda px-5 py-4";
const TITULO = "mb-2 text-[13.5px] font-semibold text-texto-suave";

function Enderecos({ c }: { c: Cliente }) {
  const [lista, setLista] = useState<EnderecoCliente[] | "erro" | null>(null);
  useEffect(() => {
    let vivo = true;
    enderecosDoCadastro(c.id).then((l) => { if (vivo) setLista(l); }).catch(() => { if (vivo) setLista("erro"); });
    return () => { vivo = false; };
  }, [c.id]);
  // O endereço do cadastro (o da nota) só aparece se não estiver na lista de entrega.
  const doCadastro = c.logradouro ? textoEndereco({ logradouro: c.logradouro, numero: c.numero, bairro: c.bairro, municipio: c.municipio }, true) : "";
  return (
    <section aria-label="Endereços" className={BLOCO}>
      <h3 className={TITULO}>Endereços de entrega</h3>
      <div aria-live="polite" className="text-[15px] text-texto">
        {lista === null ? <p className="text-texto-suave">Buscando…</p>
          : lista === "erro" ? <p>Não consegui buscar. Confira a internet e abra o cliente de novo.</p>
          : lista.length === 0 ? <p>Nenhum ainda. Entra sozinho no primeiro pedido de entrega.</p>
          : (
            <ul className="grid gap-2">
              {lista.map((e) => (
                <li key={e.id}>
                  {textoEndereco(e)}
                  {(e.complemento || e.referencia) && <span className="block text-[13.5px] text-texto-suave">{[e.complemento, e.referencia && `Ref.: ${e.referencia}`].filter(Boolean).join(" · ")}</span>}
                </li>
              ))}
            </ul>
          )}
      </div>
      {doCadastro && <p className="mt-2 text-[13.5px] text-texto-suave">No cadastro (sai na nota): {doCadastro}</p>}
    </section>
  );
}

export function PainelCliente({ c, saldo, historico, aoFechar, aoEditar, aoVerCashback, aoExcluir }: {
  c: Cliente;
  saldo: number;
  historico?: HistoricoDeFora;
  aoFechar: () => void;
  aoEditar: () => void;
  aoVerCashback: () => void;
  aoExcluir: () => Promise<void>;
}) {
  return (
    <PainelAoLado rotuladoPor="titulo-cliente" aoFechar={aoFechar}>
      <div className="flex items-start gap-3 px-5 pb-3 pt-4">
        <div className="min-w-0 flex-1">
          <h2 id="titulo-cliente" className="font-numero text-xl font-bold text-texto [overflow-wrap:anywhere]">{c.nome}</h2>
          <p className="text-[13.5px] text-texto-suave">{c.telefone || "Sem telefone"}</p>
        </div>
        <button type="button" aria-label="Fechar" onClick={aoFechar} className="btn-icone -mr-1"><Icone nome="fechar" tamanho={18} /></button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="px-5 pb-4"><button type="button" onClick={aoEditar} className="btn-principal w-full">Editar cadastro</button></div>

        <div className={BLOCO}>
          <div className="flex items-center gap-3 rounded-controle bg-destaque px-4 py-3">
            <div className="min-w-0 flex-1">
              <p className="text-[13.5px] text-texto-suave">Cashback</p>
              <p className="numero-grande text-2xl text-texto">{brl(saldo)}</p>
            </div>
            <button type="button" onClick={aoVerCashback} className="btn-mini">Ver e ajustar</button>
          </div>
        </div>

        <Enderecos c={c} />

        <section aria-label="Cadastro" className={BLOCO}>
          <h3 className={TITULO}>Cadastro</h3>
          <dl>
            <Dado nome="CNPJ ou CPF">{c.cpf_cnpj || "Não informado"}</Dado>
            {c.ie && <Dado nome="Inscrição estadual">{c.ie}</Dado>}
            {c.email && <Dado nome="E-mail">{c.email}</Dado>}
            <Dado nome="Limite do fiado">{c.limite_credito != null ? brl(Number(c.limite_credito)) : "Sem limite"}</Dado>
            <Dado nome="Promoções no WhatsApp">{c.aceita_promocoes === true ? "Aceita" : c.aceita_promocoes === false ? "Não quer" : "Não perguntado"}</Dado>
            <Dado nome="Aniversário">{c.nascimento ? dataBR(c.nascimento) : "Não informado"}</Dado>
            {c.aceita_aniversario && <Dado nome="Promoção de aniversário">Quer</Dado>}
            <Dado nome="Benefícios">{c.sem_beneficios ? `Sem benefícios${c.sem_beneficios_motivo ? `: ${c.sem_beneficios_motivo}` : ""}` : "Ligados"}</Dado>
          </dl>
        </section>

        {historico && historico.pedidos > 0 && (
          <section aria-label="Compras no Suitable" className={BLOCO}>
            <h3 className={TITULO}>Compras no Suitable, até 26/11/2026</h3>
            <p className="text-[15px] text-texto">
              {historico.pedidos} {historico.pedidos === 1 ? "pedido" : "pedidos"} · {brl(historico.total)}
              {historico.ultima ? ` · ${historico.pedidos === 1 ? "em" : "último em"} ${dataBR(historico.ultima)}` : ""}
            </p>
          </section>
        )}

        <div className={BLOCO}><BotaoAcao aoClicar={aoExcluir} className="btn-mini btn-perigo">Excluir</BotaoAcao></div>
      </div>
    </PainelAoLado>
  );
}
