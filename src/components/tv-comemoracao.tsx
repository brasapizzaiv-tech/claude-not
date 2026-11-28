"use client";

// Comemoração de META BATIDA na TV da cozinha (pedido do Rafael, 28/11/2026):
// tela cheia por uns 20 s, confete caindo e um bonequinho dançando — fatia de
// pizza à noite, marmita no almoço. Tudo em SVG + CSS (o navegador da TV é
// antigo: nada de biblioteca, só @keyframes com o prefixo -webkit- junto).
// Medido em vh como as outras telas de TV (projeto de 1080p).
import { useEffect, useState } from "react";
import { TV } from "@/lib/tv-cores";

const vh = (n: number) => `${(n / 10.8).toFixed(2)}vh`;

const CSS = `
@-webkit-keyframes tvcCai { 0% { -webkit-transform: translateY(-10vh) rotate(0deg); } 100% { -webkit-transform: translateY(110vh) rotate(720deg); } }
@keyframes tvcCai { 0% { transform: translateY(-10vh) rotate(0deg); } 100% { transform: translateY(110vh) rotate(720deg); } }
@-webkit-keyframes tvcPula { 0%, 100% { -webkit-transform: translateY(0) rotate(-4deg); } 50% { -webkit-transform: translateY(-6vh) rotate(4deg); } }
@keyframes tvcPula { 0%, 100% { transform: translateY(0) rotate(-4deg); } 50% { transform: translateY(-6vh) rotate(4deg); } }
@-webkit-keyframes tvcAcena { 0%, 100% { -webkit-transform: rotate(-25deg); } 50% { -webkit-transform: rotate(25deg); } }
@keyframes tvcAcena { 0%, 100% { transform: rotate(-25deg); } 50% { transform: rotate(25deg); } }
@-webkit-keyframes tvcAcena2 { 0%, 100% { -webkit-transform: rotate(25deg); } 50% { -webkit-transform: rotate(-25deg); } }
@keyframes tvcAcena2 { 0%, 100% { transform: rotate(25deg); } 50% { transform: rotate(-25deg); } }
@-webkit-keyframes tvcPulsa { 0%, 100% { -webkit-transform: scale(1); } 50% { -webkit-transform: scale(1.08); } }
@keyframes tvcPulsa { 0%, 100% { transform: scale(1); } 50% { transform: scale(1.08); } }
@-webkit-keyframes tvcTampa { 0%, 100% { -webkit-transform: rotate(0deg); } 50% { -webkit-transform: rotate(-28deg); } }
@keyframes tvcTampa { 0%, 100% { transform: rotate(0deg); } 50% { transform: rotate(-28deg); } }
.tvc-cai { position: absolute; top: 0; -webkit-animation: tvcCai linear infinite; animation: tvcCai linear infinite; }
.tvc-pula { -webkit-animation: tvcPula 0.9s ease-in-out infinite; animation: tvcPula 0.9s ease-in-out infinite; }
.tvc-acena { -webkit-animation: tvcAcena 0.45s ease-in-out infinite; animation: tvcAcena 0.45s ease-in-out infinite; }
.tvc-acena2 { -webkit-animation: tvcAcena2 0.45s ease-in-out infinite; animation: tvcAcena2 0.45s ease-in-out infinite; }
.tvc-pulsa { -webkit-animation: tvcPulsa 1.1s ease-in-out infinite; animation: tvcPulsa 1.1s ease-in-out infinite; }
.tvc-tampa { -webkit-animation: tvcTampa 0.9s ease-in-out infinite; animation: tvcTampa 0.9s ease-in-out infinite; }
`;

const CORES = [TV.laranja, TV.ok, TV.info, TV.aviso, TV.rosa, TV.texto, TV.areia];

// Confete com posição/atraso fixos (sem Math.random: o servidor e a TV desenham igual).
const CONFETE = Array.from({ length: 46 }, (_, i) => ({
  left: (i * 37) % 100,
  delay: ((i * 53) % 40) / 10,
  dur: 3 + ((i * 29) % 30) / 10,
  cor: CORES[i % CORES.length],
  larg: 10 + ((i * 7) % 12),
  redondo: i % 3 === 0,
}));

// Fatia de pizza com cara, braços acenando e pernas — personagem nosso.
function Pizza() {
  return (
    <svg viewBox="0 0 220 260" width="100%" height="100%" aria-hidden="true">
      {/* braços (giram no ombro) */}
      <g className="tvc-acena" style={{ transformOrigin: "52px 92px", WebkitTransformOrigin: "52px 92px" } as React.CSSProperties}>
        <path d="M52 92 L14 46" stroke="#F2C27B" strokeWidth="12" strokeLinecap="round" />
        <circle cx="12" cy="42" r="11" fill="#FFE2B3" />
      </g>
      <g className="tvc-acena2" style={{ transformOrigin: "168px 92px", WebkitTransformOrigin: "168px 92px" } as React.CSSProperties}>
        <path d="M168 92 L206 46" stroke="#F2C27B" strokeWidth="12" strokeLinecap="round" />
        <circle cx="208" cy="42" r="11" fill="#FFE2B3" />
      </g>
      {/* pernas */}
      <path d="M92 196 L84 240" stroke="#7A4A22" strokeWidth="11" strokeLinecap="round" />
      <path d="M128 196 L136 240" stroke="#7A4A22" strokeWidth="11" strokeLinecap="round" />
      <ellipse cx="80" cy="244" rx="16" ry="8" fill="#3a2a20" />
      <ellipse cx="140" cy="244" rx="16" ry="8" fill="#3a2a20" />
      {/* fatia: borda em cima, ponta pra baixo */}
      <path d="M30 60 Q110 20 190 60 L110 215 Z" fill="#FFC94D" stroke="#E57A2C" strokeWidth="5" strokeLinejoin="round" />
      <path d="M26 58 Q110 10 194 58 L188 72 Q110 32 32 72 Z" fill="#D98A3A" />
      {/* calabresas */}
      <circle cx="78" cy="88" r="11" fill="#C8402A" />
      <circle cx="146" cy="92" r="10" fill="#C8402A" />
      <circle cx="112" cy="168" r="8" fill="#C8402A" />
      {/* rosto */}
      <circle cx="92" cy="112" r="9" fill="#1c120c" />
      <circle cx="130" cy="112" r="9" fill="#1c120c" />
      <circle cx="95" cy="109" r="3" fill="#fff" />
      <circle cx="133" cy="109" r="3" fill="#fff" />
      <path d="M90 134 Q111 160 132 134" stroke="#1c120c" strokeWidth="6" fill="#8a2a1a" strokeLinecap="round" />
      <ellipse cx="78" cy="132" rx="7" ry="4" fill="#ff8a66" opacity="0.7" />
      <ellipse cx="146" cy="132" rx="7" ry="4" fill="#ff8a66" opacity="0.7" />
    </svg>
  );
}

// Marmita com tampa abrindo e fechando, cara e braços — personagem nosso.
function Marmita() {
  return (
    <svg viewBox="0 0 220 260" width="100%" height="100%" aria-hidden="true">
      <g className="tvc-acena" style={{ transformOrigin: "40px 150px", WebkitTransformOrigin: "40px 150px" } as React.CSSProperties}>
        <path d="M40 150 L8 104" stroke="#cfd6dc" strokeWidth="12" strokeLinecap="round" />
        <circle cx="6" cy="100" r="11" fill="#FFE2B3" />
      </g>
      <g className="tvc-acena2" style={{ transformOrigin: "180px 150px", WebkitTransformOrigin: "180px 150px" } as React.CSSProperties}>
        <path d="M180 150 L212 104" stroke="#cfd6dc" strokeWidth="12" strokeLinecap="round" />
        <circle cx="214" cy="100" r="11" fill="#FFE2B3" />
      </g>
      <path d="M90 214 L84 244" stroke="#7A4A22" strokeWidth="11" strokeLinecap="round" />
      <path d="M130 214 L136 244" stroke="#7A4A22" strokeWidth="11" strokeLinecap="round" />
      <ellipse cx="80" cy="248" rx="16" ry="8" fill="#3a2a20" />
      <ellipse cx="140" cy="248" rx="16" ry="8" fill="#3a2a20" />
      {/* corpo (marmita de alumínio) */}
      <rect x="36" y="112" width="148" height="104" rx="14" fill="#dfe4e8" stroke="#9aa5ad" strokeWidth="5" />
      {/* comida aparecendo */}
      <ellipse cx="80" cy="112" rx="26" ry="12" fill="#f4efe2" />
      <ellipse cx="128" cy="110" rx="22" ry="11" fill="#7a3b1c" />
      <ellipse cx="160" cy="114" rx="16" ry="9" fill="#6fb24a" />
      {/* tampa (abre e fecha) */}
      <g className="tvc-tampa" style={{ transformOrigin: "36px 104px", WebkitTransformOrigin: "36px 104px" } as React.CSSProperties}>
        <rect x="30" y="92" width="160" height="18" rx="8" fill="#E57A2C" stroke="#b45a1a" strokeWidth="4" />
      </g>
      {/* rosto */}
      <circle cx="90" cy="152" r="9" fill="#1c120c" />
      <circle cx="130" cy="152" r="9" fill="#1c120c" />
      <circle cx="93" cy="149" r="3" fill="#fff" />
      <circle cx="133" cy="149" r="3" fill="#fff" />
      <path d="M88 174 Q110 200 132 174" stroke="#1c120c" strokeWidth="6" fill="#8a2a1a" strokeLinecap="round" />
    </svg>
  );
}

export function TvComemoracao({ contador, meta, rotulo, turno, video = null }: { contador: number; meta: number; rotulo: string; turno: "almoco" | "noite"; video?: string | null }) {
  // Com vídeo da empresa: SÓ o vídeo (pedido do Rafael, 28/11/2026); quem fecha
  // é a TV, quando ele acaba. Se o vídeo não tocar (TV não deixa, sem rede),
  // cai na animação com o bonequinho.
  const [fase, setFase] = useState<"video" | "anim">(video ? "video" : "anim");
  useEffect(() => {
    if (fase !== "video") return;
    const t = setTimeout(() => setFase("anim"), 15000); // reserva, se o vídeo travar
    return () => clearTimeout(t);
  }, [fase]);
  if (fase === "video" && video) {
    return (
      <div style={{ position: "fixed", top: 0, left: 0, right: 0, bottom: 0, zIndex: 50, background: "#000" }}>
        <video src={video} autoPlay muted playsInline onError={() => setFase("anim")} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
      </div>
    );
  }
  return (
    <div role="status" aria-live="polite" style={{ position: "fixed", top: 0, left: 0, right: 0, bottom: 0, zIndex: 50, background: TV.fundo, overflow: "hidden", display: "flex", alignItems: "center", justifyContent: "center", gap: vh(40) }}>
      <style>{CSS}</style>
      {CONFETE.map((c, i) => (
        <span
          key={i}
          className="tvc-cai"
          style={{ left: `${c.left}%`, width: vh(c.larg), height: vh(c.redondo ? c.larg : c.larg * 1.8), background: c.cor, borderRadius: c.redondo ? 999 : 3, animationDuration: `${c.dur}s`, animationDelay: `${c.delay}s`, WebkitAnimationDuration: `${c.dur}s`, WebkitAnimationDelay: `${c.delay}s` } as React.CSSProperties}
        />
      ))}
      <div className="tvc-pula" style={{ width: vh(420), height: vh(500), flexShrink: 0, position: "relative" }}>
        {turno === "noite" ? <Pizza /> : <Marmita />}
      </div>
      <div style={{ textAlign: "center", position: "relative" }}>
        <div className="tvc-pulsa" style={{ fontSize: vh(150), lineHeight: 1, fontWeight: 900, color: TV.ok, letterSpacing: "0.02em" }}>META<br />BATIDA!</div>
        <div style={{ marginTop: vh(24), fontSize: vh(120), lineHeight: 1, fontWeight: 900, color: TV.laranja, fontVariantNumeric: "tabular-nums" }}>{contador}</div>
        <div style={{ fontSize: vh(44), fontWeight: 800, color: TV.texto, letterSpacing: "0.08em" }}>{rotulo.toUpperCase()} · META {meta}</div>
        <div style={{ marginTop: vh(18), fontSize: vh(40), fontWeight: 800, color: TV.suave }}>Parabéns, equipe!</div>
      </div>
    </div>
  );
}
