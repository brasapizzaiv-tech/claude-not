"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { avisar, confirmar } from "@/components/dialogo";
import { BotaoAcao } from "@/components/enviar";
import { gravar } from "@/components/gravar";
import { Icone } from "@/components/icone";
import { Campo, Etiqueta } from "@/components/pecas";
import { horaCurta, type SituacaoSefaz } from "@/lib/notas-tela";
import { buscarNotasSefaz, reprocessarSefaz, salvarConfigSefaz } from "../sefaz-actions";

const UFS: [string, number][] = [["RS", 43], ["SC", 42], ["PR", 41], ["SP", 35], ["RJ", 33], ["MG", 31], ["ES", 32], ["BA", 29], ["GO", 52], ["DF", 53]];
const TITULO = "font-numero text-lg font-bold text-texto";
const contar = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

export function SefazPainel({ temCert, certNome, cnpjInicial, ufInicial, validadeInicial, posicao, bloqueadoInicial, resposta, situacao }: {
  temCert: boolean;
  certNome: string | null;
  cnpjInicial: string;
  ufInicial: number;
  validadeInicial: string;
  /** Última posição lida na SEFAZ (NSU). */
  posicao: string | null;
  bloqueadoInicial: string | null;
  resposta: string | null;
  situacao: SituacaoSefaz;
}) {
  const router = useRouter();
  const [cnpj, setCnpj] = useState(cnpjInicial);
  const [cuf, setCuf] = useState(ufInicial);
  const [senha, setSenha] = useState("");
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [vezArquivo, setVezArquivo] = useState(0);
  const [validade, setValidade] = useState(validadeInicial);
  const [bloqueadoAte, setBloqueadoAte] = useState(bloqueadoInicial);
  const [agora, setAgora] = useState(() => Date.now());

  // Atualiza o relógio a cada 15s para liberar o botão na hora certa.
  useEffect(() => {
    const t = setInterval(() => setAgora(Date.now()), 15000);
    return () => clearInterval(t);
  }, []);
  const travado = !!bloqueadoAte && new Date(bloqueadoAte).getTime() > agora;

  async function salvar() {
    let cert_pfx: string | undefined;
    if (arquivo) {
      const bytes = new Uint8Array(await arquivo.arrayBuffer());
      let bin = "";
      for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
      cert_pfx = btoa(bin);
    }
    if (!(await gravar(() => salvarConfigSefaz({ cnpj, cuf, ambiente: 1, cert_pfx, cert_nome: arquivo?.name, cert_senha: senha || undefined, cert_validade: validade || null })))) return;
    setSenha("");
    setArquivo(null);
    setVezArquivo((v) => v + 1);
    router.refresh();
    await avisar("Configuração salva.");
  }

  type Resposta = Awaited<ReturnType<typeof buscarNotasSefaz>>;
  async function contarResposta(chamar: () => Promise<Resposta>) {
    const r = await chamar().catch(() => null);
    router.refresh();
    if (!r) return avisar("A resposta não chegou.", "Confira a internet. A busca pode ter ido: olhe em Notas daqui a pouco.");
    const ate = (r as { bloqueado_ate?: string | null }).bloqueado_ate;
    if (ate) setBloqueadoAte(ate);
    if (r.erro) return avisar("A SEFAZ não respondeu com notas.", r.erro);
    return avisar(`${contar(r.importadas ?? 0, "nota completa", "notas completas")} e ${contar(r.resumos ?? 0, "só com o valor", "só com o valor")}.`, [r.falhas ? contar(r.falhas, "não entrou.", "não entraram.") : "", r.cStat ? `SEFAZ: ${r.cStat} ${r.xMotivo ?? ""}` : ""].filter(Boolean).join(" ") || undefined);
  }
  async function reprocessar(dias?: number) {
    const ok = await confirmar(dias ? `Buscar de novo os últimos ${dias} dias?` : "Buscar de novo desde o início?", {
      detalhe: dias ? "Recupera notas que faltaram. É o jeito mais rápido." : "Puxa outra vez as notas dos últimos 90 dias, mais ou menos. Pode levar vários minutos e gasta a cota da SEFAZ.",
      okTexto: "Buscar de novo",
    });
    if (ok) await contarResposta(() => reprocessarSefaz(dias) as Promise<Resposta>);
  }
  const linhas: [string, string, boolean?][] = [["Última busca", situacao.ultima], ...(resposta ? [["Resposta", resposta] as [string, string]] : []), ["Próxima liberada", travado ? horaCurta(bloqueadoAte!) : "agora"], ...(situacao.certificado ? [["Certificado", situacao.certificado, situacao.certificadoUrgente] as [string, string, boolean]] : []), ...(posicao ? [["Posição", posicao] as [string, string]] : [])];

  return (
    <div className="pagina">
      <Link href="/notas" className="btn-mini mb-3">← Notas</Link>
      <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-3">
        <div className="mr-auto"><h1 className="titulo-pagina">SEFAZ automático</h1><p className="text-[15px] text-texto-suave">Traz sozinho as notas emitidas para o CNPJ da empresa, uma vez por hora.</p></div>
        <BotaoAcao aoClicar={() => contarResposta(buscarNotasSefaz)} disabled={!temCert || travado} className="btn-principal">{travado ? `Liberado às ${horaCurta(bloqueadoAte!)}` : "Buscar agora"}</BotaoAcao>
      </div>

      <div className="grid items-start gap-4 min-[1100px]:grid-cols-2">
        <div className="grid min-w-0 gap-4">
          <section aria-labelledby="titulo-ligacao" className="cartao">
            <div className="flex items-center justify-between gap-3 px-5 pb-3 pt-4"><h2 id="titulo-ligacao" className={TITULO}>Como está a ligação</h2><Etiqueta tom={situacao.tom}>{situacao.nome}</Etiqueta></div>
            <dl className="border-t border-borda px-5 py-3 text-[15px]">
              {linhas.map(([a, b, ruim]) => <div key={a} className="flex justify-between gap-4 py-1"><dt className="shrink-0 text-texto-suave">{a}</dt><dd className={`min-w-0 text-right font-semibold [overflow-wrap:anywhere] ${ruim ? "text-urgente-texto" : "text-texto"}`}>{b}</dd></div>)}
            </dl>
            <p className="border-t border-borda px-5 py-3 text-[13.5px] text-texto-suave">A SEFAZ deixa buscar mais ou menos uma vez por hora. O botão trava sozinho depois de cada busca e continua de onde parou.</p>
          </section>
          <section aria-labelledby="titulo-faltam" className="cartao px-5 py-4">
            <h2 id="titulo-faltam" className={TITULO}>Faltam notas?</h2>
            <p className="mt-1 text-[15px] text-texto-suave">Busque de novo um período que já passou. Comece pelos 15 dias, que é mais rápido.</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <BotaoAcao aoClicar={() => reprocessar(15)} disabled={!temCert || travado} className="btn-grafite">Últimos 15 dias</BotaoAcao>
              <BotaoAcao aoClicar={() => reprocessar()} disabled={!temCert || travado} className="btn-mini">Desde o início (90 dias)</BotaoAcao>
            </div>
          </section>
        </div>

        <section aria-labelledby="titulo-certificado" className="cartao px-5 py-4">
          <h2 id="titulo-certificado" className={TITULO}>Certificado A1</h2>
          <p className="mb-4 mt-1 text-[15px] text-texto-suave">{temCert ? `Carregado: ${certNome ?? "sim"}. Para trocar, escolha outro arquivo e escreva a senha dele.` : "Escolha o arquivo .pfx do certificado e escreva a senha."}</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Campo rotulo="Arquivo do certificado (.pfx)" className="sm:col-span-2"><input key={vezArquivo} type="file" accept=".pfx,.p12" onChange={(e) => setArquivo(e.target.files?.[0] ?? null)} className="campo w-full !py-2.5" /></Campo>
            <Campo rotulo="Senha do certificado"><input type="password" autoComplete="new-password" value={senha} onChange={(e) => setSenha(e.target.value)} placeholder={temCert ? "Guardada" : ""} className="campo w-full" /></Campo>
            <Campo rotulo="Vence em"><input type="date" value={validade} onChange={(e) => setValidade(e.target.value)} className="campo w-full" /></Campo>
            <Campo rotulo="CNPJ da empresa"><input inputMode="numeric" value={cnpj} onChange={(e) => setCnpj(e.target.value)} className="campo w-full" /></Campo>
            <Campo rotulo="Estado"><select value={cuf} onChange={(e) => setCuf(Number(e.target.value))} className="campo w-full">{UFS.map(([sigla, n]) => <option key={n} value={n}>{sigla}</option>)}</select></Campo>
          </div>
          <p className="mt-3 text-[13.5px] text-texto-suave">O vencimento está no próprio certificado ou no e-mail da certificadora. O sistema avisa 30 dias antes: o mesmo certificado serve à SEFAZ, à nota fiscal e ao Pix.</p>
          <BotaoAcao aoClicar={salvar} className="btn-grafite mt-4">Salvar</BotaoAcao>
          <p className="mt-4 border-t border-borda pt-3 text-[13.5px] text-texto-suave"><Icone nome="cadeado" tamanho={15} className="mr-1.5" />O certificado e a senha ficam guardados no servidor, só para falar com a SEFAZ.</p>
        </section>
      </div>
    </div>
  );
}
