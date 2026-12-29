"use client";

import { useState } from "react";
import { BotaoAcao } from "@/components/enviar";
import { Bloco, Cartao } from "@/components/painel-pecas";
import { testarPixDelivery } from "../actions";

type Res = Awaited<ReturnType<typeof testarPixDelivery>>;

export function PixTeste({ banco, ambiente, configurado, faltando }: { banco: string; ambiente: string; configurado: boolean; faltando: string[] }) {
  const [res, setRes] = useState<Res | null>(null);
  const nomeBanco = banco === "sicoob" ? "Sicoob" : "Sicredi", real = ambiente === "producao";
  return (
    <Cartao titulo="Pix" direita={<span className={`pilula ${configurado ? "pilula-ok" : "pilula-urgente"}`}>{configurado ? "Configurado" : "Falta configurar"}</span>}>
      <Bloco>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="min-w-0 text-[15px] text-texto">
            <b className="block font-semibold">Pix da loja, {nomeBanco}</b>
            <span className="text-texto-suave">{configurado ? `${real ? "Valendo de verdade" : "Em teste, não recebe dinheiro"}. O app do cliente oferece “Pix agora”.` : <>Ainda não vale. Faltam na Vercel: <b className="text-texto [overflow-wrap:anywhere]">{faltando.join(", ") || "nada na lista"}</b>. Depois de colocar, publique de novo.</>}</span>
          </p>
          {configurado && <BotaoAcao aoClicar={async () => { setRes(null); setRes(await testarPixDelivery()); }} className="btn-mini">Testar com R$ 0,01</BotaoAcao>}
        </div>
        {res && (
          <div role="status" className={`mt-3 rounded-controle px-3.5 py-3 text-[14.5px] ${res.ok ? "bg-ok-fundo text-ok-texto" : "bg-urgente-fundo text-urgente-texto"}`}>
            {res.ok ? (
              <>
                <p>Funcionou em {res.ms} ms. A cobrança de R$ 0,01 vence em 1 minuto e não precisa pagar.{res.ambiente === "producao" ? "" : " É o ambiente de teste: não recebe dinheiro de verdade."}</p>
                <p className="mt-1 break-all text-xs">{res.location}</p>
                <p className="mt-1 break-all text-xs">{res.copiaECola}</p>
              </>
            ) : <p>Não funcionou ({res.ms} ms): {res.erro}</p>}
          </div>
        )}
      </Bloco>
    </Cartao>
  );
}
