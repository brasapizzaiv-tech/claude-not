"use client";

// Cadastrar ou editar uma pessoa: tudo numa janela larga, em duas colunas, com o
// Salvar sempre à vista. O que só vale em alguns casos aparece quando vale.
import { useId, useRef, useState } from "react";
import { confirmar } from "@/components/dialogo";
import { Enviar } from "@/components/enviar";
import { FormSalvar } from "@/components/form-salvar";
import { Icone } from "@/components/icone";
import { Janela } from "@/components/janela";
import { Campo } from "@/components/pecas";
import { aniversarioBR } from "@/lib/equipe";
import type { Row } from "@/lib/colaboradores-tela";
import { TIPOS_PIX } from "@/lib/ficha-core";
import { DIAS, GRUPOS, GRUPO_KEYS } from "@/lib/folgas";
import { empresaTem, type ModuloKey, type ModulosEmpresa } from "@/lib/permissoes";
import { salvarColaborador } from "./actions";

/** Horário de trabalho (migration 0255) pra escolher no cadastro de quem bate ponto. */
export type HorarioOpcao = { id: string; nome: string; resumo: string };
export type SetorChecklist = { id: string; nome: string; cor: string | null };

const CAMPO = "campo w-full";
const valor = (v: number | null | undefined) => (v == null ? "" : Number(v).toLocaleString("pt-BR", { minimumFractionDigits: 0, maximumFractionDigits: 2 }));
const SEMANA = [1, 2, 3, 4, 5, 6, 0];

/** Caixinha de marcar que vai no formulário: 44px de toque, o texto também marca.
 *  A explicação aparece embaixo do nome. */
function Marcar({ nome, valor: v, inicial, ligada, aoMudar, dica, children }: {
  nome: string;
  valor?: string;
  inicial?: boolean;
  ligada?: boolean;
  aoMudar?: (v: boolean) => void;
  dica?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="flex min-h-11 cursor-pointer items-start gap-2.5 py-2">
      <input type="checkbox" name={nome} value={v} className="size-[22px] shrink-0 cursor-pointer accent-primaria"
        {...(ligada === undefined ? { defaultChecked: inicial } : { checked: ligada, onChange: (e: React.ChangeEvent<HTMLInputElement>) => aoMudar?.(e.target.checked) })} />
      <span className="min-w-0 text-[15px] leading-[22px] text-texto">{children}{dica && <span className="block text-[13px] leading-snug text-texto-suave">{dica}</span>}</span>
    </label>
  );
}

/** Os dias da semana numa fileira; o marcado fica em pêssego com contorno e ✓. */
function Dias({ nome, rotulo, marcados, dias = SEMANA }: { nome: string; rotulo: string; marcados: number[] | null | undefined; dias?: number[] }) {
  return (
    <fieldset className="min-w-0">
      <legend className="mb-1 text-xs font-medium text-texto-suave">{rotulo}</legend>
      <div className="flex gap-1.5">
        {dias.map((n) => (
          <label key={n} className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-center justify-center rounded-controle border border-borda-forte text-sm font-medium text-texto has-[:checked]:border-primaria has-[:checked]:bg-destaque has-[:checked]:font-bold has-[:checked]:shadow-[inset_0_0_0_1px_var(--marca-primaria)] has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2">
            <input type="checkbox" name={nome} value={n} defaultChecked={!!marcados?.includes(n)} className="sr-only" />{DIAS[n]}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function Parte({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id}>
      <h3 id={id} className="mb-2.5 font-numero text-base font-bold text-texto">{titulo}</h3>
      <div className="grid gap-3">{children}</div>
    </section>
  );
}

export function JanelaEditar({ pessoa, setores, horarios, modulos, onFechar, aoSalvar }: {
  pessoa: Row | null;
  setores: SetorChecklist[];
  horarios: HorarioOpcao[];
  modulos: ModulosEmpresa;
  onFechar: () => void;
  aoSalvar: (id: string | null) => void;
}) {
  // Caixinhas do app só dos módulos que a empresa contratou (0322).
  const tem = (...k: ModuloKey[]) => k.some((m) => empresaTem(modulos, m));
  const f = pessoa?.folga ?? null;
  const [batePonto, setBatePonto] = useState(!!pessoa?.bate_ponto);
  const [horarioId, setHorarioId] = useState(pessoa?.horario?.id ?? "");
  const [hoje] = useState(() => new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" }));
  const [temFolga, setTemFolga] = useState(!!f);
  const [grupo2, setGrupo2] = useState<string>(f?.grupo2 ?? "");
  const [turno, setTurno] = useState<string>(pessoa?.turno ?? "dia");
  const [vinc, setVinc] = useState<string>(pessoa?.vinculo ?? "freelance");
  const [vincNoite, setVincNoite] = useState<string>(pessoa?.vinculo_noite ?? pessoa?.vinculo ?? "freelance");
  const [familia, setFamilia] = useState(false);
  const mudou = useRef(false);
  const novoId = useRef<string | null>(null);

  const temDia = turno === "dia" || turno === "ambos";
  const temNoite = turno === "noite" || turno === "ambos";
  // Pessoa "dia e noite" pode ter carteira de dia e ser free de noite.
  const cltDia = vinc === "clt";
  const cltNoite = turno === "ambos" ? vincNoite === "clt" : vinc === "clt";
  const temSalario = cltDia || cltNoite || !!pessoa?.bate_ponto;
  const admissao = pessoa?.admissao ? String(pessoa.admissao).slice(0, 10) : "";
  const cpf = pessoa?.cpf ? pessoa.cpf.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4") : "";
  const titulo = pessoa ? `Editar ${pessoa.nome}` : "Nova pessoa";

  async function fechar() {
    if (mudou.current && !(await confirmar("Fechar sem salvar?", { detalhe: "O que você mudou aqui se perde.", okTexto: "Fechar sem salvar" }))) return;
    onFechar();
  }

  return (
    <Janela rotulo={titulo} onFechar={fechar} camada="z-[60]">
      <FormSalvar
        acao={async (fd) => {
          const r = await salvarColaborador(fd);
          if (r.erro) return { ok: false, mensagem: r.erro };
          novoId.current = r.id ?? null;
          return { ok: true };
        }}
        aoSalvar={() => aoSalvar(novoId.current)}
        onChange={() => { mudou.current = true; }}
        className="cartao flex max-h-[calc(100dvh-2rem)] w-full max-w-[1080px] flex-col"
      >
        {pessoa && <input type="hidden" name="id" value={pessoa.id} />}
        <div className="flex items-start gap-3 px-5 pb-3 pt-5 sm:px-6">
          <h2 className="min-w-0 flex-1 font-numero text-xl font-bold leading-tight text-texto [overflow-wrap:anywhere]">{titulo}</h2>
          <button type="button" aria-label="Fechar" onClick={fechar} className="btn-icone -mr-1 -mt-1"><Icone nome="fechar" tamanho={18} /></button>
        </div>

        <div className="grid min-h-0 flex-1 items-start gap-x-8 gap-y-6 overflow-y-auto px-5 pb-5 pt-1 sm:px-6 lg:grid-cols-2">
          <div className="grid min-w-0 gap-6">
            <Parte titulo="Pessoa">
              <div className="grid gap-3 sm:grid-cols-2">
                <Campo rotulo="Nome" className="sm:col-span-2"><input name="nome" required autoFocus={!pessoa} defaultValue={pessoa?.nome ?? ""} className={CAMPO} /></Campo>
                <Campo rotulo="WhatsApp"><input type="tel" inputMode="tel" name="whatsapp" placeholder="(51) 99999-9999" defaultValue={pessoa?.whatsapp ?? ""} className={CAMPO} /></Campo>
                <Campo rotulo="Função"><input name="funcao_c" placeholder="Garçom, forno…" defaultValue={pessoa?.funcao ?? ""} className={CAMPO} /></Campo>
                <Campo rotulo="Aniversário"><input name="nascimento" placeholder="dd/mm" defaultValue={aniversarioBR(pessoa?.nascimento)} className={CAMPO} /></Campo>
                <Campo rotulo="Admissão"><input name="admissao" type="date" defaultValue={admissao} className={CAMPO} /></Campo>
              </div>
            </Parte>

            <Parte titulo="Turno e pagamento">
              <div className="grid gap-3 sm:grid-cols-3">
                <Campo rotulo="Turno">
                  <select name="turno" value={turno} onChange={(e) => setTurno(e.target.value)} className={CAMPO}>
                    <option value="dia">Dia</option>
                    <option value="noite">Noite</option>
                    <option value="ambos">Dia e noite</option>
                    <option value="proprietario">Proprietário</option>
                  </select>
                </Campo>
                <Campo rotulo={turno === "ambos" ? "Vínculo de dia" : "Vínculo"} className={turno === "ambos" ? "" : "sm:col-span-2"}>
                  <select name="vinc" value={vinc} onChange={(e) => setVinc(e.target.value)} className={CAMPO}>
                    <option value="freelance">Freelance (por dia)</option>
                    <option value="clt">Carteira assinada (salário)</option>
                  </select>
                </Campo>
                {turno === "ambos" && (
                  <Campo rotulo="Vínculo de noite">
                    <select name="vinc_noite" value={vincNoite} onChange={(e) => setVincNoite(e.target.value)} className={CAMPO}>
                      <option value="freelance">Freelance (por noite)</option>
                      <option value="clt">Carteira assinada (salário)</option>
                    </select>
                  </Campo>
                )}
                {temSalario && <Campo rotulo="Salário (R$)"><input name="salario_base" inputMode="decimal" placeholder="0,00" defaultValue={valor(pessoa?.salario_base)} className={CAMPO} /></Campo>}
                {temDia && !cltDia && <Campo rotulo="Valor do dia (R$)"><input name="valor_dia" inputMode="decimal" placeholder="0,00" defaultValue={valor(pessoa?.valor_dia)} className={CAMPO} /></Campo>}
                {temNoite && !cltNoite && <Campo rotulo="Valor da noite (R$)"><input name="valor_noite" inputMode="decimal" placeholder="0,00" defaultValue={valor(pessoa?.valor_noite)} className={CAMPO} /></Campo>}
                {temSalario && (
                  <Campo rotulo="Valor do free (R$)" dica="Dia fora da escala. Vazio não paga.">
                    <input name="valor_free" inputMode="decimal" placeholder="0,00" defaultValue={valor(pessoa?.valor_free)} className={CAMPO} />
                  </Campo>
                )}
              </div>
              {/* Chave Pix pra pagar (0323): sai no botão "Copiar Pix" da Semana. */}
              <div className="grid gap-3 sm:grid-cols-3">
                <Campo rotulo="Tipo da chave Pix">
                  <select name="pix_tipo" defaultValue={pessoa?.pix_tipo ?? ""} className={CAMPO}>
                    <option value="">Escolha…</option>
                    {TIPOS_PIX.map((t) => <option key={t} value={t}>{t}</option>)}
                  </select>
                </Campo>
                <Campo rotulo="Chave Pix" className="sm:col-span-2"><input name="pix_chave" placeholder="CPF, celular, e-mail ou chave aleatória" defaultValue={pessoa?.pix_chave ?? ""} className={CAMPO} /></Campo>
              </div>
              {turno !== "proprietario" && temDia && <Dias nome="dias_dia" rotulo="Dias fixos de dia" marcados={pessoa?.dias_dia} />}
              {turno !== "proprietario" && temNoite && <Dias nome="dias_noite" rotulo="Noites fixas" marcados={pessoa?.dias_noite} />}
              <div className="grid gap-x-4 sm:grid-cols-[minmax(0,1fr)_120px]">
                <Marcar nome="recebe_10" inicial={pessoa ? !!pessoa.recebe_10 : temNoite}>Recebe o 10% da noite</Marcar>
                <label className="flex min-h-11 items-center gap-2 text-[15px] text-texto-suave" title="1 = parte igual. 0,5 = meia parte. 2 = parte dupla.">
                  Peso <input name="peso_10" inputMode="decimal" defaultValue={valor(pessoa?.peso_10 ?? 1) || "1"} className="campo w-full min-w-0 text-center" />
                </label>
                <Marcar nome="esporadico" inicial={!!pessoa?.esporadico} dica="Só aparece na Semana quando for chamado.">Free esporádico</Marcar>
              </div>
            </Parte>

            <section>
              <button type="button" aria-expanded={familia} onClick={() => setFamilia((v) => !v)} className="btn-mini">
                Família e uniforme <Icone nome="seguir" tamanho={16} className={familia ? "-rotate-90" : "rotate-90"} />
              </button>
              {/* Fechado, os campos continuam no formulário: o que já estava gravado não se perde. */}
              <div className={familia ? "mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3" : "hidden"}>
                <Campo rotulo="Filhos">
                  <select name="filhos" defaultValue={pessoa?.filhos == null ? "" : pessoa.filhos ? "sim" : "nao"} className={CAMPO}><option value="">Não informado</option><option value="sim">Sim</option><option value="nao">Não</option></select>
                </Campo>
                <Campo rotulo="Cônjuge">
                  <select name="conjuge" defaultValue={pessoa?.conjuge == null ? "" : pessoa.conjuge ? "sim" : "nao"} className={CAMPO}><option value="">Não informado</option><option value="sim">Sim</option><option value="nao">Não</option></select>
                </Campo>
                <Campo rotulo="Uniforme"><input name="uniforme_estilo" placeholder="Camiseta…" defaultValue={pessoa?.uniforme_estilo ?? ""} className={CAMPO} /></Campo>
                <Campo rotulo="Quantidade"><input name="uniforme_qtd" inputMode="numeric" defaultValue={pessoa?.uniforme_qtd ?? ""} className={CAMPO} /></Campo>
                <Campo rotulo="Tamanho"><input name="uniforme_tamanho" placeholder="M, G…" defaultValue={pessoa?.uniforme_tamanho ?? ""} className={CAMPO} /></Campo>
              </div>
            </section>
          </div>

          <div className="grid min-w-0 gap-6">
            <Parte titulo="O que faz no app">
              <div className="grid gap-x-4 sm:grid-cols-2">
                {tem("garcom", "salao") && <Marcar nome="faz_garcom" inicial={!!pessoa?.faz_garcom} dica="Mesas, pedidos e conta.">Garçom</Marcar>}
                {tem("recepcao", "reservas") && <Marcar nome="faz_recepcao" inicial={!!pessoa?.faz_recepcao} dica="Reservas de hoje: quem chegou e a mesa.">Recepção</Marcar>}
                {tem("contagem") && <Marcar nome="faz_contagem" inicial={!!pessoa?.faz_contagem}>Contagem de estoque</Marcar>}
                {tem("conferencia") && (
                  <>
                    <input type="hidden" name="cobra_entregas_campo" value="1" />
                    <Marcar nome="cobra_entregas" inicial={pessoa ? pessoa.cobra_entregas !== false : true} dica="A lista abre sozinha depois das 15 h.">Cobrar as entregas</Marcar>
                  </>
                )}
                {tem("etiquetas") && <Marcar nome="faz_etiquetas" inicial={!!pessoa?.faz_etiquetas} dica="Gerar e dar baixa.">Etiquetas</Marcar>}
                {tem("cardapio_dia") && <Marcar nome="faz_cardapio" inicial={!!pessoa?.faz_cardapio} dica="Mudar e publicar no site e na TV.">Cardápio do dia</Marcar>}
                {tem("cardapio_dia") && <Marcar nome="recebe_alerta_cardapio" inicial={!!pessoa?.recebe_alerta_cardapio} dica="No celular, quando publicam repetido.">Aviso de prato repetido</Marcar>}
                {tem("reservas", "folgas") && <Marcar nome="ve_agenda" inicial={!!pessoa?.ve_agenda} dica="Os próximos 15 dias.">Reservas e folgas</Marcar>}
                {tem("contas", "financeiro") && <Marcar nome="faz_contas" inicial={!!pessoa?.faz_contas} dica="Ver boletos e dar baixa.">Contas a pagar</Marcar>}
                {tem("cofre") && <Marcar nome="faz_cofre" inicial={!!pessoa?.faz_cofre} dica="Saldo, guardar dinheiro e pagar.">Cofre</Marcar>}
              </div>
              {setores.length > 0 && tem("checklists") && (
                <fieldset className="rounded-controle bg-superficie-suave px-3.5 py-2.5">
                  <legend className="float-left w-full text-[13.5px] font-semibold text-texto-suave">Checklists dos setores</legend>
                  <div className="clear-both grid grid-cols-2 gap-x-4 sm:grid-cols-3">
                    {setores.map((s) => (
                      <Marcar key={s.id} nome="checklist_setor" valor={s.id} inicial={(pessoa?.checklist_setores ?? []).includes(s.id)}>{s.nome}</Marcar>
                    ))}
                  </div>
                  <p className="text-[13px] text-texto-suave">Sem nenhum marcado, a pessoa não vê checklists no app.</p>
                </fieldset>
              )}
            </Parte>

            <Parte titulo="Ponto">
              <div className="grid gap-3 sm:grid-cols-2">
                <Marcar nome="bate_ponto" ligada={batePonto} aoMudar={setBatePonto} dica="A presença vem das batidas.">Bate ponto no relógio</Marcar>
                <Campo rotulo="CPF"><input name="cpf" inputMode="numeric" defaultValue={cpf} placeholder="000.000.000-00" className={CAMPO} /></Campo>
                {batePonto && horarios.length > 0 && (
                  <Campo rotulo="Horário de trabalho" dica={horarios.find((h) => h.id === horarioId)?.resumo}>
                    <select name="horario_id" value={horarioId} onChange={(e) => setHorarioId(e.target.value)} className={CAMPO}>
                      <option value="">{pessoa?.horario ? "Não mudar" : "Escolha o horário…"}</option>
                      {horarios.map((h) => <option key={h.id} value={h.id}>{h.nome}</option>)}
                    </select>
                  </Campo>
                )}
                {batePonto && horarioId && horarioId !== (pessoa?.horario?.id ?? "") && (
                  <Campo rotulo={pessoa?.horario ? "Troca a partir de" : "Vale a partir de"}>
                    <input type="date" name="horario_de" defaultValue={pessoa?.horario ? hoje : admissao || hoje} required className={CAMPO} />
                  </Campo>
                )}
              </div>
            </Parte>

            <Parte titulo="Escala de folgas">
              <Marcar nome="tem_folga" ligada={temFolga} aoMudar={setTemFolga} dica="Pede folga pelo app.">Entra na escala de folgas</Marcar>
              {temFolga && (
                <>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Campo rotulo="Grupo">
                      <select name="grupo" defaultValue={f?.grupo ?? "almoco"} className={CAMPO}>{GRUPO_KEYS.map((g) => <option key={g} value={g}>{GRUPOS[g].nome}</option>)}</select>
                    </Campo>
                    <Campo rotulo="Vínculo na escala">
                      <select name="vinculo" defaultValue={f?.vinculo ?? "Freelance"} className={CAMPO}><option value="CLT">Carteira assinada</option><option value="Freelance">Freelance</option></select>
                    </Campo>
                    <Campo rotulo="Função na escala"><input name="funcao" placeholder="Garçom, forno…" defaultValue={f?.funcao ?? ""} className={CAMPO} /></Campo>
                    <Campo rotulo="2º turno">
                      <select name="grupo2" value={grupo2} onChange={(e) => setGrupo2(e.target.value)} className={CAMPO}>
                        <option value="">Não trabalha em outro grupo</option>
                        {GRUPO_KEYS.map((g) => <option key={g} value={g}>{GRUPOS[g].nome}</option>)}
                      </select>
                    </Campo>
                  </div>
                  <Dias nome="dias" rotulo="Dias fixos de trabalho" marcados={f?.dias} dias={[1, 2, 3, 4, 5, 6]} />
                  {grupo2 && <Dias nome="dias2" rotulo="Dias fixos no 2º turno" marcados={f?.dias2} dias={[1, 2, 3, 4, 5, 6]} />}
                  <Marcar nome="gerente" inicial={!!f?.gerente}>Faz parte da gerência</Marcar>
                </>
              )}
            </Parte>
          </div>
        </div>

        <div className="flex justify-end gap-2 border-t border-borda px-5 py-4 sm:px-6">
          <button type="button" onClick={fechar} className="btn-secundario max-sm:flex-1">Voltar</button>
          <Enviar className="btn-principal max-sm:flex-1">Salvar</Enviar>
        </div>
      </FormSalvar>
    </Janela>
  );
}
