"use client";

// Configurações do delivery (dez/2026): a lista das partes de um lado e a escolhida do
// outro. No celular a lista abre a parte. Cada parte salva só o que é dela.
import { useState } from "react";
import { Chave } from "@/components/chave";
import { Icone } from "@/components/icone";
import { Bloco, Cartao, usePainelAberto } from "@/components/painel-pecas";
import type { ConfigHorarios } from "@/lib/delivery-horarios";
import type { ModoTaxa } from "@/lib/delivery-areas";
import type { MetaTv } from "@/lib/meta-tv";
import { definirAceitarAuto, definirDeliveryAberto } from "../actions";
import { ConectarWhatsapp, type ContaWpp } from "./conectar-whatsapp";
import { AvisoParte, EnderecoParte, HorariosParte, MetasParte, TaxaParte } from "./partes";
import { PixTeste } from "./pix-teste";
import { TurnosNumeracao, type TurnoLinha } from "./turnos-numeracao";
import { WhatsappTeste } from "./whatsapp-teste";

export type DadosConfig = {
  aberto: boolean; aceitarAuto: boolean; horarios: ConfigHorarios; tempoEntrega: number;
  taxa: { modo: ModoTaxa; base: number; porKm: number; raio: number; areas: number; comChave: boolean };
  endereco: { texto: string; lat: number | null; lng: number | null; cidades: string[] };
  aviso: string; metas: MetaTv; turnos: TurnoLinha[]; turnoAgora: string | null;
  whatsapp: { conta: ContaWpp; configurado: boolean };
  pix: { banco: string; ambiente: string; configurado: boolean; faltando: string[] };
};
const n = (q: number, um: string, varios: string) => `${q} ${q === 1 ? um : varios}`;

export function ConfigClient(d: DadosConfig) {
  const { aberto, abrir, setSujo } = usePainelAberto("Configurações do delivery");
  const [aberta, setAberta] = useState(d.aberto);
  const turnos = d.horarios.turnos.filter((t) => t.dias.length > 0).map((t) => t.nome.toLowerCase()).join(" e ");
  const PARTES = [
    ["funcionamento", "Funcionamento", `${aberta ? "Ligado" : "Desligado"}, ${d.aceitarAuto ? "aceita sozinho" : "alguém aceita"}`],
    ["horarios", "Horários", turnos ? turnos[0].toUpperCase() + turnos.slice(1) : "Nenhum dia marcado"],
    ["taxa", "Taxa de entrega", d.taxa.modo === "area" ? `Por área, ${n(d.taxa.areas, "área", "áreas")}` : "Pela distância"],
    ["endereco", "Endereço e cidades", d.endereco.cidades.length ? n(d.endereco.cidades.length, "cidade", "cidades") : "Sem cidade cadastrada"],
    ["aviso", "Aviso no app", d.aviso ? "Aparecendo no app" : "Sem aviso"],
    ["metas", "Metas da TV", "Cozinha e mural"],
    ["numeracao", "Numeração", n(d.turnos.length, "turno", "turnos")],
    ["whatsapp", "WhatsApp", d.whatsapp.configurado ? "Conectado" : "Não conectado"],
    ["pix", "Pix", d.pix.configurado ? "Configurado" : "Falta configurar"],
  ] as const;
  const atual = aberto ?? "funcionamento", mexeu = () => setSujo(true), salvou = () => setSujo(false);

  return (
    <div className="pagina">
      <h1 className={`titulo-pagina mb-4 ${aberto ? "max-lg:hidden" : ""}`}>Configurações do delivery</h1>
      <div className="grid items-start gap-4 lg:grid-cols-[260px_minmax(0,1fr)]">
        <nav aria-label="Partes da configuração" className={`cartao p-2 ${aberto ? "max-lg:hidden" : ""}`}>
          {PARTES.map(([id, nome, resumo]) => (
            <button key={id} type="button" aria-current={id === atual ? "true" : undefined} onClick={() => { if (aberto !== id) void abrir(id); }}
              className={`flex min-h-[60px] w-full items-center justify-between gap-3 rounded-controle px-3.5 py-2.5 text-left hover:bg-superficie-suave ${id === atual ? "lg:bg-destaque lg:shadow-[inset_0_0_0_1.5px_var(--marca-primaria)]" : ""}`}>
              <span className="min-w-0"><span className="block text-[15.5px] font-semibold text-texto">{nome}</span><span className="block text-[13.5px] text-texto-suave">{resumo}</span></span>
              <Icone nome="seguir" tamanho={18} className="text-texto-fraco lg:hidden" />
            </button>
          ))}
        </nav>
        <div className={`min-w-0 ${aberto ? "" : "max-lg:hidden"}`}>
          <button type="button" onClick={() => abrir(null)} className="btn-mini mb-3 lg:hidden"><Icone nome="voltar" tamanho={16} /> Voltar às configurações</button>
          {atual === "funcionamento" && (
            <Cartao titulo="Funcionamento">
              <Bloco><Chave largo ligado={aberta} rotulo="Delivery ligado" detalhe="Desligue para fechar na hora, num feriado ou imprevisto. Ligado, valem os horários marcados." aoMudar={async (v) => { const r = await definirDeliveryAberto(v); if (r.ok) setAberta(v); return r; }} /></Bloco>
              <Bloco><Chave largo ligado={d.aceitarAuto} rotulo="Aceitar os pedidos do app sozinho" detalhe="O pedido já entra aceito: imprime na cozinha e o cliente recebe o “pedido confirmado”. O Pix online só entra quando o Pix cair. O agendado imprime 40 minutos antes." aoMudar={definirAceitarAuto} /></Bloco>
            </Cartao>
          )}
          {atual === "horarios" && <HorariosParte cfg={d.horarios} tempoEntrega={d.tempoEntrega} aoMexer={mexeu} aoSalvar={salvou} />}
          {atual === "taxa" && <TaxaParte {...d.taxa} aoMexer={mexeu} aoSalvar={salvou} />}
          {atual === "endereco" && <EnderecoParte {...d.endereco} aoMexer={mexeu} aoSalvar={salvou} />}
          {atual === "aviso" && <AvisoParte aviso={d.aviso} aoMexer={mexeu} aoSalvar={salvou} />}
          {atual === "metas" && <MetasParte metas={d.metas} aoMexer={mexeu} aoSalvar={salvou} />}
          {atual === "numeracao" && <TurnosNumeracao inicial={d.turnos} agora={d.turnoAgora} aoMexer={mexeu} aoSalvar={salvou} />}
          {atual === "whatsapp" && <div className="grid gap-4"><ConectarWhatsapp conta={d.whatsapp.conta} /><WhatsappTeste configurado={d.whatsapp.configurado} /></div>}
          {atual === "pix" && <PixTeste {...d.pix} />}
        </div>
      </div>
    </div>
  );
}
