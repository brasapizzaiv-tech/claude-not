"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { BotaoAcao, Enviar } from "@/components/enviar";
import { Icone } from "@/components/icone";
import { Botao, Campo, Tabela } from "@/components/pecas";
import { Chave } from "@/components/chave";
import { confirmar } from "@/components/dialogo";
import { CANAIS, TIPOS_FORMA, iconeDoTipo, type FormaPagamento, type TipoFormaCadastro } from "@/lib/formas-pagamento";
import { alternarForma, excluirForma, moverForma, salvarForma, type DadosForma } from "./actions";

const VAZIA: DadosForma = {
  nome: "",
  tipo: "outro",
  nome_app: "",
  no_caixa: true,
  no_pdv: false,
  no_delivery: false,
  no_app: false,
  no_fiado: false,
  pede_codigo: "",
};

const rotuloTipo = (t: TipoFormaCadastro) => TIPOS_FORMA.find((x) => x.id === t)?.label ?? t;

export function FormasClient({ formas }: { formas: FormaPagamento[] }) {
  const router = useRouter();
  const [editando, setEditando] = useState<DadosForma | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  async function rodar(acao: () => Promise<{ ok: boolean; erro?: string }>) {
    setErro(null);
    const r = await acao();
    if (!r.ok) setErro(r.erro ?? "Não deu certo. Confira a internet e tente de novo.");
    router.refresh();
  }

  // PAG-07: "Cartão" (sem dizer qual) não passa no pinpad. Ligado no mesmo canal
  // que as formas com pinpad, o atendente pode escolher ele sem querer e a venda
  // fica sem TEF (aconteceu 1×, R$ 32, semana de 02/11).
  const comTef = (t: TipoFormaCadastro) => t === "credito" || t === "debito" || t === "vale" || t === "pix_maquina";
  const avisoCartao = formas
    .filter((f) => f.ativo && f.tipo === "cartao")
    .map((f) => ({
      nome: f.nome,
      canais: CANAIS.filter((c) => f[c.campo] && formas.some((o) => o.ativo && comTef(o.tipo) && o[c.campo])).map((c) => c.label),
    }))
    .filter((a) => a.canais.length > 0);

  return (
    <div className="space-y-4">
      {avisoCartao.map((a) => (
        <p key={a.nome} className="rounded-controle bg-aviso-fundo px-3 py-2 text-sm text-aviso-texto">
          <b>{a.nome}</b> não passa no pinpad e está ligada em {a.canais.join(", ")}, junto das formas que passam. Se o
          atendente escolher ela, a venda fica sem TEF. Desligue nesses canais se não for de propósito.
        </p>
      ))}
      {erro && (
        <p role="alert" className="rounded-controle bg-urgente-fundo px-3 py-2 text-sm text-urgente-texto">{erro}</p>
      )}

      {/* Lista */}
      <Tabela rotulo="Formas de pagamento" larguraMinima={860}>
          <thead>
            <tr>
              <th>Forma</th>
              <th>Tipo</th>
              <th>Aparece em</th>
              <th>Situação</th>
              <th><span className="sr-only">Ações</span></th>
            </tr>
          </thead>
          <tbody>
            {formas.length === 0 && (
              <tr>
                <td colSpan={5} className="text-center text-texto-suave">
                  Nenhuma forma cadastrada. Enquanto isso as telas usam a lista padrão (Dinheiro, Pix, cartões).
                </td>
              </tr>
            )}
            {formas.map((f, i) => (
              <tr key={f.id} className={f.ativo ? "" : "opacity-60"}>
                <td>
                  <div className="flex items-center gap-2 font-medium text-texto">
                    <Icone nome={iconeDoTipo(f.tipo)} tamanho={16} className="text-texto-suave" />
                    {f.nome}
                  </div>
                  {f.nome_app && <div className="text-mini text-texto-fraco">no app: {f.nome_app}</div>}
                  {f.pede_codigo && <div className="text-mini text-texto-fraco">pede: {f.pede_codigo}</div>}
                </td>
                <td className="text-texto-suave">{rotuloTipo(f.tipo)}</td>
                <td>
                  <div className="-ml-1.5 flex flex-wrap">
                    {CANAIS.map((c) => (
                      <Chave
                        key={c.campo}
                        ligado={!!f[c.campo]}
                        rotulo={c.label}
                        titulo={f[c.campo] ? `Tirar de ${c.label}` : `Mostrar em ${c.label}`}
                        aoMudar={(novo) => rodar(() => alternarForma(f.id, c.campo, novo))}
                      />
                    ))}
                  </div>
                </td>
                <td>
                  <Chave ligado={f.ativo} rotulo={f.ativo ? "Ativa" : "Desativada"} titulo="Desativada sai de todas as telas, mas fica guardada aqui" aoMudar={(novo) => rodar(() => alternarForma(f.id, "ativo", novo))} />
                </td>
                <td className="whitespace-nowrap text-right">
                  <div className="inline-flex items-center gap-1">
                    <BotaoAcao aoClicar={() => rodar(() => moverForma(f.id, -1))} disabled={i === 0} title="Subir" aria-label={`Subir ${f.nome}`} className="btn-icone">
                      ↑
                    </BotaoAcao>
                    <BotaoAcao aoClicar={() => rodar(() => moverForma(f.id, 1))} disabled={i === formas.length - 1} title="Descer" aria-label={`Descer ${f.nome}`} className="btn-icone">
                      ↓
                    </BotaoAcao>
                    <Botao
                      tipo="mini"
                      onClick={() => { setErro(null); setEditando({ id: f.id, nome: f.nome, tipo: f.tipo, nome_app: f.nome_app ?? "", no_caixa: f.no_caixa, no_pdv: f.no_pdv, no_delivery: f.no_delivery, no_app: f.no_app, no_fiado: f.no_fiado, pede_codigo: f.pede_codigo ?? "" }); }}
                    >
                      Editar
                    </Botao>
                    <BotaoAcao
                      aoClicar={async () => {
                        const ok = await confirmar(`Excluir "${f.nome}"?`, { detalhe: "As vendas antigas continuam com esse nome. Se for só parar de usar, prefira desativar.", perigo: true, okTexto: "Excluir" });
                        if (ok) await rodar(() => excluirForma(f.id));
                      }}
                      title="Excluir"
                      aria-label={`Excluir ${f.nome}`}
                      className="btn-icone btn-perigo"
                    >
                      <Icone nome="lixeira" tamanho={17} />
                    </BotaoAcao>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
      </Tabela>

      <p className="text-mini text-texto-fraco">
        Ficam fixas, porque são fluxos próprios: <b>Saldo cliente</b> e <b>Compra da equipe</b> no caixa, no PDV e no recebimento do delivery, e <b>Pix agora</b> (QR) no app quando o Pix online está ligado.
      </p>

      {/* Formulário */}
      {editando ? (
        <Formulario
          inicial={editando}
          aoFechar={() => setEditando(null)}
          aoSalvar={async (d) => {
            const r = await salvarForma(d);
            if (!r.ok) return r.erro ?? "Não salvou.";
            setEditando(null);
            router.refresh();
            return null;
          }}
        />
      ) : (
        <Botao tipo="principal" onClick={() => { setErro(null); setEditando({ ...VAZIA }); }}>+ Nova forma</Botao>
      )}
    </div>
  );
}

function Formulario({
  inicial,
  aoFechar,
  aoSalvar,
}: {
  inicial: DadosForma;
  aoFechar: () => void;
  aoSalvar: (d: DadosForma) => Promise<string | null>;
}) {
  const [d, setD] = useState<DadosForma>(inicial);
  const [erro, setErro] = useState<string | null>(null);
  const explica = TIPOS_FORMA.find((t) => t.id === d.tipo)?.explica;
  const inputCls = "campo w-full";

  return (
    <form
      action={async () => {
        setErro(null);
        const r = await aoSalvar(d);
        if (r) setErro(r);
      }}
      className="cartao p-4 sm:p-5"
    >
      <h2 className="mb-3 text-base font-semibold text-texto">{d.id ? `Editar "${inicial.nome}"` : "Nova forma de pagamento"}</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <Campo rotulo="Nome">
          <input value={d.nome} onChange={(e) => setD({ ...d, nome: e.target.value })} placeholder="Ex.: Vale alimentação" className={inputCls} autoFocus />
        </Campo>
        <Campo rotulo="Tipo (decide o comportamento)" dica={explica}>
          <select value={d.tipo} onChange={(e) => setD({ ...d, tipo: e.target.value as TipoFormaCadastro })} className={inputCls}>
            {TIPOS_FORMA.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
          </select>
        </Campo>
        <Campo rotulo="Nome no app do cliente (opcional)">
          <input value={d.nome_app ?? ""} onChange={(e) => setD({ ...d, nome_app: e.target.value })} placeholder='Ex.: "Cartão na entrega"' className={inputCls} />
        </Campo>
        <Campo rotulo="Pede código no pagamento (opcional)" dica="Preenchido, o caixa só aceita esse pagamento com o código digitado (fica na observação do lançamento).">
          <input value={d.pede_codigo ?? ""} onChange={(e) => setD({ ...d, pede_codigo: e.target.value.slice(0, 40) })} placeholder='Ex.: "Código do cupom"' className={inputCls} />
        </Campo>
        <div>
          <span className="mb-1 block text-xs text-texto-suave">Aparece em</span>
          <div className="flex flex-wrap gap-x-4 gap-y-2 pt-2">
            {CANAIS.map((c) => (
              <label key={c.campo} className="flex items-center gap-2 text-sm text-texto">
                <input type="checkbox" checked={d[c.campo]} onChange={(e) => setD({ ...d, [c.campo]: e.target.checked })} className="h-4 w-4" />
                {c.label}
              </label>
            ))}
          </div>
        </div>
      </div>
      {erro && <p role="alert" className="mt-3 rounded-controle bg-urgente-fundo px-3 py-2 text-sm text-urgente-texto">{erro}</p>}
      <div className="mt-4 flex items-center gap-2">
        <Enviar className="btn-principal">
          {d.id ? "Salvar" : "Criar forma"}
        </Enviar>
        <Botao onClick={aoFechar}>Cancelar</Botao>
      </div>
    </form>
  );
}
