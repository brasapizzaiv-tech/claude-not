"use client";

import { useState } from "react";
import { confirmar } from "@/components/dialogo";
import { BotaoAcao, Enviar } from "@/components/enviar";
import { Icone } from "@/components/icone";
import { Chave, Esperando, Lateral, TITULO, mensagem, useDados, useKern } from "./comum";

type Acesso = { id: string; nome: string; permissoes: string[]; entrou: string | null };
const PODE: [string, string, string][] = [
  ["pedidos_add", "Lançar pedido", "lançar pedido"],
  ["colaboradores", "Adicionar e excluir funcionários", "funcionários"],
  ["relatorio", "Relatório e planilha", "relatório"],
];
const DO_BRASA = ["pedidos_edit", "cardapio", "ajustes", "usuarios"];

async function copiar(texto: string, avisa: (t: string, erro?: boolean) => void, oque: string) {
  try {
    await navigator.clipboard.writeText(texto);
    avisa(`${oque} copiado`.replace("Senha copiado", "Senha copiada"));
  } catch {
    avisa("O navegador não deixou copiar. Selecione e copie na mão.", true);
  }
}

export function AcessosKern({ endereco }: { endereco: string }) {
  const { chamar, avisa } = useKern();
  const { dados, erro, recarregar } = useDados<Acesso[]>("usuarios");
  const [aberto, setAberto] = useState<Acesso | "novo" | null>(null);
  const entrou = (iso: string | null) => {
    if (!iso) return "Ainda não entrou pelo endereço novo";
    const dia = (d: Date) => d.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit" });
    const d = new Date(iso);
    return `Usou ${dia(d) === dia(new Date()) ? "hoje" : `em ${dia(d)}`}`;
  };
  async function excluir(a: Acesso) {
    if (!(await confirmar(`Excluir o acesso ${a.nome}?`, { detalhe: "A senha para de funcionar, e quem estiver dentro sai na hora.", perigo: true, okTexto: "Excluir" }))) return;
    try {
      await chamar(`usuarios?id=${a.id}`, undefined, "DELETE");
      avisa("Acesso excluído");
      await recarregar();
    } catch (e) {
      avisa(mensagem(e), true);
    }
  }
  return (
    <section className="cartao min-w-0 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 basis-56"><h2 className={TITULO}>Quem do Kern pode entrar</h2><p className="text-sm text-texto-suave">Cada pessoa com a senha dela. Abre só a parte do Kern, nada do resto do sistema.</p></div>
        <button type="button" className="btn-principal text-sm" onClick={() => setAberto("novo")}><Icone nome="chave" tamanho={18} /> Criar senha</button>
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-controle bg-superficie-suave p-3.5">
        <div className="min-w-0"><div className="rotulo">Endereço para o Kern</div><b className="break-all">{endereco}</b></div>
        <BotaoAcao className="btn-mini" aoClicar={() => copiar(`https://${endereco}`, avisa, "Endereço")}><Icone nome="copiar" tamanho={16} /> Copiar</BotaoAcao>
      </div>
      <div className="mt-2">
        {!dados ? <Esperando erro={erro} tentar={recarregar} /> : dados.length === 0 ? <p className="py-4 text-sm text-texto-suave">Ninguém ainda. Crie uma senha e mande com o endereço acima.</p> : dados.map((a) => {
          const tudo = a.permissoes.some((p) => DO_BRASA.includes(p));
          return (
            <div key={a.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-borda py-3 last:border-0">
              <div className="min-w-0 flex-1 basis-52 text-sm">
                <b className="font-semibold">{a.nome}</b>
                <div className="text-texto-suave">Vê os pedidos{PODE.filter(([k]) => a.permissoes.includes(k)).map(([, , t]) => `, ${t}`).join("")}</div>
                <div className="text-[13px] text-texto-suave">{entrou(a.entrou)}</div>
                {tudo && <span className="pilula pilula-aviso mt-1 !whitespace-normal">senha antiga: na página antiga ela muda tudo</span>}
              </div>
              <div className="flex gap-1.5">
                <button type="button" className="btn-mini" onClick={() => setAberto(a)}>Mudar</button>
                <BotaoAcao className="btn-icone btn-perigo" title="Excluir" aria-label={`Excluir o acesso ${a.nome}`} aoClicar={() => excluir(a)}><Icone nome="lixeira" tamanho={18} /></BotaoAcao>
              </div>
            </div>
          );
        })}
      </div>
      {aberto && <AcessoLateral a={aberto === "novo" ? null : aberto} endereco={endereco} fechar={() => { setAberto(null); void recarregar().catch(() => {}); }} />}
    </section>
  );
}

function AcessoLateral({ a, endereco, fechar }: { a: Acesso | null; endereco: string; fechar: () => void }) {
  const { chamar, avisa } = useKern();
  const [nome, setNome] = useState(a?.nome ?? "");
  const [perms, setPerms] = useState<string[]>(a?.permissoes ?? PODE.map((p) => p[0]));
  const [trocar, setTrocar] = useState(!a);
  const [senha, setSenha] = useState<string | null>(null);

  if (senha) {
    const texto = `Marmitas do Kern\nEndereço: https://${endereco}\nSenha: ${senha}\nDepois de entrar, você pode escolher outra em "Trocar senha".`;
    return (
      <Lateral titulo={`Senha de ${nome}`} fechar={fechar}>
        <div className="rounded-controle bg-destaque p-5"><div className="rotulo !text-texto-marca-pilula">Senha</div><div className="font-numero text-2xl font-bold break-words select-all">{senha}</div></div>
        <p className="text-sm">Copie agora: depois de fechar, ela não aparece mais. Se perder, é só gerar outra. A pessoa também pode trocar por uma dela depois de entrar.</p>
        <BotaoAcao className="btn-principal" aoClicar={() => copiar(texto, avisa, "Endereço e senha")}><Icone nome="copiar" tamanho={18} /> Copiar endereço e senha</BotaoAcao>
        <BotaoAcao className="btn-mini min-h-[46px]" aoClicar={() => copiar(senha, avisa, "Senha")}>Copiar só a senha</BotaoAcao>
      </Lateral>
    );
  }
  return (
    <Lateral titulo={a ? "Mudar acesso" : "Criar senha para o Kern"} fechar={fechar} okTexto={trocar ? "Gerar a senha" : "Salvar"} salvar={async () => {
      if (!nome.trim()) throw new Error("Escreva o nome de quem vai usar.");
      const r = await chamar<{ senha?: string }>("usuarios", { ...(a ? { id: a.id } : {}), nome: nome.trim(), permissoes: perms.filter((p) => PODE.some((x) => x[0] === p)), ...(trocar ? { gerar: true } : {}) });
      if (r.senha) return setSenha(r.senha);
      avisa("Acesso salvo");
      fechar();
    }}>
      <div><label htmlFor="k-quem" className="mb-1 block text-sm font-semibold">Nome de quem vai usar</label><input id="k-quem" className="campo w-full" placeholder="Ex.: RH do Kern" value={nome} onChange={(e) => setNome(e.target.value)} /></div>
      <div>
        <h3 className="mb-2 text-sm font-semibold">O que pode fazer</h3>
        <p className="mb-2 text-sm text-texto-suave">Ver os pedidos do dia e imprimir a lista de conferência já vem com a senha.</p>
        {PODE.map(([k, t]) => <Chave key={k} titulo={t} ligada={perms.includes(k)} trocar={(v) => setPerms((l) => (v ? [...l, k] : l.filter((x) => x !== k)))} />)}
      </div>
      {a && <Chave titulo="Trocar a senha" detalhe="A antiga para de funcionar e quem estiver dentro sai na hora." ligada={trocar} trocar={setTrocar} />}
      <p className="text-sm text-texto-suave">O Kern não vê a pesquisa nem os comentários: o aplicativo diz aos funcionários que só o Brasa vê.</p>
    </Lateral>
  );
}

type Cfg = { horaLimite: string; horaAbertura: string; horaEntrega: string; bloquearAposLimite: boolean; filiais: string[] };

export function HorariosKern({ inicial }: { inicial: Cfg }) {
  const { chamar, avisa } = useKern();
  const [fecha, setFecha] = useState(inicial.bloquearAposLimite);
  async function salvar(fd: FormData) {
    try {
      await chamar("config", { horaAbertura: fd.get("abre"), horaLimite: fd.get("limite"), horaEntrega: fd.get("entrega"), bloquearAposLimite: fecha });
      avisa("Horários salvos");
    } catch (e) {
      avisa(mensagem(e), true);
    }
  }
  const [v, setV] = useState({ abre: inicial.horaAbertura, limite: inicial.horaLimite, entrega: inicial.horaEntrega });
  const campo = (nome: keyof typeof v, rotulo: string, max?: string) => (
    <div className="min-w-0"><label htmlFor={`k-${nome}`} className="mb-1 block text-sm font-semibold">{rotulo}</label><input id={`k-${nome}`} name={nome} type="time" required max={max} className="campo w-full" value={v[nome]} onChange={(e) => setV({ ...v, [nome]: e.target.value })} /></div>
  );
  return (
    <section className="cartao min-w-0 p-5">
      <h2 className={TITULO}>Horários</h2>
      <form action={salvar} className="mt-3 flex flex-col gap-3">
        <div className="grid grid-cols-2 items-end gap-3 sm:grid-cols-3">{campo("abre", "Abre na véspera")}{campo("limite", "Fecha no dia", "08:30")}{campo("entrega", "Entrega")}</div>
        <p className="text-sm text-texto-suave">Fecha no máximo às 08:30, porque às 08:35 o sistema cria os pedidos de entrega.</p>
        <Chave titulo="Não aceitar pedido fora do horário" detalhe={fecha ? undefined : "Desligado: o aplicativo aceita pedido a qualquer hora."} ligada={fecha} trocar={setFecha} />
        <Enviar className="btn-mini self-start">Salvar horários</Enviar>
      </form>
    </section>
  );
}

export function FiliaisKern({ inicial }: { inicial: string[] }) {
  const { chamar, avisa } = useKern();
  const [filiais, setFiliais] = useState(inicial);
  const [nova, setNova] = useState("");
  async function grava(lista: string[], texto: string) {
    try {
      await chamar("config", { filiais: lista });
      setFiliais(lista);
      setNova("");
      avisa(texto);
    } catch (e) {
      avisa(mensagem(e), true);
    }
  }
  return (
    <div className="mt-5 border-t border-borda pt-4">
      <h3 className="text-sm font-semibold">Filiais que aparecem no pedido</h3>
      <div className="mt-2 flex flex-wrap gap-2">
        {filiais.map((f) => (
          <span key={f} className="inline-flex min-h-11 items-center gap-1 rounded-controle bg-superficie-suave pl-3.5 text-sm font-semibold">{f}
            <BotaoAcao className="grid h-11 w-11 place-items-center text-texto-suave" title="Tirar" aria-label={`Tirar a filial ${f}`} disabled={filiais.length < 2} aoClicar={async () => {
              if (await confirmar(`Tirar a filial ${f}?`, { detalhe: "Ninguém mais consegue pedir para ela. Os pedidos antigos continuam no relatório.", okTexto: "Tirar" })) await grava(filiais.filter((x) => x !== f), `${f} saiu da lista`);
            }}><Icone nome="fechar" tamanho={16} /></BotaoAcao>
          </span>
        ))}
      </div>
      <div className="mt-3 flex gap-2">
        <input className="campo min-w-0 flex-1" aria-label="Nome da filial nova" placeholder="Nome da filial nova" value={nova} onChange={(e) => setNova(e.target.value)} />
        <BotaoAcao className="btn-mini" disabled={!nova.trim()} aoClicar={() => (filiais.some((f) => f.toLowerCase() === nova.trim().toLowerCase()) ? avisa("Essa filial já está na lista.", true) : grava([...filiais, nova.trim()], `${nova.trim()} adicionada. Recarregue para escolher o cliente da entrega.`))}>Adicionar</BotaoAcao>
      </div>
    </div>
  );
}
