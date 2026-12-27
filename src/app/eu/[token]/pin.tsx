"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Icone } from "@/components/icone";
import { definirPin, entrarPin } from "./actions";

// O PIN fica escondido (quem está do lado não lê) e entra sozinho no quarto
// número. O campo é de texto com o desenho de bolinha, e não type="password":
// assim o celular não oferece guardar o PIN como senha do site.
const SEM_REDE = "Não deu para conferir agora. Confira a internet e tente de novo.";

function CampoPin({ refCampo, rotulo, valor, aoMudar, mostrar, parado, comErro, foco }: {
  refCampo: React.RefObject<HTMLInputElement | null>;
  rotulo: string; valor: string; aoMudar: (v: string) => void;
  mostrar: boolean; parado: boolean; comErro: boolean; foco?: boolean;
}) {
  return (
    <input
      ref={refCampo}
      aria-label={rotulo}
      aria-invalid={comErro || undefined}
      value={valor}
      onChange={(e) => aoMudar(e.target.value.replace(/\D/g, "").slice(0, 4))}
      // readOnly, e não disabled: o disabled fecharia o teclado do celular a cada tentativa.
      readOnly={parado}
      inputMode="numeric"
      autoComplete="off"
      autoFocus={foco}
      placeholder="••••"
      style={mostrar ? undefined : ({ WebkitTextSecurity: "disc" } as React.CSSProperties)}
      className="campo h-16 w-full text-center font-numero text-3xl tracking-[0.4em]"
    />
  );
}

function BotaoMostrar({ mostrar, trocar }: { mostrar: boolean; trocar: () => void }) {
  return (
    // onMouseDown: sem isto o toque tira o foco do campo e o teclado fecha.
    <button type="button" aria-pressed={mostrar} onMouseDown={(e) => e.preventDefault()} onClick={trocar} className="btn-mini mx-auto flex">
      <Icone nome={mostrar ? "esconder" : "ver"} tamanho={16} className="mr-1.5" /> {mostrar ? "Esconder" : "Mostrar"}
    </button>
  );
}

const Erro = ({ children }: { children: React.ReactNode }) =>
  <p role="alert" className="text-center text-sm font-medium text-urgente-texto">{children}</p>;

export function CriarPin({ token }: { token: string }) {
  const router = useRouter();
  const [salvando, setSalvando] = useState(false);
  const [pin, setPin] = useState("");
  const [pin2, setPin2] = useState("");
  const [mostrar, setMostrar] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [semRede, setSemRede] = useState(false);
  const campo1 = useRef<HTMLInputElement>(null);
  const campo2 = useRef<HTMLInputElement>(null);

  async function salvar(a: string, b: string) {
    if (salvando) return;
    setSemRede(false);
    if (a.length !== 4) { campo1.current?.focus(); return setErro("O PIN precisa ter 4 números."); }
    if (a !== b) {
      setPin(""); setPin2(""); campo1.current?.focus();
      return setErro("Os dois PINs não são iguais. Digite de novo.");
    }
    setErro(null);
    setSalvando(true);
    const r = await definirPin(token, a).catch(() => null);
    if (r?.ok) return router.refresh(); // segue "Salvando…" até a tela trocar
    setSalvando(false);
    setSemRede(true);
    setErro(r?.erro ?? SEM_REDE);
  }

  return (
    <div className="space-y-3">
      <p className="text-center text-sm text-texto-suave">Crie um PIN de 4 números só seu. Você vai usar ele para entrar.</p>
      <CampoPin refCampo={campo1} rotulo="Novo PIN" valor={pin} mostrar={mostrar} parado={salvando} comErro={!!erro} foco
        aoMudar={(v) => { setErro(null); setPin(v); if (v.length === 4 && pin.length < 4) campo2.current?.focus(); }} />
      <p className="text-center text-sm text-texto-suave">Repita o PIN</p>
      <CampoPin refCampo={campo2} rotulo="Repita o PIN" valor={pin2} mostrar={mostrar} parado={salvando} comErro={!!erro}
        aoMudar={(v) => { setErro(null); setPin2(v); if (v.length === 4 && pin2.length < 4) void salvar(pin, v); }} />
      {erro && <Erro>{erro}</Erro>}
      <BotaoMostrar mostrar={mostrar} trocar={() => setMostrar((m) => !m)} />
      {(salvando || semRede) && (
        <button type="button" onClick={() => salvar(pin, pin2)} disabled={salvando} className="btn-principal w-full">
          {salvando ? "Salvando…" : "Tentar de novo"}
        </button>
      )}
    </div>
  );
}

export function EntrarPin({ token, paraGarcom = false }: { token: string; paraGarcom?: boolean }) {
  const router = useRouter();
  const [entrando, setEntrando] = useState(false);
  const [pin, setPin] = useState("");
  const [mostrar, setMostrar] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [semRede, setSemRede] = useState(false);
  const campo = useRef<HTMLInputElement>(null);

  async function entrar(numeros: string) {
    if (entrando) return;
    setErro(null);
    setSemRede(false);
    setEntrando(true);
    const r = await entrarPin(token, numeros).catch(() => null);
    if (r?.ok) {
      // Segue "Entrando…" até a tela trocar.
      // Rota que grava o acesso do garçom e redireciona: precisa abrir de verdade.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      if (paraGarcom) window.location.assign(`/eu/${token}/garcom`);
      else router.refresh();
      return;
    }
    setEntrando(false);
    // Sem internet, guarda o que foi digitado: não é erro da pessoa.
    if (!r || ("rede" in r && r.rede)) { setSemRede(true); return setErro(SEM_REDE); }
    setPin("");
    setErro(r.erro ?? SEM_REDE);
    campo.current?.focus();
  }

  return (
    <div className="space-y-3">
      <p className="text-center text-sm text-texto-suave">{paraGarcom ? "Digite o seu PIN para abrir o modo garçom." : "Digite o seu PIN de 4 números."}</p>
      <CampoPin refCampo={campo} rotulo="PIN" valor={pin} mostrar={mostrar} parado={entrando} comErro={!!erro && !semRede} foco
        aoMudar={(v) => { setErro(null); setSemRede(false); setPin(v); if (v.length === 4 && pin.length < 4) void entrar(v); }} />
      {erro && <Erro>{erro}</Erro>}
      <BotaoMostrar mostrar={mostrar} trocar={() => setMostrar((m) => !m)} />
      {(entrando || semRede) && (
        <button type="button" onClick={() => entrar(pin)} disabled={entrando || pin.length !== 4} className="btn-principal w-full">
          {entrando ? "Entrando…" : "Tentar de novo"}
        </button>
      )}
      <p className="text-center text-xs text-texto-fraco">Esqueceu o PIN? Peça para o responsável zerar.</p>
    </div>
  );
}
