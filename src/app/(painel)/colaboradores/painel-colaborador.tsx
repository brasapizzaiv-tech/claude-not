"use client";

// A pessoa escolhida na lista: app, o que faz, trabalho e desligar.
import Link from "next/link";
import { Enviar } from "@/components/enviar";
import { Icone } from "@/components/icone";
import { PainelAoLado } from "@/components/painel-ao-lado";
import { TURNOS, aniversarioBR } from "@/lib/equipe";
import { diasPorExtenso, fazNoApp, gruposDaEscala, nomeGrupo, real, resumoVinculo, type Row } from "@/lib/colaboradores-tela";
import { reativarColaborador } from "./actions";
import { AppDaPessoa } from "./app-pessoal";

export const dataBR = (iso: string | null | undefined) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "");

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

function peso(c: Row) {
  const p = Number(c.peso_10 ?? 1);
  return p === 1 ? "Recebe, parte igual" : `Recebe, peso ${p.toLocaleString("pt-BR")}`;
}

function Escala({ c }: { c: Row }) {
  const f = c.folga;
  if (!f) return <>{gruposDaEscala(f)}</>;
  const turno = (g: string | null, dias: number[] | null) => [nomeGrupo(g), diasPorExtenso(dias)].filter(Boolean).join(", ");
  return (
    <>
      <span className="block">{turno(f.grupo, f.dias)}</span>
      {f.grupo2 && <span className="block">{turno(f.grupo2, f.dias2)}</span>}
      {f.gerente && <span className="block font-normal text-texto-suave">Faz parte da gerência</span>}
    </>
  );
}

export function PainelColaborador({ c, setores, aoFechar, aoEditar, aoDesligar }: {
  c: Row;
  setores: { id: string; nome: string }[];
  aoFechar: () => void;
  aoEditar: () => void;
  aoDesligar: () => void;
}) {
  const faz = fazNoApp(c);
  const executa = setores.filter((s) => (c.checklist_setores ?? []).includes(s.id)).map((s) => s.nome);
  return (
    <PainelAoLado rotuladoPor="titulo-colaborador" aoFechar={aoFechar}>
      <div className="flex items-start gap-3 px-5 pb-3 pt-4">
        <div className="min-w-0 flex-1">
          <h2 id="titulo-colaborador" className="font-numero text-xl font-bold text-texto [overflow-wrap:anywhere]">{c.nome}</h2>
          <p className="text-[13.5px] text-texto-suave">{[c.funcao, c.turno && TURNOS[c.turno].nome, resumoVinculo(c), c.esporadico && "free esporádico"].filter(Boolean).join(" · ")}</p>
        </div>
        <button type="button" aria-label="Fechar" onClick={aoFechar} className="btn-icone -mr-1"><Icone nome="fechar" tamanho={18} /></button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="flex gap-2 px-5 pb-4">
          {c.ativo ? (
            <button type="button" onClick={aoEditar} className="btn-principal flex-1">Editar</button>
          ) : (
            <form action={reativarColaborador} className="flex flex-1">
              <input type="hidden" name="id" value={c.id} />
              <Enviar className="btn-principal flex-1">Reativar</Enviar>
            </form>
          )}
          <Link href={`/colaboradores/${c.id}`} className="btn-secundario flex-1 whitespace-nowrap">Abrir a ficha</Link>
        </div>

        <div className={BLOCO}>
          {c.ativo ? <AppDaPessoa c={c} /> : (
            <section aria-label="Desligamento">
              <h3 className={TITULO}>Desligamento</h3>
              <dl>
                <Dado nome="Último dia">{dataBR(c.desligado_em) || "Não informado"}</Dado>
                {c.desligado_motivo && <Dado nome="Motivo">{c.desligado_motivo}</Dado>}
              </dl>
              <p className="mt-2 text-[13.5px] text-texto-suave">Sem acesso ao app. Se voltar, reative e gere o link de novo.</p>
            </section>
          )}
        </div>

        {c.ativo && (
          <section aria-label="O que faz no app" className={BLOCO}>
            <h3 className={TITULO}>O que faz no app</h3>
            {faz.length ? (
              <ul className="flex flex-wrap gap-2">{faz.map((x) => <li key={x} className="pilula pilula-neutra">{x}</li>)}</ul>
            ) : <p className="text-[15px] text-texto">Só o básico: ponto, folgas, pagamentos e documentos.</p>}
            {executa.length > 0 && <p className="mt-2 text-[13.5px] text-texto-suave">Checklists: {executa.join(", ")}</p>}
            {c.faz_contagem && c.cobra_entregas === false && <p className="mt-2 text-[13.5px] text-texto-suave">O app não cobra as entregas.</p>}
          </section>
        )}

        <section aria-label="Trabalho" className={BLOCO}>
          <h3 className={TITULO}>Trabalho</h3>
          <dl>
            {c.salario_base != null && <Dado nome="Salário">{real(c.salario_base)}</Dado>}
            {c.valor_dia != null && <Dado nome="Valor do dia">{real(c.valor_dia)}</Dado>}
            {c.valor_noite != null && <Dado nome="Valor da noite">{real(c.valor_noite)}</Dado>}
            {c.valor_free != null && <Dado nome="Valor do free">{real(c.valor_free)}</Dado>}
            <Dado nome="10% da noite">{c.recebe_10 ? peso(c) : "Não recebe"}</Dado>
            <Dado nome="Escala de folgas"><Escala c={c} /></Dado>
            <Dado nome="Ponto">{c.bate_ponto ? (c.horario?.nome || "Bate ponto, sem horário") : "Não bate"}</Dado>
            {c.nascimento && <Dado nome="Aniversário">{aniversarioBR(c.nascimento)}</Dado>}
            {c.whatsapp && <Dado nome="WhatsApp">{c.whatsapp}</Dado>}
          </dl>
        </section>

        {c.ativo && <div className={BLOCO}><button type="button" onClick={aoDesligar} className="btn-mini btn-perigo">Desligar</button></div>}
      </div>
    </PainelAoLado>
  );
}
