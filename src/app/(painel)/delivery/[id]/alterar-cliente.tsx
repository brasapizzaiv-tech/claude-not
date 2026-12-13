"use client";

// "Alterar cliente" na tela do pedido (pedido do Rafael, 07/12/2026): corrige
// nome, telefone e endereço no pedido e no cadastro, também depois de entregue.
// Pedido que ainda não saiu troca o endereço pelo Editar pedido (refaz a taxa).
//
// 12/12/2026: o pedido pode ser de OUTRA pessoa. A busca no alto acha um
// cliente do cadastro (nome ou telefone) ou abre um cliente novo, e o pedido
// passa pra ele sem mexer no cadastro de quem estava antes. Antes, escrever
// outro nome aqui trocava o nome no cadastro do cliente errado.
//
// 12/12/2026 (noite): "Entregar no endereço do cadastro". Em pedido que ainda
// não saiu, o endereço do cadastro (do cliente novo, ou de quem já está no
// pedido) entra no pedido e a taxa é refeita; a tela mostra a taxa antes de
// salvar. Antes era preciso trocar o cliente e depois abrir o Editar pedido.

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { avisar } from "@/components/dialogo";
import { BotaoAcao } from "@/components/enviar";
import { cidadeDaLista } from "@/lib/delivery-cidades";
import { textoEndereco, type EnderecoCliente } from "@/lib/cliente-enderecos";
import { alterarClientePedido, buscarClienteParaTroca, enderecosDoCliente, previaEnderecoDoCadastro } from "../actions";

type Endereco = { logradouro: string; numero: string; complemento: string; bairro: string; cidade: string; referencia: string };
type Achado = Awaited<ReturnType<typeof buscarClienteParaTroca>>[number];
type Troca = { tipo: "cadastro"; c: Achado } | { tipo: "novo" } | null;
type Previa = Extract<Awaited<ReturnType<typeof previaEnderecoDoCadastro>>, { ok: true }>;
const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const taxaTxt = (n: number) => (n > 0 ? brl(n) : "grátis");

const enderecoDe = (c: Achado) => [[c.logradouro, c.numero].map((v) => (v ?? "").trim()).filter(Boolean).join(", "), (c.bairro ?? "").trim()].filter(Boolean).join(" · ");
/** Endereços do cliente achado (clientes de antes da lista 0356 vêm sem ela). */
const listaDe = (c: Achado): EnderecoCliente[] => c.enderecos ?? [];
const temEndereco = (c: Achado) => !!(c.logradouro ?? "").trim() || listaDe(c).length > 0;
const resumoDe = (c: Achado) => (listaDe(c).length > 1 ? `${listaDe(c).length} endereços` : enderecoDe(c) || (listaDe(c)[0] ? textoEndereco(listaDe(c)[0]) : "sem endereço"));
// Texto comprido dentro do botão: quebra a linha em vez de vazar.
const BOTAO_ENDERECO = "btn-mini h-auto min-h-11 w-full justify-start whitespace-normal py-2 text-left";

export function AlterarCliente({ pedidoId, clienteId, nome, telefone, entrega, jaSaiu, situacao, endereco, cidades, temCadastro, aoFechar, buscar = buscarClienteParaTroca, previa = previaEnderecoDoCadastro, listar = enderecosDoCliente }: {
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
  /** Conta do endereço do cadastro: endereço, área e taxa (a tela de verdade usa a do servidor). */
  previa?: typeof previaEnderecoDoCadastro;
  /** Lista de endereços de um cliente (a tela de verdade usa a do servidor). */
  listar?: typeof enderecosDoCliente;
}) {
  const router = useRouter();
  const [n, setN] = useState(nome);
  const [fone, setFone] = useState(telefone);
  const endDoPedido = (): Endereco => ({ ...endereco, cidade: cidadeDaLista(cidades, endereco.cidade) ?? endereco.cidade });
  const [end, setEnd] = useState<Endereco>(endDoPedido);
  const [noCadastro, setNoCadastro] = useState(true);
  const comEndereco = entrega && jaSaiu;
  // Pedido que ainda não saiu: o endereço do cadastro entra no pedido com a taxa refeita.
  const podePuxar = entrega && !jaSaiu;
  const [puxar, setPuxar] = useState<(Previa & { enderecoId: string | null }) | null>(null);
  const [puxarErro, setPuxarErro] = useState<string | null>(null);
  /** Cliente com mais de um endereço (0356): a tela pergunta qual. */
  const [opcoes, setOpcoes] = useState<{ clienteId: string; lista: EnderecoCliente[] } | null>(null);
  async function verEnderecoDoCadastro(id: string, enderecoId: string | null) {
    setPuxarErro(null);
    try {
      const r = await previa(pedidoId, id, enderecoId);
      if (r.ok) { setPuxar({ ...r, enderecoId }); setOpcoes(null); } else setPuxarErro(r.mensagem);
    } catch {
      setPuxarErro("Não consegui calcular a entrega agora. Confira a internet e tente de novo.");
    }
  }
  /** "Entregar no endereço do cadastro": um endereço vai direto pra conta; vários, pergunta qual. */
  async function puxarDe(id: string | null, conhecidos?: EnderecoCliente[]) {
    setPuxarErro(null);
    if (!id) return;
    let lista = conhecidos;
    if (!lista) { try { lista = await listar(id); } catch { lista = []; } }
    if (lista.length > 1) { setOpcoes({ clienteId: id, lista }); return; }
    await verEnderecoDoCadastro(id, lista[0]?.id ?? null);
  }
  const soltarEndereco = () => { setPuxar(null); setPuxarErro(null); setOpcoes(null); };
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
    soltarEndereco();
    setTroca({ tipo: "cadastro", c });
    setN(c.nome);
    setFone(c.telefone ?? "");
    limparBusca();
  }
  function clienteNovo() {
    // O que foi escrito na busca já vai pro campo certo.
    const t = busca.trim();
    const soNumero = /\d/.test(t) && !/[a-zà-ú]/i.test(t);
    soltarEndereco();
    setTroca({ tipo: "novo" });
    setN(soNumero ? "" : t);
    setFone(soNumero ? t : "");
    limparBusca();
  }
  function voltarProDeAntes() { soltarEndereco(); setTroca(null); setN(nome); setFone(telefone); setEnd(endDoPedido()); }
  const outros = achados.filter((c) => c.id !== clienteId);
  const soODeAgora = achados.length > 0 && outros.length === 0;
  const buscaPronta = !!buscado && buscado === busca.trim();

  async function salvar() {
    let r: Awaited<ReturnType<typeof alterarClientePedido>>;
    try {
      r = await alterarClientePedido(pedidoId, {
        nome: n, telefone: fone, endereco: comEndereco ? end : null, noCadastro,
        trocar: troca?.tipo === "cadastro" ? { clienteId: troca.c.id } : troca?.tipo === "novo" ? { novo: true } : null,
        enderecoDoCadastro: podePuxar && !!puxar, enderecoId: puxar?.enderecoId ?? null,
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
                    <span className="block text-texto-suave">{[c.telefone || "sem telefone", resumoDe(c)].join(" · ")}</span>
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
              <p className="mt-1 text-texto-suave">No cadastro: {[troca.c.telefone || "sem telefone", resumoDe(troca.c)].join(" · ")}</p>
            </>
          ) : (
            <p><strong>Cliente novo.</strong> Escreva o nome e o telefone: ele entra no cadastro e o pedido passa pra ele. O cadastro de {nome || "quem estava antes"} não muda.</p>
          )}
          <div className="mt-2 flex flex-wrap gap-2">
            {troca.tipo === "cadastro" && comEndereco && listaDe(troca.c).length > 1 && listaDe(troca.c).map((e) => (
              <button
                key={e.id} type="button" className={BOTAO_ENDERECO}
                onClick={() => setEnd({
                  logradouro: e.logradouro, numero: e.numero ?? "", complemento: e.complemento ?? "", bairro: e.bairro ?? "",
                  cidade: cidadeDaLista(cidades, e.municipio) ?? (e.municipio || end.cidade), referencia: e.referencia ?? "",
                })}
              >Usar: {textoEndereco(e, true)}</button>
            ))}
            {troca.tipo === "cadastro" && comEndereco && listaDe(troca.c).length <= 1 && !!(troca.c.logradouro ?? "").trim() && (
              <button
                type="button" className="btn-mini"
                onClick={() => setEnd({
                  logradouro: troca.c.logradouro ?? "", numero: troca.c.numero ?? "", complemento: troca.c.complemento ?? "", bairro: troca.c.bairro ?? "",
                  cidade: cidadeDaLista(cidades, troca.c.municipio) ?? (troca.c.municipio || end.cidade), referencia: "",
                })}
              >Usar o endereço do cadastro</button>
            )}
            {troca.tipo === "cadastro" && podePuxar && !puxar && !opcoes && temEndereco(troca.c) && (
              <BotaoAcao aoClicar={() => puxarDe(troca.c.id, listaDe(troca.c))} className="btn-mini">Entregar no endereço do cadastro</BotaoAcao>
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

      {podePuxar && opcoes && !puxar && (
        <div className="rounded-controle bg-painel-cartao p-3 text-sm">
          <p className="rotulo">Qual endereço?</p>
          <ul className="mt-2 space-y-2">
            {opcoes.lista.map((e) => (
              <li key={e.id}>
                <BotaoAcao aoClicar={() => verEnderecoDoCadastro(opcoes.clienteId, e.id)} className={BOTAO_ENDERECO}>{textoEndereco(e, true)}</BotaoAcao>
              </li>
            ))}
          </ul>
          <button type="button" onClick={soltarEndereco} className="btn-mini mt-2">Deixar no endereço do pedido</button>
        </div>
      )}
      {podePuxar && puxar && (
        <div className="rounded-controle bg-painel-cartao p-3 text-sm shadow-[inset_0_0_0_2px_var(--marca-primaria)]">
          <p><strong>A entrega passa pra {puxar.texto}</strong>{puxar.areaNome ? ` (área "${puxar.areaNome}")` : ""}.</p>
          <p className="mt-1 text-texto-suave">
            {puxar.travado
              ? `Este pedido já foi pago (ou está com o Pix do app esperando) cobrando ${taxaTxt(puxar.cobrada)} de entrega: o valor dele não muda.${Math.abs(puxar.taxaDoEndereco - puxar.cobrada) > 0.009 ? ` Pelo endereço novo sairia por ${taxaTxt(puxar.taxaDoEndereco)}.` : ""}`
              : Math.abs(puxar.taxa - puxar.cobrada) > 0.009
                ? `A taxa de entrega passa de ${taxaTxt(puxar.cobrada)} pra ${taxaTxt(puxar.taxa)}${puxar.taxaMotivo ? ` (${puxar.taxaMotivo})` : ""}. O total do pedido muda junto.`
                : `A taxa de entrega continua ${taxaTxt(puxar.taxa)}.`}
          </p>
          <button type="button" onClick={soltarEndereco} className="btn-mini mt-2">Deixar no endereço do pedido</button>
        </div>
      )}
      {puxarErro && <p role="alert" className="text-sm text-urgente-texto">{puxarErro}</p>}

      {podePuxar && !puxar && !opcoes && !troca && temCadastro && clienteId && (
        <div className="flex flex-wrap items-center gap-2 text-sm text-texto-suave">
          <span>A entrega é em outro endereço do cadastro de {nome || "quem está no pedido"}?</span>
          <BotaoAcao aoClicar={() => puxarDe(clienteId)} className="btn-mini">Entregar no endereço do cadastro</BotaoAcao>
        </div>
      )}

      {entrega && !jaSaiu && !puxar && (
        <p className="flex flex-wrap items-center gap-2 text-sm text-texto-suave">
          <span>{troca ? "A entrega continua no endereço que está no pedido. Pra escrever outro endereço, salve aqui e depois use o Editar pedido, que refaz a taxa de entrega." : "Pra escrever outro endereço, use o Editar pedido, que refaz a taxa de entrega e já guarda no cadastro."}</span>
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
