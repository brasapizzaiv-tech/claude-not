"use client";

// Vender (ou dar) um ou vários vales. O dinheiro entra no caixa do dia; na cortesia
// ninguém paga e fica o motivo.
import { useEffect, useRef, useState } from "react";
import { CobrarPinpad, useAgenteTef } from "@/components/cobrar-pinpad";
import { confirmar } from "@/components/dialogo";
import { BotaoAcao } from "@/components/enviar";
import { QuadroJanela } from "@/components/janela";
import { Escolha } from "@/components/painel-pecas";
import { Campo } from "@/components/pecas";
import { dinheiroOuZero } from "@/lib/dinheiro";
import { moedaBR } from "@/lib/format";
import { tefDoTipo, type FormaOpcao } from "@/lib/formas-pagamento";
import { ITEM_MAX, LOTE_MAX, validadePadrao } from "@/lib/vale-presente";
import { buscarClientesCaixa } from "../../actions";
import { venderValePresente } from "./actions";
import type { ValeEntrega } from "./entregar-vale";

const SUGESTOES = [50, 100, 150, 200];
function Grupo({ nome, children }: { nome: string; children: React.ReactNode }) {
  return <div role="group" aria-label={nome}><p className="mb-1.5 text-xs font-medium text-texto-suave">{nome}</p><div className="flex flex-wrap gap-2">{children}</div></div>;
}

export function VenderVale({ formas, hoje, onFechar, onVendido }: { formas: FormaOpcao[]; hoje: string; onFechar: () => void; onVendido: (vs: ValeEntrega[]) => void }) {
  const [valor, setValor] = useState("");
  // Vale de item (11/12/2026): no vale sai o que a pessoa ganhou, sem valor.
  const [deItem, setDeItem] = useState(false), [item, setItem] = useState("");
  const itemLimpo = item.replace(/\s+/g, " ").trim(), itemOk = itemLimpo.length >= 3;
  const [para, setPara] = useState(""), [de, setDe] = useState(""), [mensagem, setMensagem] = useState(""), [telefone, setTelefone] = useState("");
  const [validade, setValidade] = useState(() => validadePadrao());
  const [forma, setForma] = useState(formas[0]?.nome ?? "");
  const [erro, setErro] = useState<string | null>(null);
  const agenteTef = useAgenteTef();
  const vendido = useRef<{ id: string; codigo: string }[] | null>(null);
  const v = Math.round(dinheiroOuZero(valor) * 100) / 100;
  // Vários vales iguais numa venda só (11/12/2026: uma empresa leva um lote
  // pra dar aos clientes dela e escreve o nome de cada um depois).
  const [qtd, setQtd] = useState("1");
  const n = Math.min(LOTE_MAX, Math.max(1, Math.round(Number(qtd) || 1))), varios = n > 1;
  // Espaço em branco pro nome: sem escolha, vem ligado no lote.
  const [emBranco, setEmBranco] = useState<boolean | null>(null);
  const semNome = !para.trim(), brancoEf = semNome && (emBranco ?? varios);
  const tipo = formas.find((f) => f.nome === forma)?.tipo ?? "outro", tef = tefDoTipo(tipo);
  // Saldo cliente: o vale vai pra conta do cliente (paga depois).
  const fiado = tipo === "saldo";
  const [cliente, setCliente] = useState<ClienteVale | null>(null);
  // Cortesia: a casa dá o vale. Ninguém paga; pede o motivo.
  const [cortesia, setCortesia] = useState(false), [motivo, setMotivo] = useState("");
  const motivoOk = motivo.trim().length >= 3;
  // Cortesia de item não tem valor (ninguém pagou e o vale não mostra valor).
  const semValor = deItem && cortesia, vFinal = semValor ? 0 : v;
  /** O que entra no caixa (ou na conta do cliente): todos os vales juntos. */
  const total = Math.round(vFinal * n * 100) / 100;
  const osVales = varios ? `os ${n} vales` : "o vale", valorOk = semValor || v > 0;
  const pronto = (!deItem || itemOk) && valorOk && (cortesia ? motivoOk : !!forma && (!fiado || !!cliente));
  // O que falta, na ordem em que a pessoa preenche (vira o texto do botão).
  const falta = deItem && !itemOk ? "Escreva o que a pessoa ganha"
    : !valorOk ? (deItem ? "Escreva quanto o cliente paga" : "Escolha o valor")
    : cortesia && !motivoOk ? "Escreva o motivo da cortesia"
    : !cortesia && fiado && !cliente ? "Escolha o cliente"
    : null;

  const comum = () => ({ valor: vFinal, para, de, mensagem, telefone: varios ? "" : telefone, validade, quantidade: n, nomeEmBranco: brancoEf, ...(deItem ? { item: itemLimpo } : {}) });
  const dados = () => cortesia
    ? { ...comum(), forma: "", cortesia: true, motivo: motivo.trim() }
    : { ...comum(), forma, clienteId: fiado ? cliente?.id ?? null : null };
  const cartoes = (rs: { id: string; codigo: string }[]): ValeEntrega[] => rs.map((r) => ({
    id: r.id, codigo: r.codigo, valor: vFinal, saldo: vFinal, item: deItem ? itemLimpo : null, usado: false, nomeEmBranco: brancoEf,
    para: para.trim() || null, de: de.trim() || null, mensagem: mensagem.trim() || null, validade, telefone: varios ? null : telefone.replace(/\D/g, "") || null,
  }));

  async function vender() {
    setErro(null);
    try {
      const r = await venderValePresente(dados());
      if (!r.ok) { setErro(r.mensagem); return; }
      onVendido(cartoes(r.vales));
    } catch (e) {
      if (String((e as { digest?: unknown } | null)?.digest ?? "").startsWith("NEXT_")) throw e;
      setErro("Sem conexão. Feche, atualize a tela e veja se o vale apareceu na lista antes de tentar de novo.");
    }
  }
  async function fechar() {
    const digitou = [valor, item, para, de, mensagem, telefone, motivo].some((t) => t.trim());
    if (digitou && !(await confirmar("Fechar sem vender?", { detalhe: "O que você digitou aqui se perde.", okTexto: "Fechar sem vender" }))) return;
    onFechar();
  }
  const mexe = (f: () => void) => () => { f(); setErro(null); };

  return (
    <QuadroJanela titulo="Vender vale-presente" onFechar={fechar} rodape={
      <div className="w-full">
        {erro && <p role="alert" className="mb-3 text-[14.5px] font-medium text-urgente-texto">{erro}</p>}
        {!cortesia && tef && agenteTef ? (
          <CobrarPinpad
            tipo={tef}
            valor={total}
            agente={agenteTef}
            conta={varios ? `Venda de ${n} vales-presente` : "Venda de vale-presente"}
            desabilitado={!pronto}
            aoAprovar={async (t) => {
              const r = await venderValePresente({ ...dados(), tef: t });
              if (!r.ok) return { ok: false, mensagem: r.mensagem };
              vendido.current = r.vales;
              return { ok: true, transacaoId: r.tefTransacaoId };
            }}
            aoTerminar={() => { if (vendido.current) onVendido(cartoes(vendido.current)); }}
          />
        ) : (
          <BotaoAcao aoClicar={vender} disabled={!pronto} className="btn-principal w-full"><span className="py-2">
            {falta ?? (cortesia
              ? `Dar ${osVales} ${semValor ? "deste item" : `de ${moedaBR(v)}`} de cortesia`
              : fiado ? `Pôr ${moedaBR(total)} no saldo de ${cliente?.nome.split(" ")[0]} e gerar ${osVales}` : `Recebi ${moedaBR(total)}, gerar ${osVales}`)}
          </span></BotaoAcao>
        )}
        <p className="mt-2 text-[13.5px] leading-snug text-texto-suave">
          {deItem && "No vale sai o item, sem valor, e ele vale uma vez: quando for usado, o caixa lança quanto esse item custa na conta. "}
          {cortesia ? "Não entra dinheiro no caixa nem no faturamento. Fica em Cortesias, com o motivo." : fiado ? "O valor vai para a conta do cliente e ele paga depois. Quando o vale for usado, não conta de novo." : "O valor entra no caixa de hoje como venda. Quando o vale for usado, não conta de novo."}
        </p>
      </div>
    }>
      <div className="space-y-4">
        <Grupo nome="O presente é"><Escolha ligado={!deItem} aoTocar={mexe(() => setDeItem(false))}>Um valor em reais</Escolha><Escolha ligado={deItem} aoTocar={mexe(() => setDeItem(true))}>Um item, sem mostrar valor</Escolha></Grupo>
        {deItem ? <>
          <Campo rotulo="O que a pessoa ganha" dica="Sai no vale, no lugar do valor."><input value={item} onChange={(e) => { setItem(e.target.value.slice(0, ITEM_MAX)); setErro(null); }} placeholder="1 rodízio de pizza para 2 pessoas" className="campo w-full" /></Campo>
          {!cortesia && <Campo rotulo="Quanto o cliente paga por ele" dica="Não aparece no vale."><input value={valor} onChange={(e) => setValor(e.target.value)} inputMode="decimal" placeholder="139,80" className="campo w-full" /></Campo>}
        </> : (
          <Grupo nome="Valor do vale">
            {SUGESTOES.map((s) => <Escolha key={s} ligado={v === s} aoTocar={() => setValor(String(s))}>R$ {s}</Escolha>)}
            <input aria-label="Outro valor" value={valor} onChange={(e) => setValor(e.target.value)} inputMode="decimal" placeholder="Outro valor" className="campo w-32 flex-1" />
          </Grupo>
        )}
        <Campo rotulo="Quantos vales iguais" dica={varios ? `Cada um com o seu código.${total > 0 ? ` Total: ${moedaBR(total)} (${n} × ${moedaBR(vFinal)}).` : ""}` : `Para uma empresa que leva vários de uma vez, ponha a quantidade (até ${LOTE_MAX}).`}>
          <input type="number" min={1} max={LOTE_MAX} value={qtd} onChange={(e) => { setQtd(e.target.value); setErro(null); }} onBlur={() => setQtd(String(n))} inputMode="numeric" className="campo w-28" />
        </Campo>
        <div className="grid gap-4 sm:grid-cols-2">
          <Campo rotulo="Para quem" dica={varios ? "O mesmo nome em todos. Vazio, escreve depois." : "Sai no cartão."}><input value={para} onChange={(e) => setPara(e.target.value.slice(0, 80))} className="campo w-full" /></Campo>
          <Campo rotulo="De quem"><input value={de} onChange={(e) => setDe(e.target.value.slice(0, 80))} className="campo w-full" /></Campo>
        </div>
        {semNome && <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-[14.5px] text-texto"><input type="checkbox" checked={brancoEf} onChange={(e) => setEmBranco(e.target.checked)} className="size-5 shrink-0 accent-primaria" />Deixar um espaço em branco para escrever o nome à mão</label>}
        <Campo rotulo="Recado, se quiser"><input value={mensagem} onChange={(e) => setMensagem(e.target.value.slice(0, 200))} placeholder="Feliz aniversário!" className="campo w-full" /></Campo>
        <div className="grid gap-4 sm:grid-cols-2">
          {!varios && <Campo rotulo="WhatsApp para mandar, se quiser"><input value={telefone} onChange={(e) => setTelefone(e.target.value.slice(0, 20))} inputMode="tel" placeholder="(51) 99999-9999" className="campo w-full" /></Campo>}
          <Campo rotulo="Vale até"><input type="date" value={validade} min={hoje} onChange={(e) => setValidade(e.target.value)} className="campo w-full" /></Campo>
        </div>
        <Grupo nome="Como o cliente pagou">
          {formas.map((f) => <Escolha key={f.nome} ligado={!cortesia && forma === f.nome} aoTocar={mexe(() => { setForma(f.nome); setCortesia(false); })}>{f.nome}</Escolha>)}
          <Escolha ligado={cortesia} aoTocar={mexe(() => setCortesia(true))}>Cortesia, a casa dá</Escolha>
        </Grupo>
        {!cortesia && fiado && <EscolherCliente cliente={cliente} onEscolher={setCliente} valor={total} />}
        {cortesia && <Campo rotulo="Motivo da cortesia"><input value={motivo} onChange={(e) => { setMotivo(e.target.value.slice(0, 200)); setErro(null); }} placeholder="Sorteio do Instagram" className="campo w-full" /></Campo>}
      </div>
    </QuadroJanela>
  );
}

type ClienteVale = Awaited<ReturnType<typeof buscarClientesCaixa>>[number];

// Busca o cliente do Saldo cliente (no servidor, enquanto digita).
function EscolherCliente({ cliente, onEscolher, valor }: { cliente: ClienteVale | null; onEscolher: (c: ClienteVale | null) => void; valor: number }) {
  const [q, setQ] = useState("");
  const [achados, setAchados] = useState<ClienteVale[] | null | "falhou">(null);
  useEffect(() => {
    const t = q.trim();
    let vivo = true;
    const id = setTimeout(async () => {
      const r = t.length >= 2 ? await buscarClientesCaixa(t).catch(() => "falhou" as const) : null;
      if (vivo) setAchados(r);
    }, t.length >= 2 ? 300 : 0);
    return () => { vivo = false; clearTimeout(id); };
  }, [q]);

  if (cliente) {
    const passa = cliente.limiteCredito != null && cliente.saldoFiado + valor > cliente.limiteCredito + 0.005;
    return (
      <div className="rounded-controle bg-destaque px-3.5 py-2.5">
        <div className="flex items-center gap-2">
          <span className="min-w-0 flex-1 text-[15px] font-semibold text-texto [overflow-wrap:anywhere]">{cliente.nome}</span>
          <button type="button" onClick={() => onEscolher(null)} className="btn-mini">Trocar</button>
        </div>
        <p className="text-[13.5px] text-texto-suave">Já deve {moedaBR(cliente.saldoFiado)}, {cliente.limiteCredito != null ? `limite ${moedaBR(cliente.limiteCredito)}` : "sem limite"}</p>
        {passa && <p className="mt-1 text-[13.5px] font-medium text-urgente-texto">Passa do limite de crédito: aumente o limite no cadastro ou receba de outra forma.</p>}
      </div>
    );
  }
  return (
    <div>
      <Campo rotulo="De quem é a conta"><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nome ou CPF do cliente" className="campo w-full" /></Campo>
      {Array.isArray(achados) && achados.length > 0 && (
        <ul className="mt-1.5 divide-y divide-borda overflow-hidden rounded-controle border border-borda">
          {achados.map((c) => (
            <li key={c.id}>
              <button type="button" onClick={() => onEscolher(c)} className="flex min-h-11 w-full items-center gap-2 px-3 py-1.5 text-left text-[15px] hover:bg-superficie-suave">
                <span className="min-w-0 flex-1 text-texto [overflow-wrap:anywhere]">{c.nome}</span>
                {c.saldoFiado > 0 && <span className="text-[13.5px] text-texto-suave">deve {moedaBR(c.saldoFiado)}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
      {q.trim().length >= 2 && Array.isArray(achados) && !achados.length && <p className="mt-1.5 text-[13.5px] text-texto-suave">Nenhum cliente com esse nome. Cadastre em Clientes e volte aqui.</p>}
      {achados === "falhou" && <p role="alert" className="mt-1.5 text-[13.5px] text-urgente-texto">Não consegui buscar os clientes. Confira a internet e digite de novo.</p>}
    </div>
  );
}
