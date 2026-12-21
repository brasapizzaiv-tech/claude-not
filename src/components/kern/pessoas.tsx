"use client";

import { useState } from "react";
import { confirmar } from "@/components/dialogo";
import { BotaoAcao, Enviar } from "@/components/enviar";
import { Icone } from "@/components/icone";
import { dm } from "@/lib/kern-painel";
import { Busca, Esperando, FaixaErro, Lateral, TITULO, mensagem, semAcento, useDados, useKern } from "./comum";

type Pessoa = { id: string; nome: string; matricula: string; ultimo: string | null; filial: string | null };

export function PessoasKern() {
  const { chamar, avisa } = useKern();
  const { dados, erro, recarregar } = useDados<{ hoje: string; pessoas: Pessoa[] }>("pessoas");
  const [busca, setBusca] = useState("");
  const [editando, setEditando] = useState<Pessoa | null>(null);
  if (!dados) return <Esperando erro={erro} tentar={recarregar} />;

  const visiveis = dados.pessoas.filter((p) => !busca || semAcento(`${p.nome} ${p.matricula}`).includes(semAcento(busca)));
  const ultimo = (iso: string | null) => {
    if (!iso) return <span className="pilula pilula-aviso">nenhum em 60 dias</span>;
    const dias = Math.round((Date.parse(dados.hoje) - Date.parse(iso)) / 86400000);
    if (dias > 14) return <span className="pilula pilula-aviso">há {Math.floor(dias / 7)} semanas</span>;
    return dias === 0 ? "hoje" : dm(iso);
  };
  const refaz = () => void recarregar().catch(() => {});

  async function excluir(p: Pessoa) {
    if (!(await confirmar(`Excluir ${p.nome}?`, { detalhe: "Sai da lista e não consegue mais pedir. Os pedidos antigos continuam no relatório.", perigo: true, okTexto: "Excluir" }))) return;
    try {
      await chamar(`colaboradores?id=${p.id}`, undefined, "DELETE");
      avisa(`${p.nome} saiu da lista`);
      await recarregar();
    } catch (e) {
      avisa(mensagem(e), true);
    }
  }
  async function adicionar(fd: FormData) {
    const nome = String(fd.get("nome") ?? "").trim();
    if (!nome) return avisa("Escreva o nome.", true);
    try {
      await chamar("colaboradores", { nome, matricula: String(fd.get("matricula") ?? "").trim() });
      avisa(`${nome} já pode pedir`);
      refaz();
    } catch (e) {
      avisa(mensagem(e), true);
    }
  }
  async function adicionarLista(fd: FormData) {
    const lote = String(fd.get("lista") ?? "").split("\n").map((s) => s.trim()).filter(Boolean);
    if (!lote.length) return avisa("Escreva um nome por linha.", true);
    try {
      const r = await chamar<{ novos: number; repetidos: number }>("colaboradores", { lote });
      avisa(`${r.novos} ${r.novos === 1 ? "adicionado" : "adicionados"}${r.repetidos ? `, ${r.repetidos} já ${r.repetidos === 1 ? "estava" : "estavam"} na lista` : ""}`);
      refaz();
    } catch (e) {
      avisa(mensagem(e), true);
    }
  }

  return (
    <>
      <FaixaErro erro={erro} />
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <section className="cartao min-w-0 p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <h2 className={TITULO}>{dados.pessoas.length} {dados.pessoas.length === 1 ? "funcionário" : "funcionários"}</h2>
            <Busca valor={busca} trocar={setBusca} />
          </div>
          {visiveis.length === 0 && <p className="py-8 text-center text-sm text-texto-suave">{busca ? "Ninguém com esse nome na lista." : "Nenhum funcionário ainda. Adicione ao lado."}</p>}
          {visiveis.length > 0 && (
            <div role="table" aria-label="Funcionários" className="text-sm">
              <div role="row" className="rotulo hidden gap-3 pb-2 sm:grid sm:grid-cols-[minmax(0,1fr)_90px_90px_130px_96px]">
                <span role="columnheader">Nome</span><span role="columnheader">Matrícula</span><span role="columnheader">Filial</span><span role="columnheader">Último pedido</span><span role="columnheader" className="sr-only">Ações</span>
              </div>
              {visiveis.map((p) => (
                <div role="row" key={p.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 border-t border-borda py-2 sm:grid-cols-[minmax(0,1fr)_90px_90px_130px_96px]">
                  <span role="cell" className="font-semibold">{p.nome}</span>
                  <span role="cell" className="col-start-1 text-texto-suave sm:col-start-auto">{p.matricula || <span className="hidden sm:inline">sem</span>}</span>
                  <span role="cell" className="col-start-1 sm:col-start-auto">{p.filial}</span>
                  <span role="cell" className="col-start-1 sm:col-start-auto"><span className="text-texto-suave sm:hidden">Último pedido: </span>{ultimo(p.ultimo)}</span>
                  <span role="cell" className="col-start-2 row-span-4 row-start-1 flex gap-1.5 sm:col-start-auto sm:row-span-1 sm:row-start-auto">
                    <button type="button" className="btn-icone" title="Editar" aria-label={`Editar ${p.nome}`} onClick={() => setEditando(p)}><Icone nome="editar" tamanho={18} /></button>
                    <BotaoAcao className="btn-icone btn-perigo" title="Excluir" aria-label={`Excluir ${p.nome}`} aoClicar={() => excluir(p)}><Icone nome="lixeira" tamanho={18} /></BotaoAcao>
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
        <section className="cartao flex min-w-0 flex-col gap-4 p-5">
          <h2 className={TITULO}>Adicionar</h2>
          <form action={adicionar} className="flex flex-col gap-3">
            <div><label htmlFor="k-novo" className="mb-1 block text-sm font-semibold">Nome completo</label><input id="k-novo" name="nome" autoComplete="off" className="campo w-full" /></div>
            <div><label htmlFor="k-novo-mat" className="mb-1 block text-sm font-semibold">Matrícula, se tiver</label><input id="k-novo-mat" name="matricula" autoComplete="off" className="campo w-full" /></div>
            <Enviar className="btn-principal text-sm">Adicionar funcionário</Enviar>
          </form>
          <form action={adicionarLista} className="flex flex-col gap-3 border-t border-borda pt-4">
            <div><label htmlFor="k-lista" className="mb-1 block text-sm font-semibold">Vários de uma vez, um nome por linha</label><textarea id="k-lista" name="lista" rows={4} className="campo w-full" /></div>
            <Enviar className="btn-mini">Adicionar a lista</Enviar>
          </form>
        </section>
      </div>
      {editando && <EditarPessoa p={editando} fechar={() => setEditando(null)} pronto={() => { setEditando(null); avisa("Funcionário salvo"); refaz(); }} />}
    </>
  );
}

function EditarPessoa({ p, fechar, pronto }: { p: Pessoa; fechar: () => void; pronto: () => void }) {
  const { chamar } = useKern();
  const [nome, setNome] = useState(p.nome);
  const [matricula, setMatricula] = useState(p.matricula);
  return (
    <Lateral titulo="Editar funcionário" fechar={fechar} okTexto="Salvar" salvar={async () => {
      if (!nome.trim()) throw new Error("Escreva o nome.");
      await chamar("colaboradores", { id: p.id, nome: nome.trim(), matricula: matricula.trim() });
      pronto();
    }}>
      <div><label htmlFor="k-en" className="mb-1 block text-sm font-semibold">Nome completo</label><input id="k-en" className="campo w-full" value={nome} onChange={(e) => setNome(e.target.value)} /></div>
      <div><label htmlFor="k-em" className="mb-1 block text-sm font-semibold">Matrícula</label><input id="k-em" className="campo w-full" value={matricula} onChange={(e) => setMatricula(e.target.value)} /></div>
      <p className="text-sm text-texto-suave">Os pedidos já feitos continuam com o nome antigo no relatório.</p>
    </Lateral>
  );
}
