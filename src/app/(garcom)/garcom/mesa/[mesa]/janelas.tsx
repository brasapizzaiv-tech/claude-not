"use client";

// As janelas da mesa no app do garçom: conta, trocar de mesa, observação / atenção
// e em qual comanda lançar.
import { useState } from "react";
import { useRouter } from "next/navigation";
import { marcarContaPedida } from "@/app/(painel)/salao/actions";
import { avisar } from "@/components/dialogo";
import { BotaoAcao } from "@/components/enviar";
import { Icone } from "@/components/icone";
import { QuadroJanela, TelaCheia } from "@/components/janela";
import { ehMesa } from "@/lib/garcom-mesas";
import { pareceVersaoVelha, recarregarUmaVez } from "@/components/vigia-versao";
import { reimprimirPedidoGarcom, salvarObsMesa, transferirComanda } from "../../actions";
import { EscolherMesa } from "../../busca";
import { brl, type Comanda } from "./garcom-pedido";

const semRede = (e: unknown) => {
  if (pareceVersaoVelha(e)) recarregarUmaVez();
  void avisar("Sem conexão. Confira a internet e tente de novo.");
};

function Tela({ titulo, sobre, fechar, rodape, children }: { titulo: string; sobre?: string; fechar: () => void; rodape?: React.ReactNode; children: React.ReactNode }) {
  return (
    <TelaCheia rotulo={titulo} onFechar={fechar} className="area-segura z-[65] flex flex-col bg-painel-fundo text-texto">
      <div className="mx-auto flex min-h-0 w-full max-w-3xl flex-1 flex-col">
        <div className="flex items-center gap-2.5 p-4 pb-3">
          <button type="button" aria-label="Fechar" onClick={fechar} className="flex h-12 w-12 shrink-0 items-center justify-center rounded-controle bg-superficie-suave text-2xl">‹</button>
          <div className="min-w-0">
            <h2 className="font-numero text-[22px] font-bold leading-tight">{titulo}</h2>
            {sobre && <p className="text-sm text-texto-suave">{sobre}</p>}
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">{children}</div>
        {rodape && <div className="shrink-0 border-t border-borda p-4">{rodape}</div>}
      </div>
    </TelaCheia>
  );
}

/** Pílulas "Comanda 318": só aparece quando a mesa tem mais de uma. */
function Comandas({ pergunta, comandas, marcada, aoEscolher }: { pergunta: string; comandas: Comanda[]; marcada: string; aoEscolher: (c: Comanda) => void }) {
  if (comandas.length < 2) return null;
  return (
    <div className="mb-4">
      <p className="mb-2 text-sm text-texto-suave">{pergunta}</p>
      <div className="flex flex-wrap gap-2">
        {comandas.map((c) => <button key={c.id} type="button" onClick={() => aoEscolher(c)} aria-pressed={marcada === c.id} className="filtro">Comanda {c.numero}</button>)}
      </div>
    </div>
  );
}

export function QualComanda({ comandas, marcada, aoEscolher, fechar }: { comandas: Comanda[]; marcada: string; aoEscolher: (id: string) => void; fechar: () => void }) {
  const opcao = (id: string, titulo: string, sobre: string) => (
    <button key={id} type="button" onClick={() => aoEscolher(id)} aria-pressed={marcada === id} className={`flex min-h-[60px] w-full items-center justify-between gap-3 rounded-controle px-4 py-2 text-left ${marcada === id ? "bg-destaque shadow-[inset_0_0_0_2px_var(--marca-primaria)]" : "bg-superficie-suave"}`}>
      <span className="text-[17px] font-semibold">{titulo}</span>
      <span className="shrink-0 text-sm text-texto-suave">{sobre}</span>
    </button>
  );
  return (
    <QuadroJanela titulo="Lançar em qual comanda?" onFechar={fechar} fundoFecha camada="z-[60]">
      <div className="space-y-2">
        {comandas.map((c) => opcao(c.id, `Comanda ${c.numero}`, brl(c.total)))}
        {opcao("nova", "Comanda nova", "abre ao lançar")}
      </div>
    </QuadroJanela>
  );
}

// ---------- conta ----------
// Junta os itens da comanda por pedido, na ordem em que foram lançados.
function porPedido(itens: Comanda["itens"]) {
  const grupos: { lanc: string | null; hora: string; itens: Comanda["itens"] }[] = [];
  for (const it of itens) {
    const g = grupos.find((x) => x.lanc === it.lanc);
    if (g) g.itens.push(it);
    else grupos.push({ lanc: it.lanc, hora: it.hora, itens: [it] });
  }
  return grupos;
}

export function Conta({ mesa, comandas, fechar }: { mesa: string; comandas: Comanda[]; fechar: () => void }) {
  const router = useRouter();
  const total = comandas.reduce((s, c) => s + c.total, 0);
  const faltam = comandas.filter((c) => !c.contaPedida);
  // Balcão e Balança juntam gente diferente: lá a conta é de cada comanda.
  const separadas = !ehMesa(mesa) && comandas.length > 1;
  // Avisa o caixa que a mesa chamou para fechar: pinta a mesa no mapa e no caixa.
  async function avisarCaixa(quais: Comanda[], pedida: boolean) {
    try {
      for (const c of quais) {
        const r = await marcarContaPedida(c.id, pedida);
        if (!r.ok) { void avisar(r.mensagem); break; }
      }
      router.refresh();
    } catch (e) { semRede(e); }
  }
  return (
    <Tela
      titulo={`Conta · ${mesa}`}
      fechar={fechar}
      rodape={
        <div className="space-y-3">
          <div className="flex items-baseline justify-between text-lg"><span className="text-texto-suave">{separadas ? `Total das ${comandas.length} comandas` : "Total da mesa"}</span><span className="font-numero text-2xl font-bold">{brl(total)}</span></div>
          {separadas ? null : faltam.length === 0 ? (
            <p role="status" className="flex min-h-[54px] items-center justify-center gap-2 rounded-controle bg-ok-fundo text-base font-semibold text-ok-texto"><Icone nome="certo" tamanho={18} /> O caixa já foi avisado</p>
          ) : (
            <BotaoAcao aoClicar={() => avisarCaixa(faltam, true)} className="btn-principal !min-h-[54px] w-full text-base">Avisar o caixa: pediu a conta</BotaoAcao>
          )}
        </div>
      }
    >
      <div className="space-y-4">
        {comandas.map((c) => (
          <section key={c.id} aria-label={`Comanda ${c.numero}`} className="cartao overflow-hidden">
            <div className="flex items-baseline justify-between px-4 pb-1 pt-3">
              <h3 className="text-[17px] font-bold">Comanda {c.numero}</h3>
              <span className="font-numero text-[17px] font-bold">{brl(c.total)}</span>
            </div>
            {c.contaPedida ? (
              <div className="flex min-h-11 items-center justify-between gap-2 px-4 pb-2">
                <span role="status" className="flex items-center gap-1.5 text-sm font-semibold text-ok-texto"><Icone nome="certo" tamanho={15} className="shrink-0" /> Caixa avisado às {c.contaPedida.hora}{c.contaPedida.por ? ` por ${c.contaPedida.por}` : ""}</span>
                <BotaoAcao aoClicar={() => avisarCaixa([c], false)} className="btn-mini shrink-0">Desmarcar</BotaoAcao>
              </div>
            ) : comandas.length > 1 && (
              <div className="px-4 pb-2"><BotaoAcao aoClicar={() => avisarCaixa([c], true)} className="btn-mini w-full">{separadas ? "Avisar o caixa: pediu a conta" : "Só esta comanda pediu a conta"}</BotaoAcao></div>
            )}
            {c.buffet > 0 && <p className="flex justify-between gap-3 border-t border-borda px-4 py-2.5 text-[15px]"><span>Buffet (balança)</span><span className="font-numero">{brl(c.buffet)}</span></p>}
            {c.itens.length === 0 && c.buffet === 0 && <p className="border-t border-borda px-4 py-3 text-sm text-texto-suave">Nada lançado ainda.</p>}
            {porPedido(c.itens).map((g, gi) => (
              <div key={g.lanc ?? `solto-${gi}`} className="border-t border-borda px-4 pb-2.5 pt-1.5">
                <div className="flex min-h-11 items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-texto-suave">{g.lanc ? `Pedido das ${g.hora}` : "Lançado no caixa"}</span>
                  <BotaoAcao
                    aoClicar={async () => {
                      try {
                        const r = await reimprimirPedidoGarcom(c.id, g.lanc);
                        void avisar(r.ok ? `Mandado de novo pra cozinha (${r.vias} via${r.vias === 1 ? "" : "s"}).` : r.mensagem);
                      } catch (e) { semRede(e); }
                    }}
                    className="btn-mini shrink-0"
                  >
                    <Icone nome="imprimir" tamanho={14} /> Reimprimir
                  </BotaoAcao>
                </div>
                <ul className="space-y-1.5 text-[15px] leading-snug">
                  {g.itens.map((it, i) => (
                    <li key={i} className="flex items-start justify-between gap-2">
                      <span className="min-w-0 flex-1 whitespace-pre-line">{Number.isInteger(it.qtd) ? `${it.qtd}× ` : ""}{it.descricao}</span>
                      {it.pago && <span className="pilula pilula-ok shrink-0">{it.pago}</span>}
                      <span className="shrink-0 font-numero">{it.preco > 0 ? brl(it.qtd * it.preco) : "—"}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </section>
        ))}
      </div>
    </Tela>
  );
}

// ---------- trocar de mesa ----------
export function TrocarMesa({ comandas, mesas, inicial, fechar, aoMover }: { comandas: Comanda[]; mesas: string[]; inicial: string; fechar: () => void; aoMover: (comandaId: string, mesa: string) => void }) {
  const [comanda, setComanda] = useState(inicial);
  const [mesa, setMesa] = useState("");
  const numero = comandas.find((c) => c.id === comanda)?.numero;
  return (
    <Tela
      titulo="Trocar de mesa"
      sobre={numero ? `Comanda ${numero}` : undefined}
      fechar={fechar}
      rodape={
        <BotaoAcao
          disabled={!numero || !mesa}
          aoClicar={async () => {
            try {
              const r = await transferirComanda(comanda, mesa);
              if (r.ok) aoMover(comanda, mesa);
              else void avisar(r.mensagem || "Não foi possível trocar de mesa.");
            } catch (e) { semRede(e); }
          }}
          className="btn-principal !min-h-[54px] w-full text-base"
        >
          {mesa ? `Mover para ${/^Mesa/.test(mesa) ? "a" : mesa === "Balança" ? "a" : "o"} ${mesa}` : "Escolha a mesa"}
        </BotaoAcao>
      }
    >
      <Comandas pergunta="Qual comanda vai mudar?" comandas={comandas} marcada={comanda} aoEscolher={(c) => setComanda(c.id)} />
      <p className="mb-2 text-sm text-texto-suave">Para qual mesa?</p>
      <EscolherMesa mesas={mesas} escolhida={mesa} aoEscolher={setMesa} />
    </Tela>
  );
}

// ---------- observação e atenção da mesa ----------
const PRONTAS = {
  atencao: ["Reclamou de pouca pizza", "Não veio a pizza que pediu: ", "Está demorando", "Pizza chegou fria", "Faltou grelhados", "Quer falar com o gerente"],
  obs: ["Vegetariana", "Sem glúten", "Sem lactose", "Alergia a camarão", "Aniversário", "Criança pequena", "Só doces"],
};

export function ObservacaoDaMesa({ tipo, mesa, comandas, preferida, fechar }: { tipo: "obs" | "atencao"; mesa: string; comandas: Comanda[]; preferida: string | null; fechar: () => void }) {
  const router = useRouter();
  const de = (c: Comanda | undefined) => (tipo === "atencao" ? c?.atencaoMesa : c?.obsMesa) ?? "";
  const primeira = comandas.find((c) => de(c)) ?? comandas.find((c) => c.id === preferida) ?? comandas[0];
  const [comanda, setComanda] = useState(primeira?.id ?? "");
  const [texto, setTexto] = useState(de(primeira));
  const atencao = tipo === "atencao";
  async function gravar(t: string) {
    try {
      const r = await salvarObsMesa(comanda, t, tipo);
      if (!r.ok) { void avisar(r.mensagem || "Não foi possível salvar."); return; }
      router.refresh();
      fechar();
    } catch (e) { semRede(e); }
  }
  return (
    <Tela
      titulo={atencao ? "Atenção na mesa" : "Observação da mesa"}
      sobre={mesa}
      fechar={fechar}
      rodape={
        <div className="flex gap-2">
          {de(comandas.find((c) => c.id === comanda)) && <BotaoAcao aoClicar={() => gravar("")} className="btn-secundario !min-h-[54px]">{atencao ? "Resolvido, tirar" : "Tirar"}</BotaoAcao>}
          <BotaoAcao aoClicar={() => gravar(texto)} disabled={!comanda || !texto.trim()} className="btn-principal !min-h-[54px] flex-1 text-base">{atencao ? "Marcar atenção" : "Salvar observação"}</BotaoAcao>
        </div>
      }
    >
      <p className="mb-4 text-[15px] leading-snug text-texto-suave">
        {atencao
          ? `Para quando o cliente reclamou de alguma coisa. A ${mesa} fica em vermelho na TV da saída do rodízio até alguém tirar.`
          : `Aparece no mapa da TV da saída do rodízio, em cima da ${mesa}. Some sozinha quando a comanda é paga.`}
      </p>
      <Comandas pergunta="Em qual comanda?" comandas={comandas} marcada={comanda} aoEscolher={(c) => { setComanda(c.id); setTexto(de(c)); }} />
      <label className="block">
        <span className="mb-1.5 block text-sm font-semibold">{atencao ? "O que o cliente falou" : "O que avisar"}</span>
        <input value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={atencao ? 90 : 60} placeholder={atencao ? "Ex.: reclamou de pouca pizza" : "Ex.: vegetariana"} className="campo !h-[50px] w-full !text-base" />
      </label>
      <p className="mb-2 mt-4 text-sm text-texto-suave">Toque para preencher:</p>
      <div className="flex flex-wrap gap-2">
        {PRONTAS[tipo].map((s) => <button key={s} type="button" onClick={() => setTexto(s)} className="btn-mini">{s.replace(/: $/, "…")}</button>)}
      </div>
    </Tela>
  );
}
