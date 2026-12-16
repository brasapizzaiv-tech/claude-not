"use client";

import { Icone } from "@/components/icone";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  lancarNota,
  estornarNota,
  vincularFornecedorNota,
  definirTipoNota,
  definirCategoriaNota,
  criarEVincularFornecedor,
  definirValorBoleto,
} from "../actions";
import { Combobox } from "@/components/combobox";
import { avisar, confirmar } from "@/components/dialogo";
import { dataBR, numeroBR } from "@/lib/format";
import { listaDeNotas, notasDoMesmoBoleto, type NotaIrma } from "@/lib/boleto-junto";
import { juntarBoletoDasNotas } from "../actions";
import { BoletoJunto, perguntarJuntar } from "./boleto-junto";

const campo =
  "campo";
const moeda = (n: number) =>
  n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const num = numeroBR;

type Cat = { id: string; tipo: string; grupo: string; nome: string };
type Parcela = { numero: string | null; vencimento: string | null; valor: number };

export function LancamentoNota({
  notaId,
  situacao,
  fornecedorId,
  fornecedorNome,
  emitCnpj,
  emitNome,
  vencimento,
  competenciaInicial,
  fornecedores,
  tipo,
  dreCategoriaId,
  categorias,
  parcelas,
  valorNota,
  valorBoleto,
  semConta = false,
  numero = null,
  irmas = [],
}: {
  notaId: string;
  situacao: string;
  fornecedorId: string | null;
  fornecedorNome: string | null;
  emitCnpj: string | null;
  emitNome: string | null;
  vencimento: string | null;
  competenciaInicial: string;
  fornecedores: { id: string; nome: string }[];
  tipo: string;
  dreCategoriaId: string | null;
  categorias: Cat[];
  parcelas: Parcela[];
  valorNota: number;
  valorBoleto: number | null;
  semConta?: boolean; // marcada como lançada, mas sem conta a pagar ligada
  numero?: string | null;
  /** Outras notas do fornecedor que podem estar no mesmo boleto (0366). */
  irmas?: NotaIrma[];
}) {
  const router = useRouter();
  const [proc, start] = useTransition();
  const [venc, setVenc] = useState(vencimento ?? "");
  const [comp, setComp] = useState(competenciaInicial);
  const [fornSel, setFornSel] = useState(fornecedorId ?? "");
  const [trocando, setTrocando] = useState(false);
  const [modoNovo, setModoNovo] = useState(false);
  const [novoNome, setNovoNome] = useState(emitNome ?? "");
  const [catSel, setCatSel] = useState(dreCategoriaId ?? "");
  const temParcelas = parcelas.length > 1;
  const [parcelar, setParcelar] = useState(temParcelas);
  // Boleto de várias notas: o campo mostra o boleto inteiro (a nota guarda só a parte dela).
  const juntas = irmas.filter((n) => n.junta);
  const somaNotas = juntas.reduce((s, n) => s + n.valor, valorNota);
  const emCampo = (v: number | null) => (v != null ? Number(v).toFixed(2).replace(".", ",") : "");
  const [boleto, setBoleto] = useState(
    emCampo(juntas.length > 0 ? juntas.reduce((s, n) => s + (n.valorBoleto ?? n.valor), valorBoleto ?? valorNota) : valorBoleto),
  );
  const [msgBoleto, setMsgBoleto] = useState<string | null>(null);

  // Com a marca de "lançada" mas sem conta, a tela precisa deixar lançar de novo.
  const lancada = situacao === "lancada" && !semConta;
  const ehServico = tipo === "servico";

  function mudarTipo(t: string) {
    if (t === tipo || lancada) return;
    start(async () => {
      await definirTipoNota(notaId, t);
      router.refresh();
    });
  }
  const [fixadoNoForn, setFixadoNoForn] = useState(false);
  function mudarCategoria(id: string) {
    setCatSel(id);
    setFixadoNoForn(false);
    start(async () => {
      await definirCategoriaNota(notaId, id || null);
    });
  }
  // "Usar sempre": grava a categoria (e o tipo) como padrão do fornecedor.
  function fixarNoFornecedor() {
    if (!catSel || !fornecedorId) return;
    start(async () => {
      await definirCategoriaNota(notaId, catSel, true);
      setFixadoNoForn(true);
    });
  }
  function vincularForn() {
    start(async () => {
      await vincularFornecedorNota(notaId, fornSel || null);
      setTrocando(false);
      router.refresh();
    });
  }
  function cadastrarForn() {
    if (!novoNome.trim()) return;
    start(async () => {
      await criarEVincularFornecedor(notaId, novoNome.trim(), emitCnpj);
      setModoNovo(false);
      router.refresh();
    });
  }
  function salvarBoleto() {
    setMsgBoleto(null);
    const v = num(boleto);
    start(async () => {
      // O valor fecha com a soma de duas notas: é o mesmo boleto? (sem isso ele
      // entrava inteiro em cada nota e a conta aparecia duas vezes)
      const parecem = juntas.length === 0 ? notasDoMesmoBoleto(v, { valor: valorNota }, irmas) : [];
      if (parecem.length > 0 && (await perguntarJuntar(numero, valorNota, v, parecem, "Se não for o mesmo boleto, cancele: o valor fica só nesta nota."))) {
        const j = await juntarBoletoDasNotas([notaId, ...parecem.map((n) => n.id)], v, venc || null);
        setMsgBoleto(j.ok ? `✓ Boleto de ${moeda(v)} juntando ${listaDeNotas([numero, ...parecem.map((n) => n.numero)])}.` : (j.erro ?? "Não consegui juntar as notas."));
        router.refresh();
        return;
      }
      const r = await definirValorBoleto(notaId, v > 0 ? v : null);
      setMsgBoleto(
        r.erro
          ? r.erro
          : v > 0
            ? `✓ Boleto de ${moeda(v)} salvo${
                Math.abs(v - somaNotas) >= 0.01
                  ? ` — diferença de ${moeda(Math.abs(v - somaNotas))} ${
                      v > somaNotas ? "em custas" : "de desconto"
                    } vai para Despesas Bancárias`
                  : ""
              }.`
            : juntas.length > 0 ? "✓ Voltou a valer a soma das notas." : "✓ Voltou a valer o valor da nota.",
      );
      router.refresh();
    });
  }
  function lancar() {
    start(async () => {
      await lancarNota(notaId, {
        vencimento: venc || null,
        competencia: comp || null,
        parcelar: temParcelas && parcelar,
      });
      router.refresh();
    });
  }
  function estornar() {
    start(async () => {
      if (!(await confirmar("Estornar esta nota?", {
        detalhe: "As contas dela saem do Contas a pagar e a nota volta pra pendente (dá pra lançar de novo).",
        perigo: true,
        okTexto: "Estornar",
      })))
        return;
      const r = await estornarNota(notaId);
      if (!r.ok) { void avisar(r.mensagem); return; }
      router.refresh();
    });
  }

  const btnTipo = (ativo: boolean) =>
    `rounded-controle px-4 py-2 text-sm font-medium ${
      ativo
        ? "bg-orange-500 text-marca-sobre-primaria"
        : "border border-borda-forte text-texto-suave hover:bg-superficie-suave   "
    }`;

  const faltaCategoria = ehServico && !catSel;

  return (
    <div className="mt-4 space-y-4 cartao p-4">
      <h2 className="text-sm font-semibold text-texto">
        Lançar no financeiro
      </h2>

      {/* Tipo da nota */}
      <div>
        <label className="mb-1 block text-xs text-texto-suave">Tipo da nota</label>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => mudarTipo("mercadoria")}
            disabled={proc || lancada}
            className={btnTipo(!ehServico)}
          >
            <Icone nome="compras" tamanho={15} className="mr-1.5" /> Mercadoria
          </button>
          <button
            type="button"
            onClick={() => mudarTipo("servico")}
            disabled={proc || lancada}
            className={btnTipo(ehServico)}
          >
            <Icone nome="cupom" tamanho={15} className="mr-1.5" /> Serviço
          </button>
        </div>
        {ehServico && (
          <p className="mt-1 text-mini text-texto-fraco">
            Nota de serviço: lança o valor total na categoria de despesa
            escolhida (sem CMV por produto).
          </p>
        )}
      </div>

      {/* Fornecedor */}
      <div>
        <label className="mb-1 block text-xs text-texto-suave">Fornecedor</label>
        {fornecedorId && !trocando ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-controle bg-green-100 px-3 py-1.5 text-sm font-medium text-ok-texto dark:bg-green-950 dark:text-green-300">
              ✓ {fornecedorNome}
            </span>
            <button
              onClick={() => setTrocando(true)}
              className="btn-mini"
            >
              Trocar
            </button>
          </div>
        ) : modoNovo ? (
          <div className="flex flex-wrap items-center gap-2">
            <p className="w-full text-xs text-texto-suave">
              Novo fornecedor com o CNPJ da nota ({emitCnpj || "sem CNPJ"}):
            </p>
            <input aria-label="Nome do fornecedor"
              value={novoNome}
              onChange={(e) => setNovoNome(e.target.value)}
              placeholder="Nome do fornecedor"
              className={`${campo} min-w-56 flex-1`}
            />
            <button
              onClick={cadastrarForn}
              disabled={proc || !novoNome.trim()}
              className="rounded-controle bg-texto px-3 py-2 text-sm font-medium text-fundo hover:opacity-90 disabled:opacity-60"
            >
              Cadastrar e vincular
            </button>
            <button
              onClick={() => setModoNovo(false)}
              className="btn-mini"
            >
              Cancelar
            </button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            {!fornecedorId && (
              <p className="w-full rounded-controle bg-amber-50 px-3 py-2 text-xs text-aviso-texto dark:bg-amber-950 dark:text-amber-300">
                Não reconheci o fornecedor pelo CNPJ ({emitCnpj || "?"}). Escolha
                abaixo, ou cadastre um novo.
              </p>
            )}
            <div className="min-w-56 flex-1">
              <Combobox
                options={fornecedores.map((f) => ({ value: f.id, label: f.nome }))}
                value={fornSel}
                onChange={setFornSel}
                placeholder="Buscar fornecedor..."
                className={`${campo} w-full`}
              />
            </div>
            <button
              onClick={vincularForn}
              disabled={proc}
              className="rounded-controle bg-zinc-800 px-3 py-2 text-sm font-medium text-white hover:bg-zinc-900 disabled:opacity-60 dark:bg-zinc-700"
            >
              Vincular
            </button>
            <button
              onClick={() => {
                setNovoNome(emitNome ?? "");
                setModoNovo(true);
              }}
              className="rounded-controle border border-borda-forte px-3 py-2 text-sm font-medium text-texto-suave hover:bg-superficie-suave dark:border-borda-forte"
            >
              <Icone nome="novo" tamanho={14} className="mr-1" /> Cadastrar novo
            </button>
          </div>
        )}
      </div>

      {/* Categoria da despesa (só serviço) */}
      {ehServico && (
        <div>
          <label className="mb-1 block text-xs text-texto-suave">
            Categoria da despesa (DRE)
          </label>
          <Combobox
            options={categorias.map((c) => ({
              value: c.id,
              label: `${c.grupo} — ${c.nome}`,
            }))}
            value={catSel}
            onChange={mudarCategoria}
            placeholder="Buscar categoria..."
            disabled={lancada}
            className={`${campo} w-full`}
          />
          {catSel && fornecedorId && (
            <button
              type="button"
              onClick={fixarNoFornecedor}
              disabled={proc || fixadoNoForn}
              className="btn-mini mt-1"
            >
              {fixadoNoForn ? `Fixado: as próximas notas de ${fornecedorNome} já vêm com essa categoria` : `Usar sempre esta categoria para ${fornecedorNome}`}
            </button>
          )}
        </div>
      )}

      {/* Parcelamento (duplicatas do XML) */}
      {temParcelas && (
        <div className="rounded-cartao border border-borda bg-info-fundo p-3">
          <label className="flex items-center gap-2 text-sm font-medium text-texto">
            <input
              type="checkbox"
              checked={parcelar}
              disabled={lancada}
              onChange={(e) => setParcelar(e.target.checked)}
            />
            Lançar parcelado — {parcelas.length}x (uma conta a pagar por parcela)
          </label>
          <div className="mt-2 flex flex-wrap gap-2">
            {parcelas.map((p, i) => (
              <span
                key={i}
                className="rounded-controle border border-borda bg-painel-cartao px-2.5 py-1 text-xs text-texto-suave"
              >
                {p.numero ?? i + 1}: {p.vencimento ? dataBR(p.vencimento) : "—"} ·{" "}
                {moeda(Number(p.valor))}
              </span>
            ))}
          </div>
          <p className="mt-1 text-mini text-texto-fraco">
            Parcelas lidas do XML da nota. Desmarque para lançar como uma conta
            única no vencimento abaixo.
          </p>
        </div>
      )}

      {/* Vencimento + Competência */}
      <div className="flex flex-wrap gap-3">
        <div>
          <label className="mb-1 block text-xs text-texto-suave">
            Vencimento do boleto
            {parcelar && temParcelas ? " (usando as parcelas acima)" : ""}
          </label>
          <input
            type="date"
            value={venc}
            disabled={lancada || (parcelar && temParcelas)}
            onChange={(e) => setVenc(e.target.value)}
            className={campo}
          />
        </div>
        <div>
          <label className="mb-1 block text-xs text-texto-suave">Competência (mês)</label>
          <input
            type="month"
            value={comp}
            disabled={lancada}
            onChange={(e) => setComp(e.target.value)}
            className={campo}
          />
        </div>
      </div>

      {/* Valor cobrado no boleto (custas/juros do banco) */}
      {!(parcelar && temParcelas) && (
        <div className="rounded-cartao border border-amber-200 bg-amber-50/50 p-3 dark:border-amber-900 dark:bg-amber-950/20">
          <label className="mb-1 block text-xs font-medium text-texto-suave">
            Valor do boleto (com custas/juros)
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <input
              inputMode="decimal"
              value={boleto}
              aria-label="Valor do boleto"
              placeholder={emCampo(somaNotas)}
              onChange={(e) => setBoleto(e.target.value)}
              className={`${campo} w-32 text-right`}
            />
            <button
              type="button"
              onClick={salvarBoleto}
              disabled={proc}
              className="rounded-controle bg-amber-600 px-3 py-2 text-sm font-medium text-white hover:bg-amber-700 disabled:opacity-60"
            >
              Salvar valor do boleto
            </button>
            {boleto && (
              <button disabled={proc}
                type="button"
                onClick={() => {
                  setBoleto(juntas.length > 0 ? emCampo(somaNotas) : "");
                  start(async () => {
                    const r = await definirValorBoleto(notaId, null);
                    setMsgBoleto(r.erro ? r.erro : juntas.length > 0 ? "✓ Voltou a valer a soma das notas." : "✓ Voltou a valer o valor da nota.");
                    router.refresh();
                  });
                }}
                className="btn-mini"
              >
                {juntas.length > 0 ? "Usar a soma das notas" : "Usar o valor da nota"}
              </button>
            )}
          </div>
          <p className="mt-1 text-mini text-texto-suave">
            {juntas.length > 0 ? `${juntas.length + 1} notas` : "Nota"}: {moeda(somaNotas)}
            {num(boleto) > 0 && Math.abs(num(boleto) - somaNotas) >= 0.01 && (
              <>
                {" · "}
                {num(boleto) > somaNotas ? "custas" : "desconto"} de{" "}
                <b>{moeda(Math.abs(num(boleto) - somaNotas))}</b> (vai para
                Despesas Bancárias, sem mexer no CMV)
              </>
            )}
          </p>
          {msgBoleto && (
            <p role="status" className="mt-1 text-mini text-texto-suave">{msgBoleto}</p>
          )}
          <BoletoJunto
            notaId={notaId}
            numero={numero}
            valorNota={valorNota}
            irmas={irmas}
            total={num(boleto)}
            vencimento={venc || null}
            aoMudar={(msg, valorCampo) => {
              setMsgBoleto(msg);
              // Separou: o campo volta a ser o desta nota (a parte dela, com as custas se estavam aqui).
              setBoleto(emCampo(valorCampo ?? valorBoleto));
            }}
          />
        </div>
      )}

      {/* Marcada como lançada, mas a conta não existe (apagada numa limpeza) */}
      {semConta && (
        <div className="rounded-cartao border border-amber-300 bg-amber-50 p-3 text-sm dark:border-amber-900 dark:bg-amber-950/30">
          <p className="font-semibold text-aviso-texto dark:text-amber-300">
            <Icone nome="alerta" tamanho={15} className="mr-1.5" /> Esta nota está marcada como lançada, mas não tem conta a pagar.
          </p>
          <p className="mt-1 text-aviso-texto/90 dark:text-amber-400/90">
            Sem a conta ela não aparece no Contas a pagar nem na conciliação do banco.
            Confira o vencimento acima e clique em <b>Lançar no financeiro</b> — mas só
            se o pagamento já não estiver lançado por fora, pra não duplicar.
          </p>
        </div>
      )}

      {/* Ação */}
      <div className="flex items-center gap-3 border-t border-borda pt-3">
        {lancada ? (
          <>
            <span className="text-sm font-medium text-ok-texto">✓ Lançada no financeiro</span>
            <button
              onClick={estornar}
              disabled={proc}
              className="btn-mini"
            >
              Estornar
            </button>
          </>
        ) : (
          <button
            onClick={lancar}
            disabled={proc || !fornecedorId || faltaCategoria}
            className="btn-principal min-h-11 px-5 text-sm"
            title={
              !fornecedorId
                ? "Vincule o fornecedor primeiro"
                : faltaCategoria
                  ? "Escolha a categoria da despesa"
                  : ""
            }
          >
            {proc ? "Lançando..." : "Lançar no financeiro"}
          </button>
        )}
      </div>
      {!ehServico && (
        <p className="text-mini text-texto-fraco">
          Dica: vincule cada item ao produto certo (abaixo) para o CMV cair na
          categoria do DRE. Sem vínculo, vai tudo para “Compras”.
        </p>
      )}
    </div>
  );
}
