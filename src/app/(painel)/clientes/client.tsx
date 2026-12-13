"use client";

import { useState, useTransition } from "react";
import { BotaoAcao, Enviar } from "@/components/enviar";
import { avisar, confirmar } from "@/components/dialogo";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { salvarCliente, excluirCliente } from "./actions";
import { Janela } from "@/components/janela";
import { CashbackJanela } from "./cashback-janela";
import { EnderecosCliente } from "./enderecos";

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const soDigitos = (s: string | null | undefined) => String(s ?? "").replace(/\D/g, "");

export type Cliente = {
  id: string;
  nome: string;
  cpf_cnpj: string | null;
  limite_credito: number | null;
  ie: string | null;
  email: string | null;
  telefone: string | null;
  cep: string | null;
  logradouro: string | null;
  numero: string | null;
  complemento: string | null;
  bairro: string | null;
  municipio: string | null;
  uf: string | null;
  cod_municipio: string | null;
  aceita_promocoes?: boolean | null;
  nascimento?: string | null;
  aceita_aniversario?: boolean;
  sem_beneficios?: boolean;
  sem_beneficios_motivo?: string | null;
};

/** Compras de antes do sistema (Suitable): pedidos, total e a última data. */
export type HistoricoDeFora = { pedidos: number; total: number; ultima: string | null };

const campo =
  "campo w-full";

function F({
  nome,
  label,
  def,
  ph,
}: {
  nome: string;
  label: string;
  def?: string | null;
  ph?: string;
}) {
  return (
    <div>
      <label className="mb-1 block text-xs text-texto-suave">{label}</label>
      <input name={nome} defaultValue={def ?? ""} placeholder={ph} className={campo} />
    </div>
  );
}

export function ClientesClient({ clientes, buscaInicial = "", saldos = {}, historico = {}, souDono = false }: { clientes: Cliente[]; buscaInicial?: string; saldos?: Record<string, number>; historico?: Record<string, HistoricoDeFora>; souDono?: boolean }) {
  const [busca, setBusca] = useState(buscaInicial);
  const [filtro, setFiltro] = useState<"todos" | "cashback" | "sem">("todos");
  const [cashbackDe, setCashbackDe] = useState<Cliente | null>(null);
  const [saldoLocal, setSaldoLocal] = useState<Record<string, number>>({});
  const saldoDe = (id: string) => saldoLocal[id] ?? saldos[id] ?? 0;
  const [semBenef, setSemBenef] = useState(false);
  const [editando, setEditando] = useState<Cliente | null>(null);
  const [aberto, setAberto] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, start] = useTransition();
  const router = useRouter();
  // Fecha a janela só depois de salvar de verdade (antes ela ficava aberta e
  // parecia que não tinha salvado — e o cliente era cadastrado em dobro).
  function enviar(fd: FormData) {
    setErro(null);
    start(async () => {
      const r = await salvarCliente(fd);
      if (!r || !r.ok) { setErro(r?.mensagem ?? "Não consegui salvar."); return; }
      setAberto(false); setEditando(null);
      router.refresh();
    });
  }

  const q = busca.trim().toLowerCase();
  const qDig = soDigitos(q);
  const nCashback = clientes.filter((c) => saldoDe(c.id) > 0).length;
  const nSem = clientes.filter((c) => c.sem_beneficios).length;
  const filtrados = clientes
    .filter((c) => filtro === "todos" || (filtro === "cashback" ? saldoDe(c.id) > 0 : !!c.sem_beneficios))
    .filter((c) => !q || c.nome.toLowerCase().includes(q) || (c.cpf_cnpj ?? "").includes(q) || (qDig.length >= 4 && soDigitos(c.telefone).includes(qDig)));
  const abrir = (c: Cliente | null) => { setEditando(c); setSemBenef(!!c?.sem_beneficios); setAberto(true); };

  return (
    <div className="pagina">
      <Link href="/dashboard" className="btn-mini">← Início</Link>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="titulo-pagina">Clientes</h1>
          <p className="mt-1 text-sm text-texto-suave">Cadastro, cashback de cada um e quem fica sem benefícios (convênio).</p>
        </div>
        <button
          onClick={() => abrir(null)}
          className="btn-principal min-h-11 px-4 text-sm"
        >
          + Novo cliente
        </button>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <input aria-label="Buscar por nome, telefone ou CNPJ/CPF"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          placeholder="Buscar por nome, telefone ou CNPJ/CPF..."
          className={`${campo} max-w-md flex-1`}
        />
        {([["todos", "Todos", clientes.length], ["cashback", "Com cashback", nCashback], ["sem", "Sem benefícios", nSem]] as const).map(([k, rot, n]) => (
          <button key={k} type="button" onClick={() => setFiltro(k)} aria-pressed={filtro === k}
            className={`inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-sm font-semibold ${filtro === k ? "bg-texto text-painel-cartao" : "bg-painel-cartao text-texto shadow-sm"}`}>
            {rot}
            <span className={`rounded-full px-2 py-0.5 text-xs font-numero ${filtro === k ? "bg-primaria text-marca-sobre-primaria" : "bg-superficie-suave text-texto-suave"}`}>{n}</span>
          </button>
        ))}
      </div>

      <div className="mt-4 overflow-hidden rounded-cartao bg-painel-cartao">
        <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Tabela (role para os lados se precisar)">
          <table className="w-full text-sm">
            <tbody className="divide-y divide-borda">
              {filtrados.map((c) => (
                <tr key={c.id} className="">
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-texto">{c.nome}</span>
                      {saldoDe(c.id) > 0 && <span className="pilula">Cashback {brl(saldoDe(c.id))}</span>}
                      {c.sem_beneficios && <span className="pilula pilula-neutra" title={c.sem_beneficios_motivo ?? undefined}>Sem benefícios</span>}
                    </div>
                    <div className="text-xs text-texto-fraco">
                      {[c.telefone, c.cpf_cnpj, c.municipio, c.uf].filter(Boolean).join(" · ")}
                    </div>
                    {historico[c.id] && historico[c.id].pedidos > 0 && (
                      <div className="text-xs text-texto-fraco">
                        No Suitable: {historico[c.id].pedidos} {historico[c.id].pedidos === 1 ? "pedido" : "pedidos"} · {brl(historico[c.id].total)}
                        {historico[c.id].ultima ? ` · último em ${historico[c.id].ultima!.split("-").reverse().join("/")}` : ""}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    <button onClick={() => setCashbackDe(c)} className="btn-mini mr-1">Cashback</button>
                    <button onClick={() => abrir(c)} className="btn-mini mr-1">Editar</button>
                    <BotaoAcao
                      className="btn-mini btn-perigo"
                      aoClicar={async () => {
                        const ok = await confirmar(`Apagar os dados de ${c.nome}?`, {
                          detalhe: "Nome, telefone, endereço e CPF/CNPJ saem de todo o sistema, inclusive dos pedidos, reservas, vales e mensagens. Valores, fiado e notas fiscais ficam (a lei manda guardar). Não dá para desfazer.",
                          perigo: true,
                          okTexto: "Apagar os dados",
                        });
                        if (!ok) return;
                        const r = await excluirCliente(c.id);
                        if (!r.ok) await avisar(r.mensagem);
                        else router.refresh();
                      }}
                    >
                      Excluir
                    </BotaoAcao>
                  </td>
                </tr>
              ))}
              {filtrados.length === 0 && (
                <tr>
                  <td colSpan={99} className="px-4 py-8 text-center text-texto-fraco">{q ? "Nenhum cliente com essa busca. Confira o nome ou o telefone." : "Nenhum cliente ainda. Use + Novo cliente, acima."}</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {cashbackDe && (
        <CashbackJanela
          cliente={{ id: cashbackDe.id, nome: cashbackDe.nome }}
          souDono={souDono}
          semBeneficios={!!cashbackDe.sem_beneficios}
          onFechar={() => setCashbackDe(null)}
          onMudou={(s) => setSaldoLocal((m) => ({ ...m, [cashbackDe.id]: s }))}
        />
      )}

      {aberto && (
        <Janela>
          <form
            action={enviar}
            className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-cartao bg-painel-cartao p-5"
          >
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-lg font-bold text-texto">
                {editando ? "Editar cliente" : "Novo cliente"}
              </h2>
              <button aria-label="Fechar" type="button" onClick={() => setAberto(false)} className="btn-icone">✕</button>
            </div>
            {editando && <input type="hidden" name="id" value={editando.id} />}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs text-texto-suave">Nome / razão social *</label>
                <input name="nome" defaultValue={editando?.nome ?? ""} required className={campo} />
              </div>
              <F nome="cpf_cnpj" label="CNPJ / CPF" def={editando?.cpf_cnpj} />
              <label className="block">
                <span className="mb-1 block text-xs text-texto-suave">Limite de crédito (fiado)</span>
                <input
                  name="limite_credito"
                  defaultValue={editando?.limite_credito != null ? String(editando.limite_credito).replace(".", ",") : ""}
                  placeholder="vazio = sem limite"
                  inputMode="decimal"
                  className={campo}
                />
              </label>
              <F nome="ie" label="Inscrição Estadual" def={editando?.ie} />
              <F nome="email" label="E-mail" def={editando?.email} />
              <F nome="telefone" label="Telefone" def={editando?.telefone} />
              <label className="block">
                <span className="mb-1 block text-xs text-texto-suave">Promoções pelo WhatsApp</span>
                <select name="aceita_promocoes" defaultValue={editando?.aceita_promocoes === true ? "sim" : editando?.aceita_promocoes === false ? "nao" : ""} className={campo}>
                  <option value="">Não perguntado (recebe campanhas)</option>
                  <option value="sim">Aceita receber</option>
                  <option value="nao">Não quer receber</option>
                </select>
              </label>
              <label className="block">
                <span className="mb-1 block text-xs text-texto-suave">Aniversário</span>
                <input type="date" name="nascimento" defaultValue={editando?.nascimento ?? ""} className={campo} />
              </label>
              <label className="flex items-center gap-2 self-end pb-3 text-sm">
                <input type="checkbox" name="aceita_aniversario" defaultChecked={!!editando?.aceita_aniversario} className="h-4 w-4" /> Quer promoção de aniversário
              </label>
            </div>
            <div className={`mt-3 rounded-cartao p-3 ${semBenef ? "bg-destaque" : "bg-superficie-suave"}`}>
              <label className="flex min-h-11 cursor-pointer items-center gap-3">
                <input type="checkbox" name="sem_beneficios" checked={semBenef} onChange={(e) => setSemBenef(e.target.checked)} className="h-5 w-5" style={{ accentColor: "var(--marca-primaria)" }} />
                <span>
                  <span className="block font-semibold text-texto">Sem benefícios {semBenef ? "(ligado)" : "(desligado)"}</span>
                  <span className="block text-xs text-texto-suave">Para cliente de convênio: não recebe promoção pelo WhatsApp, não ganha nem usa cashback e não usa cupom no app.{editando && saldoDe(editando.id) > 0 && !editando.sem_beneficios ? ` Ao salvar, o saldo de ${brl(saldoDe(editando.id))} é zerado.` : ""}</span>
                </span>
              </label>
              {semBenef && (
                <input name="sem_beneficios_motivo" defaultValue={editando?.sem_beneficios_motivo ?? ""} maxLength={120} placeholder="Motivo (ex.: convênio Kern)" className={`${campo} mt-2`} />
              )}
            </div>
            <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <F nome="cep" label="CEP" def={editando?.cep} />
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs text-texto-suave">Logradouro</label>
                <input name="logradouro" defaultValue={editando?.logradouro ?? ""} className={campo} />
              </div>
              <F nome="numero" label="Número" def={editando?.numero} />
              <F nome="complemento" label="Complemento" def={editando?.complemento} />
              <F nome="bairro" label="Bairro" def={editando?.bairro} />
              <F nome="municipio" label="Município" def={editando?.municipio} />
              <F nome="uf" label="UF" def={editando?.uf} ph="RS" />
              <F nome="cod_municipio" label="Cód. IBGE" def={editando?.cod_municipio} />
            </div>
            {editando && <EnderecosCliente clienteId={editando.id} />}
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setAberto(false)} className="rounded-controle border border-borda-forte px-4 py-2 text-sm">
                Cancelar
              </button>
              <Enviar disabled={salvando} className="btn-principal min-h-11 px-5 text-sm">
                {salvando ? "Salvando..." : "Salvar"}
              </Enviar>
            </div>
            {erro && <p role="alert" className="mt-2 text-sm text-urgente-texto">{erro}</p>}
          </form>
        </Janela>
      )}
    </div>
  );
}
