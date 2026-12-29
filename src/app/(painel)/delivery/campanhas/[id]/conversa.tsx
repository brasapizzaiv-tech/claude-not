"use client";

import { useState } from "react";
import { avisar } from "@/components/dialogo";
import { JanelaForm } from "@/components/janela-form";
import { Bloco, Cartao, Dado, Explicacao } from "@/components/painel-pecas";
import { Campo } from "@/components/pecas";
import { porcento } from "@/lib/campanhas-tela";
import { testarConversa } from "../actions";
import { Balao } from "../balao";

export type NumerosBotao = { tocaram: number; respostas: number; lembretes: number; compraram: number; entregues: number };

/** O botão da mensagem (0357): quantos tocaram, o que o sistema respondeu e o teste no próprio WhatsApp. */
export function ConversaCampanha({ id, resposta, lembrete, horas, n, podeTestar }: { id: string; resposta: string | null; lembrete: string | null; horas: number; n: NumerosBotao; podeTestar: boolean }) {
  const [testando, setTestando] = useState(false);
  const parte = (a: number, b: number) => <>{a.toLocaleString("pt-BR")}{b > 0 && <span className="ml-1.5 font-sans text-[13.5px] font-normal text-texto-suave">{porcento(a, b)}</span>}</>;
  return (
    <Cartao titulo="Respostas do botão" pe={podeTestar && <button type="button" onClick={() => setTestando(true)} className="btn-mini">Testar no meu WhatsApp</button>} direita={
      <Explicacao botao="Ver as mensagens" titulo="O que o sistema responde" className="btn-mini">
        <p>Quem toca no botão da mensagem abre 24 horas de conversa: o sistema responde na hora{lembrete ? ` e, se a pessoa não pedir, manda um lembrete ${horas} horas depois` : ""}.</p>
        <div><p className="mb-1.5 text-[13.5px] font-semibold text-texto-suave">Resposta na hora</p>{resposta ? <Balao texto={resposta} /> : <p>Não responde.</p>}</div>
        <div><p className="mb-1.5 text-[13.5px] font-semibold text-texto-suave">Lembrete</p>{lembrete ? <Balao texto={lembrete} /> : <p>Sem lembrete.</p>}</div>
      </Explicacao>}>
      <Bloco>
        <Dado nome="Tocaram no botão">{parte(n.tocaram, n.entregues)}</Dado>
        <Dado nome="Receberam a resposta">{n.respostas.toLocaleString("pt-BR")}</Dado>
        <Dado nome="Receberam o lembrete">{n.lembretes.toLocaleString("pt-BR")}</Dado>
        <Dado nome="Tocaram e compraram">{parte(n.compraram, n.tocaram)}</Dado>
      </Bloco>
      {testando && (
        <JanelaForm titulo="Testar no meu WhatsApp" salvar="Mandar o teste" acao={(fd) => testarConversa(id, String(fd.get("telefone") ?? ""))} onFechar={() => setTestando(false)}
          aoSalvar={() => { setTestando(false); void avisar("Teste enviado.", "Abra o seu WhatsApp e toque no botão: a resposta chega em seguida."); }}>
          <Campo rotulo="Seu WhatsApp com DDD" dica="Custa uma mensagem e não entra nos números da campanha."><input name="telefone" required type="tel" autoComplete="off" className="campo w-full" /></Campo>
        </JanelaForm>
      )}
    </Cartao>
  );
}
