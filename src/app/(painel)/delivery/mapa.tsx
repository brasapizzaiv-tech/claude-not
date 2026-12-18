"use client";

import { pinoHtml } from "@/lib/mapa-icones";

// Mapa dos pedidos ativos (Leaflet + OpenStreetMap — grátis, sem chave).
// Pinos coloridos por status; clique abre o pedido.
import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { acompanharMotoboys, haQuanto } from "./acompanhar-motoboys";

export type PinoPedido = {
  id: string;
  numero: number | null;
  nome: string;
  status: string;
  lat: number;
  lng: number;
  entregadorNome: string | null;
  bairro: string | null;
};

const COR: Record<string, string> = {
  pendente: "#e11d48",
  aceito: "#2563eb",
  em_preparo: "#d97706",
  pronto: "#059669",
  saiu: "#4f46e5",
};

export type BoyPino = { id: string; nome: string; lat: number; lng: number; em: string };

const NENHUM: BoyPino[] = [];

export function MapaPedidos({ pinos, origem, boys = NENHUM }: {
  pinos: PinoPedido[];
  origem: { lat: number; lng: number } | null;
  boys?: BoyPino[];
}) {
  const divRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  // As mesmas regras do mapa do Google (mapa-google.tsx): pino só é refeito
  // quando muda, e o enquadramento é da pessoa depois que ela mexe.
  const dados = JSON.stringify({ pinos, origem });
  const mexeu = useRef(false);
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

    if (origem) {
      L.marker([origem.lat, origem.lng], {
        icon: L.divIcon({ html: pinoHtml("restaurante"), className: "", iconSize: [28, 28], iconAnchor: [14, 14] }),
        title: "Restaurante",
      }).addTo(camada).bindPopup("<b>Brasa</b><br/>Ponto de partida");
    }
    for (const p of pinos) {
      const cor = COR[p.status] ?? "#71717a";
      L.circleMarker([p.lat, p.lng], { radius: 10, color: "#fff", weight: 2, fillColor: cor, fillOpacity: 0.95 })
        .addTo(camada)
        .bindPopup(
          `<b>#${p.numero ?? "—"} ${p.nome}</b><br/>` +
          `${p.bairro ?? ""}<br/>` +
          `Status: ${p.status.replace("_", " ")}${p.entregadorNome ? `<br/>Motoboy: ${p.entregadorNome}` : ""}<br/>` +
          `<a href="/delivery/${p.id}">abrir pedido →</a>`,
        );
    }
    if (!mexeu.current) enquadrar();
    return () => { camada.remove(); };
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
        {Object.entries({ pendente: "Pendente", aceito: "Aceito", em_preparo: "Em preparo", pronto: "Pronto", saiu: "Saiu" }).map(([k, lbl]) => (
          <span key={k} className="flex items-center gap-1">
            <span className="inline-block h-3 w-3 rounded-full" style={{ background: COR[k] }} /> {lbl}
          </span>
        ))}
        <button type="button" className="btn-mini" onClick={() => { mexeu.current = false; enquadrar(); }}>Mostrar tudo no mapa</button>
        <span className="ml-auto">Só pedidos de entrega com endereço localizado aparecem no mapa.</span>
      </div>
    </div>
  );
}
