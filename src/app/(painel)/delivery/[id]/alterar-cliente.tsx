"use client";

// "Alterar cliente" na tela do pedido (pedido do Rafael, 07/12/2026): corrige
// nome, telefone e endereço no pedido e no cadastro, também depois de entregue.
// Pedido que ainda não saiu troca o endereço pelo Editar pedido (refaz a taxa).
//
// 12/12/2026: o pedido pode ser de OUTRA pessoa. A busca no alto acha um
// cliente do cadastro (nome ou telefone) ou abre um cliente novo, e o pedido
// passa pra ele sem mexer no cadastro de quem estava antes. Antes, escrever
// outro nome aqui trocava o nome no cadastro do cliente errado.

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { avisar } from "@/components/dialogo";
import { BotaoAcao } from "@/components/enviar";
import { cidadeDaLista } from "@/lib/delivery-cidades";
import { alterarClientePedido, buscarClienteParaTroca } from "../actions";

type Endereco = { logradouro: string; numero: string; complemento: string; bairro: string; cidade: string; referencia: string };
type Achado = Awaited<ReturnType<typeof buscarClienteParaTroca>>[number];
type Troca = { tipo: "cadastro"; c: Achado } | { tipo: "novo" } | null;

const enderecoDe = (c: Achado) => [[c.logradouro, c.numero].map((v) => (v ?? "").trim()).filter(Boolean).join(", "), (c.bairro ?? "").trim()].filter(Boolean).join(" · ");

export function AlterarCliente({ pedidoId, clienteId, nome, telefone, entrega, jaSaiu, situacao, endereco, cidades, temCadastro, aoFechar, buscar = buscarClienteParaTroca }: {
  pedidoId: string;
  /** Cliente ligado ao pedido hoje (não aparece na busca de troca). */
  clienteId: string | null;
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
  /** Busca no cadastro (a tela de verdade usa a do servidor). */
  buscar?: typeof buscarClienteParaTroca;
}) {
  const router = useRouter();
  const [n, setN] = useState(nome);
  const [fone, setFone] = useState(telefone);
  const endDoPedido = (): Endereco => ({ ...endereco, cidade: cidadeDaLista(cidades, endereco.cidade) ?? endereco.cidade });
  const [end, setEnd] = useState<Endereco>(endDoPedido);
  const [noCadastro, setNoCadastro] = useState(true);
  const comEndereco = entrega && jaSaiu;
  // Cidade que está no pedido e não é uma das cadastradas continua na lista.
  const opcoesCidade = end.cidade && !cidadeDaLista(cidades, end.cidade) ? [...cidades, end.cidade] : cidades;

  // ---- Outra pessoa: busca no cadastro (sempre no banco) ----
  const [troca, setTroca] = useState<Troca>(null);
  const [busca, setBusca] = useState("");
  const [achados, setAchados] = useState<Achado[]>([]);
  /** O que a última busca terminada procurou ("" = ainda não buscou). */
  const [buscado, setBuscado] = useState("");
  const [falhou, setFalhou] = useState(false);
  const seq = useRef(0);
  const termoVale = (v: string) => v.trim().length >= 3;
  function digitarBusca(v: string) {
    setBusca(v);
    setFalhou(false);
    const vez = ++seq.current;
    if (!termoVale(v)) { setAchados([]); setBuscado(""); return; }
    setTimeout(async () => {
      if (vez !== seq.current) return;
      try {
        const r = await buscar(v);
        if (vez !== seq.current) return;
        setAchados(r);
        setBuscado(v.trim());
      } catch {
        if (vez === seq.current) { setAchados([]); setBuscado(""); setFalhou(true); }
      }
    }, 300);
  }
  function limparBusca() { seq.current++; setBusca(""); setAchados([]); setBuscado(""); setFalhou(false); }
  function escolher(c: Achado) {
    setTroca({ tipo: "cadastro", c });
    setN(c.nome);
    setFone(c.telefone ?? "");
    limparBusca();
  }
  function clienteNovo() {
    // O que foi escrito na busca já vai pro campo certo.
    const t = busca.trim();
    const soNumero = /\d/.test(t) && !/[a-zà-ú]/i.test(t);
    setTroca({ tipo: "novo" });
    setN(soNumero ? "" : t);
    setFone(soNumero ? t : "");
    limparBusca();
  }
  function voltarProDeAntes() { setTroca(null); setN(nome); setFone(telefone); setEnd(endDoPedido()); }
  const outros = achados.filter((c) => c.id !== clienteId);
  const soODeAgora = achados.length > 0 && outros.length === 0;
  const buscaPronta = !!buscado && buscado === busca.trim();

  async function salvar() {
    let r: Awaited<ReturnType<typeof alterarClientePedido>>;
    try {
      r = await alterarClientePedido(pedidoId, {
        nome: n, telefone: fone, endereco: comEndereco ? end : null, noCadastro,
        trocar: troca?.tipo === "cadastro" ? { clienteId: troca.c.id } : troca?.tipo === "novo" ? { novo: true } : null,
      });
    } catch {
      void avisar("Não consegui salvar agora.", "Confira a internet e tente de novo.");
      return;
    }
    if (!r.ok) { void avisar(r.mensagem); return; }
    aoFechar();
    router.refresh();
    if (r.aviso) void avisar(r.trocou ? "Cliente trocado." : "Cliente corrigido.", r.aviso);
  }

  const campo = (rotulo: string, k: keyof Endereco, extra = "") => (
    <label className={`block ${extra}`}>
      <span className="rotulo">{rotulo}</span>
      <input value={end[k]} onChange={(e) => setEnd({ ...end, [k]: e.target.value })} className="campo mt-1 w-full" />
    </label>
  );

  return (
    <div className="mt-3 space-y-3 rounded-controle bg-superficie-suave p-4">
      {!troca ? (
        <div>
          <label className="block">
            <span className="rotulo">É outra pessoa? Busque no cadastro</span>
            <input
              value={busca} onChange={(e) => digitarBusca(e.target.value)} type="search" autoComplete="off"
              placeholder="Nome ou telefone do cliente certo" className="campo mt-1 w-full"
            />
          </label>
          {outros.length > 0 && (
            <ul className="mt-2 overflow-hidden rounded-controle bg-painel-cartao">
              {outros.map((c) => (
                <li key={c.id} className="border-b border-borda last:border-b-0">
                  <button type="button" onClick={() => escolher(c)} className="block min-h-11 w-full px-3 py-2 text-left text-sm hover:bg-destaque">
                    <span className="block font-semibold">{c.nome}</span>
                    <span className="block text-texto-suave">{[c.telefone || "sem telefone", enderecoDe(c) || "sem endereço"].join(" · ")}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {falhou && <p role="alert" className="mt-2 text-sm text-urgente-texto">Não consegui buscar agora. Confira a internet e escreva de novo.</p>}
          {buscaPronta && (
            <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-texto-suave">
              {outros.length === 0 && <span>{soODeAgora ? `Só achei ${nome || "o cliente"}, que já é quem está neste pedido.` : "Ninguém no cadastro com esse nome ou telefone."}</span>}
              <button type="button" onClick={clienteNovo} className="btn-mini">Não está no cadastro: cliente novo</button>
            </div>
          )}
        </div>
      ) : (
        <div className="rounded-controle bg-destaque p-3 text-sm">
          {troca.tipo === "cadastro" ? (
            <>
              <p><strong>O pedido passa pra {troca.c.nome}.</strong> O cadastro de {nome || "quem estava antes"} não muda.</p>
              <p className="mt-1 text-texto-suave">No cadastro: {[troca.c.telefone || "sem telefone", enderecoDe(troca.c) || "sem endereço"].join(" · ")}</p>
            </>
          ) : (
            <p><strong>Cliente novo.</strong> Escreva o nome e o telefone: ele entra no cadastro e o pedido passa pra ele. O cadastro de {nome || "quem estava antes"} não muda.</p>
          )}
          <div className="mt-2 flex flex-wrap gap-2">
            {troca.tipo === "cadastro" && comEndereco && !!(troca.c.logradouro ?? "").trim() && (
              <button
                type="button" className="btn-mini"
                onClick={() => setEnd({
                  logradouro: troca.c.logradouro ?? "", numero: troca.c.numero ?? "", complemento: troca.c.complemento ?? "", bairro: troca.c.bairro ?? "",
                  cidade: cidadeDaLista(cidades, troca.c.municipio) ?? (troca.c.municipio || end.cidade), referencia: "",
                })}
              >Usar o endereço do cadastro</button>
            )}
            <button type="button" onClick={voltarProDeAntes} className="btn-mini">Voltar pro cliente de antes</button>
          </div>
        </div>
      )}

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
          <span>{troca ? "A entrega continua no endereço que está no pedido. Pra trocar o endereço, salve aqui e depois use o Editar pedido, que refaz a taxa de entrega." : "O endereço deste pedido se troca no Editar pedido, que refaz a taxa de entrega e já guarda no cadastro."}</span>
          {!troca && <Link href={`/delivery/${pedidoId}/editar`} className="btn-mini">Editar pedido</Link>}
        </p>
      )}

      {!troca && (
        <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm">
          <input type="checkbox" checked={noCadastro} onChange={(e) => setNoCadastro(e.target.checked)} className="h-5 w-5 accent-[var(--marca-primaria)]" />
          {temCadastro ? "Corrigir também o cadastro do cliente (vale pros próximos pedidos)" : "Guardar este cliente no cadastro"}
        </label>
      )}

      <div className="flex flex-wrap gap-2">
        <BotaoAcao aoClicar={salvar} className="btn-principal">{troca ? "Trocar cliente" : "Salvar"}</BotaoAcao>
        <button type="button" onClick={aoFechar} className="btn-mini">Fechar sem salvar</button>
      </div>
    </div>
  );
}
