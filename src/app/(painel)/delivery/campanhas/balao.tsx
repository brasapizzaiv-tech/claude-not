// A mensagem como ela chega no celular (campanhas e gatilhos). *assim* vira negrito, como no WhatsApp.
const negrito = (t: string) => t.split(/(\*[^*\n]+\*)/g).map((p, i) => (/^\*[^*\n]+\*$/.test(p) ? <b key={i}>{p.slice(1, -1)}</b> : p));

export function Balao({ texto, imagem, rodape, botoes = [] }: { texto: string; imagem?: string | null; rodape?: string | null; botoes?: string[] }) {
  return (
    <div className="rounded-cartao bg-superficie-suave p-3.5 text-[14.5px] leading-normal text-texto">
      <div className="rounded-controle rounded-bl-sm bg-destaque px-3.5 py-3">
        {/* eslint-disable-next-line @next/next/no-img-element -- endereço do armazenamento, tamanho qualquer */}
        {imagem && <img src={imagem} alt="Imagem da mensagem" className="mb-2 max-h-44 rounded-mesa" />}
        <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{negrito(texto)}</p>
        {rodape && <p className="mt-1.5 text-[13px] text-texto-suave">{rodape}</p>}
      </div>
      {botoes.map((b) => <p key={b} className="mt-1.5 rounded-controle border border-borda bg-painel-cartao px-3 py-2.5 text-center font-semibold">{b}</p>)}
    </div>
  );
}
