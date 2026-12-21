"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { BotaoAcao } from "@/components/enviar";
import { Dialogos } from "@/components/dialogo";
import { Icone } from "@/components/icone";
import { regrasDaSenha } from "@/lib/kern-senha";
import { KernBase, Lateral, mensagem, useKern } from "./comum";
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
        <p className="text-sm text-texto-suave">É da equipe do Brasa? Abra <Link href="/delivery/kern" prefetch={false} className="link">pelo sistema</Link>.</p>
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
      <header className="flex items-center gap-2.5 bg-painel-cartao sm:gap-3.5 px-4 py-2.5 shadow-[0_1px_0_var(--borda)] lg:px-[30px]">
        <Logo altura={36} />
        <div className="min-w-0 flex-1"><h1 className="truncate font-numero text-lg font-bold max-sm:sr-only">Marmitas do Kern</h1><p className="truncate text-[13px] text-texto-suave">{nome}</p></div>
        <TrocarSenha nome={nome} />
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

function TrocarSenha({ nome }: { nome: string }) {
  const { chamar, avisa } = useKern();
  const [aberto, setAberto] = useState(false);
  const [atual, setAtual] = useState("");
  const [nova, setNova] = useState("");
  const [outra, setOutra] = useState("");
  const [ver, setVer] = useState(false);
  const fechar = () => { setAberto(false); setAtual(""); setNova(""); setOutra(""); setVer(false); };
  const regras = regrasDaSenha(nova, nome);
  const campo = (id: string, rotulo: string, valor: string, trocar: (v: string) => void, completar: string) => (
    <div><label htmlFor={id} className="mb-1 block text-sm font-semibold">{rotulo}</label><input id={id} type={ver ? "text" : "password"} autoComplete={completar} autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={100} className="campo w-full !text-base" value={valor} onChange={(e) => trocar(e.target.value)} /></div>
  );
  return (
    <>
      <button type="button" className="btn-mini" onClick={() => setAberto(true)}><Icone nome="chave" tamanho={16} /> <span><span className="max-sm:sr-only">Trocar </span><span className="max-sm:capitalize">senha</span></span></button>
      {aberto && (
        <Lateral titulo="Trocar senha" fechar={fechar} okTexto="Trocar senha" salvar={async () => {
          if (!atual.trim()) throw new Error("Escreva a senha de hoje.");
          const falta = regras.find((r) => !r.ok);
          if (falta) throw new Error(`A senha nova ainda não serve. Falta: ${falta.texto.charAt(0).toLowerCase()}${falta.texto.slice(1)}.`);
          if (nova.trim() !== outra.trim()) throw new Error("As duas senhas novas estão diferentes. Escreva de novo.");
          await chamar("senha", { atual, nova });
          fechar();
          avisa("Senha trocada. Nos outros aparelhos, entre de novo com a nova.");
        }}>
          <input type="text" name="username" autoComplete="username" value={nome} readOnly hidden />
          {campo("senha-atual", "Senha de hoje", atual, setAtual, "current-password")}
          {campo("senha-nova", "Senha nova", nova, setNova, "new-password")}
          <ul className="flex flex-col gap-2 rounded-controle bg-superficie-suave p-4 text-sm" aria-label="A senha nova precisa ter">
            {regras.map((r) => (
              <li key={r.texto} className={`flex items-start gap-2 ${r.ok ? "font-semibold text-ok-texto" : "text-texto-suave"}`}>
                <span className="mt-0.5 grid h-4 w-4 shrink-0 place-items-center">{r.ok ? <Icone nome="certo" tamanho={16} titulo="Feito" /> : <span aria-hidden className="h-2 w-2 rounded-full bg-texto-fraco" />}</span>
                {r.texto}
              </li>
            ))}
          </ul>
          {campo("senha-outra", "Senha nova de novo", outra, setOutra, "new-password")}
          <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-sm font-semibold"><input type="checkbox" className="h-5 w-5 accent-primaria" checked={ver} onChange={(e) => setVer(e.target.checked)} /> Mostrar o que escrevi</label>
          <p className="text-sm text-texto-suave">Três palavras e um número são fáceis de lembrar e difíceis de adivinhar. Não use data de nascimento nem telefone.</p>
        </Lateral>
      )}
    </>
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
