"use client";

// Clientes (dez/2026): a lista de um lado, o cliente escolhido do outro. São
// milhares: a lista mostra 50 por vez, mas a busca procura em todos.
import { useState } from "react";
import { useRouter } from "next/navigation";
import { avisar, confirmar } from "@/components/dialogo";
import { Filtro, Filtros } from "@/components/pecas";
import { compraDeFora, filtrarClientes, type FiltroClientes, type HistoricoDeFora } from "@/lib/clientes-tela";
import { excluirCliente } from "./actions";
import { CashbackJanela } from "./cashback-janela";
import { JanelaCliente } from "./janela-cliente";
import { brl, PainelCliente } from "./painel-cliente";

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

const POR_VEZ = 50;
const mil = (n: number) => n.toLocaleString("pt-BR");

export function ClientesClient({ clientes, buscaInicial = "", saldos = {}, historico = {}, souDono = false }: { clientes: Cliente[]; buscaInicial?: string; saldos?: Record<string, number>; historico?: Record<string, HistoricoDeFora>; souDono?: boolean }) {
  const router = useRouter();
  const [busca, setBusca] = useState(buscaInicial);
  const [filtro, setFiltro] = useState<FiltroClientes>("todos");
  const [quantos, setQuantos] = useState(POR_VEZ);
  const [aberto, setAberto] = useState<string | null>(null);
  const [janela, setJanela] = useState<"novo" | "editar" | "cashback" | null>(null);
  // O saldo que o ajuste devolveu, até a página chegar atualizada.
  const [saldoLocal, setSaldoLocal] = useState<Record<string, number>>({});
  // Salvou ou mexeu nos endereços: o painel busca tudo de novo.
  const [versao, setVersao] = useState(0);

  const saldoDe = (id: string) => saldoLocal[id] ?? saldos[id] ?? 0;
  const lista = filtrarClientes(clientes, { busca, filtro, saldoDe });
  const naTela = lista.slice(0, quantos);
  const cliente = clientes.find((c) => c.id === aberto) ?? null;
  const temHistorico = Object.keys(historico).length > 0;
  const FILTROS: [FiltroClientes, string, number][] = [
    ["todos", "Todos", clientes.length],
    ["cashback", "Com cashback", clientes.filter((c) => saldoDe(c.id) > 0).length],
    ["sem", "Sem benefícios", clientes.filter((c) => c.sem_beneficios).length],
  ];
  const grade = `grid items-center gap-3.5 grid-cols-[minmax(0,1fr)_auto] ${temHistorico ? "@[640px]:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_132px]" : "@[640px]:grid-cols-[minmax(0,1fr)_132px]"}`;

  async function excluir(c: Cliente) {
    const ok = await confirmar(`Excluir os dados de ${c.nome}?`, {
      detalhe: "Nome, telefone, endereço e CPF/CNPJ saem de todo o sistema, inclusive dos pedidos, reservas, vales e mensagens. Valores, fiado e notas fiscais ficam (a lei manda guardar). Não dá para desfazer.",
      perigo: true,
      okTexto: "Excluir os dados",
    });
    if (!ok) return;
    const r = await excluirCliente(c.id).catch(() => ({ ok: false as const, mensagem: "Não excluiu. Confira a internet e tente de novo." }));
    if (!r.ok) { await avisar(r.mensagem); return; }
    setAberto(null);
    router.refresh();
  }

  return (
    <div className="pagina">
      <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-3">
        <h1 className="titulo-pagina mr-auto">Clientes</h1>
        <button type="button" onClick={() => setJanela("novo")} className="btn-principal">Novo cliente</button>
      </div>

      <div className="flex gap-4">
        <div className="@container min-w-0 flex-1">
          <div className="mb-3.5 flex flex-wrap items-center gap-2">
            <input type="search" aria-label="Buscar por nome, telefone, CNPJ ou CPF" placeholder="Nome, telefone, CNPJ ou CPF" value={busca}
              onChange={(e) => { setBusca(e.target.value); setQuantos(POR_VEZ); }} className="campo min-w-0 max-sm:w-full sm:flex-1 sm:basis-64" />
            <Filtros rotulo="Quem mostrar" rola className="max-w-full">
              {FILTROS.map(([v, nome, n]) => <Filtro key={v} ativo={filtro === v} contador={n} aoClicar={() => { setFiltro(v); setQuantos(POR_VEZ); }}>{nome}</Filtro>)}
            </Filtros>
          </div>

          {lista.length === 0 ? (
            <div className="cartao p-10 text-center text-texto-suave">
              {busca.trim()
                ? <><p>Nenhum cliente com essa busca. Confira o nome ou o telefone.</p><button type="button" onClick={() => setBusca("")} className="btn-mini mt-3">Limpar</button></>
                : <p>{filtro === "cashback" ? "Ninguém tem cashback agora." : filtro === "sem" ? "Nenhum cliente sem benefícios." : "Nenhum cliente ainda. Toque em Novo cliente para começar."}</p>}
            </div>
          ) : (
            <div className="cartao p-2">
              <div aria-hidden className={`${grade} rotulo hidden px-3 pb-2 pt-2 @[640px]:grid`}>
                <span>Cliente</span>
                {temHistorico && <span>Compras no Suitable</span>}
                <span className="text-right">Cashback</span>
              </div>
              <ul>
                {naTela.map((c) => {
                  const saldo = saldoDe(c.id);
                  const compra = compraDeFora(historico[c.id]);
                  const este = aberto === c.id;
                  return (
                    <li key={c.id} className="border-t border-borda first:border-t-0">
                      <button type="button" aria-expanded={este} onClick={() => setAberto(este ? null : c.id)}
                        className={`${grade} min-h-[60px] w-full rounded-controle px-3 py-2 text-left ${este ? "bg-destaque shadow-[inset_0_0_0_1.5px_var(--marca-primaria)]" : "hover:bg-superficie-suave"}`}>
                        <span className="min-w-0">
                          <span className="block text-[15.5px] font-semibold text-texto [overflow-wrap:anywhere]">{c.nome}</span>
                          <span className="block text-[13.5px] text-texto-suave [overflow-wrap:anywhere]">{[c.telefone, c.municipio, c.cpf_cnpj].filter(Boolean).join(" · ")}</span>
                        </span>
                        {temHistorico && <span className="hidden text-sm text-texto-suave @[640px]:block">{compra || "–"}</span>}
                        <span className="text-right">
                          {c.sem_beneficios ? <span className="pilula pilula-neutra">Sem benefícios</span>
                            : saldo > 0 ? <span className="font-numero text-base font-bold text-texto">{brl(saldo)}</span>
                            : <span className="hidden text-texto-suave @[640px]:inline">–</span>}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {lista.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center gap-3 px-1 text-sm text-texto-suave">
              <span aria-live="polite">{naTela.length < lista.length ? `Mostrando ${mil(naTela.length)} de ${mil(lista.length)}` : `${mil(lista.length)} ${lista.length === 1 ? "cliente" : "clientes"}`}</span>
              {naTela.length < lista.length && <button type="button" onClick={() => setQuantos((n) => n + POR_VEZ)} className="btn-mini">Mostrar mais</button>}
            </div>
          )}
        </div>

        {cliente && (
          <PainelCliente key={`${cliente.id}-${versao}`} c={cliente} saldo={saldoDe(cliente.id)} historico={historico[cliente.id]}
            aoFechar={() => setAberto(null)} aoEditar={() => setJanela("editar")} aoVerCashback={() => setJanela("cashback")} aoExcluir={() => excluir(cliente)} />
        )}
      </div>

      {janela === "cashback" && cliente && (
        <CashbackJanela
          cliente={{ id: cliente.id, nome: cliente.nome }}
          souDono={souDono}
          semBeneficios={!!cliente.sem_beneficios}
          onFechar={() => setJanela(null)}
          onMudou={(s) => setSaldoLocal((m) => ({ ...m, [cliente.id]: s }))}
        />
      )}
      {(janela === "novo" || (janela === "editar" && cliente)) && (
        <JanelaCliente
          cliente={janela === "editar" ? cliente : null}
          saldo={cliente ? saldoDe(cliente.id) : 0}
          onFechar={() => { setJanela(null); setVersao((v) => v + 1); }}
          aoSalvar={(id) => {
            // "Sem benefícios" zera o saldo no banco: vale o que a página trouxer.
            if (id) setSaldoLocal((m) => Object.fromEntries(Object.entries(m).filter(([k]) => k !== id)));
            if (janela === "novo" && id) { setFiltro("todos"); setBusca(""); setAberto(id); }
            setJanela(null);
            setVersao((v) => v + 1);
            router.refresh();
          }}
        />
      )}
    </div>
  );
}
