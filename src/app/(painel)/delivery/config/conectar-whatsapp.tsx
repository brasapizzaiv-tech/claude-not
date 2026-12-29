"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { Bloco, Cartao } from "@/components/painel-pecas";
import { conectarWhatsappMeta } from "../actions";

// Botão "Conectar WhatsApp": cadastro incorporado da Meta no modo coexistência
// (featureType whatsapp_business_app_onboarding). O número continua no
// WhatsApp Business do celular e passa a valer também pro sistema. A Meta
// devolve o código pelo FB.login e os IDs (WABA + número) por postMessage;
// quando chegam os dois, o servidor grava (conectarWhatsappMeta).
const APP_ID = process.env.NEXT_PUBLIC_META_APP_ID || "2564086317384633";
const CONFIG_ID = process.env.NEXT_PUBLIC_META_WPP_CONFIG_ID || "1634535068110961";

type FB = {
  init: (o: Record<string, unknown>) => void;
  login: (cb: (r: { authResponse?: { code?: string } | null }) => void, o: Record<string, unknown>) => void;
};
declare global { interface Window { FB?: FB; fbAsyncInit?: () => void } }

export type ContaWpp = { telefone: string | null; nome: string | null; conectadoEm: string } | null;

export function ConectarWhatsapp({ conta }: { conta: ContaWpp }) {
  const [pronto, setPronto] = useState(() => typeof window !== "undefined" && !!window.FB);
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);
  const [proc, start] = useTransition();
  const codigo = useRef<string | null | undefined>(undefined); // undefined = ainda não veio
  const ids = useRef<{ wabaId: string; phoneId: string } | null>(null);

  useEffect(() => {
    if (window.FB) return;
    window.fbAsyncInit = () => {
      window.FB?.init({ appId: APP_ID, autoLogAppEvents: true, xfbml: false, version: "v23.0" });
      setPronto(true);
    };
    if (!document.getElementById("facebook-jssdk")) {
      const s = document.createElement("script");
      s.id = "facebook-jssdk"; s.async = true; s.defer = true; s.crossOrigin = "anonymous";
      s.src = "https://connect.facebook.net/pt_BR/sdk.js";
      document.body.appendChild(s);
    }
  }, []);

  const gravarRef = useRef<() => void>(() => {});
  function talvezGravar() {
    if (!ids.current || codigo.current === undefined) return;
    const dados = { code: codigo.current, ...ids.current };
    ids.current = null; codigo.current = undefined;
    start(async () => {
      const r = await conectarWhatsappMeta(dados);
      if (!r.ok) { setMsg({ ok: false, texto: r.mensagem }); return; }
      setMsg({
        ok: true,
        texto: `Conectado: ${r.nome ?? "WhatsApp"} ${r.telefone ?? ""}. Mande um teste, logo abaixo.${r.avisoWebhook ? ` (Aviso: webhooks não ligaram — ${r.avisoWebhook})` : ""} ${r.historico.ok ? "As conversas antigas do celular foram pedidas à Meta; acompanhe em Delivery → Atendente (IA)." : `O histórico antigo não foi pedido: ${r.historico.mensagem}`}`,
      });
    });
  }

  useEffect(() => { gravarRef.current = talvezGravar; });

  function conectar() {
    setMsg(null);
    codigo.current = undefined; ids.current = null;
    window.FB?.login((resp) => {
      codigo.current = resp.authResponse?.code ?? null;
      if (!resp.authResponse) { setMsg({ ok: false, texto: "A janela da Meta foi fechada antes de terminar." }); return; }
      talvezGravar();
    }, {
      config_id: CONFIG_ID,
      response_type: "code",
      override_default_response_type: true,
      extras: { setup: {}, featureType: "whatsapp_business_app_onboarding", sessionInfoVersion: "3" },
    });
  }

  useEffect(() => {
    function ouvir(ev: MessageEvent) {
      if (!ev.origin.endsWith("facebook.com")) return;
      let d: { type?: string; event?: string; data?: { phone_number_id?: string; waba_id?: string; current_step?: string; error_message?: string } };
      try { d = typeof ev.data === "string" ? JSON.parse(ev.data) : ev.data; } catch { return; }
      if (d?.type !== "WA_EMBEDDED_SIGNUP") return;
      if (d.event?.startsWith("FINISH") && d.data?.waba_id && d.data?.phone_number_id) {
        ids.current = { wabaId: d.data.waba_id, phoneId: d.data.phone_number_id };
        gravarRef.current();
      } else if (d.event === "CANCEL") {
        setMsg({ ok: false, texto: `Conexão interrompida${d.data?.current_step ? ` (na etapa ${d.data.current_step})` : ""}. Pode tentar de novo.` });
      } else if (d.event === "ERROR") {
        setMsg({ ok: false, texto: `A Meta deu erro: ${d.data?.error_message ?? "sem detalhe"}` });
      }
    }
    window.addEventListener("message", ouvir);
    return () => window.removeEventListener("message", ouvir);
  }, []);

  const quando = conta ? new Date(conta.conectadoEm).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }) : null;
  return (
    <Cartao titulo="WhatsApp" direita={<span className={`pilula ${conta ? "pilula-ok" : "pilula-neutra"}`}>{conta ? "Conectado" : "Não conectado"}</span>}>
      <Bloco>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="min-w-0 text-[15px] text-texto">
            <b className="block font-semibold">{conta ? conta.nome ?? "WhatsApp do restaurante" : "WhatsApp do restaurante"}</b>
            {conta && <span className="block font-numero text-texto-suave">{conta.telefone}</span>}
            <span className="text-texto-suave">{conta ? `Conectado desde ${quando}. Continua no celular também.` : "Liga o WhatsApp Business do celular ao sistema, sem tirar ele do celular."}</span>
          </p>
          <button type="button" onClick={conectar} disabled={!pronto || proc} className={conta ? "btn-mini disabled:opacity-50" : "btn-principal"}>{proc ? "Gravando..." : !pronto ? "Carregando a Meta..." : conta ? "Conectar de novo" : "Conectar WhatsApp"}</button>
        </div>
        {msg && <p role="status" className={`mt-3 rounded-controle px-3.5 py-3 text-[14.5px] ${msg.ok ? "bg-ok-fundo text-ok-texto" : "bg-urgente-fundo text-urgente-texto"}`}>{msg.texto}</p>}
        <div className="mt-3 space-y-1.5 rounded-controle bg-superficie-suave px-3.5 py-3 text-[14.5px] text-texto">
          <p>{conta ? "Para conectar de novo" : "Como conectar"}: na janela da Meta, entre com o Facebook da empresa, escolha a conta e, quando aparecer o QR, leia com o WhatsApp Business do celular.</p>
          <p>Depois disso, o WhatsApp Web e os computadores ligados ao celular saem uma vez (é só ler o QR de novo), o WhatsApp de Windows para de funcionar e as listas de transmissão do celular ficam só para leitura.</p>
        </div>
      </Bloco>
    </Cartao>
  );
}
