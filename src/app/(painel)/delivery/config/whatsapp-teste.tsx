"use client";

import { useState } from "react";
import { BotaoAcao } from "@/components/enviar";
import { Icone } from "@/components/icone";
import { Bloco, Cartao } from "@/components/painel-pecas";
import { modelosWhatsappDelivery, testarWhatsappDelivery } from "../actions";

const ESPERADOS: [string, string][] = [["pedido_recebido", "Pedido recebido"], ["pedido_confirmado", "Pedido confirmado"], ["pedido_saiu", "Saiu para entrega"], ["pedido_finalizado", "Pedido entregue"]];
const STATUS_PT: Record<string, [string, string]> = { APPROVED: ["Aprovado", "pilula-ok"], PENDING: ["Em análise", "pilula-info"], REJECTED: ["Recusado", "pilula-urgente"], PAUSED: ["Pausado", "pilula-urgente"], DISABLED: ["Desativado", "pilula-neutra"] };
type Modelo = { nome: string; idioma: string; categoria: string; status: string; motivo: string | null };

// Testa a API oficial: manda o modelo padrão da Meta (hello_world) pro número.
export function WhatsappTeste({ configurado }: { configurado: boolean }) {
  const [tel, setTel] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);
  const [modelos, setModelos] = useState<Modelo[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  if (!configurado) return (
    <Cartao titulo="Avisos do pedido" direita={<span className="pilula pilula-neutra">Desligados</span>}>
      <Bloco><p className="text-[15px] text-texto-suave">Nada é enviado ao cliente ainda. Conecte o WhatsApp acima ou coloque WHATSAPP_TOKEN e WHATSAPP_PHONE_ID na Vercel, e tenha os 4 modelos de mensagem aprovados na Meta.</p></Bloco>
    </Cartao>
  );
  const linha = (nome: string, codigo: string, m?: Modelo) => (
    <li key={codigo + (m?.idioma ?? "")} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-borda px-5 py-2.5">
      <span className="min-w-0"><b className="block text-[15px] font-semibold text-texto [overflow-wrap:anywhere]">{nome}</b><span className="block text-[13.5px] text-texto-suave [overflow-wrap:anywhere]">{m ? [codigo !== nome && codigo, m.categoria.toLowerCase(), m.idioma, m.motivo && `motivo: ${m.motivo}`].filter(Boolean).join(", ") : codigo}</span></span>
      <span className={`pilula ${m ? STATUS_PT[m.status]?.[1] ?? "pilula-neutra" : "pilula-urgente"}`}>{m ? STATUS_PT[m.status]?.[0] ?? m.status : "Não cadastrado"}</span>
    </li>
  );
  return (
    <Cartao titulo="Avisos do pedido" direita={<span className="pilula pilula-ok">Ligados</span>}>
      <Bloco>
        <p className="text-[15px] text-texto-suave">O cliente recebe um aviso ao pedir, quando confirma, quando sai e quando entrega.</p>
        <div className="mt-3 flex flex-wrap items-end gap-2">
          <label className="block min-w-0 flex-1 basis-56 sm:max-w-xs"><span className="mb-1 block text-xs font-medium text-texto-suave">Seu celular com DDD</span><input value={tel} onChange={(e) => setTel(e.target.value)} type="tel" inputMode="tel" autoComplete="off" className="campo w-full" /></label>
          <BotaoAcao disabled={tel.replace(/\D/g, "").length < 10} aoClicar={async () => { setMsg(null); const r = await testarWhatsappDelivery(tel); setMsg(r.ok ? { ok: true, texto: "Enviado. Olhe o WhatsApp desse número." } : { ok: false, texto: `Não foi: ${r.mensagem}` }); }} className="btn-grafite"><Icone nome="zap" tamanho={17} /> Mandar teste</BotaoAcao>
          <BotaoAcao aoClicar={async () => { setErro(null); const r = await modelosWhatsappDelivery(); if (r.ok) setModelos(r.modelos); else setErro(r.erro); }} className="btn-mini">Ver os modelos na Meta</BotaoAcao>
        </div>
        {msg && <p role="status" className={`mt-3 text-[14.5px] font-semibold ${msg.ok ? "text-ok-texto" : "text-urgente-texto"}`}>{msg.texto}</p>}
        {erro && <p role="alert" className="mt-3 text-[14.5px] font-semibold text-urgente-texto">{erro}</p>}
      </Bloco>
      {modelos && <ul>{ESPERADOS.map(([c, nome]) => linha(nome, c, modelos.find((x) => x.nome === c)))}{modelos.filter((m) => !ESPERADOS.some(([c]) => c === m.nome)).map((m) => linha(m.nome, m.nome, m))}</ul>}
    </Cartao>
  );
}
