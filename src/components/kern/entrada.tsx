"use client";

import Image from "next/image";
import { useState } from "react";
import { BotaoAcao } from "@/components/enviar";
import { Dialogos } from "@/components/dialogo";
import { Icone } from "@/components/icone";
import { KernBase, mensagem, useKern } from "./comum";
import { PedidosKern } from "./pedidos";
import { PessoasKern } from "./pessoas";
import { RelatorioKern } from "./relatorio";

// Entrada do administrativo do Kern (/kern): a senha e, dentro, só o que ela
// deixa. As telas são as mesmas do painel.
export const ABA_KERN = "relative inline-flex min-h-[46px] shrink-0 items-center whitespace-nowrap border-b-[3px] px-4 text-sm font-semibold";
const Logo = ({ altura }: { altura: number }) => <Image src="/kern-logo.jpg" alt="Supermercados Kern" width={367} height={120} priority style={{ height: altura, width: "auto" }} className="rounded-mesa" />;

export function KernEntrar() {
  return <KernBase entrada="kern"><Formulario /></KernBase>;
}
function Formulario() {
  const { chamar } = useKern();
  const [erro, setErro] = useState<string | null>(null);
  const [indo, setIndo] = useState(false);
  return (
    <main className="grid min-h-dvh place-items-center bg-painel-fundo p-5 text-texto">
      <form className="cartao flex w-full max-w-[400px] flex-col items-center gap-4 p-7 text-center" onSubmit={async (e) => {
        e.preventDefault();
        if (indo) return;
        setIndo(true);
        setErro(null);
        try {
          await chamar("entrar", { senha: String(new FormData(e.currentTarget).get("senha") ?? "") });
          location.reload();
        } catch (x) {
          setErro(mensagem(x));
          setIndo(false);
        }
      }}>
        <Logo altura={84} />
        <div><h1 className="titulo-pagina">Marmitas do Kern</h1><p className="mt-1.5 text-sm text-texto-suave">Entrada do administrativo</p></div>
        <div className="w-full text-left"><label htmlFor="senha" className="mb-1 block text-sm font-semibold">Senha</label><input id="senha" name="senha" type="password" autoComplete="current-password" autoCapitalize="none" required autoFocus className="campo w-full !text-base" /></div>
        {erro && <p role="alert" className="w-full rounded-controle bg-urgente-fundo px-3 py-2 text-left text-sm text-urgente-texto">{erro}</p>}
        <button type="submit" disabled={indo} aria-busy={indo || undefined} className="btn-principal w-full">{indo ? <Icone nome="esperando" tamanho={18} className="animate-spin" titulo="Entrando" /> : "Entrar"}</button>
        <p className="text-sm text-texto-suave">Perdeu a senha? Peça outra para o Brasa. Para pedir a sua marmita, use o <a href="/marmitas" className="link">pedido de marmitas</a>.</p>
      </form>
    </main>
  );
}

export function KernDentro({ nome, permissoes }: { nome: string; permissoes: string[] }) {
  const abas = [
    { chave: "pedidos", rotulo: "Pedidos", tela: <PedidosKern /> },
    ...(permissoes.includes("colaboradores") ? [{ chave: "pessoas", rotulo: "Funcionários", tela: <PessoasKern /> }] : []),
    ...(permissoes.includes("relatorio") ? [{ chave: "relatorio", rotulo: "Relatório", tela: <RelatorioKern /> }] : []),
  ];
  const [aba, setAba] = useState("pedidos");
  return (
    <KernBase entrada="kern">
      <div className="min-h-dvh bg-painel-fundo text-texto">
      <header className="flex items-center gap-3.5 bg-painel-cartao px-4 py-2.5 shadow-[0_1px_0_var(--borda)] lg:px-[30px]">
        <Logo altura={36} />
        <div className="min-w-0 flex-1"><h1 className="truncate font-numero text-[15px] font-bold sm:text-lg">Marmitas do Kern</h1><p className="truncate text-[13px] text-texto-suave">{nome}</p></div>
        <Sair />
      </header>
      <main className="pagina">
        {abas.length > 1 && (
          <nav aria-label="Marmitas do Kern" className="mb-5 flex overflow-x-auto border-b border-borda-forte [scrollbar-width:none]">
            {abas.map((a) => <button key={a.chave} type="button" aria-current={aba === a.chave ? "page" : undefined} onClick={() => setAba(a.chave)} className={`${ABA_KERN} ${aba === a.chave ? "border-primaria text-texto" : "border-transparent text-texto-suave"}`}>{a.rotulo}</button>)}
          </nav>
        )}
        {(abas.find((a) => a.chave === aba) ?? abas[0]).tela}
      </main>
      </div>
      <Dialogos />
    </KernBase>
  );
}

function Sair() {
  const { chamar, avisa } = useKern();
  return (
    <BotaoAcao className="btn-mini" aoClicar={async () => {
      try {
        await chamar("sair", {});
        location.reload();
      } catch (e) {
        avisa(mensagem(e), true);
      }
    }}><Icone nome="sair" tamanho={16} /> Sair</BotaoAcao>
  );
}
