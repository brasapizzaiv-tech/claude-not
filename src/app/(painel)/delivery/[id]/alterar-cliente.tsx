"use client";

// "Alterar cliente" na tela do pedido (pedido do Rafael, 07/12/2026): corrige
// nome, telefone e endereço no pedido e no cadastro, também depois de entregue.
// Pedido que ainda não saiu troca o endereço pelo Editar pedido (refaz a taxa).

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { avisar } from "@/components/dialogo";
import { BotaoAcao } from "@/components/enviar";
import { cidadeDaLista } from "@/lib/delivery-cidades";
import { alterarClientePedido } from "../actions";

type Endereco = { logradouro: string; numero: string; complemento: string; bairro: string; cidade: string; referencia: string };

export function AlterarCliente({ pedidoId, nome, telefone, entrega, jaSaiu, situacao, endereco, cidades, temCadastro, aoFechar }: {
  pedidoId: string;
  nome: string;
  telefone: string;
  entrega: boolean;
  /** Saiu, entregue ou cancelado: o Editar pedido não abre mais, então o endereço se corrige aqui. */
  jaSaiu: boolean;
  /** "já saiu pra entrega" / "já foi entregue" / "foi cancelado". */
  situacao: string;
  endereco: Endereco;
  cidades: string[];
  temCadastro: boolean;
  aoFechar: () => void;
}) {
  const router = useRouter();
  const [n, setN] = useState(nome);
  const [fone, setFone] = useState(telefone);
  const [end, setEnd] = useState<Endereco>(() => ({ ...endereco, cidade: cidadeDaLista(cidades, endereco.cidade) ?? endereco.cidade }));
  const [noCadastro, setNoCadastro] = useState(true);
  const comEndereco = entrega && jaSaiu;
  // Cidade que está no pedido e não é uma das cadastradas continua na lista.
  const opcoesCidade = end.cidade && !cidadeDaLista(cidades, end.cidade) ? [...cidades, end.cidade] : cidades;

  async function salvar() {
    const r = await alterarClientePedido(pedidoId, { nome: n, telefone: fone, endereco: comEndereco ? end : null, noCadastro });
    if (!r.ok) { void avisar(r.mensagem); return; }
    aoFechar();
    router.refresh();
    if (r.aviso) void avisar("Cliente corrigido.", r.aviso);
  }

  const campo = (rotulo: string, k: keyof Endereco, extra = "") => (
    <label className={`block ${extra}`}>
      <span className="rotulo">{rotulo}</span>
      <input value={end[k]} onChange={(e) => setEnd({ ...end, [k]: e.target.value })} className="campo mt-1 w-full" />
    </label>
  );

  return (
    <div className="mt-3 space-y-3 rounded-controle bg-superficie-suave p-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="rotulo">Nome</span>
          <input value={n} onChange={(e) => setN(e.target.value)} autoComplete="off" className="campo mt-1 w-full" />
        </label>
        <label className="block">
          <span className="rotulo">Telefone (com DDD)</span>
          <input value={fone} onChange={(e) => setFone(e.target.value)} inputMode="tel" autoComplete="off" className="campo mt-1 w-full" />
        </label>
      </div>

      {comEndereco && (
        <>
          <div className="grid grid-cols-3 gap-3">
            {campo("Rua", "logradouro", "col-span-2")}
            {campo("Nº", "numero")}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {campo("Bairro", "bairro")}
            <label className="block">
              <span className="rotulo">Cidade</span>
              {cidades.length > 0 ? (
                <select value={end.cidade} onChange={(e) => setEnd({ ...end, cidade: e.target.value })} className="campo mt-1 w-full">
                  {!end.cidade && <option value="">Escolha a cidade</option>}
                  {opcoesCidade.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              ) : (
                <input value={end.cidade} onChange={(e) => setEnd({ ...end, cidade: e.target.value })} className="campo mt-1 w-full" />
              )}
            </label>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {campo("Complemento", "complemento")}
            {campo("Ponto de referência", "referencia")}
          </div>
          <p className="text-sm text-texto-suave">Este pedido {situacao}: a taxa de entrega e o total dele ficam como foram cobrados. O que muda é o endereço escrito e o ponto no mapa.</p>
        </>
      )}

      {entrega && !jaSaiu && (
        <p className="flex flex-wrap items-center gap-2 text-sm text-texto-suave">
          <span>O endereço deste pedido se troca no Editar pedido, que refaz a taxa de entrega e já guarda no cadastro.</span>
          <Link href={`/delivery/${pedidoId}/editar`} className="btn-mini">Editar pedido</Link>
        </p>
      )}

      <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm">
        <input type="checkbox" checked={noCadastro} onChange={(e) => setNoCadastro(e.target.checked)} className="h-5 w-5 accent-[var(--marca-primaria)]" />
        {temCadastro ? "Corrigir também o cadastro do cliente (vale pros próximos pedidos)" : "Guardar este cliente no cadastro"}
      </label>

      <div className="flex flex-wrap gap-2">
        <BotaoAcao aoClicar={salvar} className="btn-principal">Salvar</BotaoAcao>
        <button type="button" onClick={aoFechar} className="btn-mini">Fechar sem salvar</button>
      </div>
    </div>
  );
}
