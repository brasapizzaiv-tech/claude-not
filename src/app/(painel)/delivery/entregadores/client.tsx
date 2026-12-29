"use client";

// Entregadores (dez/2026): a lista de um lado, o entregador escolhido do outro.
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { JanelaForm } from "@/components/janela-form";
import { Escolha, linhaDaLista, NOME_DA_LINHA, pilulaNaLinha, usePainelAberto } from "@/components/painel-pecas";
import { Campo, Filtro, Filtros } from "@/components/pecas";
import { ganhaEmResumo, turnosEmTexto, type ValoresEntregador } from "@/lib/entregadores-tela";
import { criarEntregador, criarEntregadorDoColaborador } from "../actions";
import { PainelEntregador } from "./painel-entregador";

export type EntregadorLinha = ValoresEntregador & {
  id: string; nome: string; telefone: string | null; ativo: boolean; fixo: boolean; troco: number;
  visto: { agora: boolean; texto: string }; mapa: string | null; link: string | null; qr: string | null; codigo: string | null; codigoAte: string | null;
};
type Quais = "ativos" | "fixos" | "eventuais" | "desativados";

const GRADE = "grid items-center gap-x-3.5 gap-y-1.5 grid-cols-[minmax(0,1fr)_auto] @[760px]:grid-cols-[minmax(0,1.3fr)_92px_124px_minmax(0,1fr)_120px]";
const no = (e: EntregadorLinha, q: Quais) => (q === "desativados" ? !e.ativo : e.ativo && (q === "ativos" || (q === "fixos") === e.fixo));
const VAZIO: Record<Quais, string> = { ativos: "Nenhum entregador ainda. Toque em Novo entregador para começar.", fixos: "Nenhum fixo. Em Novo entregador, escolha alguém da equipe.", eventuais: "Nenhum eventual cadastrado.", desativados: "Nenhum entregador desativado." };

export function EntregadoresClient({ lista, livres, casa }: { lista: EntregadorLinha[]; livres: { id: string; nome: string }[]; casa: string | null }) {
  const router = useRouter();
  const [filtro, setFiltro] = useState<Quais>("ativos"), [novo, setNovo] = useState(false);
  const { aberto, abrir, setSujo } = usePainelAberto("Entregadores");
  const quantos = (q: Quais) => lista.filter((e) => no(e, q)).length, vistos = lista.filter((e) => no(e, filtro));
  const escolhido = lista.find((e) => e.id === aberto) ?? null, noApp = lista.filter((e) => e.ativo && e.visto.agora).length;

  return (
    <div className="pagina">
      <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-3">
        <div className="mr-auto min-w-0"><h1 className="titulo-pagina">Entregadores</h1><p className="mt-0.5 text-[15px] text-texto-suave">{quantos("ativos")} {quantos("ativos") === 1 ? "ativo" : "ativos"}, {noApp ? `${noApp} no app agora` : "nenhum no app agora"}</p></div>
        <button type="button" onClick={() => setNovo(true)} className="btn-principal max-sm:w-full">Novo entregador</button>
      </div>
      <Filtros rotulo="Quais entregadores" rola className="mb-3.5">
        {([["ativos", "Ativos"], ["fixos", "Fixos"], ["eventuais", "Eventuais"], ["desativados", "Desativados"]] as const).map(([q, nome]) => <Filtro key={q} ativo={filtro === q} contador={quantos(q)} aoClicar={() => setFiltro(q)}>{nome}</Filtro>)}
      </Filtros>

      <div className="flex gap-4">
        <div className="@container min-w-0 flex-1">
          {vistos.length === 0 ? <p className="cartao p-10 text-center text-texto-suave">{VAZIO[filtro]}</p> : (
            <div className="cartao p-2">
              <div aria-hidden className={`${GRADE} rotulo hidden px-3 pb-2 pt-2 @[760px]:grid`}><span>Nome</span><span>Tipo</span><span>Trabalha</span><span>Ganha</span><span /></div>
              <ul>
                {vistos.map((e) => {
                  const este = aberto === e.id;
                  return (
                    <li key={e.id} className={`${GRADE} relative min-h-[64px] px-3 py-2.5 ${linhaDaLista(este)} ${este ? "" : "hover:bg-superficie-suave"}`}>
                      <span className="min-w-0">
                        <button type="button" aria-expanded={este} onClick={() => abrir(este ? null : e.id)} className={NOME_DA_LINHA}>{e.nome}</button>
                        <span className="block text-[13.5px] text-texto-suave @[760px]:hidden">{e.fixo ? "Fixo" : "Eventual"}, {turnosEmTexto(e.dia, e.noite).toLowerCase()}</span>
                        <span className={`block text-[13.5px] ${e.visto.agora ? "font-semibold text-ok-texto" : "text-texto-suave"}`}>{e.visto.texto}</span>
                      </span>
                      <span className="@max-[760px]:hidden"><span className={e.fixo ? `pilula ${pilulaNaLinha(este)}` : "pilula pilula-neutra"}>{e.fixo ? "Fixo" : "Eventual"}</span></span>
                      <span className="text-[14.5px] text-texto-suave @max-[760px]:hidden">{turnosEmTexto(e.dia, e.noite)}</span>
                      <span className="text-[14.5px] text-texto-suave @max-[760px]:hidden">{ganhaEmResumo(e)}</span>
                      <span className="text-right">{e.mapa && <a href={e.mapa} target="_blank" rel="noreferrer" aria-label={`Ver ${e.nome} no mapa`} className="btn-mini relative">Ver no mapa</a>}</span>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>
        {escolhido && <PainelEntregador key={escolhido.id} e={escolhido} casa={casa} aoFechar={() => abrir(null)} aoMexer={setSujo} />}
      </div>

      {novo && <JanelaNovo livres={livres} onFechar={() => setNovo(false)} aoCriar={(id) => { setNovo(false); setFiltro("ativos"); void abrir(id); router.refresh(); }} />}
    </div>
  );
}

function JanelaNovo({ livres, onFechar, aoCriar }: { livres: { id: string; nome: string }[]; onFechar: () => void; aoCriar: (id: string) => void }) {
  const [tipo, setTipo] = useState<"fixo" | "eventual">(livres.length ? "fixo" : "eventual"), [dia, setDia] = useState(true), [noite, setNoite] = useState(true);
  const criado = useRef("");
  return (
    <JanelaForm titulo="Novo entregador" salvar="Adicionar" onFechar={onFechar} aoSalvar={() => aoCriar(criado.current)}
      acao={async (fd) => { const r = await (tipo === "fixo" ? criarEntregadorDoColaborador : criarEntregador)(fd); if (r.ok) criado.current = r.id; return r; }}>
      <div className="grid gap-4">
        <div role="group" aria-label="Tipo" className="flex flex-wrap gap-2"><Escolha ligado={tipo === "fixo"} aoTocar={() => setTipo("fixo")}>Fixo, da equipe</Escolha><Escolha ligado={tipo === "eventual"} aoTocar={() => setTipo("eventual")}>Eventual</Escolha></div>
        {tipo === "fixo" ? (
          <Campo rotulo="Quem é" dica="O nome e o WhatsApp vêm da ficha em Colaboradores.">
            <select name="colaborador_id" required defaultValue="" className="campo w-full"><option value="" disabled>Escolha na equipe</option>{livres.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</select>
          </Campo>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            <Campo rotulo="Nome"><input name="nome" required autoComplete="off" className="campo w-full" /></Campo>
            <Campo rotulo="Telefone (se tiver)"><input name="telefone" type="tel" inputMode="tel" autoComplete="off" className="campo w-full" /></Campo>
          </div>
        )}
        <div>
          <p className="mb-1.5 text-xs font-medium text-texto-suave">Quando trabalha</p>
          <div className="flex gap-2"><Escolha ligado={dia} aoTocar={() => setDia(noite ? !dia : true)}>Almoço</Escolha><Escolha ligado={noite} aoTocar={() => setNoite(dia ? !noite : true)}>Noite</Escolha></div>
          {dia && <input type="hidden" name="trabalha_dia" value="1" />}{noite && <input type="hidden" name="trabalha_noite" value="1" />}
        </div>
        <p className="rounded-controle bg-superficie-suave px-3.5 py-3 text-[14.5px] text-texto">{tipo === "fixo" ? "Já entra com a regra dos fixos: almoço R$ 70,00 com 10 teles grátis, da 11ª em diante R$ 3,00 cada; noite R$ 50,00 mais o valor da área. Dá para mudar no painel dele." : "Entra ganhando só por tele, pelo valor da área. Se tiver fixo, coloque no painel dele."}</p>
      </div>
    </JanelaForm>
  );
}
