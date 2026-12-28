"use client";

// O Resumo do ponto (dez/2026): todo mundo numa lista só, com o mês de cada um.
// Clicar abre os dias da pessoa.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { avisar } from "@/components/dialogo";
import { JanelaForm } from "@/components/janela-form";
import { Mais } from "@/components/mais";
import { Campo, Etiqueta, Filtro, Filtros } from "@/components/pecas";
import { duracao } from "@/lib/ponto-relatorio-core";
import { faltaAssinar, MES, type EstadoMes } from "@/lib/ponto-tela";
import { importarAfdRhid } from "./actions";
import { FecharMes } from "./fechar-mes";
import { Periodo } from "./periodo";
import { BatidasSemColaborador, type CpfSemDono } from "./sem-colaborador";

export type LinhaResumo = {
  id: string; nome: string; ativo: boolean; horario: string; href: string;
  dias: number; normais: number; falta: number; extra: number;
  /** Dias com problema, pelas regras de Justificativas. */
  problemas: number;
  /** Tem falta, atraso ou batida faltando (não só hora extra). */
  faltaVermelha: boolean;
  mes: EstadoMes; comentario: string | null;
};
const FILTROS = {
  todos: { nome: "Todos", vale: () => true, vazio: "" },
  problema: { nome: "Com problema", vale: (l: LinhaResumo) => l.problemas > 0, vazio: "Ninguém com problema para ver." },
  fechar: { nome: "Falta fechar", vale: (l: LinhaResumo) => l.mes === "conferir", vazio: "Todos os meses estão fechados." },
  assinar: { nome: "Falta assinar", vale: (l: LinhaResumo) => faltaAssinar(l.mes), vazio: "Ninguém devendo assinatura." },
};
type NomeFiltro = keyof typeof FILTROS;
const GRADE = "grid items-center gap-x-3.5 grid-cols-[minmax(0,1fr)_auto] @[820px]:grid-cols-[minmax(0,1.4fr)_60px_100px_118px_92px_124px_190px]";
const NUM = "hidden text-right font-numero text-[15px] font-semibold @[820px]:block";

export function ResumoPonto({ linhas, periodo, de, ate, podeFechar, valeFechar, semDono, colaboradores }: {
  linhas: LinhaResumo[];
  periodo: { rotulo: string; anterior: string; proximo: string | null };
  de: string; ate: string;
  /** O ciclo acabou: dá para fechar. */
  podeFechar: boolean;
  /** É um ciclo inteiro: a coluna Mês faz sentido. */
  valeFechar: boolean;
  semDono: CpfSemDono[];
  colaboradores: { id: string; nome: string; temCpf: boolean }[];
}) {
  const router = useRouter();
  const [filtro, setFiltro] = useState<NomeFiltro>("todos");
  const [janela, setJanela] = useState<"datas" | "arquivo" | null>(null);
  const nomes: NomeFiltro[] = podeFechar ? ["todos", "problema", "fechar", "assinar"] : ["todos", "problema"];
  const atual = nomes.includes(filtro) ? filtro : "todos";
  const visiveis = linhas.filter(FILTROS[atual].vale);
  const aFechar = linhas.filter(FILTROS.fechar.vale);

  return (
    <div className="pagina">
      <div className="mb-4 flex flex-wrap items-center gap-x-2 gap-y-3">
        <h1 className="titulo-pagina mr-auto">Ponto</h1>
        <Link href={`/colaboradores/ponto/espelhos?de=${de}&ate=${ate}`} className="btn-secundario max-sm:hidden">Imprimir todos</Link>
        <Mais itens={[
          { nome: "Imprimir todos", icone: "imprimir", dica: "Um espelho por folha", fazer: () => router.push(`/colaboradores/ponto/espelhos?de=${de}&ate=${ate}`) },
          { nome: "Escolher outras datas", icone: "agenda", dica: "Em vez do mês de 21 a 20", fazer: () => setJanela("datas") },
          { nome: "Importar arquivo do relógio", icone: "enviar", dica: "Arquivo AFD (.txt)", fazer: () => setJanela("arquivo") },
        ]} />
        {podeFechar && aFechar.length > 0 && <FecharMes de={de} ate={ate} pessoas={aFechar.map((l) => l.id)} comProblema={aFechar.filter((l) => l.problemas > 0).length}>Fechar o mês ({aFechar.length})</FecharMes>}
      </div>

      <BatidasSemColaborador lista={semDono} colaboradores={colaboradores} />

      <div className="mb-3.5 flex flex-wrap items-center justify-between gap-3">
        <Periodo {...periodo} nome="mês" />
        <Filtros rotulo="Mostrar" rola className="max-w-full">
          {nomes.map((n) => <Filtro key={n} ativo={atual === n} contador={linhas.filter(FILTROS[n].vale).length} aoClicar={() => setFiltro(n)}>{FILTROS[n].nome}</Filtro>)}
        </Filtros>
      </div>

      <div className="@container">
        <div className="cartao p-2">
          <div aria-hidden className={`${GRADE} rotulo hidden px-3 pb-2 pt-2 @[820px]:grid`}>
            <span>Pessoa</span><span className="text-right">Dias</span><span className="text-right">Normais</span><span className="text-right">Falta e atraso</span><span className="text-right">Extra</span><span>Problemas</span><span>Mês</span>
          </div>
          <ul>
            {visiveis.map((l) => (
              <li key={l.id} className="border-t border-borda first:border-t-0">
                <Link href={l.href} className={`${GRADE} min-h-[60px] rounded-controle px-3 py-2 hover:bg-superficie-suave`}>
                  <span className="min-w-0">
                    <span className="block text-[15.5px] font-semibold text-texto [overflow-wrap:anywhere]">{l.nome}{l.ativo ? "" : " (desligado)"}</span>
                    <span className="block text-[13.5px] text-texto-suave @max-[820px]:hidden">{l.horario}</span>
                    <span className="block text-[13.5px] text-texto-suave @[820px]:hidden">{duracao(l.normais)} normais{l.falta ? `, falta ${duracao(l.falta)}` : ""}{l.extra ? `, extra ${duracao(l.extra)}` : ""}</span>
                    {l.problemas > 0 && <span className="mt-1.5 block @[820px]:hidden"><Etiqueta tom="urgente">{l.problemas} para ver</Etiqueta></span>}
                  </span>
                  <span className={`${NUM} text-texto`}>{l.dias}</span>
                  <span className={`${NUM} text-texto`}>{duracao(l.normais)}</span>
                  <span className={`${NUM} ${l.faltaVermelha ? "text-urgente-texto" : "text-texto"}`}>{duracao(l.falta)}</span>
                  <span className={`${NUM} text-texto`}>{duracao(l.extra)}</span>
                  <span className="hidden @[820px]:block">{l.problemas ? <Etiqueta tom="urgente">{l.problemas} para ver</Etiqueta> : <span className="text-[13.5px] text-texto-suave">Nenhum</span>}</span>
                  <span className="@max-[820px]:text-right" title={l.comentario ?? undefined}>{l.mes ? <Etiqueta tom={MES[l.mes].tom}>{MES[l.mes].texto}</Etiqueta> : <span className="text-[13.5px] text-texto-suave @max-[820px]:hidden">Outro período</span>}</span>
                </Link>
              </li>
            ))}
            {!linhas.length && <li className="px-4 py-8 text-center text-[15px] text-texto-suave">Ninguém marcado “Bate ponto no relógio” em <Link href="/colaboradores" className="link">Colaboradores</Link>.</li>}
            {linhas.length > 0 && !visiveis.length && <li className="px-4 py-8 text-center text-[15px] text-texto-suave">{FILTROS[atual].vazio}</li>}
          </ul>
        </div>
      </div>
      <p className="mt-3 px-1 text-[13.5px] text-texto-suave">
        Clique na pessoa para ver os dias, corrigir uma batida e fechar o mês dela. {valeFechar ? "Fechado, o mês aparece no app para assinar." : "O mês só se fecha de 21 a 20."}
      </p>

      {janela === "datas" && (
        <JanelaForm titulo="Escolher outras datas" salvar="Ver" onFechar={() => setJanela(null)}
          acao={async (fd) => {
            const a = String(fd.get("de") ?? ""), b = String(fd.get("ate") ?? "");
            if (!a || !b || b < a) return { ok: false, mensagem: "A data final tem de ser igual ou depois da inicial." };
            router.push(`/colaboradores/ponto?de=${a}&ate=${b}`);
            return { ok: true };
          }}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo rotulo="De"><input type="date" name="de" required defaultValue={de} className="campo w-full" /></Campo>
            <Campo rotulo="Até"><input type="date" name="ate" required defaultValue={ate} className="campo w-full" /></Campo>
          </div>
        </JanelaForm>
      )}
      {janela === "arquivo" && (
        <JanelaForm titulo="Importar arquivo do relógio" salvar="Importar" onFechar={() => setJanela(null)}
          acao={async (fd) => {
            const r = await importarAfdRhid(fd);
            if (!r.ok) return { ok: false, mensagem: r.erro };
            void avisar(r.novas === 1 ? "1 batida nova." : `${r.novas} batidas novas.`, `O arquivo tinha ${r.recebidas}.${r.semColaborador ? ` ${r.semColaborador} sem colaborador: o CPF não está no cadastro.` : ""}`);
            return { ok: true };
          }}>
          <Campo rotulo="Arquivo AFD (.txt)"><input type="file" name="arquivo" accept=".txt,text/plain" required className="campo w-full py-2" /></Campo>
          <p className="mt-3 text-[13.5px] text-texto-suave">É o arquivo que o relógio ou o RHiD exporta. Batida que já está aqui não entra de novo.</p>
        </JanelaForm>
      )}
    </div>
  );
}
