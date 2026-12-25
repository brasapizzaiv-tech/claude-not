"use client";

import { Icone } from "@/components/icone";
/* eslint-disable @typescript-eslint/no-explicit-any -- WebSerial não tem tipos no TS padrão */

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import QRCode from "qrcode";
import { useVoz, valorFalado } from "./voz";
import { buscarComandaBalancaKiosk, gerarComandaBuffetKiosk, gerarComandaLivreKiosk, repesarKiosk, salvarBalancaTaradaKiosk, virarLivreKiosk, virarLivrePorNumeroKiosk } from "../../actions";
import { Janela } from "@/components/janela";

const moeda = (n: number) =>
  n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const LIMIAR = 0.02; // kg de comida para considerar "prato na balança" (50 g de comida não gerava comanda)
const ESTAVEL_MS = 450; // peso parado por ~0,45s → fecha a comanda (rápido)
const TOL_ESTAVEL = 0.02; // oscilação tolerada (20 g) para considerar "parado"
const RESET_MS = 6000; // após mostrar a comanda, volta sozinho p/ o próximo cliente
// Cliente seguinte que põe o prato ANTES de a balança ler o zero: se o peso
// ficar parado num valor bem diferente do que acabou de ser pesado, é outro
// prato — libera e pesa (antes a tela travava no resultado do cliente anterior).
const NOVO_PRATO_MS = 1200;   // parado por 1,2 s
const NOVO_PRATO_DIF = 0.03;  // 30 g: só pra ficar acima do ruído (oscilação é 20 g)
// Balança esquecida sem tara (21/10/2026: da 200 à 215 o prato foi cobrado junto,
// tudo virou livre). Enquanto o dia não estiver conferido, prato a partir de
// 0,9 kg para e pergunta. Um prato abaixo de 0,65 kg prova que a tara está feita
// (só o prato vazio já pesa ~0,7 kg) e confere o dia sozinho.
const PESO_SUSPEITO = 0.9;
const PESO_PROVA_TARA = 0.65;
const hojeSP = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
const MUDA_MS = 2000;         // silêncio da balança (prato fora) = libera
const PARADA_PRATO_MS = 800;  // balança calada 0,8 s entre leituras = prato saiu

type Resultado = {
  id: string;
  numero: number;
  valor: number;
  liquido: number;
  peso: number;
  tara: number;
  livre: boolean;
  viradaLivre?: boolean;  // pesou antes e virou livre pelo QR
  somou?: { antes: number; desta: number }; // 2ª pesagem somada numa comanda que já existia
  antes?: number;         // valor que era antes de virar livre
  codigoOffline?: string; // sem internet: código local da fila do agente
};

const AGENTE_URL = "http://localhost:8543";

// QR da comanda (mesmo das comandas normais — aponta para a página da comanda).
// Leitura no caixa estava lenta (13/10/2026). Três ajustes: desenho vetorial
// (SVG) em vez de PNG esticado — a térmica imprime bordas retas, sem borrão;
// margem de 4 módulos (a norma do QR; com 1 o leitor demorava a achar o
// código); e correção de erro L, que deixa o QR menos denso (módulos maiores)
// — o cupom sai na hora e não fica gasto como uma etiqueta.
function CupomQR({ id }: { id: string }) {
  const [svg, setSvg] = useState("");
  useEffect(() => {
    const url = (typeof window !== "undefined" ? window.location.origin : "") + `/salao/comandas/${id}`;
    QRCode.toString(url, { type: "svg", margin: 4, errorCorrectionLevel: "L" })
      .then((s) => setSvg(s.replace("<svg ", '<svg width="100%" height="100%" ')))
      .catch(() => {});
  }, [id]);
  if (!svg) return null;
  return <div role="img" aria-label="QR da comanda" style={{ width: "44mm", height: "44mm", margin: "1mm auto 0" }} dangerouslySetInnerHTML={{ __html: svg }} />;
}

export function QuiosqueBalanca({
  precoKg,
  buffetLivre,
  taraPadrao,
  taradaSalva,
  logoUrl,
  cupom,
}: {
  precoKg: number;
  buffetLivre: number;
  taraPadrao: number; // peso do prato, usado SÓ quando a balança NÃO está tarada
  /** "Tarada com o prato" guardado no sistema (null = nunca salvo, vale o deste PC). */
  taradaSalva: boolean | null;
  /** Logo do cadastro da empresa: tela e cupom. */
  logoUrl: string;
  cupom: { nome: string; endereco: string; telefone: string; msg: string };
}) {
  const [estado, setEstado] = useState<
    "conectar" | "aguardando" | "pesando" | "processando" | "resultado" | "conferirTara" | "tarando"
  >("conectar");
  // Tara conferida hoje? (guardado neste PC; vale até virar o dia)
  const taraOkDiaRef = useRef("");
  const [suspeito, setSuspeito] = useState(0);
  useEffect(() => {
    try { taraOkDiaRef.current = localStorage.getItem("quiosque_tara_ok_dia") ?? ""; } catch { /* sem storage */ }
  }, []);
  function marcarTaraOk() {
    taraOkDiaRef.current = hojeSP();
    try { localStorage.setItem("quiosque_tara_ok_dia", taraOkDiaRef.current); } catch { /* sem storage */ }
  }
  const [pesoBruto, setPesoBruto] = useState(0);
  const [erro, setErro] = useState("");
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const [diag, setDiag] = useState<{ bytes: number; raw: string }>({ bytes: 0, raw: "" });
  const [taraBalanca, setTaraBalanca] = useState(0); // tara feita NA balança (campo TARA)
  const taraBalancaRef = useRef(0);
  // "A balança está tarada com o prato?" — no botão de ajustes. Necessário quando o
  // protocolo não manda o valor da tara (Prot F): a tara vale a padrão. Vale o que
  // está salvo no SISTEMA; o deste PC é só reserva (em 27/10 o navegador perdeu a
  // marca e o quiosque parou de pesar sozinho: o prato descontava a tara duas vezes).
  const [balancaTarada, setBalancaTarada] = useState(false);
  const balancaTaradaRef = useRef(false);
  useEffect(() => {
    const t = setTimeout(() => {
      try {
        let v = taradaSalva;
        if (v === null) {
          v = localStorage.getItem("quiosque_balanca_tarada") === "1";
          if (v) void salvarBalancaTaradaKiosk(true).catch(() => {}); // leva a marca deste PC pro sistema
        }
        balancaTaradaRef.current = v;
        setBalancaTarada(v);
        localStorage.setItem("quiosque_balanca_tarada", v ? "1" : "0");
      } catch {
        balancaTaradaRef.current = !!taradaSalva;
        setBalancaTarada(!!taradaSalva);
      }
    }, 0);
    return () => clearTimeout(t);
  }, [taradaSalva]);
  function definirBalancaTarada(v: boolean) {
    balancaTaradaRef.current = v;
    setBalancaTarada(v);
    try { localStorage.setItem("quiosque_balanca_tarada", v ? "1" : "0"); } catch { /* sem storage */ }
    void salvarBalancaTaradaKiosk(v).catch(() => {});
  }
  // Tara do prato aprendida da própria balança (leitura com ela vazia e tarada =
  // −tara). Vale mais que a tara padrão do sistema. Guardada neste PC.
  const [taraPrato, setTaraPrato] = useState<number | null>(null);
  const taraPratoRef = useRef<number | null>(null);
  useEffect(() => {
    const t = setTimeout(() => {
      try {
        const v = Number(localStorage.getItem("quiosque_tara_prato"));
        if (v > 0) { taraPratoRef.current = v; setTaraPrato(v); }
      } catch { /* sem storage */ }
    }, 0);
    return () => clearTimeout(t);
  }, []);
  function definirTaraPrato(v: number | null) {
    taraPratoRef.current = v;
    setTaraPrato(v);
    try { if (v) localStorage.setItem("quiosque_tara_prato", String(v)); else localStorage.removeItem("quiosque_tara_prato"); } catch { /* sem storage */ }
  }
  const taraEmUso = () => taraPratoRef.current ?? taraPadrao;
  const [soKg, setSoKg] = useState(false); // marmita: só por kg (sem teto do livre)
  const soKgRef = useRef(false);
  const toggleSoKg = () => {
    const v = !soKgRef.current;
    soKgRef.current = v;
    setSoKg(v);
  };

  const portRef = useRef<any>(null);
  const readerRef = useRef<any>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const resetRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Depois de pesar, a próxima comanda só sai quando a balança ZERAR (prato
  // retirado) — senão o mesmo prato parado gerava outra comanda.
  const precisaZerar = useRef(false);
  // Leitura crua e líquido no momento da captura: "retirou" = a leitura caiu
  // pelo menos o peso capturado (funciona com prato E com marmita, mesmo quando
  // a balança lê negativo por causa da tara).
  const capturaRef = useRef<{ bruto: number; liquido: number; ts: number } | null>(null);
  const silencioDesde = useRef(0); // desde quando a balança parou de responder (0 = respondendo)
  // Vimos o prato SAIR depois da pesagem? Serve pra separar "chegou o prato do
  // próximo cliente" de "o mesmo cliente pôs mais comida no prato" — no segundo
  // caso o prato nunca saiu, e cobrar de novo seria cobrar duas vezes.
  const viuPratoSair = useRef(false);
  const estadoRef = useRef(estado);
  const refPeso = useRef(0);
  const estavelDesde = useRef(0);

  // UMA janela pesa por vez. Em 08/12/2026 o quiosque estava aberto em duas
  // janelas no PC da balança: as duas liam o mesmo peso pelo agente e cada uma
  // fechava a sua comanda — dois cupons iguais, números seguidos, 0,4 s de
  // diferença. A trava do navegador (Web Locks) vale entre abas e janelas do
  // mesmo Chrome: quem não tem a vez não pesa e mostra o aviso; quando a outra
  // fecha, esta assume sozinha. "Usar esta janela" toma a vez da outra.
  const [ativo, setAtivo] = useState(false);
  const ativoRef = useRef(false);
  const [outraJanela, setOutraJanela] = useState(false);
  const pedirVez = useRef<(tomar: boolean) => void>(() => {});
  useEffect(() => {
    let vivo = true;
    let soltar: (() => void) | null = null;
    const marcar = (v: boolean) => { ativoRef.current = v; setAtivo(v); };
    const locks = (navigator as Navigator & { locks?: LockManager }).locks;
    if (!locks) {
      // Navegador sem a trava: segue como antes.
      queueMicrotask(() => { if (vivo) marcar(true); });
      return () => { vivo = false; };
    }
    const pedir = (tomar: boolean) => {
      locks
        .request("brasa-quiosque-balanca", tomar ? { steal: true } : {}, () =>
          new Promise<void>((liberar) => {
            if (!vivo) { liberar(); return; }
            soltar = liberar;
            setOutraJanela(false);
            marcar(true);
          }),
        )
        .catch(() => {
          // Outra janela tomou a vez: esta para de pesar e volta pra fila.
          soltar = null;
          if (!vivo) return;
          marcar(false);
          setOutraJanela(true);
          pedir(false);
        });
    };
    pedirVez.current = pedir;
    pedir(false);
    // Não ganhou a vez logo de cara: outra janela está com ela.
    const t = setTimeout(() => { if (vivo && !ativoRef.current) setOutraJanela(true); }, 800);
    return () => { vivo = false; clearTimeout(t); soltar?.(); };
  }, []);

  const setEst = (v: typeof estado) => {
    estadoRef.current = v;
    setEstado(v);
  };

  // Dois jeitos de trabalhar (a POP-31 NÃO transmite peso negativo — ela só
  // manda o rótulo com peso positivo acima da carga mínima):
  //  A) Balança TARADA (campo TARA > 0): PESO L já é líquido → cobra o que vem.
  //     Marmita sem prato lê negativo e a balança silencia → pese a marmita
  //     EM CIMA de um prato (aí PESO L = marmita).
  //  B) Balança SEM tara: PESO L é o bruto → prato desconta a tara padrão do
  //     sistema; marmita (sem prato) cobra o bruto inteiro. Nunca fica negativo.
  //  Protocolos curtos (Prot F) mandam o peso com sinal mas SEM o valor da tara:
  //  aí a chave "balança tarada com o prato", nos ajustes, diz que a tara é a tara padrão.
  const netDe = (leitura: number, taraBal: number, marmita: boolean) => {
    const tarada = taraBal > 0.001 || balancaTaradaRef.current;
    const tara = taraBal > 0.001 ? taraBal : taraEmUso();
    if (tarada) return marmita ? Math.max(0, leitura + tara) : Math.max(0, leitura);
    return marmita ? Math.max(0, leitura) : Math.max(0, leitura - taraEmUso());
  };

  // Valor a partir do peso LÍQUIDO já resolvido.
  const valorDe = (liquido: number, soKgFlag: boolean) => {
    let valor = liquido * precoKg;
    let livre = false;
    if (!soKgFlag && buffetLivre > 0 && valor >= buffetLivre) {
      valor = buffetLivre;
      livre = true;
    }
    return { liquido, valor: Math.round(valor * 100) / 100, livre };
  };
  const calcValor = (leitura: number, soKgFlag: boolean) => valorDe(netDe(leitura, taraBalanca, soKgFlag), soKgFlag);

  const liq = netDe(pesoBruto, taraBalanca, soKg);
  const { valor: valorAtual } = calcValor(pesoBruto, soKg);

  // Volta pro próximo cliente: zera tudo, inclusive o modo marmita.
  // A última pesagem (capturaRef) NÃO é esquecida aqui de propósito: enquanto a
  // balança não zerar, o mesmo peso não pode virar comanda de novo (ver processar).
  function voltarAguardando() {
    if (resetRef.current) clearTimeout(resetRef.current);
    precisaZerar.current = false;
    refPeso.current = 0;
    estavelDesde.current = 0;
    soKgRef.current = false;
    setSoKg(false);
    setEst("aguardando");
  }

  async function capturar(bruto: number, taraConfirmada = false) {
    setEst("processando");
    // O que vai pro sistema é o peso LÍQUIDO já resolvido (marmita = leitura + tara).
    const liquido = Math.round(netDe(bruto, taraBalancaRef.current, soKgRef.current) * 1000) / 1000;
    // Pesando de novo: some nesta comanda em vez de abrir outra.
    const somarEm = alvoRef.current;
    // Balança sem tara? Só no modo "tarada com o prato", fora marmita/repesagem.
    if (balancaTaradaRef.current && !somarEm && !soKgRef.current && !taraConfirmada && taraOkDiaRef.current !== hojeSP()) {
      if (liquido >= PESO_SUSPEITO) {
        capturaRef.current = { bruto, liquido, ts: Date.now() };
        viuPratoSair.current = false;
        precisaZerar.current = true;
        setSuspeito(liquido);
        setEst("conferirTara");
        return;
      }
      if (liquido < PESO_PROVA_TARA) marcarTaraOk();
    }
    if (somarEm) {
      capturaRef.current = { bruto, liquido, ts: Date.now() };
      viuPratoSair.current = false;
      precisaZerar.current = true;
      await somarNaComanda(liquido, somarEm);
      return;
    }
    capturaRef.current = { bruto, liquido, ts: Date.now() };
    viuPratoSair.current = false;
    // Com o agente no PC: ele numera, IMPRIME NA HORA e sincroniza depois — o
    // cliente não espera a internet. Se o agente falhar, cai pro caminho pela nuvem.
    if (agenteRef.current) {
      const calc = valorDe(liquido, soKgRef.current);
      const ok = await capturarViaAgente({ peso: liquido, tara_balanca: taraBalancaRef.current, so_kg: soKgRef.current, valor: calc.valor, liquido: calc.liquido, livre: calc.livre, cupom });
      if (ok) return;
    }
    try {
      const r = await gerarComandaBuffetKiosk(liquido, soKgRef.current, taraBalancaRef.current);
      if (r.ok) {
        const res: Resultado = {
          id: r.id,
          numero: r.numero,
          valor: r.valor,
          liquido: r.liquido,
          peso: r.peso,
          tara: r.tara,
          livre: r.livre,
        };
        setResultado(res);
        setEst("resultado");
        // Imprime o cupom sozinho: pelo agente (térmica deste PC) ou, sem
        // agente, pelo navegador (silencioso com Chrome em --kiosk-printing).
        setTimeout(() => imprimirCupom(res), 400);
        // Fica em "retire o prato" até a balança zerar (sem temporizador: com
        // o prato ainda em cima, o reset por tempo gerava uma 2ª comanda).
        if (resetRef.current) clearTimeout(resetRef.current);
        precisaZerar.current = true;
      } else {
        // O sistema respondeu mas recusou (ex.: preço do livre não configurado):
        // mostra o motivo em vez de sumir com a pesagem em silêncio.
        setErro((r as { mensagem?: string }).mensagem || "Não consegui gerar a comanda. Chame alguém do caixa.");
        setTimeout(() => setErro(""), 8000);
        voltarAguardando();
      }
    } catch {
      // Sistema fora do ar (internet caiu) → fila offline do agente.
      const ok = await capturarViaAgente({ peso: liquido, tara_balanca: taraBalancaRef.current, so_kg: soKgRef.current });
      if (!ok) {
        // Nem o sistema nem o agente responderam: não some com a pesagem em silêncio.
        setErro("Sem conexão com o sistema. Chame alguém do caixa para pesar de novo.");
        setTimeout(() => setErro(""), 8000);
        voltarAguardando();
      }
    }
    // O modo marmita fica ligado até a marmita ser retirada (senão a conta do
    // "retire" muda no meio) — é desligado em voltarAguardando().
  }

  // ---------- agente da balança (programa no PC) ----------
  const [agente, setAgente] = useState(false);
  const agenteRef = useRef(false);
  const [filaAgente, setFilaAgente] = useState(0);

  // Impressão do cupom: com agente, sai na térmica deste PC (sem janela);
  // sem agente, cai no window.print (Chrome --kiosk-printing).
  const [erroImpressao, setErroImpressao] = useState<string | null>(null);
  const [configAberta, setConfigAberta] = useState(false);
  const [impressoras, setImpressoras] = useState<{ nome: string; padrao: boolean }[]>([]);
  const [impressoraCupom, setImpressoraCupom] = useState("");
  const [msgConfig, setMsgConfig] = useState<string | null>(null);
  const [modoImpressao, setModoImpressao] = useState<"escpos" | "pdf">("escpos");

  // ---------- voz (o quiosque avisa o cliente em voz alta) ----------
  const voz = useVoz();
  const falouRef = useRef("");
  // Fala o resultado UMA vez por comanda (todos os caminhos passam por aqui:
  // pesagem pelo agente, pesagem pela nuvem, buffet livre e virada de livre).
  useEffect(() => {
    if (estado !== "resultado" || !resultado) return;
    const chave = resultado.codigoOffline || resultado.id || String(resultado.numero);
    if (falouRef.current === chave) return;
    falouRef.current = chave;
    const partes: string[] = [];
    // "bufê" na fala: escrito "buffet" a voz do Windows lê em francês.
    if (resultado.viradaLivre) partes.push("Agora é bufê livre.");
    else if (resultado.livre) partes.push("Bufê livre.");
    if (resultado.codigoOffline) {
      // letra por letra, senão a voz lê "OFF-123456" de uma vez e ninguém entende
      partes.push(`Guarde o cupom. Código ${String(resultado.codigoOffline).split("").filter((c) => c !== "-").join(" ")}.`);
    } else if (resultado.numero > 0) {
      partes.push(`Comanda ${resultado.numero}.`);
    }
    if (resultado.valor > 0) partes.push(`${valorFalado(resultado.valor)}.`);
    partes.push(resultado.peso > 0 ? (soKgRef.current ? "Pode retirar sua marmita." : "Pode retirar seu prato.") : "Leve o cupom ao caixa.");
    voz.falar(partes.join(" "));
  }, [estado, resultado, voz]);
  // Aviso de erro também é falado, UMA vez por mensagem (o hook devolve um
  // objeto novo a cada render; sem essa trava a frase repetiria sem parar).
  const erroFaladoRef = useRef("");
  useEffect(() => {
    if (!erro) { erroFaladoRef.current = ""; return; }
    if (erroFaladoRef.current === erro) return;
    erroFaladoRef.current = erro;
    voz.falar(erro);
  }, [erro, voz]);
  async function alternarModo(m: "escpos" | "pdf") {
    setModoImpressao(m);
    try {
      await fetch(`${AGENTE_URL}/config`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ impressaoModo: m }) });
      setMsgConfig(m === "escpos" ? "✓ Impressão rápida ligada (direto na térmica)." : "✓ Impressão pelo PDF (modo antigo).");
    } catch { setMsgConfig("Agente não respondeu."); }
  }
  async function testeRapido() {
    setMsgConfig("Enviando teste rápido…");
    try {
      const r = await fetch(`${AGENTE_URL}/imprimir-teste`, { method: "POST", signal: AbortSignal.timeout(25000) });
      const j = await r.json();
      setMsgConfig(j.ok ? "✓ Teste rápido enviado — saiu na impressora?" : `Teste rápido falhou: ${j.erro}`);
    } catch { setMsgConfig("Agente não respondeu ao teste rápido (versão antiga?)."); }
  }
  // Diagnóstico da balança (o que o agente recebeu por último, cru).
  const [rawBal, setRawBal] = useState<{ raw: string; peso: number; tara: number; lendo: boolean; versao?: string } | null>(null);
  async function lerRaw() {
    try {
      const r = await fetch(`${AGENTE_URL}/raw`, { signal: AbortSignal.timeout(3000) });
      const j = await r.json();
      setRawBal({ raw: String(j.raw ?? ""), peso: Number(j.peso) || 0, tara: Number(j.tara) || 0, lendo: !!j.lendo, versao: j.versao });
    } catch {
      setRawBal(null);
    }
  }

  // "Virar livre": pessoa que pesou antes e voltou — passa o cupom no leitor
  // (ou digita o nº) e a comanda vira BUFFET LIVRE.
  const [virarAberto, setVirarAberto] = useState(false);
  const [numeroVirar, setNumeroVirar] = useState("");

  // PESAR DE NOVO: a pessoa voltou ao buffet. Enquanto isto tem valor, a
  // próxima pesagem SOMA nesta comanda em vez de abrir outra.
  const [repesarAberto, setRepesarAberto] = useState(false);
  const [numeroRepesar, setNumeroRepesar] = useState("");
  const [alvo, setAlvo] = useState<{ id: string; numero: number; peso: number; valor: number } | null>(null);
  const alvoRef = useRef<typeof alvo>(null);
  useEffect(() => { alvoRef.current = alvo; }, [alvo]);
  // O leitor de QR é global (age como teclado) e por isso lê por fora do
  // React: precisa saber, por referência, se a tela está em "voltei ao buffet".
  const repesarAbertoRef = useRef(false);
  useEffect(() => { repesarAbertoRef.current = repesarAberto; }, [repesarAberto]);

  /** Confere a comanda ANTES de pedir o prato: se ela não existe, ou já
   *  fechou, ou já é livre, a pessoa descobre agora e não depois de pesar. */
  async function escolherAlvo(txt: string) {
    if (virando) return;
    setVirando(true);
    setErro("");
    try {
      const r = await buscarComandaBalancaKiosk(txt);
      if (!r.ok) { setErro(r.mensagem); setTimeout(() => setErro(""), 5000); return; }
      if (r.livre) {
        setErro(`Comanda ${r.numero} já é BUFFET LIVRE — pode servir à vontade.`);
        setTimeout(() => setErro(""), 6000);
        setRepesarAberto(false);
        setNumeroRepesar("");
        return;
      }
      setAlvo({ id: r.id, numero: r.numero, peso: r.peso, valor: r.valor });
      setRepesarAberto(false);
      setNumeroRepesar("");
    } catch {
      setErro("Sem conexão com o sistema.");
      setTimeout(() => setErro(""), 5000);
    } finally {
      setVirando(false);
    }
  }

  /** A segunda pesagem, somada na comanda escolhida. Sempre pelo sistema: só
   *  ele sabe o que já está lançado ali. */
  async function somarNaComanda(liquido: number, alvoAtual: { id: string; numero: number; peso: number; valor: number }) {
    setEst("processando");
    try {
      const r = await repesarKiosk(alvoAtual.id, liquido, taraBalancaRef.current);
      if (r.ok) {
        setAlvo(null);
        concluir({
          id: r.id, numero: r.numero, valor: r.valor, liquido: r.liquido,
          peso: r.peso, tara: 0, livre: r.livre,
          somou: { antes: r.antes.peso, desta: r.desta },
        });
      } else {
        setErro(r.mensagem);
        setTimeout(() => setErro(""), 8000);
        setAlvo(null);
        voltarAguardando();
      }
    } catch {
      // Sem internet não dá pra somar: só o sistema sabe o que já tem na
      // comanda. Recusar é melhor do que abrir uma segunda comanda escondida.
      setErro("Sem conexão: não consegui somar. Chame alguém do caixa.");
      setTimeout(() => setErro(""), 8000);
      setAlvo(null);
      voltarAguardando();
    }
  }
  const [virando, setVirando] = useState(false);
  async function virarPorNumero() {
    // Leitor QR com o campo focado digita a URL inteira aqui: pega o id dela.
    const uuid = numeroVirar.match(/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i);
    if (uuid) { setNumeroVirar(""); void virarLivre(uuid[1]); return; }
    const n = Number(numeroVirar.replace(/\D/g, ""));
    if (!n || virando) return;
    setVirando(true);
    setErro("");
    try {
      const r = await virarLivrePorNumeroKiosk(n);
      if (r.ok) {
        setVirarAberto(false);
        setNumeroVirar("");
        concluir({ id: r.id, numero: r.numero, valor: r.valor, liquido: 0, peso: 0, tara: 0, livre: true, viradaLivre: true, antes: r.antes });
      } else {
        setErro(r.mensagem ?? "Não deu certo. Confira a internet e tente de novo.");
        setTimeout(() => setErro(""), 5000);
      }
    } catch {
      setErro("Sem conexão com o sistema.");
      setTimeout(() => setErro(""), 5000);
    } finally {
      setVirando(false);
    }
  }

  async function imprimirCupom(r: Resultado | null) {
    if (!r) return;
    if (!agenteRef.current) { try { window.print(); } catch {} return; }
    setErroImpressao(null);
    try {
      const res = await fetch(`${AGENTE_URL}/imprimir`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...cupom, ...r }),
        signal: AbortSignal.timeout(20000),
      });
      const j = await res.json();
      if (!j.ok) setErroImpressao(j.erro || "falha ao imprimir");
    } catch {
      setErroImpressao("o agente não respondeu");
    }
  }
  async function abrirConfig() {
    setConfigAberta(true);
    setMsgConfig(null);
    lerRaw();
    try {
      const r = await fetch(`${AGENTE_URL}/impressoras`, { signal: AbortSignal.timeout(20000) });
      const j = await r.json();
      setImpressoras(j.impressoras ?? []);
      setImpressoraCupom(j.atual ?? "");
      if (j.modo === "escpos" || j.modo === "pdf") setModoImpressao(j.modo);
    } catch {
      setMsgConfig("Não consegui listar as impressoras (agente não respondeu).");
    }
  }
  async function escolherImpressora(nome: string) {
    setImpressoraCupom(nome);
    try {
      await fetch(`${AGENTE_URL}/config`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ impressoraCupom: nome }) });
      setMsgConfig(`✓ Cupom vai sair em "${nome || "impressora padrão do Windows"}"`);
    } catch {
      setMsgConfig("Não consegui salvar.");
    }
  }
  function testarImpressora() {
    setMsgConfig("Imprimindo teste…");
    imprimirCupom({ id: "", numero: 0, valor: 0, liquido: 0, peso: 0, tara: 0, livre: false, codigoOffline: "TESTE" }).then(() => setMsgConfig("Teste enviado — saiu na impressora?"));
  }

  // Procura o agente local: se existir, ele vira a fonte do peso (nada de
  // Web Serial) e a tela pula direto pro atendimento.
  useEffect(() => {
    let vivo = true;
    let timer: ReturnType<typeof setTimeout>;
    async function tick() {
      try {
        const r = await fetch(`${AGENTE_URL}/peso`, { signal: AbortSignal.timeout(1200) });
        const j = await r.json();
        if (!vivo) return;
        if (!agenteRef.current) {
          agenteRef.current = true;
          setAgente(true);
          if (estadoRef.current === "conectar") setEst("aguardando");
        }
        setFilaAgente(Number(j.fila) || 0);
          // O agente conta quanto tempo a balança ficou muda entre uma leitura e
          // outra. Parada longa = tiraram o prato (a POP-31 cala no negativo),
          // mesmo que o próximo cliente já tenha posto o dele.
          if (Number(j.parada) > PARADA_PRATO_MS) viuPratoSair.current = true;
        if (j.lendo) {
          silencioDesde.current = 0;
          setDiag((d) => ({ bytes: d.bytes + 1, raw: "via agente" }));
          taraBalancaRef.current = Number(j.tara) || 0;
          setTaraBalanca(Number(j.tara) || 0);
          processar(Number(j.peso) || 0);
        } else {
          // Balança MUDA: no protocolo de rótulo ela para de transmitir quando o
          // peso fica negativo (prato tirado com tara feita). Silêncio de ~2s na
          // tela "retire" = prato saiu → libera o próximo cliente (antes travava).
          const agora = Date.now();
          // A POP-31 cala quando o peso fica negativo: silêncio já é sinal de
          // que tiraram o prato, mesmo antes dos 2 s que liberam a tela.
          viuPratoSair.current = true;
          if (!silencioDesde.current) silencioDesde.current = agora;
          else if (agora - silencioDesde.current > MUDA_MS) {
            const est = estadoRef.current;
            if (est === "resultado") voltarAguardando();
            else if (est === "pesando") { refPeso.current = 0; estavelDesde.current = 0; setPesoBruto(0); setEst("aguardando"); }
          }
        }
      } catch {
        if (vivo && agenteRef.current) { agenteRef.current = false; setAgente(false); }
      }
      if (vivo) timer = setTimeout(tick, 400);
    }
    tick();
    return () => { vivo = false; clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sem internet no sistema? Manda pro agente: ele cria a comanda (se ele
  // tiver conexão) ou guarda na fila offline e devolve um código local.
  async function capturarViaAgente(payload: { peso?: number; tara_balanca?: number; so_kg?: boolean; livre_direto?: boolean; valor?: number; liquido?: number; livre?: boolean; cupom?: typeof cupom }): Promise<boolean> {
    try {
      const r = await fetch(`${AGENTE_URL}/pesagem`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(12000),
      });
      const j = await r.json();
      if (!j.ok) return false;
      if (j.offline) {
        const bruto = Number(payload.peso) || 0; // já é o líquido resolvido
        const { liquido, valor, livre } = payload.livre_direto
          ? { liquido: 0, valor: buffetLivre, livre: true }
          : valorDe(bruto, !!payload.so_kg);
        concluir({ id: "", numero: 0, valor, liquido, peso: bruto, tara: Number(payload.tara_balanca) || 0, livre, codigoOffline: String(j.codigo || "OFF") });
      } else {
        concluir({ id: j.id, numero: j.numero, valor: j.valor, liquido: j.liquido, peso: j.peso, tara: j.tara, livre: j.livre }, j.impresso === "agente");
      }
      return true;
    } catch {
      return false;
    }
  }

  // Fecha um resultado (livre direto ou virada de livre): mostra, imprime, agenda o reset.
  function concluir(r: Resultado, jaImpresso = false) {
    setResultado(r);
    setEst("resultado");
    if (!jaImpresso) setTimeout(() => imprimirCupom(r), 400);
    if (resetRef.current) clearTimeout(resetRef.current);
    if (r.peso > 0) {
      // Pesou: espera a balança zerar (prato retirado).
      precisaZerar.current = true;
    } else {
      // Livre direto / virada de livre (sem prato na balança): volta por tempo.
      resetRef.current = setTimeout(() => {
        refPeso.current = 0;
        estavelDesde.current = 0;
        setPesoBruto(0);
        setEst("aguardando");
      }, RESET_MS);
    }
  }

  // Botão touch: BUFFET LIVRE direto (sem pesar) — imprime na hora.
  async function livreDireto() {
    if (estadoRef.current === "processando") return;
    setEst("processando");
    // Igual à pesagem: com o agente no PC é ELE quem numera (a partir do 200) e
    // imprime na hora; sem agente, cai pro caminho pela nuvem.
    if (agenteRef.current && buffetLivre > 0) {
      const ok = await capturarViaAgente({ livre_direto: true, peso: 0, tara_balanca: 0, valor: buffetLivre, liquido: 0, livre: true, cupom });
      if (ok) return;
    }
    try {
      const r = await gerarComandaLivreKiosk();
      if (r.ok) concluir({ id: r.id, numero: r.numero, valor: r.valor, liquido: 0, peso: 0, tara: 0, livre: true });
      else { setErro(r.mensagem ?? ""); setEst("aguardando"); setTimeout(() => setErro(""), 4000); }
    } catch {
      const ok = await capturarViaAgente({ livre_direto: true });
      if (!ok) setEst("aguardando");
    }
  }

  // Leitor QR (age como teclado): comanda pesada vira LIVRE (substitui o valor).
  async function virarLivre(comandaId: string) {
    if (estadoRef.current === "processando") return;
    setEst("processando");
    try {
      const r = await virarLivreKiosk(comandaId);
      if (r.ok) { setVirarAberto(false); concluir({ id: r.id, numero: r.numero, valor: r.valor, liquido: 0, peso: 0, tara: 0, livre: true, viradaLivre: true, antes: r.antes }); }
      else { setErro(r.mensagem ?? "Não deu certo. Confira a internet e tente de novo."); setEst("aguardando"); setTimeout(() => setErro(""), 5000); }
    } catch {
      setEst("aguardando");
    }
  }

  // Captura o QR lido pelo leitor USB: rajada de teclas rápidas terminando em
  // Enter. Extrai o id da comanda da URL do cupom.
  const qrBuf = useRef({ txt: "", ts: 0 });
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement | null)?.tagName === "INPUT") return;
      if (!ativoRef.current) return; // o leitor QR também é da janela que pesa
      const agora = Date.now();
      if (agora - qrBuf.current.ts > 120) qrBuf.current.txt = "";
      qrBuf.current.ts = agora;
      if (e.key === "Enter") {
        const m =
          qrBuf.current.txt.match(/comandas\/([0-9a-f-]{36})/i) ||
          qrBuf.current.txt.match(/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i);
        // Mesmo cupom, dois destinos: no modo "voltei ao buffet" o QR escolhe
        // a comanda pra SOMAR; fora dele, continua virando livre como antes.
        // Sem esta separação, quem passasse o cupom pra somar acabaria
        // virando livre — e pagando o teto sem querer.
        if (m) {
          if (repesarAbertoRef.current) void escolherAlvo(m[1]);
          else void virarLivre(m[1]);
        }
        qrBuf.current.txt = "";
      } else if (e.key.length === 1) {
        qrBuf.current.txt += e.key;
      }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Processa cada leitura de peso (máquina de estados).
  function processar(bruto: number) {
    if (!ativoRef.current) return; // outra janela é quem pesa
    setPesoBruto(bruto);
    const agora = Date.now();
    if (Math.abs(bruto - refPeso.current) > TOL_ESTAVEL) {
      refPeso.current = bruto;
      estavelDesde.current = agora;
    }
    const liquido = netDe(bruto, taraBalancaRef.current, soKgRef.current);
    const est = estadoRef.current;
    if (est === "processando" || est === "conferirTara" || est === "tarando") return;
    if (est === "resultado") {
      // Retirou o prato/marmita? Líquido zerou OU a leitura crua caiu pelo menos
      // o peso capturado (cobre a marmita, que a balança lê negativo com a tara).
      const cap = capturaRef.current;
      const removido = liquido <= LIMIAR || (!!cap && bruto <= cap.bruto - cap.liquido + LIMIAR);
      if (removido) { capturaRef.current = null; voltarAguardando(); return; } // → próximo cliente
      // Pesou menos do que o prato pesado agora há pouco: alguma coisa saiu.
      if (cap && bruto < cap.bruto - NOVO_PRATO_DIF) viuPratoSair.current = true;
      // Ninguém viu o zero, mas a balança MEXEU depois da pesagem e parou de
      // novo num peso diferente: é o prato do cliente seguinte, que entrou
      // antes de a balança conseguir ler o zero. Libera e pesa.
      //
      // O "mexeu depois da pesagem" (estavelDesde > cap.ts) é o que separa isso
      // de um prato parado; a diferença de peso descarta um esbarrão, que volta
      // pro mesmo valor e geraria comanda repetida.
      // Se o prato SAIU (parada da balança, silêncio ou leitura menor) e agora
      // há um peso parado na balança, é o prato do próximo cliente. Sem esse
      // sinal não libera: pode ser o mesmo cliente pondo mais comida, e aí
      // outra comanda seria cobrar duas vezes.
      //
      // E mais duas condições, senão saía comanda em dobro: o peso parado tem
      // de ser OUTRO (mais de 30 g de diferença do capturado) e a balança tem
      // de ter mexido DEPOIS da pesagem. Um "prato saiu" falso — a balança cala
      // um instante enquanto o cupom imprime — liberava o mesmo prato parado, e
      // ele era pesado de novo: duas comandas iguais, números seguidos.
      const outroPeso = !!cap && Math.abs(bruto - cap.bruto) > NOVO_PRATO_DIF;
      const mexeuDepois = !!cap && estavelDesde.current > cap.ts;
      if (viuPratoSair.current && outroPeso && mexeuDepois && agora - estavelDesde.current >= NOVO_PRATO_MS) {
        voltarAguardando();
      }
      return;
    }
    if (liquido <= LIMIAR) {
      capturaRef.current = null; // zerou: a pesagem anterior acabou de verdade
      precisaZerar.current = false;
      if (est !== "aguardando") setEst("aguardando");
      return;
    }
    // Ainda é o prato da pesagem anterior (a balança não zerou): não pesa de novo.
    if (precisaZerar.current) return;
    // Mesmo peso da última pesagem sem a balança ter zerado no meio: é o mesmo
    // prato, seja por que caminho a tela tenha voltado. Espera zerar.
    if (capturaRef.current && Math.abs(bruto - capturaRef.current.bruto) <= NOVO_PRATO_DIF) return;
    // Tem prato com comida.
    if (est !== "pesando") {
      setEst("pesando");
      estavelDesde.current = agora;
      return;
    }
    // Estabilizou? → fecha a comanda.
    if (agora - estavelDesde.current >= ESTAVEL_MS) {
      capturar(bruto);
    }
  }

  async function conectar() {
    setErro("");
    const serial = (navigator as any).serial;
    if (!serial) {
      setErro("Abra no Google Chrome do PC (a leitura da balança não funciona no celular).");
      return;
    }
    try {
      const port = await serial.requestPort();
      await port.open({ baudRate: 9600, dataBits: 8, stopBits: 1, parity: "none", flowControl: "none" });
      try {
        await port.setSignals({ dataTerminalReady: true, requestToSend: true });
      } catch {}
      portRef.current = port;
      setEst("aguardando");
      lerLoop(port);
      if (pollRef.current) clearInterval(pollRef.current);
      pollRef.current = setInterval(() => enviarEnq().catch(() => {}), 500);
    } catch (e: any) {
      setErro("Não conectou: " + (e?.message || String(e)));
    }
  }

  async function enviarEnq() {
    const writer = portRef.current?.writable?.getWriter();
    if (!writer) return;
    try {
      await writer.write(new Uint8Array([0x05]));
    } finally {
      writer.releaseLock();
    }
  }

  async function lerLoop(port: any) {
    const decoder = new TextDecoder();
    let buf = "";
    try {
      const reader = port.readable.getReader();
      readerRef.current = reader;
      let tot = 0;
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        tot += value?.length ?? 0;
        buf += decoder.decode(value, { stream: true });
        if (buf.length > 800) buf = buf.slice(-800);
        setDiag({ bytes: tot, raw: buf.slice(-120) });
        // Tara feita na própria balança (campo TARA do rótulo).
        // Sinal negativo antes ou depois do número ("-0.180", "- 0,180", "0.180-").
        const numDe = (mm: RegExpMatchArray) => {
          const v = parseFloat(String(mm[2]).replace(",", "."));
          return mm[1] || mm[3] ? -v : v;
        };
        const t = [...buf.matchAll(/TARA\s*[:=]?\s*([-−]?)\s*(\d+[.,]\d+)()/gi)];
        if (t.length) {
          const tb = numDe(t[t.length - 1]);
          taraBalancaRef.current = tb;
          setTaraBalanca(tb);
        }
        const m = [...buf.matchAll(/PESO\s*L\s*[:=]?\s*([-−]?)\s*(\d+[.,]\d+)\s*(?:kg)?\s*([-−]?)/gi)];
        if (m.length) processar(numDe(m[m.length - 1]));
      }
    } catch {
      /* leitura cancelada */
    }
  }

  // Aviso da tara: "está tarada, pode cobrar" ou "vou tarar e pesar de novo".
  function taraConfirmadaCobrar() {
    marcarTaraOk();
    const cap = capturaRef.current;
    if (cap) void capturar(cap.bruto, true);
    else voltarAguardando();
  }
  // Pausa as pesagens enquanto tara (senão o prato vazio em cima da balança,
  // antes de apertar TARA, virava comanda). Volta no "Pronto, tarei".
  function vouTararAgora() {
    setEst("tarando");
  }
  function tarei() {
    voltarAguardando();
  }

  // ---- UI ----
  const badge =
    estado === "resultado"
      ? "bg-green-500 text-white"
      : estado === "pesando" || estado === "processando"
        ? "bg-orange-500 text-marca-sobre-primaria"
        : "bg-marca-escuro text-white shadow-md";

  // Esta janela não tem a vez: cobre a tela inteira (nada de tocar em Buffet
  // livre, pesar ou ler QR aqui) e diz o que fazer.
  if (!ativo && outraJanela) {
    return (
      <div className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-6 bg-[color-mix(in_srgb,var(--marca-primaria)_8%,white)] px-10 text-center text-marca-escuro">
        <Icone nome="alerta" tamanho={72} className="text-orange-500" />
        <p className="text-[clamp(1.75rem,5vw,3.5rem)] font-black leading-tight">O quiosque já está aberto em outra janela</p>
        <p className="max-w-3xl text-[clamp(1.1rem,2.6vw,1.75rem)] text-marca-escuro/70">
          Só uma janela pesa, senão sai comanda em dobro. Feche esta janela (Alt+F4) e use a outra, ou toque abaixo para pesar por aqui.
        </p>
        <button
          onClick={() => pedirVez.current(true)}
          className="rounded-controle bg-primaria px-10 py-4 text-2xl font-bold text-marca-sobre-primaria hover:brightness-110"
        >
          Usar esta janela
        </button>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex flex-col overflow-hidden bg-[color-mix(in_srgb,var(--marca-primaria)_8%,white)] text-marca-escuro">
      {/* topo */}
      <div className="flex shrink-0 items-center justify-between px-8 py-[clamp(0.5rem,2vh,1.25rem)]">
        <div className="flex items-center gap-[clamp(0.75rem,2vw,1.5rem)]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={logoUrl} alt={cupom.nome} className="h-[clamp(5rem,20vh,14rem)] w-auto" />
          <div>
            <p className="text-[clamp(1.4rem,4vw,3rem)] font-black leading-tight text-marca-escuro">{cupom.nome}</p>
            <p className="text-[clamp(0.8rem,1.8vw,1.2rem)] text-marca-escuro/50">Autoatendimento · pese o prato e pegue seu cupom</p>
          </div>
        </div>
        <div className="flex items-center gap-6">
          {agente && (
            <button onClick={abrirConfig} className="text-marca-escuro/40 hover:text-marca-escuro/80"><Icone nome="ajustes" tamanho={30} titulo="Impressora do cupom" /></button>
          )}
          <Link
            href="/salao/balanca"
            className="text-4xl text-marca-escuro/40 hover:text-marca-escuro/80"
            title="Sair do modo quiosque"
          >
            ✕
          </Link>
        </div>
      </div>

      {configAberta && (
        <Janela onFechar={() => setConfigAberta(false)} fundoFecha camada="z-[60]" escuro="bg-black/70">
          <div className="w-full max-w-xl rounded-cartao bg-white p-6 text-marca-escuro shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <h2 className="mb-1 flex items-center gap-2 text-2xl font-bold"><Icone nome="imprimir" tamanho={22} /> Impressora do cupom</h2>
            <p className="mb-4 text-sm text-marca-escuro/60">Impressoras deste PC (o agente imprime direto, sem janela).</p>
            <div className="max-h-72 space-y-2 overflow-y-auto">
              <button
                onClick={() => escolherImpressora("")}
                className={`block w-full rounded-controle border px-4 py-3 text-left text-lg ${impressoraCupom === "" ? "border-orange-500 bg-orange-500/30" : "border-marca-escuro/15 hover:bg-marca-escuro/5"}`}
              >
                Padrão do Windows
              </button>
              {impressoras.map((p) => (
                <button
                  key={p.nome}
                  onClick={() => escolherImpressora(p.nome)}
                  className={`block w-full rounded-controle border px-4 py-3 text-left text-lg ${impressoraCupom === p.nome ? "border-orange-500 bg-orange-500/30" : "border-marca-escuro/15 hover:bg-marca-escuro/5"}`}
                >
                  {p.nome}{p.padrao ? <span className="ml-2 text-xs text-marca-escuro/50">(padrão)</span> : null}
                </button>
              ))}
              {impressoras.length === 0 && !msgConfig && <p className="text-marca-escuro/50">Procurando impressoras…</p>}
            </div>
            {msgConfig && <p role="status" className="mt-3 text-sm text-orange-500">{msgConfig}</p>}
            {/* Voz do quiosque */}
            <div className="mt-4 rounded-controle border border-marca-escuro/15 p-3 text-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-semibold"><Icone nome="som" tamanho={16} /> Falar com o cliente</span>
                <button
                  onClick={() => voz.alternar(!voz.ligada)}
                  disabled={!voz.suportada}
                  className={`rounded-controle border px-3 py-2 font-semibold ${voz.ligada ? "border-orange-500 bg-orange-500/30" : "border-marca-escuro/15"} disabled:opacity-40`}
                >
                  {voz.ligada ? "Ligada" : "Desligada"}
                </button>
              </div>
              {voz.suportada ? (
                <>
                  <p className="mt-1 text-xs text-marca-escuro/60">
                    Ao fechar a comanda o quiosque fala o número, o valor e &quot;pode retirar seu prato&quot;. Precisa de caixa de som ligada no PC.
                  </p>
                  {voz.vozes.length > 0 && (
                    <select
                      value={voz.vozNome}
                      onChange={(e) => voz.trocarVoz(e.target.value)}
                      className="mt-2 w-full rounded-controle border border-marca-escuro/15 bg-white px-3 py-2 text-sm"
                    >
                      <option value="">Voz do Windows (automática)</option>
                      {voz.vozes.map((v) => (
                        <option key={v.nome} value={v.nome}>{v.nome} ({v.idioma})</option>
                      ))}
                    </select>
                  )}
                  <button
                    onClick={() => voz.falar("Comanda 246. 36 reais e 44 centavos. Pode retirar seu prato.", true)}
                    className="mt-2 w-full rounded-controle border border-marca-escuro/20 py-2 text-sm hover:bg-marca-escuro/5"
                  >
                    <Icone nome="som" tamanho={15} className="mr-1.5" /> Testar a voz
                  </button>
                </>
              ) : (
                <p className="mt-1 text-xs text-marca-escuro/60">Este navegador não tem voz. Use o Chrome.</p>
              )}
            </div>
            {/* Modo de impressão: rápido (ESC/POS) ou PDF */}
            <div className="mt-4 rounded-controle border border-marca-escuro/15 p-3 text-sm">
              <p className="mb-2 font-semibold">Como imprimir o cupom</p>
              <div className="flex gap-2">
                <button onClick={() => alternarModo("escpos")} className={`flex-1 rounded-controle border px-3 py-2 ${modoImpressao === "escpos" ? "border-orange-500 bg-orange-500/30" : "border-marca-escuro/15"}`}><span className="inline-flex items-center justify-center gap-1.5"><Icone nome="rapido" tamanho={14} /> Rápido (direto na térmica)</span></button>
                <button onClick={() => alternarModo("pdf")} className={`flex-1 rounded-controle border px-3 py-2 ${modoImpressao === "pdf" ? "border-orange-500 bg-orange-500/30" : "border-marca-escuro/15"}`}><span className="inline-flex items-center justify-center gap-1.5"><Icone nome="lento" tamanho={14} /> PDF (modo antigo)</span></button>
              </div>
              <p className="mt-2 text-xs text-marca-escuro/60">O rápido sai em menos de 1 s. Se a impressora não entender (cupom em branco ou símbolos), volte pro PDF e me avise.</p>
            </div>
            {/* Como a balança está sendo usada (tara) */}
            <label className="mt-4 flex items-start gap-2 rounded-controle border border-marca-escuro/15 p-3 text-sm">
              <input type="checkbox" checked={balancaTarada} onChange={(e) => definirBalancaTarada(e.target.checked)} className="mt-1 h-5 w-5" />
              <span>
                <b>A balança está tarada com o prato</b> (apertaram T com o prato em cima).
                <span className="block text-xs text-marca-escuro/60">
                  Marcado: o peso que ela manda já é líquido e a marmita = leitura + tara do prato.
                  Desmarcado: o prato desconta a tara do prato e a marmita cobra o peso inteiro.
                </span>
              </span>
            </label>
            {/* Tara do prato: aprendida da balança vazia (leitura negativa = −tara) */}
            <div className="mt-2 rounded-controle border border-marca-escuro/15 p-3 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  Tara do prato em uso: <b>{(taraPrato ?? taraPadrao).toFixed(3).replace(".", ",")} kg</b>
                  <span className="ml-1 text-xs text-marca-escuro/50">{taraPrato ? "(aprendida da balança)" : "(tara padrão do sistema)"}</span>
                </span>
                <div className="flex gap-2">
                  <button
                    onClick={() => definirTaraPrato(Math.round(-pesoBruto * 1000) / 1000)}
                    disabled={!(pesoBruto < -0.02)}
                    title="Com a balança tarada e VAZIA, a leitura negativa é exatamente o peso do prato"
                    className="rounded-controle bg-marca-escuro px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-30"
                  >
                    Balança vazia agora → usar {pesoBruto < -0.02 ? (-pesoBruto).toFixed(3).replace(".", ",") : "…"} kg
                  </button>
                  {taraPrato && (
                    <button onClick={() => definirTaraPrato(null)} className="rounded-controle border border-marca-escuro/20 px-3 py-1.5 text-xs">
                      voltar à padrão
                    </button>
                  )}
                </div>
              </div>
              <p className="mt-1 text-xs text-marca-escuro/50">Leitura agora: {pesoBruto.toFixed(3).replace(".", ",")} kg. Tire tudo da balança (tarada) e clique no botão.</p>
            </div>
            {/* Diagnóstico da balança: leitura crua que chegou no agente */}
            <div className="mt-4 rounded-controle border border-marca-escuro/15 bg-[color-mix(in_srgb,var(--marca-primaria)_8%,white)] p-3 text-xs">
              <div className="mb-1 flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 font-semibold"><Icone nome="balanca" tamanho={16} /> Balança (o que o agente recebeu por último)</span>
                <button onClick={lerRaw} className="rounded-controle border border-marca-escuro/20 px-2 py-0.5">atualizar</button>
              </div>
              {rawBal ? (
                <>
                  <div className="text-marca-escuro/70">
                    peso lido: <b>{rawBal.peso.toFixed(3).replace(".", ",")}</b> · tara: <b>{rawBal.tara.toFixed(3).replace(".", ",")}</b> · {rawBal.lendo ? "respondendo ✓" : "sem resposta"}{rawBal.versao ? ` · agente ${rawBal.versao}` : ""}
                  </div>
                  <pre className="mt-1 max-h-24 overflow-auto whitespace-pre-wrap break-all rounded bg-white p-2 font-mono text-[10px] text-marca-escuro/80">{rawBal.raw || "(nada recebido ainda)"}</pre>
                </>
              ) : (
                <p className="text-marca-escuro/50">Agente sem a função de diagnóstico (versão antiga) ou não respondeu.</p>
              )}
            </div>
            <div className="mt-5 flex gap-3">
              <button onClick={testarImpressora} className="flex-1 rounded-controle border border-marca-escuro/20 py-3 text-lg hover:bg-marca-escuro/5"><span className="inline-flex items-center justify-center gap-2"><Icone nome="cupom" tamanho={18} /> Imprimir teste</span></button>
              <button onClick={testeRapido} className="flex-1 rounded-controle border border-marca-escuro/20 py-3 text-lg hover:bg-marca-escuro/5"><span className="inline-flex items-center justify-center gap-2"><Icone nome="rapido" tamanho={18} /> Teste rápido</span></button>
              <button onClick={() => setConfigAberta(false)} className="flex-1 rounded-controle bg-primaria py-3 text-lg font-bold">Fechar</button>
            </div>
          </div>
        </Janela>
      )}

      {/* PESAR DE NOVO: escolhe a comanda ANTES de pesar. Mesmo teclado do
          "virar livre", porque o quiosque é touch e não abre teclado sozinho. */}
      {repesarAberto && (
        <Janela onFechar={() => setRepesarAberto(false)} fundoFecha camada="z-[60]" escuro="bg-black/60">
          <div className="w-full max-w-2xl rounded-cartao bg-white p-8 text-center text-marca-escuro shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <h2 className="text-[clamp(1.5rem,4vw,2.5rem)] font-black text-marca-escuro"><span className="inline-flex items-center justify-center gap-3"><Icone nome="balanca" tamanho={28} /> Voltei ao buffet</span></h2>
            <p className="mt-2 text-[clamp(1rem,2.5vw,1.5rem)] text-marca-escuro/80">
              Passe o <b>QR do seu cupom</b> no leitor, ou digite o número. O prato novo <b>soma</b> na sua comanda.
            </p>
            <div className="mx-auto mt-4 flex max-w-xs justify-center">
              <input aria-label="Nº"
                autoFocus
                inputMode="none"
                value={numeroRepesar}
                onChange={(e) => setNumeroRepesar(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") void escolherAlvo(numeroRepesar); }}
                placeholder="Nº"
                className="w-full rounded-cartao border-2 border-marca-escuro/20 px-4 py-3 text-center text-4xl font-black tabular-nums focus:border-orange-500"
              />
            </div>
            <div className="mx-auto mt-3 grid max-w-xs grid-cols-3 gap-2">
              {["1", "2", "3", "4", "5", "6", "7", "8", "9", "⌫", "0", "OK"].map((t) => (
                <button
                  key={t}
                  type="button"
                  disabled={virando || (t === "OK" && !numeroRepesar.replace(/\D/g, ""))}
                  onClick={() => {
                    if (t === "OK") { void escolherAlvo(numeroRepesar); return; }
                    if (t === "⌫") { setNumeroRepesar((v) => v.slice(0, -1)); return; }
                    setNumeroRepesar((v) => (v.replace(/\D/g, "") + t).slice(0, 5));
                  }}
                  className="rounded-cartao border-2 border-marca-escuro/15 bg-white py-4 text-2xl font-black active:bg-marca-escuro/10 disabled:opacity-40"
                >
                  {t}
                </button>
              ))}
            </div>
            {erro && <p role="alert" className="mt-4 text-lg font-bold text-urgente-texto">{erro}</p>}
            <button onClick={() => setRepesarAberto(false)} className="btn-secundario mt-6 min-h-14 px-8 text-lg">Cancelar</button>
          </div>
        </Janela>
      )}

      {virarAberto && (
        <Janela onFechar={() => setVirarAberto(false)} fundoFecha camada="z-[60]" escuro="bg-black/60">
          <div className="w-full max-w-2xl rounded-cartao bg-white p-8 text-center text-marca-escuro shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <h2 className="text-[clamp(1.5rem,4vw,2.5rem)] font-black text-orange-500"><span className="inline-flex items-center justify-center gap-3"><Icone nome="atualizar" tamanho={28} /> Virar buffet livre</span></h2>
            <p className="mt-2 text-[clamp(1rem,2.5vw,1.5rem)] text-marca-escuro/80">
              Passe o <b>QR do seu cupom</b> no leitor. A comanda pesada vira <b>BUFFET LIVRE ({moeda(buffetLivre)})</b> e sai um cupom novo.
            </p>
            <p className="mt-4 mb-2 text-base text-marca-escuro/60">Ou digite o <b>número da comanda</b> que está no cupom:</p>
            <div className="mx-auto flex max-w-xs justify-center">
              <input aria-label="Nº"
                autoFocus
                inputMode="none"
                value={numeroVirar}
                onChange={(e) => setNumeroVirar(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") virarPorNumero(); }}
                placeholder="Nº"
                className="w-full rounded-cartao border-2 border-marca-escuro/20 px-4 py-3 text-center text-4xl font-black tabular-nums focus:border-orange-500"
              />
            </div>
            {/* teclado na tela: o PC do quiosque é touch e não abre teclado sozinho */}
            <div className="mx-auto mt-3 grid max-w-xs grid-cols-3 gap-2">
              {["1", "2", "3", "4", "5", "6", "7", "8", "9", "⌫", "0", "OK"].map((t) => (
                <button
                  key={t}
                  type="button"
                  disabled={virando || (t === "OK" && !numeroVirar.replace(/\D/g, ""))}
                  onClick={() => {
                    if (t === "OK") { void virarPorNumero(); return; }
                    if (t === "⌫") { setNumeroVirar((v) => v.slice(0, -1)); return; }
                    setNumeroVirar((v) => (v.replace(/\D/g, "") + t).slice(0, 5));
                  }}
                  className={`rounded-cartao py-4 text-3xl font-black active:brightness-90 disabled:opacity-40 ${
                    t === "OK" ? "bg-orange-500 text-marca-sobre-primaria" : t === "⌫" ? "bg-marca-escuro/10 text-marca-escuro" : "border-2 border-marca-escuro/15 bg-white text-marca-escuro"
                  }`}
                >
                  {t === "OK" && virando ? "..." : t}
                </button>
              ))}
            </div>
            {erro && <p role="alert" className="mt-3 text-lg text-urgente-texto">{erro}</p>}
            <button onClick={() => setVirarAberto(false)} className="btn-secundario mt-6 min-h-14 px-8 text-lg">Cancelar</button>
          </div>
        </Janela>
      )}

      {estado === "conectar" ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-8 px-6 text-center">
          <p className="max-w-2xl text-[clamp(1.25rem,4vw,2.5rem)] font-medium text-marca-escuro/80">
            Modo balança / autoatendimento
          </p>
          <button
            onClick={conectar}
            className="rounded-cartao bg-primaria px-[clamp(2rem,7vw,4rem)] py-[clamp(1rem,3vh,2rem)] text-[clamp(1.25rem,4vw,2.5rem)] font-bold text-marca-sobre-primaria shadow-lg hover:brightness-110"
          >
            Conectar balança
          </button>
          <p className="text-[clamp(0.8rem,2vw,1.25rem)] text-marca-escuro/40">
            Clique uma vez e escolha a porta da balança na lista
            (<b>Prolific</b> ou <b>USB-Serial</b>) — pode ser COM3, COM5, COM7... Depois deixe rodando.
          </p>
          {erro && <p role="alert" className="max-w-lg text-lg text-urgente-texto">{erro}</p>}
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-6">
         {/* Enquanto há comanda escolhida, a tela inteira avisa: a próxima
             pesagem NÃO abre comanda nova. Sem isso a pessoa de trás na fila
             poderia pesar o prato dela na conta de outra. */}
         {alvo && estado !== "resultado" && (
           <div className="mx-auto mt-3 flex w-full max-w-4xl items-center justify-between gap-4 rounded-cartao bg-marca-escuro px-6 py-4 text-white">
             <div className="text-left">
               <p className="text-[clamp(1.1rem,2.6vw,1.8rem)] font-black">Somando na comanda nº {alvo.numero}</p>
               <p className="text-[clamp(0.9rem,2vw,1.3rem)] opacity-80">
                 já tem {alvo.peso.toFixed(3).replace(".", ",")} kg · {moeda(alvo.valor)} — ponha o prato na balança
               </p>
             </div>
             <button
               onClick={() => setAlvo(null)}
               className="shrink-0 rounded-cartao border-2 border-white/40 px-5 py-3 text-[clamp(0.9rem,2vw,1.3rem)] font-bold"
             >
               Cancelar
             </button>
           </div>
         )}
         <div className="m-auto flex w-full flex-col items-center py-3">
          {/* instrução / resultado */}
          {estado === "resultado" && resultado ? (
            <div className="text-center">
              <div className={`mb-6 inline-block rounded-full px-[clamp(1rem,5vw,3rem)] py-[clamp(0.5rem,2vh,1.25rem)] text-[clamp(1.5rem,5vw,3.5rem)] font-black text-white shadow-lg ${resultado.codigoOffline ? "bg-amber-500" : "bg-green-500"}`}>
                {resultado.codigoOffline
                  ? `✓ REGISTRADO · ${resultado.codigoOffline}`
                  : resultado.viradaLivre
                    ? `✓ COMANDA Nº ${resultado.numero} AGORA É LIVRE`
                    : resultado.somou
                      ? `✓ SOMADO NA COMANDA Nº ${resultado.numero}`
                      : `✓ COMANDA Nº ${resultado.numero}`}
              </div>
              {resultado.codigoOffline && (
                <p className="mb-2 text-[clamp(0.9rem,2.5vw,1.4rem)] text-aviso-texto">
                  Sem internet agora — a comanda entra no sistema sozinha quando a conexão voltar.
                </p>
              )}
              {resultado.peso > 0 ? (
                <div className="mx-auto max-w-3xl rounded-cartao border-4 border-amber-400 bg-amber-100 px-8 py-4">
                  <p className="text-[clamp(1.75rem,6vw,4rem)] font-black text-aviso-texto"><span className="inline-flex items-center justify-center gap-3"><Icone nome="subir" tamanho={40} /> {soKg ? "RETIRE SUA MARMITA" : "RETIRE O PRATO"}</span></p>
                  <p className="mt-1 text-[clamp(0.9rem,2.5vw,1.5rem)] text-marca-escuro/70">Pegue seu cupom · a próxima pesagem começa quando a balança zerar</p>
                </div>
              ) : (
                <p className="text-[clamp(1.25rem,4vw,2.5rem)] text-marca-escuro/80">Pegue seu cupom · bom apetite!</p>
              )}
              <p className="mt-6 text-[clamp(3rem,13vw,8rem)] font-black leading-none text-ok-texto">{moeda(resultado.valor)}</p>
              <p className="mt-3 text-[clamp(1rem,3vw,2rem)] text-marca-escuro/50">
                {resultado.liquido.toFixed(3).replace(".", ",")} kg
                {resultado.livre ? " · Buffet livre" : ""}
              </p>
              <div className="nao-imprimir mt-6 flex flex-wrap items-center justify-center gap-3">
                <button
                  onClick={() => voltarAguardando()}
                  className="rounded-controle bg-primaria px-8 py-3 text-xl font-bold text-marca-sobre-primaria hover:brightness-110"
                >
                  <Icone nome="avancar" tamanho={24} className="mr-2" /> Próximo cliente
                </button>
                <button
                  onClick={() => imprimirCupom(resultado)}
                  className="rounded-controle border border-marca-escuro/20 px-6 py-3 text-xl text-marca-escuro/70 hover:bg-marca-escuro/5"
                >
                  <Icone nome="imprimir" tamanho={22} className="mr-2" /> Imprimir de novo
                </button>
              </div>
              {erroImpressao && (
                <p role="alert" className="mt-3 text-[clamp(0.9rem,2.2vw,1.3rem)] text-urgente-texto">Impressora: {erroImpressao} — confira nos ajustes.</p>
              )}
            </div>
          ) : estado === "tarando" ? (
            <div className="mx-auto max-w-4xl text-center">
              <div className="rounded-cartao border-4 border-amber-400 bg-amber-50 px-8 py-6 text-left">
                <p className="text-center text-[clamp(1.6rem,5vw,3.25rem)] font-black text-aviso-texto">TARAR A BALANÇA</p>
                <ol className="mt-4 list-decimal space-y-2 pl-8 text-[clamp(1.1rem,3vw,2rem)] text-marca-escuro/80">
                  <li>Tire o prato de comida da balança.</li>
                  <li>Coloque um prato vazio e aperte <b>TARA</b> na balança.</li>
                  <li>Tire o prato vazio e toque em <b>Pronto</b>.</li>
                </ol>
                <p className="mt-3 text-[clamp(0.95rem,2.3vw,1.4rem)] text-marca-escuro/60">Enquanto isso o quiosque não pesa nada. Depois, o cliente pesa o prato de novo.</p>
              </div>
              <button
                onClick={tarei}
                className="mt-6 rounded-cartao bg-primaria px-10 py-5 text-[clamp(1.2rem,3vw,2rem)] font-black text-marca-sobre-primaria hover:brightness-110"
              >
                Pronto, tarei
              </button>
            </div>
          ) : estado === "conferirTara" ? (
            <div className="mx-auto max-w-4xl text-center" role="alert">
              <div className="rounded-cartao border-4 border-red-500 bg-red-50 px-8 py-6">
                <p className="text-[clamp(1.75rem,5.5vw,3.75rem)] font-black leading-tight text-urgente-texto">
                  <span className="inline-flex items-center justify-center gap-3"><Icone nome="alerta" tamanho={44} /> A BALANÇA ESTÁ TARADA?</span>
                </p>
                <p className="mt-3 text-[clamp(1.1rem,3vw,2rem)] text-marca-escuro/80">
                  Este prato deu <b>{suspeito.toFixed(3).replace(".", ",")} kg</b>. Parece que o peso do prato não foi descontado.
                </p>
                <p className="mt-1 text-[clamp(1rem,2.5vw,1.6rem)] text-marca-escuro/60">Chame um atendente.</p>
              </div>
              <div className="mt-6 flex flex-wrap items-center justify-center gap-4">
                <button
                  onClick={vouTararAgora}
                  className="rounded-cartao bg-red-600 px-8 py-5 text-[clamp(1.1rem,2.6vw,1.8rem)] font-black text-white hover:brightness-110"
                >
                  Não estava · vou tarar e pesar de novo
                </button>
                <button
                  onClick={taraConfirmadaCobrar}
                  className="rounded-cartao border-2 border-marca-escuro/30 bg-white px-8 py-5 text-[clamp(1.1rem,2.6vw,1.8rem)] font-bold text-marca-escuro hover:bg-marca-escuro/5"
                >
                  Está tarada · pode cobrar
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className={`mb-6 rounded-cartao px-[clamp(1rem,5vw,3rem)] py-[clamp(0.5rem,2vh,1.5rem)] text-[clamp(1.25rem,5vw,3rem)] font-black uppercase tracking-wide ${badge}`}>
                {estado === "processando"
                  ? "Gerando comanda..."
                  : estado === "pesando"
                    ? "Pesando..."
                    : "Coloque o prato na balança"}
              </div>
              {estado === "aguardando" && (
                <div className="mb-4 animate-bounce text-[clamp(2rem,6vw,4rem)] text-marca-escuro/40">⌄</div>
              )}
              {/* peso grande */}
              <div className="rounded-[2rem] border-4 border-orange-500/40 bg-white shadow-xl px-[clamp(2rem,10vw,8rem)] py-[clamp(0.75rem,3vh,2.5rem)] text-center">
                <p className="text-[clamp(4rem,19vw,13rem)] font-black leading-none tabular-nums">
                  {liq.toFixed(3).replace(".", ",")}
                  <span className="ml-3 text-[clamp(1.5rem,5vw,3.5rem)] font-light text-marca-escuro/50">kg</span>
                </p>
              </div>

              {/* Botões touch: LIVRE direto + Marmita */}
              {/* Botões lado a lado: LIVRE direto · virar livre · marmita */}
              <div className="mt-[clamp(1rem,4vh,2.5rem)] flex w-[94%] max-w-[1600px] flex-wrap items-stretch justify-center gap-[clamp(0.75rem,2vw,1.5rem)]">
                {buffetLivre > 0 && liq <= LIMIAR && (
                  <button
                    onClick={livreDireto}
                    className="min-w-[16rem] flex-1 rounded-cartao bg-primaria px-[clamp(1rem,3vw,2rem)] py-[clamp(1.25rem,6vh,3.5rem)] text-[clamp(1.4rem,3.6vw,3rem)] font-black leading-tight text-marca-sobre-primaria shadow-lg active:brightness-90"
                  >
                    <Icone nome="salao" tamanho={30} className="mr-3" /> QUERO O BUFFET LIVRE
                    <span className="block text-[clamp(1.1rem,2.8vw,2.2rem)] font-bold opacity-90">{moeda(buffetLivre)}</span>
                  </button>
                )}
                {liq <= LIMIAR && (
                  <button
                    onClick={() => { setRepesarAberto(true); setNumeroRepesar(""); }}
                    className="min-w-[16rem] flex-1 rounded-cartao border-4 border-marca-escuro/20 bg-white px-[clamp(1rem,3vw,2rem)] py-[clamp(1.25rem,6vh,3.5rem)] text-[clamp(1.3rem,3.2vw,2.6rem)] font-black leading-tight text-marca-escuro/80 shadow-md active:brightness-95"
                  >
                    <Icone nome="balanca" tamanho={26} className="mr-3" /> VOLTEI AO BUFFET
                    <span className="block text-[clamp(1rem,2.2vw,1.6rem)] font-medium text-marca-escuro/50">soma na comanda que já tenho</span>
                  </button>
                )}
                {buffetLivre > 0 && liq <= LIMIAR && (
                  <button
                    onClick={() => { setVirarAberto(true); setNumeroVirar(""); }}
                    className="min-w-[16rem] flex-1 rounded-cartao border-4 border-orange-500 bg-white px-[clamp(1rem,3vw,2rem)] py-[clamp(1.25rem,6vh,3.5rem)] text-[clamp(1.3rem,3.2vw,2.6rem)] font-black leading-tight text-orange-500 shadow-md active:brightness-95"
                  >
                    <Icone nome="atualizar" tamanho={26} className="mr-3" /> JÁ PESEI, QUERO VIRAR LIVRE
                    <span className="block text-[clamp(1rem,2.2vw,1.6rem)] font-medium text-marca-escuro/50">passe o cupom no leitor</span>
                  </button>
                )}
                <button
                  onClick={toggleSoKg}
                  className={`min-w-[14rem] flex-1 rounded-cartao px-[clamp(1rem,3vw,2rem)] py-[clamp(1.25rem,6vh,3.5rem)] text-[clamp(1.3rem,3.2vw,2.6rem)] font-black leading-tight shadow-md transition ${
                    soKg ? "bg-yellow-400 text-black" : "border-4 border-marca-escuro/15 bg-white text-marca-escuro/70 hover:bg-marca-escuro/5"
                  }`}
                >
                  <Icone nome="marmita" tamanho={26} className="mr-2.5" /> {soKg ? "MARMITA — ativa" : "É MARMITA?"}
                  <span className="block text-[clamp(1rem,2.2vw,1.6rem)] font-medium opacity-70">{soKg ? "cobra só por kg nesta pesagem" : "cobra só por kg"}</span>
                </button>
              </div>
              {erro && <p role="alert" className="mt-3 max-w-xl text-center text-xl text-urgente-texto">{erro}</p>}
              {taraBalanca > 0.001 ? (
                <p className="mt-2 text-sm text-marca-escuro/40">
                  Tara na balança: {taraBalanca.toFixed(3).replace(".", ",")} kg
                  {soKg ? " · marmita: leitura + tara" : " (peso já líquido)"}
                </p>
              ) : balancaTarada ? (
                <p className="mt-2 text-sm text-marca-escuro/40">
                  Balança tarada com o prato ({(taraPrato ?? taraPadrao).toFixed(3).replace(".", ",")} kg)
                  {soKg ? " · marmita: leitura + tara" : " · peso já líquido"}
                </p>
              ) : (taraPrato ?? taraPadrao) > 0 ? (
                // Sem a marca de tarada, o prato desconta a tara aqui: se a balança
                // também foi tarada, desconta duas vezes e nada pesa. Aviso visível.
                <p className="mt-3 max-w-xl rounded-controle bg-amber-100 px-4 py-2 text-center text-base font-semibold text-amber-900">
                  {soKg ? "Marmita: cobra o peso inteiro (sem descontar prato)" : `Balança marcada como SEM tara: o prato desconta ${(taraPrato ?? taraPadrao).toFixed(3).replace(".", ",")} kg.`}
                  <span className="block text-sm font-normal">Se apertaram T com o prato na balança, toque na engrenagem e marque “A balança está tarada com o prato”.</span>
                </p>
              ) : null}
              {/* Botão manual — garante gerar a comanda se a balança oscilar muito */}
              {liq > LIMIAR && (
                <button
                  onClick={() => capturar(pesoBruto)}
                  className="mt-[clamp(0.75rem,2vh,1.5rem)] rounded-cartao bg-emerald-600 px-[clamp(1.5rem,5vw,3rem)] py-[clamp(0.5rem,2vh,1.25rem)] text-[clamp(1.1rem,3.2vw,2rem)] font-bold text-white hover:bg-emerald-700"
                >
                  ✓ Gerar comanda
                </button>
              )}
            </>
          )}
         </div>
        </div>
      )}

      {/* Aviso só quando a balança conectou mas não manda dados (não some pro cliente). */}
      {estado !== "conectar" && diag.bytes === 0 && (
        <div className="px-4 py-1 text-center text-xs text-amber-400/70">
          Balança conectada, mas sem dados — verifique o cabo/porta. Lembre: o peso mostrado
          é <b>líquido</b> (desconta a tara).
        </div>
      )}

      {filaAgente > 0 && (
        <div className="px-4 py-1 text-center text-xs font-bold text-aviso-texto">
          <Icone nome="alerta" tamanho={16} className="mr-1.5" /> {filaAgente} pesagem(ns) na fila offline — sincronizam sozinhas quando a internet voltar.
        </div>
      )}
      {agente && (
        <div className="px-4 py-0.5 text-center text-[10px] text-white/25">balança via agente local ✓</div>
      )}

      {/* rodapé: preços de HOJE */}
      <div className="grid shrink-0 grid-cols-3 items-center gap-2 border-t border-white/10 bg-black/30 px-4 py-[clamp(0.4rem,1.6vh,1.25rem)] text-center">
        <div>
          <p className="text-[clamp(1.25rem,4.5vw,3rem)] font-black text-white">{buffetLivre > 0 ? moeda(buffetLivre) : "—"}</p>
          <p className="mt-1 text-[clamp(0.6rem,1.4vw,1rem)] uppercase tracking-wide text-marca-escuro/40">Valor livre (à vontade)</p>
        </div>
        <div>
          <p className="text-[clamp(2rem,8vw,5.5rem)] font-black leading-none text-orange-500">
            {moeda(estado === "resultado" && resultado ? resultado.valor : valorAtual)}
          </p>
          <p className="mt-1 text-[clamp(0.7rem,1.6vw,1.1rem)] uppercase tracking-wide text-marca-escuro/50">Valor a pagar</p>
        </div>
        <div>
          <p className="text-[clamp(1.25rem,4.5vw,3rem)] font-black text-marca-escuro">{precoKg > 0 ? moeda(precoKg) : "—"}</p>
          <p className="mt-1 text-[clamp(0.6rem,1.4vw,1rem)] uppercase tracking-wide text-marca-escuro/40">Valor por kg</p>
        </div>
      </div>

      {/* Cupom da impressora térmica — igual ao da comanda normal */}
      <div className="cupom-print" style={{ textAlign: "center" }}>
        {resultado && (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={logoUrl} alt="" style={{ width: "22mm", height: "22mm", objectFit: "contain", margin: "0 auto 1mm" }} />
            <div style={{ fontSize: "13pt", fontWeight: "bold", textTransform: "uppercase" }}>
              {cupom.nome}
            </div>
            {(cupom.endereco || cupom.telefone) && (
              <div style={{ fontSize: "8pt" }}>
                {[cupom.endereco, cupom.telefone].filter(Boolean).join(" · ")}
              </div>
            )}
            <div style={{ fontSize: "8pt", textTransform: "uppercase", marginTop: "1mm" }}>Comanda · Balança</div>
            <div style={{ fontSize: "26pt", fontWeight: "bold", lineHeight: 1 }}>{resultado.codigoOffline ? resultado.codigoOffline : `#${resultado.numero}`}</div>

            {resultado.peso > 0 ? (
              <div style={{ display: "flex", justifyContent: "center", gap: "4mm", marginTop: "2mm", fontSize: "9pt" }}>
                <div>
                  <div style={{ fontSize: "7pt" }}>PESO</div>
                  <b>{resultado.peso.toFixed(3).replace(".", ",")} kg</b>
                </div>
                <div>
                  <div style={{ fontSize: "7pt" }}>TARA</div>
                  <b>{resultado.tara.toFixed(3).replace(".", ",")} kg</b>
                </div>
                <div>
                  <div style={{ fontSize: "7pt" }}>VALOR</div>
                  <b>{moeda(resultado.valor)}</b>
                </div>
              </div>
            ) : (
              <div style={{ marginTop: "2mm", fontSize: "9pt" }}>
                <div style={{ fontSize: "7pt" }}>VALOR</div>
                <b>{moeda(resultado.valor)}</b>
              </div>
            )}
            {resultado.livre && (
              <div style={{ fontSize: "11pt", fontWeight: "bold", marginTop: "1mm" }}>
                {resultado.viradaLivre ? "★ AGORA É BUFFET LIVRE ★" : "BUFFET LIVRE"}
              </div>
            )}
            {resultado.viradaLivre && resultado.antes != null && (
              <div style={{ fontSize: "8pt" }}>era {moeda(resultado.antes)} por peso</div>
            )}
            {/* Segunda pesagem: o cupom mostra de onde veio o peso, senão a
                pessoa olha o total e acha que pesaram errado. */}
            {resultado.somou && (
              <div style={{ fontSize: "8pt", marginTop: "1mm" }}>
                {resultado.somou.antes.toFixed(3).replace(".", ",")} kg + {resultado.somou.desta.toFixed(3).replace(".", ",")} kg
                {resultado.livre ? " — passou do livre" : ""}
              </div>
            )}

            {resultado.codigoOffline ? (
              <div style={{ fontSize: "9pt", fontWeight: "bold", border: "1px solid #000", padding: "2mm", margin: "2mm 0" }}>
                SEM INTERNET NO MOMENTO<br />Guarde este cupom — código {resultado.codigoOffline}.<br />A comanda entra no sistema automaticamente.
              </div>
            ) : (
              <CupomQR id={resultado.id} />
            )}
            <div style={{ fontSize: "8pt", marginTop: "1mm" }}>{new Date().toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}</div>
            {cupom.msg && <div role="status" style={{ fontSize: "9pt", marginTop: "1mm" }}>{cupom.msg}</div>}

            <div style={{ borderTop: "1px dashed #000", margin: "2mm 0" }} />
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: "10pt" }}>
              <span>{resultado.peso > 0 ? `Buffet (${resultado.liquido.toFixed(3).replace(".", ",")} kg)` : "Buffet livre (à vontade)"}</span>
              <span>{moeda(resultado.valor)}</span>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: "13pt", fontWeight: "bold", marginTop: "1mm" }}>
              <span>TOTAL</span>
              <span>{moeda(resultado.valor)}</span>
            </div>
          </>
        )}
      </div>
      <style>{`
        .cupom-print { display: none; }
        @media print {
          @page { size: 72mm auto; margin: 0; }
          html, body { margin: 0 !important; background: #fff !important; }
          body * { visibility: hidden; }
          .cupom-print, .cupom-print * { visibility: visible; color: #000 !important; background: transparent !important; }
          .cupom-print {
            display: block; position: absolute; left: 0; top: 0;
            width: 72mm; box-sizing: border-box; padding: 3mm 3mm;
            font-family: 'Courier New', monospace; font-size: 11pt; line-height: 1.3;
          }
          /* Logo laranja vira preto sólido para sair nítida na térmica */
          .cupom-print img { filter: brightness(0) !important; }
        }
      `}</style>
    </div>
  );
}
