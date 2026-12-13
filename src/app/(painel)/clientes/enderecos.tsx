"use client";

// Endereços de entrega do cliente (migration 0356), dentro do "Editar cliente".
// A lista se enche sozinha a cada pedido de entrega; aqui dá pra dar nome
// ("Casa", "Trabalho"), corrigir, cadastrar outro e excluir o que não vale mais.
// Fica DENTRO do formulário do cliente, mas salva por conta própria: os campos
// não têm "name" (não vão junto no Salvar) e o Enter não envia o formulário.
import { useEffect, useState } from "react";
import { BotaoAcao } from "@/components/enviar";
import { confirmar } from "@/components/dialogo";
import { textoEndereco, type EnderecoCliente } from "@/lib/cliente-enderecos";
import { enderecosDoCadastro, excluirEnderecoCliente, salvarEnderecoCliente } from "./actions";

type Rascunho = { id: string | null; apelido: string; logradouro: string; numero: string; complemento: string; bairro: string; municipio: string; cep: string; referencia: string };
const VAZIO: Rascunho = { id: null, apelido: "", logradouro: "", numero: "", complemento: "", bairro: "", municipio: "", cep: "", referencia: "" };
const dia = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "2-digit" });

export function EnderecosCliente({
  clienteId, listar = enderecosDoCadastro, salvar = salvarEnderecoCliente, excluir = excluirEnderecoCliente,
}: {
  clienteId: string;
  /** As três idas ao servidor (a tela de verdade usa as do servidor). */
  listar?: typeof enderecosDoCadastro;
  salvar?: typeof salvarEnderecoCliente;
  excluir?: typeof excluirEnderecoCliente;
}) {
  const [lista, setLista] = useState<EnderecoCliente[] | null>(null);
  const [rasc, setRasc] = useState<Rascunho | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    let vivo = true;
    listar(clienteId).then((l) => { if (vivo) setLista(l); }).catch(() => { if (vivo) { setLista([]); setErro("Não consegui buscar os endereços. Confira a internet e abra de novo."); } });
    return () => { vivo = false; };
  }, [clienteId, listar]);

  const mudar = (parte: Partial<Rascunho>) => setRasc((r) => (r ? { ...r, ...parte } : r));
  async function gravar() {
    if (!rasc) return;
    setErro(null);
    try {
      const r = await salvar({ ...rasc, clienteId });
      if (!r.ok) { setErro(r.mensagem); return; }
      setLista(r.lista); setRasc(null);
    } catch {
      setErro("O endereço não foi salvo. Confira a internet e tente de novo.");
    }
  }
  async function apagar(e: EnderecoCliente) {
    const ok = await confirmar(`Excluir o endereço ${textoEndereco(e)}?`, {
      detalhe: "Ele sai da lista deste cliente. Os pedidos já feitos nesse endereço não mudam, e ele volta pra lista se o cliente pedir pra lá de novo.",
      perigo: true, okTexto: "Excluir",
    });
    if (!ok) return;
    setErro(null);
    try {
      const r = await excluir(clienteId, e.id);
      if (!r.ok) { setErro(r.mensagem); return; }
      setLista(r.lista);
      if (rasc?.id === e.id) setRasc(null);
    } catch {
      setErro("Não consegui excluir agora. Confira a internet e tente de novo.");
    }
  }

  const campo = (rotulo: string, chave: keyof Omit<Rascunho, "id">, extra: { ph?: string; max?: number; classe?: string } = {}) => (
    <label className={`block ${extra.classe ?? ""}`}>
      <span className="mb-1 block text-xs text-texto-suave">{rotulo}</span>
      <input
        value={rasc?.[chave] ?? ""} onChange={(ev) => mudar({ [chave]: ev.target.value })}
        onKeyDown={(ev) => { if (ev.key === "Enter") ev.preventDefault(); }}
        placeholder={extra.ph} maxLength={extra.max ?? 160} className="campo w-full"
      />
    </label>
  );

  return (
    <section className="mt-4 rounded-cartao bg-superficie-suave p-3" aria-label="Endereços de entrega">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="rotulo">Endereços de entrega{lista && lista.length > 0 ? ` (${lista.length})` : ""}</p>
          <p className="mt-1 text-xs text-texto-suave">Cada pedido de entrega guarda o endereço aqui sozinho. No delivery e no app, quem tem mais de um escolhe com um toque.</p>
        </div>
        {!rasc && <button type="button" onClick={() => { setErro(null); setRasc(VAZIO); }} className="btn-mini">+ Adicionar endereço</button>}
      </div>

      {lista === null && <p className="mt-3 text-sm text-texto-suave">Buscando os endereços…</p>}
      {lista && lista.length === 0 && !rasc && (
        <p className="mt-3 text-sm text-texto-suave">Nenhum endereço de entrega ainda. Use + Adicionar endereço, ou espere o primeiro pedido de entrega: ele entra sozinho.</p>
      )}
      {lista && lista.length > 0 && (
        <ul className="mt-3 space-y-2">
          {lista.map((e) => (
            <li key={e.id} className={`flex flex-wrap items-center justify-between gap-2 rounded-controle bg-painel-cartao p-2 ${rasc?.id === e.id ? "shadow-[inset_0_0_0_2px_var(--marca-primaria)]" : ""}`}>
              <div className="min-w-0 text-sm">
                <p className="font-semibold text-texto">
                  {e.apelido && <span className="pilula mr-2">{e.apelido}</span>}
                  {textoEndereco({ ...e, apelido: null }, true)}
                </p>
                <p className="text-xs text-texto-suave">
                  {[e.complemento, e.referencia ? `Ref.: ${e.referencia}` : null, e.usado_em ? `último pedido em ${dia(e.usado_em)}` : "ainda sem pedido"].filter(Boolean).join(" · ")}
                </p>
              </div>
              <div className="flex gap-1">
                <button
                  type="button" className="btn-mini"
                  onClick={() => { setErro(null); setRasc({ id: e.id, apelido: e.apelido ?? "", logradouro: e.logradouro, numero: e.numero ?? "", complemento: e.complemento ?? "", bairro: e.bairro ?? "", municipio: e.municipio ?? "", cep: e.cep ?? "", referencia: e.referencia ?? "" }); }}
                >Alterar</button>
                <BotaoAcao aoClicar={() => apagar(e)} className="btn-mini btn-perigo">Excluir</BotaoAcao>
              </div>
            </li>
          ))}
        </ul>
      )}

      {rasc && (
        <div className="mt-3 rounded-controle bg-painel-cartao p-3">
          <p className="text-sm font-semibold text-texto">{rasc.id ? "Alterar endereço" : "Endereço novo"}</p>
          <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {campo("Nome (opcional)", "apelido", { ph: "Casa, Trabalho…", max: 30 })}
            {campo("Rua", "logradouro", { classe: "sm:col-span-2" })}
            {campo("Número", "numero", { max: 20 })}
            {campo("Complemento", "complemento", { ph: "apto, casa…", max: 120 })}
            {campo("Bairro", "bairro", { max: 80 })}
            {campo("Cidade", "municipio", { max: 60 })}
            {campo("CEP", "cep", { max: 9 })}
            {campo("Ponto de referência", "referencia", { classe: "col-span-2 sm:col-span-4" })}
          </div>
          <div className="mt-3 flex flex-wrap justify-end gap-2">
            <button type="button" onClick={() => { setRasc(null); setErro(null); }} className="btn-mini">Desistir</button>
            <BotaoAcao aoClicar={gravar} className="btn-secundario min-h-11 px-4 text-sm">Salvar endereço</BotaoAcao>
          </div>
        </div>
      )}
      {erro && <p role="alert" className="mt-2 text-sm text-urgente-texto">{erro}</p>}
    </section>
  );
}
