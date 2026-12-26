"use client";
import { Icone } from "@/components/icone";

// Tela de erro do app do garçom: em vez de travar, mostra o aviso e deixa
// tentar de novo. O pedido que estava aberto continua guardado no celular (rascunho.ts).
export default function GarcomErro({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="area-segura fixed inset-0 z-50 flex flex-col items-center justify-center gap-4 bg-painel-fundo p-6 text-center text-texto">
      <div className="flex justify-center"><Icone nome="alerta" tamanho={52} className="text-aviso-texto" /></div>
      <p className="text-lg font-bold">Deu um erro aqui</p>
      <p className="text-sm text-texto-suave">Pode ser a internet. O pedido continua guardado neste celular. Tente de novo; se continuar, avise o caixa.</p>
      <button onClick={reset} className="btn-principal">Tentar de novo</button>
      <a href="/garcom" className="btn-mini">Voltar pro início</a>
    </div>
  );
}
