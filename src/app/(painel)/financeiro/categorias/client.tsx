"use client";

import { useMemo, useState } from "react";
import { avisar, confirmar } from "@/components/dialogo";
import { BotaoAcao, Enviar } from "@/components/enviar";
import { Topo } from "@/components/financeiro-pecas";
import { FormSalvar } from "@/components/form-salvar";
import { gravar } from "@/components/gravar";
import { JanelaForm } from "@/components/janela-form";
import { PainelAoLado } from "@/components/painel-ao-lado";
import { Bloco, CabecaPainel, linhaDaLista, NOME_DA_LINHA, usePainelAberto } from "@/components/painel-pecas";
import { Campo, Filtro, Filtros } from "@/components/pecas";
import { alternarCategoriaDre, criarCategoriaDre, excluirCategoriaDre, renomearCategoriaDre } from "./actions";

export type CategoriaDre = {
  id: string; tipo: string; grupo: string; nome: string; ativo: boolean;
  /** Quantas contas lançadas usam esta categoria. */
  usos: number;
  /** Alguma das seis tabelas aponta pra ela — então não dá pra apagar. */
  presa?: boolean;
  /** O código procura esta categoria pelo NOME: renomear quebra automação. */
  doSistema?: boolean;
};
type Ver = "ativas" | "semUso" | "desativadas";

// Os lugares do DRE, na ordem em que aparecem no relatório. O nome curto é o
// que está no banco; o nome longo é o que a pessoa lê.
const LUGARES: { tipo: string; rotulo: string; ajuda: string }[] = [
  { tipo: "receita", rotulo: "Receita", ajuda: "o que entra" },
  { tipo: "deducao", rotulo: "Deduções", ajuda: "descontos sobre a venda" },
  { tipo: "cmv", rotulo: "CMV", ajuda: "o que vira prato: mercadoria" },
  { tipo: "cmo", rotulo: "CMO variável", ajuda: "mão de obra que varia com o movimento" },
  { tipo: "tarifa", rotulo: "Tarifas", ajuda: "cartão, marketplace" },
  { tipo: "despesa_fixa", rotulo: "Despesa fixa", ajuda: "paga todo mês, venda ou não" },
  { tipo: "financeira", rotulo: "Financeiras", ajuda: "juros, empréstimo" },
  { tipo: "imposto", rotulo: "Impostos", ajuda: "" },
  { tipo: "nao_operacional", rotulo: "Não operacional", ajuda: "fora do dia a dia do restaurante" },
];
const semAcento = (t: string) => t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const livre = (c: CategoriaDre) => c.usos === 0 && !c.presa;
const contas = (c: CategoriaDre) => (c.usos ? c.usos.toLocaleString("pt-BR") : c.presa ? "Em uso" : "Sem uso");
const GRADE = "grid min-h-[52px] items-center gap-x-3 grid-cols-[minmax(0,1fr)_auto_84px] px-5 py-1.5";

export function CategoriasDreClient({ linhas }: { linhas: CategoriaDre[] }) {
  const { aberto, abrir, fechar, setSujo } = usePainelAberto("a categoria");
  const [ver, setVer] = useState<Ver>("ativas"), [busca, setBusca] = useState(""), [nova, setNova] = useState(false);
  const grupos = useMemo(() => [...new Set(linhas.map((c) => c.grupo))].sort((a, b) => a.localeCompare(b, "pt-BR")), [linhas]);
  const cabe: Record<Ver, (c: CategoriaDre) => boolean> = { ativas: (c) => c.ativo, semUso: (c) => c.ativo && livre(c), desativadas: (c) => !c.ativo };
  const quantas = (v: Ver) => linhas.filter(cabe[v]).length;
  const q = semAcento(busca.trim());
  const vistas = linhas.filter((c) => cabe[ver](c) && (!q || semAcento(`${c.nome} ${c.grupo}`).includes(q)));
  const escolhida = linhas.find((c) => c.id === aberto);

  return (
    <div className="pagina">
      <Topo titulo="Categorias do DRE" sobre="Onde cada conta cai no relatório"><button type="button" onClick={() => setNova(true)} className="btn-principal">Nova categoria</button></Topo>
      {/* Lista de sugestões: aceita um grupo que já existe ou um novo. */}
      <datalist id="grupos-dre">{grupos.map((g) => <option key={g} value={g} />)}</datalist>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Filtros rotulo="Mostrar">
          <Filtro ativo={ver === "ativas"} contador={quantas("ativas")} aoClicar={() => setVer("ativas")}>Ativas</Filtro>
          <Filtro ativo={ver === "semUso"} contador={quantas("semUso")} aoClicar={() => setVer("semUso")}>Sem uso</Filtro>
          <Filtro ativo={ver === "desativadas"} contador={quantas("desativadas")} aoClicar={() => setVer("desativadas")}>Desativadas</Filtro>
        </Filtros>
        <input type="search" aria-label="Buscar categoria ou grupo" placeholder="Buscar categoria ou grupo" value={busca} onChange={(e) => setBusca(e.target.value)} className="campo min-w-0 flex-1 basis-56" />
      </div>
      <div className="flex gap-4">
        <section aria-label="Categorias" className="cartao min-w-0 flex-1 self-start overflow-hidden">
          <div aria-hidden className={`${GRADE} rotulo !min-h-10`}><span>Categoria</span><span /><span className="text-right">Contas</span></div>
          {vistas.length === 0 && <p className="border-t border-borda px-5 py-10 text-center text-texto-suave">{q ? "Nenhuma categoria com esse nome." : ver === "desativadas" ? "Nenhuma desativada." : ver === "semUso" ? "Todas estão em uso." : "Nenhuma categoria ainda. Toque em Nova categoria."}</p>}
          {LUGARES.flatMap((l) => [...new Set(vistas.filter((c) => c.tipo === l.tipo).map((c) => c.grupo))].map((g, i) => (
            <section key={l.tipo + g} aria-label={`${l.rotulo}, ${g}`}>
              <h2 className="flex flex-wrap items-baseline gap-x-2 border-t border-borda bg-superficie-suave px-5 py-2.5 text-[15px] font-semibold text-texto">{l.rotulo === g ? g : `${l.rotulo}, ${g}`}{i === 0 && l.ajuda && <span className="text-[13.5px] font-normal text-texto-suave">{l.ajuda}</span>}</h2>
              <ul>
                {vistas.filter((c) => c.tipo === l.tipo && c.grupo === g).map((c) => (
                  <li key={c.id} className={`relative ${GRADE} ${linhaDaLista(aberto === c.id)}`}>
                    <button type="button" aria-expanded={aberto === c.id} onClick={() => abrir(aberto === c.id ? null : c.id)} className={NOME_DA_LINHA}>{c.nome}</button>
                    <span>{c.doSistema && <span className="pilula pilula-aviso" title="O sistema procura esta categoria pelo nome">Do sistema</span>}</span>
                    <span className="text-right font-numero text-[14.5px] text-texto-suave">{contas(c)}</span>
                  </li>
                ))}
              </ul>
            </section>
          )))}
        </section>
        {escolhida && <Painel key={escolhida.id} c={escolhida} aoMudar={() => setSujo(true)} aoFechar={() => abrir(null)} aoGravar={fechar} />}
      </div>
      {nova && (
        <JanelaForm titulo="Nova categoria" salvar="Criar categoria" acao={criarCategoriaDre} onFechar={() => setNova(false)}>
          <div className="space-y-4">
            <Campo rotulo="Nome"><input name="nome" required maxLength={60} placeholder="Lavanderia" className="campo w-full" /></Campo>
            <Campo rotulo="Onde entra no DRE" dica="Isso não muda depois."><select name="tipo" required defaultValue="despesa_fixa" className="campo w-full">{LUGARES.map((l) => <option key={l.tipo} value={l.tipo}>{l.rotulo}{l.ajuda ? ` (${l.ajuda})` : ""}</option>)}</select></Campo>
            <Campo rotulo="Grupo" dica="Escolha um da lista ou escreva um novo."><input name="grupo" required maxLength={40} list="grupos-dre" placeholder="Administrativas" className="campo w-full" /></Campo>
          </div>
        </JanelaForm>
      )}
    </div>
  );
}

function Painel({ c, aoMudar, aoFechar, aoGravar }: { c: CategoriaDre; aoMudar: () => void; aoFechar: () => void; aoGravar: () => void }) {
  const lugar = LUGARES.find((l) => l.tipo === c.tipo);
  async function salvar(fd: FormData) {
    const nome = String(fd.get("nome") ?? "").trim(), grupo = String(fd.get("grupo") ?? "").trim();
    if (c.doSistema && nome !== c.nome && !(await confirmar(`Trocar o nome de "${c.nome}"?`, { detalhe: "O sistema procura esta categoria pelo nome (fechamento de caixa, conferência ou diaristas). Com outro nome, ele para de lançar nela sem avisar.", perigo: true, okTexto: "Trocar o nome" }))) return { ok: false as const, mensagem: "O nome não foi trocado." };
    return renomearCategoriaDre(c.id, nome, grupo);
  }
  async function alternar() {
    if (await gravar(() => alternarCategoriaDre(c.id, !c.ativo))) aoGravar();
  }
  async function excluir() {
    if (!(await confirmar(`Excluir a categoria "${c.nome}"?`, { detalhe: "Ela não tem nenhuma conta lançada. Some de vez.", perigo: true, okTexto: "Excluir" }))) return;
    if (await gravar(() => excluirCategoriaDre(c.id))) aoGravar();
  }
  const [nome, setNome] = useState(c.nome);
  const muda = c.doSistema && nome.trim() !== c.nome;
  return (
    <PainelAoLado rotuladoPor="titulo-categoria" aoFechar={aoFechar}>
      <FormSalvar acao={salvar} onChange={aoMudar} aoSalvar={() => { aoGravar(); void avisar("Categoria salva."); }} className="flex min-h-0 flex-1 flex-col">
        <CabecaPainel id="titulo-categoria" titulo={c.nome} sobre={`${c.usos ? `${c.usos.toLocaleString("pt-BR")} ${c.usos === 1 ? "conta lançada" : "contas lançadas"}` : c.presa ? "Sem conta lançada, mas ligada a produto, fornecedor, nota ou orçamento" : "Nenhuma conta lançada"}${c.ativo ? "" : ", desativada"}`} aoFechar={aoFechar} />
        <Bloco className="min-h-0 flex-1 space-y-4 overflow-y-auto">
          <Campo rotulo="Nome"><input name="nome" required maxLength={60} value={nome} onChange={(e) => setNome(e.target.value)} className="campo w-full" /></Campo>
          <div><p className="mb-1 text-xs font-medium text-texto-suave">Onde entra no DRE</p><p className="text-[15.5px] font-semibold text-texto">{lugar?.rotulo ?? c.tipo}</p></div>
          <Campo rotulo="Grupo"><input name="grupo" required maxLength={40} list="grupos-dre" defaultValue={c.grupo} className="campo w-full" /></Campo>
          {c.doSistema && <p role={muda ? "alert" : undefined} className="rounded-controle bg-aviso-fundo px-3.5 py-2.5 text-[14.5px] text-aviso-texto">{muda ? "Com outro nome, o sistema deixa de achar esta categoria sozinho e para de lançar nela." : "O sistema lança nesta categoria sozinho e a procura pelo nome. Trocar o nome desliga isso."}</p>}
          {!livre(c) && <p className="text-[14.5px] text-texto-suave">Em uso, a categoria não se exclui: desativada, ela sai das listas novas e o histórico continua certo.</p>}
        </Bloco>
        <Bloco className="flex flex-wrap items-center justify-between gap-3">
          <span className="flex flex-wrap gap-2">
            {/* Excluir só aparece quando não há nada preso; a regra de verdade está no servidor. */}
            {livre(c) && !c.doSistema && <BotaoAcao aoClicar={excluir} className="btn-mini btn-perigo">Excluir</BotaoAcao>}
            <BotaoAcao aoClicar={alternar} className="btn-mini">{c.ativo ? "Desativar" : "Reativar"}</BotaoAcao>
          </span>
          <Enviar className="btn-principal">Salvar</Enviar>
        </Bloco>
      </FormSalvar>
    </PainelAoLado>
  );
}
