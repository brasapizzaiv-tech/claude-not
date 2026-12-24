"use client";

import { Icone } from "@/components/icone";
import { FormSalvar } from "@/components/form-salvar";
import { Enviar, BotaoAcao } from "@/components/enviar";
import { confirmar } from "@/components/dialogo";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import {
  salvarItem,
  excluirItem,
  toggleItem,
  toggleDisponivelItem,
  toggleCanalItem,
  salvarHorarios,
  salvarCanaisCategoria,
  adicionarCategoria,
  salvarPizzasDisponibilidade,
  toggleCategoria,
  moverCategoria,
  moverItem,
  excluirCategoria,
} from "../actions";
import { salvarFotoCardapio, removerFotoCardapio, salvarDetalheCardapio, salvarFatias, adicionarSabor, desativarSabor, definirSaborEmFalta, salvarBorda, adicionarBorda, definirBordaAtiva, tirarBordasDoTamanho } from "../../delivery/actions";
import { emFalta } from "@/lib/sabor-em-falta";
import { resumoHorarios, disponivelAgora, type Horarios } from "@/lib/disponibilidade";
import { comprimirFoto } from "@/lib/comprimir-foto";
import { lerConfigPizzas, pizzasAgora } from "@/lib/pizzas-horario";
import { criarCombo } from "./combos/actions";

// Tela do Cardápio (redesenho de 29/11/2026, pedido do Rafael: "tela confusa,
// comandos que não parecem botão"). Categorias numa coluna à esquerda; à
// direita só a categoria escolhida, com colunas fixas e chaves de liga/desliga
// pros canais e pro disponível; "Editar" abre um painel do lado com tudo do
// produto. Buffet/serviço/cupom foram pra aba própria (/salao/cardapio/config).

/** As ações de excluir recebem FormData (vieram de formulário). */
function fd(campos: Record<string, string>) {
  const f = new FormData();
  for (const [k, v] of Object.entries(campos)) f.set(k, v);
  return f;
}

const moeda = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const inputCls = "campo";

type Item = {
  id: string; nome: string; categoria: string | null; preco: number; promo_preco: number | null; ativo: boolean;
  delivery: boolean; canal_app: boolean; canal_garcom: boolean; canal_pdv: boolean; disponivel: boolean;
  horarios: Horarios; foto_url: string | null; descricao: string | null; por_kg?: boolean; combo?: boolean;
};
type Categoria = { id: string; nome: string; ordem: number; disponivel: boolean; horarios: Horarios; canal_app: boolean; canal_garcom: boolean; canal_pdv: boolean };
type Tam = { id: string; nome: string; max_sabores: number; fatias: number | null };
// Preço de um sabor num tamanho. Sabor sem linha num tamanho não é vendido
// naquele tamanho — é assim que o montador de pizza lê a tabela.
type PrecoSabor = { sabor_id: string; tamanho_id: string; preco: number };
type Borda = { id: string; nome: string; ativo: boolean };
type PrecoBorda = { borda_id: string; tamanho_id: string; preco: number };
const precoTxt = (n?: number) => (n && n > 0 ? n.toFixed(2).replace(".", ",") : "");
type Sabor = { id: string; nome: string; foto_url: string | null; descricao: string | null; tipo?: "salgada" | "doce" | null; rodizio?: boolean | null; em_falta_ate?: string | null };

// Um campo de preço por tamanho (Broto, Média, Grande…). Serve pro sabor novo
// e pra editar os que já existem; o nome do campo é "preco_<id do tamanho>".
function PrecosPorTamanho({ tamanhos, valorDe, oQue = "sabor" }: { tamanhos: Tam[]; valorDe?: (tamanhoId: string) => number | undefined; oQue?: "sabor" | "borda" }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {tamanhos.map((t) => (
        <label key={t.id} className="flex items-center gap-1.5 text-xs text-texto-suave">
          {t.nome}
          <input
            name={`preco_${t.id}`}
            defaultValue={precoTxt(valorDe?.(t.id))}
            inputMode="decimal"
            placeholder="—"
            title={oQue === "borda" ? `Preço da borda na ${t.nome}. Vazio = esse tamanho não tem essa borda.` : `Preço do sabor na ${t.nome}. Vazio = não vende nesse tamanho.`}
            className={`${inputCls} w-24`}
          />
        </label>
      ))}
    </div>
  );
}

// ---------- foto ----------
export function Foto({ url, tam = "h-12 w-12" }: { url: string | null; tam?: string }) {
  if (!url) return <div className={`flex ${tam} shrink-0 items-center justify-center rounded-controle bg-superficie-suave text-texto-fraco `}><Icone nome="salao" tamanho={18} /></div>;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={url} alt="" loading="lazy" decoding="async" className={`${tam} shrink-0 rounded-controle object-cover`} />;
}

export function UploadFoto({ tipo, id, temFoto }: { tipo: "item" | "sabor"; id: string; temFoto: boolean }) {
  const ref = useRef<HTMLInputElement>(null);
  const [proc, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <span className="inline-flex items-center gap-1">
      <input
        ref={ref} type="file" accept="image/*" className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (!f) return;
          start(async () => {
            // Reduz antes de mandar (o envio pro servidor aceita até 1MB).
            const dados = new FormData();
            dados.set("tipo", tipo); dados.set("id", id); dados.set("foto", await comprimirFoto(f));
            try {
              const r = await salvarFotoCardapio(dados);
              setMsg(r.ok ? null : r.mensagem ?? "Não deu certo. Confira a internet e tente de novo.");
            } catch {
              setMsg("Não consegui enviar a foto. Tente uma imagem menor.");
            }
            if (ref.current) ref.current.value = "";
          });
        }}
      />
      <button type="button" onClick={() => ref.current?.click()} disabled={proc} className="btn-secundario min-h-11 px-3 text-xs disabled:opacity-50">
        {proc ? "Enviando..." : <span className="inline-flex items-center gap-1.5"><Icone nome="camera" tamanho={13} /> {temFoto ? "Trocar foto" : "Pôr foto"}</span>}
      </button>
      {temFoto && !proc && (
        <form action={removerFotoCardapio} className="inline">
          <input type="hidden" name="tipo" value={tipo} />
          <input type="hidden" name="id" value={id} />
          <Enviar className="btn-secundario min-h-11 px-3 text-xs text-urgente-texto" title="Tirar a foto">Tirar foto</Enviar>
        </form>
      )}
      {msg && <span role="status" className="text-xs text-urgente-texto">{msg}</span>}
    </span>
  );
}

// ---------- horários (dias + turnos) ----------
const DIAS = ["D", "S", "T", "Q", "Q", "S", "S"];
const DIAS_NOME = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
export function HorariosEditor({ inicial }: { inicial: Horarios }) {
  const [modo, setModo] = useState<"sempre" | "especifico">(inicial && ((inicial.dias?.length ?? 0) > 0 || (inicial.turnos?.length ?? 0) > 0) ? "especifico" : "sempre");
  const [dias, setDias] = useState<number[]>(inicial?.dias ?? []);
  const [turnos, setTurnos] = useState<{ ini: string; fim: string }[]>(inicial?.turnos?.length ? inicial.turnos : [{ ini: "00:00", fim: "23:59" }]);

  const valor = modo === "sempre" ? "" : JSON.stringify({ dias, turnos });
  const toggleDia = (d: number) => setDias((c) => (c.includes(d) ? c.filter((x) => x !== d) : [...c, d].sort()));

  return (
    <div className="space-y-2">
      <input type="hidden" name="horarios" value={valor} />
      <label className="flex min-h-11 items-center gap-2 text-sm">
        <input type="radio" checked={modo === "sempre"} onChange={() => setModo("sempre")} className="size-5" /> Sempre disponível
      </label>
      <label className="flex min-h-11 items-center gap-2 text-sm">
        <input type="radio" checked={modo === "especifico"} onChange={() => setModo("especifico")} className="size-5" /> Dias e horários específicos (no app do cliente)
      </label>
      {modo === "especifico" && (
        <div className="rounded-cartao bg-superficie-suave p-3">
          <div className="mb-2 flex flex-wrap gap-1.5">
            {DIAS.map((d, i) => (
              <button key={i} type="button" onClick={() => toggleDia(i)} aria-pressed={dias.includes(i)} aria-label={DIAS_NOME[i]} className={`size-11 rounded-full text-xs font-bold ${dias.includes(i) ? "bg-texto text-painel-cartao" : "bg-painel-cartao text-texto-suave"}`}>{d}</button>
            ))}
            <span className="self-center text-xs text-texto-fraco">{dias.length === 0 ? "todos os dias" : ""}</span>
          </div>
          {turnos.map((t, i) => (
            <div key={i} className="mb-1.5 flex flex-wrap items-center gap-2 text-sm">
              <span className="text-xs text-texto-suave">{i + 1}º turno</span>
              <input type="time" aria-label={`Início do ${i + 1}º turno`} value={t.ini} onChange={(e) => setTurnos((c) => c.map((x, j) => (j === i ? { ...x, ini: e.target.value } : x)))} className={inputCls} />
              <span>até</span>
              <input type="time" aria-label={`Fim do ${i + 1}º turno`} value={t.fim} onChange={(e) => setTurnos((c) => c.map((x, j) => (j === i ? { ...x, fim: e.target.value } : x)))} className={inputCls} />
              {turnos.length > 1 && (
                <button type="button" onClick={() => setTurnos((c) => c.filter((_, j) => j !== i))} className="btn-secundario min-h-11 px-3 text-xs">
                  Tirar turno
                </button>
              )}
            </div>
          ))}
          {turnos.length < 4 && (
            <button type="button" onClick={() => setTurnos((c) => [...c, { ini: "18:00", fim: "23:00" }])} className="btn-secundario min-h-11 px-3 text-xs">+ Adicionar turno</button>
          )}
        </div>
      )}
    </div>
  );
}

// ---------- chave de liga/desliga ----------
// Um botão com cara de interruptor e o nome escrito do lado: verde = ligado.
// Muda na hora (otimista) e confirma quando o servidor responde.
function Chave({ ligado, rotulo, titulo, aoMudar }: { ligado: boolean; rotulo: string; titulo?: string; aoMudar: (novo: boolean) => Promise<unknown> }) {
  const [pend, start] = useTransition();
  const [otimista, setOtimista] = useState<boolean | null>(null);
  const on = otimista ?? ligado;
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      title={titulo}
      disabled={pend}
      onClick={() => {
        const novo = !on;
        setOtimista(novo);
        start(async () => {
          try {
            await aoMudar(novo);
          } finally {
            setOtimista(null);
          }
        });
      }}
      className="inline-flex min-h-11 items-center gap-1.5 rounded-controle px-1.5 text-xs font-semibold text-texto-suave hover:bg-superficie-suave disabled:cursor-wait"
    >
      <span className={`relative inline-block h-5 w-9 shrink-0 rounded-full transition-colors ${on ? "bg-ok-texto" : "bg-borda-forte"}`}>
        <span className={`absolute top-0.5 size-4 rounded-full bg-white shadow-sm transition-all ${on ? "left-[18px]" : "left-0.5"}`} />
      </span>
      <span className={on ? "text-texto" : ""}>{rotulo}</span>
    </button>
  );
}

// ---------- tela ----------
type Selecao = { tipo: "categoria"; id: string } | { tipo: "extra"; nome: string } | { tipo: "pizzas" };
const chaveSel = (s: Selecao) => (s.tipo === "categoria" ? `c:${s.id}` : s.tipo === "extra" ? `e:${s.nome}` : "pizzas");

export function CardapioClient({
  itens, categorias, comAdicionais, tamanhos, sabores, precos, bordas, bordaPrecos, config, catInicial,
}: {
  bordas: Borda[];
  bordaPrecos: PrecoBorda[];
  itens: Item[];
  categorias: Categoria[];
  comAdicionais: string[];
  tamanhos: Tam[];
  sabores: Sabor[];
  precos: PrecoSabor[];
  config: Record<string, string>;
  catInicial?: string;
}) {
  const grupos = new Map<string, Item[]>();
  for (const i of itens) {
    const k = i.categoria || "Sem categoria";
    grupos.set(k, [...(grupos.get(k) ?? []), i]);
  }
  const extras = [...grupos.keys()].filter((k) => !categorias.some((c) => c.nome === k));
  const opcoes: Selecao[] = [
    ...categorias.map((c) => ({ tipo: "categoria" as const, id: c.id })),
    ...extras.map((nome) => ({ tipo: "extra" as const, nome })),
    ...(tamanhos.length ? [{ tipo: "pizzas" as const }] : []),
  ];
  const [sel, setSel] = useState<Selecao | null>(() => opcoes.find((o) => chaveSel(o) === catInicial) ?? opcoes[0] ?? null);
  const [busca, setBusca] = useState("");
  const [editando, setEditando] = useState<Item | null>(null);
  const setAdic = new Set(comAdicionais);

  // A categoria escolhida fica no endereço: recarregar a página volta nela.
  useEffect(() => {
    if (!sel) return;
    const u = new URL(window.location.href);
    u.searchParams.set("cat", chaveSel(sel));
    window.history.replaceState(null, "", u.toString());
  }, [sel]);

  // O produto aberto no painel acompanha a lista (depois de salvar, as chaves
  // e o preço que aparecem no painel são os novos).
  const editandoAtual = editando ? itens.find((i) => i.id === editando.id) ?? null : null;

  const selCategoria = sel?.tipo === "categoria" ? categorias.find((c) => c.id === sel.id) ?? null : null;
  const termo = busca.trim().toLowerCase();
  const achados = termo ? itens.filter((i) => i.nome.toLowerCase().includes(termo)) : [];

  return (
    <div className="grid gap-4 lg:grid-cols-[250px_minmax(0,1fr)]">
      {/* Coluna das categorias */}
      <aside className="space-y-3 lg:sticky lg:top-4 lg:self-start">
        <label className="block">
          <span className="sr-only">Buscar produto</span>
          <input
            type="search"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar produto"
            className="campo w-full"
          />
        </label>
        <nav aria-label="Categorias do cardápio" className="cartao p-2">
          <ul className="space-y-0.5">
            {categorias.map((c) => (
              <ItemNav
                key={c.id}
                nome={c.nome}
                qtd={(grupos.get(c.nome) ?? []).length}
                ativo={!termo && sel?.tipo === "categoria" && sel.id === c.id}
                aviso={avisoCategoria(c)}
                onClick={() => { setSel({ tipo: "categoria", id: c.id }); setBusca(""); }}
              />
            ))}
            {extras.map((nome) => (
              <ItemNav
                key={`e:${nome}`}
                nome={nome}
                qtd={(grupos.get(nome) ?? []).length}
                ativo={!termo && sel?.tipo === "extra" && sel.nome === nome}
                aviso="sem categoria cadastrada"
                onClick={() => { setSel({ tipo: "extra", nome }); setBusca(""); }}
              />
            ))}
            {tamanhos.length > 0 && (
              <ItemNav
                nome="Pizzas"
                icone="pizza"
                qtd={sabores.length}
                ativo={!termo && sel?.tipo === "pizzas"}
                onClick={() => { setSel({ tipo: "pizzas" }); setBusca(""); }}
              />
            )}
          </ul>
        </nav>
        <NovaCategoria />
      </aside>

      {/* Conteúdo */}
      <section className="min-w-0">
        {termo ? (
          <div className="cartao p-4">
            <h2 className="mb-1 text-lg font-bold text-texto">Busca: “{busca.trim()}”</h2>
            <p className="mb-3 text-sm text-texto-suave">{achados.length ? `${achados.length} produto${achados.length > 1 ? "s" : ""}` : "Nenhum produto com esse nome."}</p>
            {achados.length > 0 && <ListaItens itens={achados} mostrarCategoria comAdicionais={setAdic} onEditar={setEditando} editandoId={editandoAtual?.id} />}
          </div>
        ) : sel?.tipo === "pizzas" ? (
          <PizzasPainel config={config} tamanhos={tamanhos} sabores={sabores} precos={precos} bordas={bordas} bordaPrecos={bordaPrecos} />
        ) : selCategoria ? (
          <PainelCategoria
            key={selCategoria.id}
            cat={selCategoria}
            itens={grupos.get(selCategoria.nome) ?? []}
            primeira={categorias[0]?.id === selCategoria.id}
            ultima={categorias[categorias.length - 1]?.id === selCategoria.id}
            comAdicionais={setAdic}
            onEditar={setEditando}
            editandoId={editandoAtual?.id}
            aoExcluir={() => setSel(opcoes.find((o) => !(o.tipo === "categoria" && o.id === selCategoria.id)) ?? null)}
          />
        ) : sel?.tipo === "extra" ? (
          <div className="cartao p-4">
            <h2 className="text-lg font-bold text-texto">{sel.nome}</h2>
            <p className="mb-3 text-sm text-texto-suave">
              Esses produtos usam uma categoria que não está cadastrada. Abra cada um em “Editar” e escolha uma categoria da lista.
            </p>
            <ListaItens itens={grupos.get(sel.nome) ?? []} comAdicionais={setAdic} onEditar={setEditando} editandoId={editandoAtual?.id} />
          </div>
        ) : (
          <div className="cartao p-10 text-center text-texto-suave">Crie a primeira categoria em “+ Nova categoria”, na coluna da esquerda.</div>
        )}
      </section>

      {editandoAtual && (
        <PainelEditar
          key={editandoAtual.id}
          item={editandoAtual}
          categorias={categorias}
          temAdicionais={setAdic.has(editandoAtual.id)}
          onFechar={() => setEditando(null)}
        />
      )}
    </div>
  );
}

function avisoCategoria(c: Categoria): string | undefined {
  if (!c.disponivel) return "indisponível";
  if (!c.canal_app && !c.canal_garcom && !c.canal_pdv) return "sem canal";
  if (resumoHorarios(c.horarios) && !disponivelAgora(c.horarios, Date.now())) return "fora do horário";
  return undefined;
}

function ItemNav({ nome, qtd, ativo, aviso, icone, onClick }: { nome: string; qtd: number; ativo: boolean; aviso?: string; icone?: "pizza"; onClick: () => void }) {
  return (
    <li>
      <button
        type="button"
        onClick={onClick}
        aria-current={ativo ? "true" : undefined}
        className={`flex min-h-11 w-full items-center gap-2 rounded-controle px-3 py-1.5 text-left text-sm ${
          ativo ? "bg-destaque font-semibold text-texto-marca-pilula" : "text-texto hover:bg-superficie-suave"
        }`}
      >
        {icone && <Icone nome={icone} tamanho={15} />}
        <span className="min-w-0 flex-1">
          <span className="block truncate">{nome}</span>
          {aviso && <span className="block text-xs font-normal text-urgente-texto">{aviso}</span>}
        </span>
        <span className={`rounded-full px-2 text-xs font-semibold ${ativo ? "bg-painel-cartao" : "bg-superficie-suave text-texto-suave"}`}>{qtd}</span>
      </button>
    </li>
  );
}

function NovaCategoria() {
  const [aberto, setAberto] = useState(false);
  if (!aberto)
    return (
      <button type="button" onClick={() => setAberto(true)} className="btn-secundario min-h-11 w-full text-sm">
        + Nova categoria
      </button>
    );
  return (
    <form action={async (f) => { await adicionarCategoria(f); setAberto(false); }} className="cartao space-y-2 p-3">
      <label className="block text-sm">
        <span className="mb-1 block text-texto-suave">Nome da categoria</span>
        <input name="nome" required autoFocus placeholder="Bebidas" className="campo w-full" />
      </label>
      <div className="flex gap-2">
        <Enviar className="btn-principal min-h-11 flex-1 text-sm">Criar</Enviar>
        <button type="button" onClick={() => setAberto(false)} className="btn-secundario min-h-11 px-3 text-sm">Fechar</button>
      </div>
    </form>
  );
}

function PainelCategoria({
  cat, itens, primeira, ultima, comAdicionais, onEditar, editandoId, aoExcluir,
}: {
  cat: Categoria;
  itens: Item[];
  primeira: boolean;
  ultima: boolean;
  comAdicionais: Set<string>;
  onEditar: (i: Item) => void;
  editandoId?: string;
  aoExcluir: () => void;
}) {
  const [aberto, setAberto] = useState<null | "canais" | "horario">(null);
  const [ordenando, setOrdenando] = useState(false);
  const resumo = resumoHorarios(cat.horarios);
  const [agora] = useState(() => Date.now());
  const foraAgora = resumo != null && !disponivelAgora(cat.horarios, agora);
  const canais = [cat.canal_app && "App", cat.canal_garcom && "Garçom", cat.canal_pdv && "PDV"].filter(Boolean).join(", ") || "nenhum";
  const ehCombo = cat.nome === "Combo";

  return (
    <div className="cartao p-4">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h2 className="mr-2 text-xl font-bold text-texto">{cat.nome}</h2>
        <button type="button" onClick={() => setAberto((a) => (a === "canais" ? null : "canais"))} aria-expanded={aberto === "canais"} className="btn-secundario min-h-11 px-3 text-sm">
          Canais: {canais}
        </button>
        <button type="button" onClick={() => setAberto((a) => (a === "horario" ? null : "horario"))} aria-expanded={aberto === "horario"} className="btn-secundario min-h-11 px-3 text-sm">
          <Icone nome="relogio" tamanho={14} className="mr-1" /> {resumo ?? "Sempre"}
          {foraAgora && <span className="ml-1 text-urgente-texto">(fora do horário agora)</span>}
        </button>
        <Chave
          ligado={cat.disponivel}
          rotulo="Disponível"
          titulo="Desligue quando a categoria inteira acabou (some de todos os canais)"
          aoMudar={(novo) => toggleCategoria(fd({ id: cat.id, disponivel: novo ? "1" : "0" }))}
        />
        <div className="ml-auto flex flex-wrap gap-2">
          <button type="button" onClick={() => setOrdenando((o) => !o)} aria-pressed={ordenando} className={`min-h-11 px-3 text-sm ${ordenando ? "btn-principal" : "btn-secundario"}`}>
            {ordenando ? "Pronto" : "Mudar ordem"}
          </button>
        </div>
      </div>

      {aberto === "canais" && (
        <form action={async (f) => { await salvarCanaisCategoria(f); setAberto(null); }} className="mb-3 flex flex-wrap items-center gap-4 rounded-cartao bg-superficie-suave p-3">
          <input type="hidden" name="id" value={cat.id} />
          <span className="text-sm text-texto-suave">Onde essa categoria aparece:</span>
          <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" name="canal_app" defaultChecked={cat.canal_app} className="size-5" /> App do cliente</label>
          <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" name="canal_garcom" defaultChecked={cat.canal_garcom} className="size-5" /> Garçom</label>
          <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" name="canal_pdv" defaultChecked={cat.canal_pdv} className="size-5" /> PDV</label>
          <Enviar className="btn-principal min-h-11 px-4 text-sm">Salvar canais</Enviar>
        </form>
      )}
      {aberto === "horario" && (
        <FormSalvar acao={salvarHorarios} aoSalvar={() => setAberto(null)} className="mb-3 rounded-cartao bg-superficie-suave p-3">
          <input type="hidden" name="tipo" value="categoria" />
          <input type="hidden" name="id" value={cat.id} />
          <p className="mb-1 text-sm text-texto-suave">Quando “{cat.nome}” aparece no app do cliente:</p>
          <HorariosEditor inicial={cat.horarios} />
          <Enviar className="btn-principal mt-2 min-h-11 px-4 text-sm">Salvar horário</Enviar>
        </FormSalvar>
      )}

      {ordenando && (
        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-cartao bg-superficie-suave p-3 text-sm">
          <span className="text-texto-suave">Use as setas de cada produto pra mudar a ordem no garçom, no PDV e no app. A categoria:</span>
          <form action={moverCategoria}>
            <input type="hidden" name="id" value={cat.id} />
            <input type="hidden" name="dir" value="cima" />
            <Enviar disabled={primeira} className="btn-secundario min-h-11 px-3 text-sm">▲ Subir categoria</Enviar>
          </form>
          <form action={moverCategoria}>
            <input type="hidden" name="id" value={cat.id} />
            <input type="hidden" name="dir" value="baixo" />
            <Enviar disabled={ultima} className="btn-secundario min-h-11 px-3 text-sm">▼ Descer categoria</Enviar>
          </form>
          <BotaoAcao
            className="btn-secundario ml-auto min-h-11 px-3 text-sm text-urgente-texto"
            aoClicar={async () => {
              if (!(await confirmar(`Excluir a categoria "${cat.nome}"? Os produtos não são apagados: ficam sem categoria até você escolher outra.`, { perigo: true, okTexto: "Excluir" }))) return;
              await excluirCategoria(fd({ id: cat.id }));
              aoExcluir();
            }}
          >
            <Icone nome="lixeira" tamanho={14} className="mr-1" /> Excluir categoria
          </BotaoAcao>
        </div>
      )}

      {itens.length ? (
        <ListaItens itens={itens} ordenando={ordenando} comAdicionais={comAdicionais} onEditar={onEditar} editandoId={editandoId} />
      ) : (
        <p className="rounded-cartao bg-superficie-suave p-6 text-center text-sm text-texto-suave">
          Nenhum produto em “{cat.nome}” ainda. Crie o primeiro aqui embaixo.
        </p>
      )}

      {ehCombo ? (
        <form action={criarCombo} className="mt-4 flex flex-wrap items-end gap-2 border-t border-borda pt-4">
          <label className="min-w-56 flex-1 text-sm">
            <span className="mb-1 block text-texto-suave">Novo combo (delivery e app)</span>
            <input name="nome" required maxLength={100} placeholder="Pizza Grande + Broto Doce" className="campo w-full" />
          </label>
          <Enviar className="btn-principal min-h-11 px-4 text-sm">+ Criar combo</Enviar>
        </form>
      ) : (
        <FormSalvar acao={salvarItem} className="mt-4 flex flex-wrap items-end gap-2 border-t border-borda pt-4">
          <input type="hidden" name="categoria" value={cat.nome} />
          <label className="min-w-56 flex-1 text-sm">
            <span className="mb-1 block text-texto-suave">Novo produto em “{cat.nome}”</span>
            <input name="nome" required placeholder="Nome do produto" className="campo w-full" />
          </label>
          <label className="text-sm">
            <span className="mb-1 block text-texto-suave">Preço</span>
            <input name="preco" inputMode="decimal" placeholder="0,00" className="campo w-28" />
          </label>
          <Enviar className="btn-principal min-h-11 px-4 text-sm">+ Criar produto</Enviar>
        </FormSalvar>
      )}
    </div>
  );
}

function ListaItens({
  itens, ordenando, mostrarCategoria, comAdicionais, onEditar, editandoId,
}: {
  itens: Item[];
  ordenando?: boolean;
  mostrarCategoria?: boolean;
  comAdicionais: Set<string>;
  onEditar: (i: Item) => void;
  editandoId?: string;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[960px] table-fixed text-sm">
        <colgroup>
          {ordenando && <col className="w-24" />}
          <col className="w-14" />
          <col />
          <col className="w-28" />
          <col className="w-[370px]" />
          <col className="w-32" />
          <col className="w-28" />
        </colgroup>
        <thead className="rotulo text-left">
          <tr className="[&>th]:pb-2 [&>th]:font-semibold">
            {ordenando && <th>Ordem</th>}
            <th />
            <th>Produto</th>
            <th className="pr-3 text-right">Preço</th>
            <th>Aparece em</th>
            <th>Vende agora</th>
            <th />
          </tr>
        </thead>
        <tbody className="divide-y divide-borda">
          {itens.map((i, idx) => (
            <LinhaItem
              key={i.id}
              i={i}
              primeiro={idx === 0}
              ultimo={idx === itens.length - 1}
              ordenando={!!ordenando}
              mostrarCategoria={!!mostrarCategoria}
              selecionado={editandoId === i.id}
              temAdicionais={comAdicionais.has(i.id)}
              onEditar={() => onEditar(i)}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function LinhaItem({
  i, primeiro, ultimo, ordenando, mostrarCategoria, selecionado, onEditar,
}: {
  i: Item;
  primeiro: boolean;
  ultimo: boolean;
  ordenando: boolean;
  mostrarCategoria: boolean;
  selecionado: boolean;
  temAdicionais: boolean;
  onEditar: () => void;
}) {
  const horario = resumoHorarios(i.horarios);
  const promo = i.promo_preco != null && Number(i.promo_preco) > 0;
  const segunda = [
    mostrarCategoria ? i.categoria || "sem categoria" : null,
    !i.ativo ? "desativado (não aparece em lugar nenhum)" : null,
    i.combo ? "combo" : null,
    i.por_kg ? "vendido por kg" : null,
    horario ? `no app: ${horario}` : null,
  ].filter(Boolean);
  return (
    <tr className={selecionado ? "bg-destaque outline outline-2 -outline-offset-2 outline-primaria" : ""}>
      {ordenando && (
        <td className="py-1.5">
          <div className="flex gap-1">
            <form action={moverItem}>
              <input type="hidden" name="id" value={i.id} />
              <input type="hidden" name="dir" value="cima" />
              <Enviar disabled={primeiro} className="btn-secundario size-11 p-0" aria-label={`Subir ${i.nome}`}>▲</Enviar>
            </form>
            <form action={moverItem}>
              <input type="hidden" name="id" value={i.id} />
              <input type="hidden" name="dir" value="baixo" />
              <Enviar disabled={ultimo} className="btn-secundario size-11 p-0" aria-label={`Descer ${i.nome}`}>▼</Enviar>
            </form>
          </div>
        </td>
      )}
      <td className={`py-2 ${i.ativo ? "" : "opacity-50"}`}><Foto url={i.foto_url} tam="h-11 w-11" /></td>
      <td className="py-2 pl-2">
        <p className={`font-semibold ${i.ativo ? "text-texto" : "text-texto-fraco line-through"}`}>{i.nome}</p>
        {segunda.length > 0 && <p className={`text-xs ${!i.ativo ? "text-urgente-texto" : "text-texto-suave"}`}>{segunda.join(" · ")}</p>}
      </td>
      <td className="py-2 pr-3 text-right font-numero">
        {promo ? (
          <>
            <span className="block text-xs text-texto-fraco line-through">{moeda(Number(i.preco))}</span>
            <span className="font-semibold text-texto-marca">{moeda(Number(i.promo_preco))}</span>
          </>
        ) : (
          <span className="text-texto">{moeda(Number(i.preco))}</span>
        )}
      </td>
      <td className="py-1">
        <div className="flex flex-wrap">
          <Chave ligado={i.delivery} rotulo="Delivery" titulo="Aparece no Delivery do painel (a gente lança o pedido)" aoMudar={(novo) => toggleCanalItem(fd({ id: i.id, canal: "delivery", ligado: novo ? "1" : "0" }))} />
          <Chave ligado={i.canal_app} rotulo="App" titulo="Aparece no app do cliente" aoMudar={(novo) => toggleCanalItem(fd({ id: i.id, canal: "app", ligado: novo ? "1" : "0" }))} />
          {i.combo ? (
            // Combo é só do delivery e do app: garçom e PDV não montam etapas.
            <span className="inline-flex min-h-11 items-center px-1.5 text-xs text-texto-suave">combo: só delivery e app</span>
          ) : (
            <>
              <Chave ligado={i.canal_garcom} rotulo="Garçom" titulo="Aparece no celular do garçom" aoMudar={(novo) => toggleCanalItem(fd({ id: i.id, canal: "garcom", ligado: novo ? "1" : "0" }))} />
              <Chave ligado={i.canal_pdv} rotulo="PDV" titulo="Aparece no PDV do balcão" aoMudar={(novo) => toggleCanalItem(fd({ id: i.id, canal: "pdv", ligado: novo ? "1" : "0" }))} />
            </>
          )}
        </div>
      </td>
      <td className="py-1">
        <Chave
          ligado={i.disponivel}
          rotulo={i.disponivel ? "Disponível" : "Esgotado"}
          titulo="Desligue quando acabar: some de todos os canais até você ligar de novo"
          aoMudar={(novo) => toggleDisponivelItem(fd({ id: i.id, disponivel: novo ? "1" : "0" }))}
        />
      </td>
      <td className="py-2 text-right">
        <button type="button" onClick={onEditar} className="btn-secundario min-h-11 px-4 text-sm">
          Editar
        </button>
      </td>
    </tr>
  );
}

// ---------- painel de edição (do lado direito) ----------
function PainelEditar({ item, categorias, temAdicionais, onFechar }: { item: Item; categorias: Categoria[]; temAdicionais: boolean; onFechar: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [salvo, setSalvo] = useState<string | null>(null);
  useEffect(() => {
    ref.current?.focus();
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onFechar();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [item.id, onFechar]);
  const nomesCat = categorias.map((c) => c.nome);
  if (item.categoria && !nomesCat.includes(item.categoria)) nomesCat.push(item.categoria);

  return (
    <div
      ref={ref}
      tabIndex={-1}
      role="dialog"
      aria-label={`Editar ${item.nome}`}
      className="fixed inset-y-0 right-0 z-40 flex w-full max-w-[460px] flex-col overflow-y-auto border-l border-borda bg-painel-cartao shadow-2xl"
    >
      <div className="sticky top-0 z-10 flex items-center gap-3 border-b border-borda bg-painel-cartao px-5 py-3">
        <Foto url={item.foto_url} tam="h-12 w-12" />
        <div className="min-w-0 flex-1">
          <p className="rotulo">Editar produto</p>
          <p className="truncate text-lg font-bold text-texto">{item.nome}</p>
        </div>
        <button type="button" onClick={onFechar} className="btn-secundario min-h-11 px-4 text-sm">Fechar</button>
      </div>

      <div className="space-y-5 p-5">
        <UploadFoto tipo="item" id={item.id} temFoto={!!item.foto_url} />

        <FormSalvar key={item.id} acao={(f) => { setSalvo(null); return salvarItem(f); }} aoSalvar={() => setSalvo("Produto salvo")} className="space-y-3">
          <input type="hidden" name="id" value={item.id} />
          <input type="hidden" name="completo" value="1" />
          <label className="block text-sm">
            <span className="mb-1 block text-texto-suave">Nome</span>
            <input name="nome" required defaultValue={item.nome} className="campo w-full" />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block text-texto-suave">Categoria</span>
            <select name="categoria" defaultValue={item.categoria ?? ""} className="campo w-full">
              <option value="">Sem categoria</option>
              {nomesCat.map((n) => (
                <option key={n} value={n}>{n}</option>
              ))}
            </select>
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block text-sm">
              <span className="mb-1 block text-texto-suave">Preço (R$)</span>
              <input name="preco" inputMode="decimal" defaultValue={String(item.preco).replace(".", ",")} className="campo w-full" />
            </label>
            <label className="block text-sm">
              <span className="mb-1 block text-texto-suave">Promoção (R$)</span>
              <input name="promo_preco" inputMode="decimal" defaultValue={item.promo_preco != null ? String(item.promo_preco).replace(".", ",") : ""} placeholder="sem promoção" className="campo w-full" />
            </label>
          </div>
          <label className="block text-sm">
            <span className="mb-1 block text-texto-suave">Descrição (aparece no app do cliente)</span>
            <textarea name="descricao" maxLength={400} rows={3} defaultValue={item.descricao ?? ""} placeholder="Costela desfiada com molho de requeijão" className="campo w-full py-2" />
          </label>
          <fieldset className="rounded-cartao bg-superficie-suave p-3">
            <legend className="rotulo px-1">Onde aparece</legend>
            <div className="flex flex-wrap gap-x-5">
              <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" name="canal_delivery" defaultChecked={item.delivery} className="size-5" /> Delivery (a gente lança)</label>
              <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" name="canal_app" defaultChecked={item.canal_app} className="size-5" /> App do cliente</label>
              {item.combo ? (
                <span className="flex min-h-11 items-center text-sm text-texto-suave">Combo é só do delivery e do app.</span>
              ) : (
                <>
                  <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" name="canal_garcom" defaultChecked={item.canal_garcom} className="size-5" /> Garçom</label>
                  <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" name="canal_pdv" defaultChecked={item.canal_pdv} className="size-5" /> PDV</label>
                </>
              )}
            </div>
            <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" name="disponivel" defaultChecked={item.disponivel} className="size-5" /> Disponível (desmarque se esgotou)</label>
            <label className="flex min-h-11 items-center gap-2 text-sm" title="O preço é do kg; ao escolher no garçom, no PDV ou na comanda, pede o peso.">
              <input type="checkbox" name="por_kg" defaultChecked={!!item.por_kg} className="size-5" /> Vendido por kg (pede o peso)
            </label>
          </fieldset>
          <Enviar className="btn-principal min-h-11 w-full text-sm">Salvar produto</Enviar>
          {salvo && <p role="status" className="pilula pilula-ok">{salvo}</p>}
        </FormSalvar>

        <div className="flex flex-wrap gap-2">
          {item.combo && (
            <Link href={`/salao/cardapio/combos/${item.id}`} className="btn-secundario inline-flex min-h-11 items-center px-4 text-sm">
              Etapas do combo
            </Link>
          )}
          {!item.combo && (
            <Link href={`/salao/cardapio/adicionais/${item.id}`} className="btn-secundario inline-flex min-h-11 items-center px-4 text-sm">
              {temAdicionais ? "Adicionais" : "+ Adicionais"}
            </Link>
          )}
        </div>

        <FormSalvar key={`h-${item.id}`} acao={(f) => { setSalvo(null); return salvarHorarios(f); }} aoSalvar={() => setSalvo("Horário salvo")} className="rounded-cartao bg-superficie-suave p-3">
          <input type="hidden" name="tipo" value="item" />
          <input type="hidden" name="id" value={item.id} />
          <p className="rotulo mb-1 flex items-center gap-1.5"><Icone nome="relogio" tamanho={13} /> Horário no app do cliente</p>
          <HorariosEditor inicial={item.horarios} />
          <Enviar className="btn-secundario mt-2 min-h-11 px-4 text-sm">Salvar horário</Enviar>
        </FormSalvar>

        <div className="flex flex-wrap gap-2 border-t border-borda pt-4">
          <form action={toggleItem}>
            <input type="hidden" name="id" value={item.id} />
            <input type="hidden" name="ativo" value={item.ativo ? "0" : "1"} />
            <Enviar className="btn-secundario min-h-11 px-4 text-sm" title={item.ativo ? "Sai de todos os canais; dá pra ativar de novo depois" : "Volta pros canais marcados"}>
              {item.ativo ? "Desativar" : "Ativar de novo"}
            </Enviar>
          </form>
          <BotaoAcao
            className="btn-secundario ml-auto min-h-11 px-4 text-sm text-urgente-texto"
            aoClicar={async () => {
              if (!(await confirmar(`Excluir "${item.nome}" de vez? Se só acabou, use "Esgotado" ou "Desativar".`, { perigo: true, okTexto: "Excluir" }))) return;
              await excluirItem(fd({ id: item.id }));
              onFechar();
            }}
          >
            <Icone nome="lixeira" tamanho={14} className="mr-1" /> Excluir
          </BotaoAcao>
        </div>
      </div>
    </div>
  );
}

// ---------- pizzas ----------
// Bordas (05/12/2026, pedido do Rafael: "como eu desativo as bordas da mini
// pizza?"). Um preço por tamanho, como no sabor: campo vazio = aquele tamanho
// não tem essa borda. A chave desliga a borda em todos os tamanhos.
function BordasPainel({ tamanhos, bordas, precos }: { tamanhos: Tam[]; bordas: Borda[]; precos: PrecoBorda[] }) {
  const precoDe = new Map(precos.map((p) => [`${p.borda_id}|${p.tamanho_id}`, Number(p.preco)]));
  const comBorda = (tid: string) => bordas.filter((b) => b.ativo && (precoDe.get(`${b.id}|${tid}`) ?? 0) > 0).length;
  return (
    <div>
      <p className="rotulo mb-1">Bordas</p>
      <p className="mb-2 text-xs text-texto-suave">
        O preço da borda em cada tamanho. Campo vazio = aquele tamanho não tem essa borda. A chave desliga a borda em todos os tamanhos.
      </p>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        {tamanhos.map((t) => {
          const n = comBorda(t.id);
          return n > 0 ? (
            <BotaoAcao
              key={t.id}
              className="btn-mini"
              aoClicar={async () => {
                if (!(await confirmar(`Tirar todas as bordas da ${t.nome}?`, { detalhe: `As ${n} bordas deixam de aparecer nesse tamanho no app, no garçom, no PDV e no delivery. Os outros tamanhos não mudam. Pra voltar, digite o preço de novo em cada borda.`, okTexto: "Tirar as bordas" }))) return;
                await tirarBordasDoTamanho(t.id);
              }}
            >
              {t.nome}: {n} borda{n > 1 ? "s" : ""} · tirar todas
            </BotaoAcao>
          ) : (
            <span key={t.id} className="pilula pilula-neutra">{t.nome}: sem borda</span>
          );
        })}
      </div>
      <div className="space-y-2">
        {bordas.map((b) => (
          <form key={`${b.id}|${tamanhos.map((t) => precoDe.get(`${b.id}|${t.id}`) ?? 0).join("|")}`} action={salvarBorda} className={`rounded-cartao bg-superficie-suave p-3 ${b.ativo ? "" : "opacity-60"}`}>
            <input type="hidden" name="id" value={b.id} />
            <div className="flex flex-wrap items-center gap-2">
              <input aria-label="Nome da borda" name="nome" required maxLength={80} defaultValue={b.nome} className={`${inputCls} min-w-48 flex-1`} />
              <Chave ligado={b.ativo} rotulo="Vendendo" titulo="Desligue pra tirar essa borda de todos os tamanhos" aoMudar={(novo) => definirBordaAtiva(b.id, novo)} />
              <Enviar className="btn-principal min-h-11 px-4 text-sm">Salvar</Enviar>
            </div>
            <div className="mt-2"><PrecosPorTamanho tamanhos={tamanhos} oQue="borda" valorDe={(tid) => precoDe.get(`${b.id}|${tid}`)} /></div>
          </form>
        ))}
        {bordas.length === 0 && <p className="text-sm text-texto-fraco">Nenhuma borda cadastrada. Crie a primeira aqui embaixo.</p>}
      </div>
      <form action={adicionarBorda} className="mt-2 rounded-cartao border border-dashed border-borda-forte p-3">
        <div className="mb-2 text-sm font-semibold text-texto">Nova borda</div>
        <input aria-label="Nome da borda nova" name="nome" required maxLength={80} placeholder="Nome da borda" className={`${inputCls} w-64`} />
        <div className="mt-2"><PrecosPorTamanho tamanhos={tamanhos} oQue="borda" /></div>
        <Enviar className="btn-principal mt-2 min-h-11 px-4 text-sm">+ Criar borda</Enviar>
      </form>
    </div>
  );
}

function PizzasPainel({ config, tamanhos, sabores, precos, bordas, bordaPrecos }: { config: Record<string, string>; tamanhos: Tam[]; sabores: Sabor[]; precos: PrecoSabor[]; bordas: Borda[]; bordaPrecos: PrecoBorda[] }) {
  const [buscaSabor, setBuscaSabor] = useState("");
  const pizzasCfg = lerConfigPizzas(config);
  const precoDe = new Map(precos.map((p) => [`${p.sabor_id}|${p.tamanho_id}`, Number(p.preco)]));
  const filtrados = sabores.filter((s) => !buscaSabor.trim() || s.nome.toLowerCase().includes(buscaSabor.trim().toLowerCase()));
  return (
    <div className="cartao space-y-4 p-4">
      <h2 className="flex items-center gap-2 text-xl font-bold text-texto"><Icone nome="pizza" tamanho={18} /> Pizzas <span className="text-sm font-normal text-texto-suave">{sabores.length} sabores</span></h2>
      {/* Quando as pizzas aparecem no app do cliente */}
      <form action={salvarPizzasDisponibilidade} className="space-y-2 rounded-cartao bg-superficie-suave p-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="flex items-center gap-1.5 text-sm font-semibold text-texto"><Icone nome="relogio" tamanho={14} /> Quando as pizzas aparecem no app</span>
          {pizzasCfg.disponivel && !pizzasAgora(pizzasCfg, new Date().getTime()) && <span className="pilula pilula-neutra">fora do horário agora</span>}
          {!pizzasCfg.disponivel && <span className="pilula pilula-urgente">desligadas</span>}
        </div>
        <HorariosEditor inicial={pizzasCfg.horarios} />
        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" name="disponivel" defaultChecked={pizzasCfg.disponivel} className="size-5" /> Pizzas disponíveis (desmarque se acabou, por exemplo)</label>
          <Enviar className="btn-secundario ml-auto min-h-11 px-4 text-sm">Salvar horário das pizzas</Enviar>
        </div>
        <p className="text-xs text-texto-fraco">Fora do horário somem do app a seção Pizzas, as Novidades e os destaques de pizza. Os combos com pizza seguem o horário de cada combo.</p>
      </form>
      <div>
        <p className="rotulo mb-2">Tamanhos (fatias)</p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {tamanhos.map((t) => (
            <form key={t.id} action={salvarFatias} className="rounded-cartao bg-superficie-suave p-3">
              <input type="hidden" name="id" value={t.id} />
              <div className="text-sm font-semibold text-texto">{t.nome}</div>
              <div className="mb-2 text-xs text-texto-suave">{t.max_sabores} sabor{t.max_sabores > 1 ? "es" : ""}</div>
              <div className="flex items-center gap-1.5">
                <input aria-label={`Fatias da ${t.nome}`} name="fatias" defaultValue={t.fatias ?? ""} inputMode="numeric" placeholder="Fatias" className={`${inputCls} w-20`} />
                <Enviar className="btn-secundario min-h-11 px-3 text-xs">Salvar</Enviar>
              </div>
            </form>
          ))}
        </div>
      </div>
      <BordasPainel tamanhos={tamanhos} bordas={bordas} precos={bordaPrecos} />
      <p className="rotulo">Sabores</p>
      {/* Sabor novo: nome, salgada ou doce, rodízio e o preço em cada tamanho. */}
      <form action={adicionarSabor} className="rounded-cartao border border-dashed border-borda-forte p-3">
        <div className="mb-2 text-sm font-semibold text-texto">Novo sabor</div>
        <div className="flex flex-wrap items-center gap-2">
          <input aria-label="Nome do sabor" name="nome" required maxLength={80} placeholder="Nome do sabor" className={`${inputCls} w-64`} />
          <select name="tipo_sabor" defaultValue="salgada" aria-label="Salgada ou doce" className={`${inputCls} w-36`} title="Coluna no quadro do rodízio">
            <option value="salgada">Salgada</option>
            <option value="doce">Doce</option>
          </select>
          <label className="flex min-h-11 items-center gap-2 whitespace-nowrap text-sm text-texto-suave" title="Aparece na busca de sabores do rodízio">
            <input type="checkbox" name="rodizio" defaultChecked className="size-5" /> Entra no rodízio
          </label>
        </div>
        <div className="mt-2"><PrecosPorTamanho tamanhos={tamanhos} /></div>
        <input aria-label="Descrição (ingredientes) — aparece no app do cliente" name="descricao" maxLength={300} placeholder="Descrição (ingredientes) — aparece no app do cliente" className={`${inputCls} mt-2 w-full`} />
        <Enviar className="btn-principal mt-2 min-h-11 px-4 text-sm">+ Criar sabor</Enviar>
      </form>
      <div>
        <input aria-label="Buscar sabor" type="search" value={buscaSabor} onChange={(e) => setBuscaSabor(e.target.value)} placeholder="Buscar sabor" className={`${inputCls} mb-2 w-full sm:w-72`} />
        <div className="space-y-2">
          {filtrados.map((s) => (
            <div key={s.id} className="rounded-cartao bg-superficie-suave p-3">
              <form action={salvarDetalheCardapio}>
                <input type="hidden" name="tipo" value="sabor" />
                <input type="hidden" name="id" value={s.id} />
                <div className="flex flex-wrap items-center gap-3">
                  <Foto url={s.foto_url} />
                  <div className="min-w-48 flex-1 text-base font-semibold leading-snug text-texto">
                    {s.nome}
                    {emFalta(s.em_falta_ate) && <span className="pilula pilula-urgente ml-2">em falta no app hoje</span>}
                  </div>
                  <select name="tipo_sabor" defaultValue={s.tipo ?? "salgada"} aria-label="Salgada ou doce" className={`${inputCls} w-36`} title="Coluna no quadro do rodízio">
                    <option value="salgada">Salgada</option>
                    <option value="doce">Doce</option>
                  </select>
                  <label className="flex min-h-11 items-center gap-2 whitespace-nowrap text-sm text-texto-suave" title="Aparece na busca de sabores do rodízio">
                    <input type="checkbox" name="rodizio" defaultChecked={s.rodizio !== false} className="size-5" /> Entra no rodízio
                  </label>
                  <UploadFoto tipo="sabor" id={s.id} temFoto={!!s.foto_url} />
                  <Enviar className="btn-principal min-h-11 px-4 text-sm">Salvar</Enviar>
                </div>
                <input aria-label="Descrição (ingredientes) — aparece no app do cliente" name="descricao" defaultValue={s.descricao ?? ""} maxLength={300} placeholder="Descrição (ingredientes) — aparece no app do cliente" className={`${inputCls} mt-2 w-full`} />
                <div className="mt-2"><PrecosPorTamanho tamanhos={tamanhos} valorDe={(tid) => precoDe.get(`${s.id}|${tid}`)} /></div>
              </form>
              {/* Fora do form de cima: é um clique, não um envio. */}
              <div className="mt-2 flex flex-wrap items-center justify-end gap-2">
                <BotaoAcao
                  className={emFalta(s.em_falta_ate) ? "btn-principal min-h-11 px-3 text-xs" : "btn-secundario min-h-11 px-3 text-xs"}
                  aoClicar={async () => { await definirSaborEmFalta(s.id, !emFalta(s.em_falta_ate)); }}
                >
                  {emFalta(s.em_falta_ate) ? "Voltar a vender no app" : "Em falta hoje (app)"}
                </BotaoAcao>
                <BotaoAcao
                  className="btn-secundario min-h-11 px-3 text-xs"
                  aoClicar={async () => {
                    if (!(await confirmar(`Desativar "${s.nome}"?\n\nEle some do salão, do garçom e do app. As vendas antigas ficam.`))) return;
                    await desativarSabor(s.id);
                  }}
                >
                  Desativar sabor
                </BotaoAcao>
              </div>
            </div>
          ))}
          {filtrados.length === 0 && <p className="py-6 text-center text-sm text-texto-fraco">Nenhum sabor com esse nome.</p>}
        </div>
      </div>
    </div>
  );
}
