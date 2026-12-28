"use client";

// Cadastrar ou editar um cliente. Os endereços de entrega (só em quem já existe)
// ficam aqui dentro e salvam por conta própria.
import { useRef, useState } from "react";
import { confirmar } from "@/components/dialogo";
import { Enviar } from "@/components/enviar";
import { FormSalvar } from "@/components/form-salvar";
import { Icone } from "@/components/icone";
import { Janela } from "@/components/janela";
import { Campo } from "@/components/pecas";
import { salvarCliente } from "./actions";
import type { Cliente } from "./client";
import { EnderecosCliente } from "./enderecos";
import { brl } from "./painel-cliente";

const CAMPO = "campo w-full";

export function JanelaCliente({ cliente, saldo, onFechar, aoSalvar }: {
  cliente: Cliente | null;
  saldo: number;
  onFechar: () => void;
  aoSalvar: (id: string | null) => void;
}) {
  const [semBenef, setSemBenef] = useState(!!cliente?.sem_beneficios);
  const mudou = useRef(false);
  const salvo = useRef<string | null>(null);
  const titulo = cliente ? `Editar ${cliente.nome}` : "Novo cliente";
  const texto = (nome: keyof Cliente, rotulo: string, extra: React.ComponentProps<"input"> & { classe?: string } = {}) => {
    const { classe, ...campo } = extra;
    return <Campo rotulo={rotulo} className={classe}><input name={nome} defaultValue={(cliente?.[nome] as string | null) ?? ""} {...campo} className={CAMPO} /></Campo>;
  };

  async function fechar() {
    if (mudou.current && !(await confirmar("Fechar sem salvar?", { detalhe: "O que você mudou no cadastro se perde.", okTexto: "Fechar sem salvar" }))) return;
    onFechar();
  }

  return (
    <Janela rotulo={titulo} onFechar={fechar} camada="z-[60]">
      <FormSalvar
        acao={async (fd) => {
          const r = await salvarCliente(fd);
          if (r.ok) salvo.current = r.id;
          return r;
        }}
        aoSalvar={() => aoSalvar(salvo.current)}
        // Só o que vai no Salvar do cliente (os campos do endereço não têm nome).
        onChange={(e) => { if ((e.target as unknown as HTMLInputElement).name) mudou.current = true; }}
        className="cartao flex max-h-[calc(100dvh-2rem)] w-full max-w-3xl flex-col"
      >
        {cliente && <input type="hidden" name="id" value={cliente.id} />}
        <div className="flex items-start gap-3 px-5 pb-3 pt-5 sm:px-6">
          <h2 className="min-w-0 flex-1 font-numero text-xl font-bold leading-tight text-texto [overflow-wrap:anywhere]">{titulo}</h2>
          <button type="button" aria-label="Fechar" onClick={fechar} className="btn-icone -mr-1 -mt-1"><Icone nome="fechar" tamanho={18} /></button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5 pt-1 sm:px-6">
          <div className="grid gap-3 sm:grid-cols-3">
            {texto("nome", "Nome ou razão social", { required: true, classe: "sm:col-span-2" })}
            {texto("telefone", "Telefone", { type: "tel", inputMode: "tel" })}
            {texto("cpf_cnpj", "CNPJ ou CPF")}
            {texto("ie", "Inscrição estadual")}
            {texto("email", "E-mail", { inputMode: "email" })}
            <Campo rotulo="Limite do fiado (R$)">
              <input name="limite_credito" defaultValue={cliente?.limite_credito != null ? String(cliente.limite_credito).replace(".", ",") : ""} placeholder="Vazio: sem limite" inputMode="decimal" className={CAMPO} />
            </Campo>
            <Campo rotulo="Promoções pelo WhatsApp">
              <select name="aceita_promocoes" defaultValue={cliente?.aceita_promocoes === true ? "sim" : cliente?.aceita_promocoes === false ? "nao" : ""} className={CAMPO}>
                <option value="">Não perguntado (recebe campanhas)</option>
                <option value="sim">Aceita receber</option>
                <option value="nao">Não quer receber</option>
              </select>
            </Campo>
            {texto("nascimento", "Aniversário", { type: "date" })}
          </div>
          <label className="mt-2 flex min-h-11 cursor-pointer items-center gap-2.5 text-[15px] text-texto">
            <input type="checkbox" name="aceita_aniversario" defaultChecked={!!cliente?.aceita_aniversario} className="size-[22px] shrink-0 accent-primaria" /> Quer promoção de aniversário
          </label>

          <div className={`mt-2 rounded-controle p-3 ${semBenef ? "bg-destaque" : "bg-superficie-suave"}`}>
            <label className="flex min-h-11 cursor-pointer items-start gap-2.5">
              <input type="checkbox" name="sem_beneficios" checked={semBenef} onChange={(e) => setSemBenef(e.target.checked)} className="mt-0.5 size-[22px] shrink-0 accent-primaria" />
              <span>
                <span className="block text-[15px] font-semibold text-texto">Sem benefícios</span>
                <span className="block text-[13.5px] text-texto-suave">Para cliente de convênio: não recebe promoção pelo WhatsApp, não ganha nem usa cashback e não usa cupom no app.{cliente && saldo > 0 && !cliente.sem_beneficios && semBenef ? ` Ao salvar, o saldo de ${brl(saldo)} é zerado.` : ""}</span>
              </span>
            </label>
            {semBenef && <Campo rotulo="Motivo" className="mt-2"><input name="sem_beneficios_motivo" defaultValue={cliente?.sem_beneficios_motivo ?? ""} maxLength={120} placeholder="Ex.: convênio com a empresa" className={CAMPO} /></Campo>}
          </div>

          <h3 className="mb-2.5 mt-5 font-numero text-base font-bold text-texto">Endereço do cadastro (sai na nota)</h3>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {texto("cep", "CEP")}
            {texto("logradouro", "Rua", { classe: "max-sm:order-first max-sm:col-span-2 sm:col-span-2" })}
            {texto("numero", "Número")}
            {texto("complemento", "Complemento")}
            {texto("bairro", "Bairro")}
            {texto("municipio", "Cidade")}
            {texto("uf", "UF", { placeholder: "RS" })}
            {texto("cod_municipio", "Código do IBGE", { inputMode: "numeric" })}
          </div>
          {cliente && <EnderecosCliente clienteId={cliente.id} />}
        </div>
        <div className="flex justify-end gap-2 border-t border-borda px-5 py-4 sm:px-6">
          <button type="button" onClick={fechar} className="btn-secundario max-sm:flex-1">Voltar</button>
          <Enviar className="btn-principal max-sm:flex-1">Salvar</Enviar>
        </div>
      </FormSalvar>
    </Janela>
  );
}
