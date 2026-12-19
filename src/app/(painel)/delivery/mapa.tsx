"use client";

import { pinoHtml } from "@/lib/mapa-icones";

// Mapa dos pedidos ativos (Leaflet + OpenStreetMap — grátis, sem chave).
// Pinos coloridos por status; clique abre o pedido.
import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { acompanharMotoboys, haQuanto } from "./acompanhar-motoboys";
import { ETAPA_MAPA, pinoPedidoSvg, resumoDoPino, separarJuntos, tamanhoPino } from "./pino-pedido";

export type PinoPedido = {
  id: string;
  numero: number | null;
  nome: string;
  status: string;
  lat: number;
  lng: number;
  entregadorNome: string | null;
  endereco: string;
  total: string;
  criadoEm: string;
  agendadoPara: string | null;
  saiuEm: string | null;
  entregueEm: string | null;
};

export type BoyPino = { id: string; nome: string; lat: number; lng: number; em: string };

const NENHUM: BoyPino[] = [];

export function MapaPedidos({ pinos, origem, boys = NENHUM, semLugar = 0 }: {
  pinos: PinoPedido[];
  origem: { lat: number; lng: number } | null;
  boys?: BoyPino[];
  semLugar?: number; // entregas do filtro sem endereço no mapa
}) {
  const divRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  // As mesmas regras do mapa do Google (mapa-google.tsx): pino só é refeito
  // quando muda, e o enquadramento é da pessoa depois que ela mexe.
  const dados = JSON.stringify({ pinos, origem });
  const mexeu = useRef(false);
  const aberto = useRef<string | null>(null); // pedido com o balão aberto: continua aberto quando a tela se atualiza
  const segueRef = useRef<ReturnType<typeof acompanharMotoboys> | null>(null);

  function enquadrar() {
    const lugares = [...pinos, ...boys];
    if (!mapRef.current || !lugares.length) return;
    const b = L.latLngBounds(lugares.map((p) => [p.lat, p.lng] as [number, number]));
    if (origem) b.extend([origem.lat, origem.lng]);
    mapRef.current.fitBounds(b.pad(0.2));
  }

  useEffect(() => {
    if (!divRef.current || mapRef.current) return;
    const centro: [number, number] = origem ? [origem.lat, origem.lng] : pinos[0] ? [pinos[0].lat, pinos[0].lng] : [-29.591, -51.16];
    const map = L.map(divRef.current).setView(centro, 14);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      maxZoom: 19,
    }).addTo(map);
    mapRef.current = map;
    return () => { map.remove(); mapRef.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const { pinos, origem } = JSON.parse(dados) as { pinos: PinoPedido[]; origem: { lat: number; lng: number } | null };
    const camada = L.layerGroup().addTo(map);
    let trocando = false;

    if (origem) {
      L.marker([origem.lat, origem.lng], {
        icon: L.divIcon({ html: pinoHtml("restaurante"), className: "", iconSize: [28, 28], iconAnchor: [14, 14] }),
        title: "Restaurante",
      }).addTo(camada).bindPopup("<b>Brasa</b><br/>Ponto de partida");
    }
    for (const p of separarJuntos(pinos)) {
      const { l, a } = tamanhoPino(p.status);
      const m = L.marker([p.lat, p.lng], {
        icon: L.divIcon({ html: `<div style="line-height:0;filter:drop-shadow(0 1px 2px rgba(0,0,0,.45))">${pinoPedidoSvg(p)}</div>`, className: "", iconSize: [l, a], iconAnchor: [l / 2 - p.dx, a - 2], popupAnchor: [p.dx, -a + 6] }),
        title: `nº ${p.numero ?? "—"} ${p.nome}`,
        zIndexOffset: p.status === "entregue" ? -500 : 0,
      }).addTo(camada).bindPopup(resumoDoPino(p), { autoPan: false });
      m.on("click", () => { aberto.current = p.id; });
      m.getPopup()?.on("remove", () => { if (!trocando && aberto.current === p.id) aberto.current = null; });
      if (aberto.current === p.id) m.openPopup();
    }
    if (!mexeu.current) enquadrar();
    return () => { trocando = true; camada.remove(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dados]);

  // Entregadores (GPS do app): pino de bicicleta com o nome, andando sem parar.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const marcas = new Map<string, L.Marker>();
    const segue = acompanharMotoboys({
      mover(id, nome, pos, ms) {
        const rotulo = `${nome} · ${haQuanto(ms)}`;
        const ja = marcas.get(id);
        if (ja) { ja.setLatLng(pos); if (ja.getTooltip()?.getContent() !== rotulo) ja.setTooltipContent(rotulo); return; }
        marcas.set(id, L.marker(pos, { icon: L.divIcon({ className: "", html: pinoHtml("entregador"), iconSize: [32, 32], iconAnchor: [16, 16] }) })
          .addTo(map)
          .bindTooltip(rotulo, { permanent: true, direction: "top", offset: [0, -12] }));
      },
      tirar(id) { marcas.get(id)?.remove(); marcas.delete(id); },
    });
    segueRef.current = segue;
    return () => { segueRef.current = null; segue.parar(); };
  }, []);
  useEffect(() => { segueRef.current?.conhecidos(boys); }, [boys]);

  return (
    <div>
      <div ref={divRef} onPointerDownCapture={() => { mexeu.current = true; }} onWheelCapture={() => { mexeu.current = true; }} className="h-[70vh] w-full overflow-hidden rounded-cartao bg-painel-cartao" />
      <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-texto-suave">
        {Object.entries(ETAPA_MAPA).map(([k, e]) => (
          <span key={k} className="flex items-center gap-1">
            <span className="inline-block h-3 w-3 rounded-full" style={{ background: e.cor }} /> {e.rotulo}
          </span>
        ))}
        <button type="button" className="btn-mini" onClick={() => { mexeu.current = false; enquadrar(); }}>Mostrar tudo no mapa</button>
        <span className="ml-auto">{semLugar > 0 ? `${semLugar} ${semLugar === 1 ? "entrega não aparece: o endereço não foi localizado" : "entregas não aparecem: os endereços não foram localizados"}.` : "Toque no número para ver o pedido."}</span>
      </div>
    </div>
  );
}
