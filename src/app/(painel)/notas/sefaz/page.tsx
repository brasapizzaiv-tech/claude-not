import { empresaAtualId } from "@/lib/empresa";
import { hojeSP } from "@/lib/etiqueta-vencimentos";
import { situacaoDaSefaz } from "@/lib/notas-tela";
import { exigirAcesso } from "@/lib/permissoes-server";
import { lerConfigSefaz } from "@/lib/sefaz/busca";
import { SefazPainel } from "./sefaz-painel";

export const metadata = { title: "SEFAZ automático" };

const agora = () => Date.now();

export default async function SefazPage() {
  // Só o dono (SO_DONO). Nunca traz cert_pfx/cert_senha para o cliente: a tela
  // recebe só "tem certificado: sim/não".
  await exigirAcesso("/notas/sefaz");
  const c = (await lerConfigSefaz(await empresaAtualId())) as Record<string, unknown> | null;
  const t = (nome: string) => (c?.[nome] as string | null | undefined) ?? null;
  const temCert = !!c?.cert_pfx;

  return (
    <SefazPainel
      temCert={temCert}
      certNome={t("cert_nome")}
      cnpjInicial={t("cnpj") ?? ""}
      ufInicial={Number(c?.cuf ?? 43)}
      validadeInicial={t("cert_validade") ?? ""}
      posicao={Number(t("ult_nsu") ?? 0) > 0 ? t("ult_nsu") : null}
      bloqueadoInicial={t("bloqueado_ate")}
      resposta={t("ultima_busca_em") ? [t("ultimo_cstat") ? `código ${t("ultimo_cstat")}` : "sem código", t("ultimo_motivo")].filter(Boolean).join(", ") : null}
      situacao={situacaoDaSefaz({ temCertificado: temCert, ultimaBusca: t("ultima_busca_em"), ultimaBoa: t("ultima_busca_ok_em"), bloqueadoAte: t("bloqueado_ate"), validade: t("cert_validade") }, agora(), hojeSP())}
    />
  );
}
