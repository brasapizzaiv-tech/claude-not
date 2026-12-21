import type { createAdminClient } from "@/lib/supabase/admin";
import { fotoDoEnvio } from "@/lib/kern-pesquisa";
import { registrarErro } from "@/lib/saude";

// Foto da marmita que veio errada (0371). Fica num bucket fechado: só o painel
// abre, por endereço assinado. A foto é refeita aqui com o sharp, o que tira o
// local e os dados do celular e recusa arquivo que não é imagem.
type Db = ReturnType<typeof createAdminClient>;
const BUCKET = "kern-fotos";

/** Guarda a foto do aviso. Problema na foto nunca derruba o aviso: devolve false e segue. */
export async function guardarFotoErrada(db: Db, aviso: { id: string; empresa_id: string; data: string }, envio: unknown): Promise<boolean> {
  try {
    const bruta = fotoDoEnvio(envio);
    if (!bruta) return false;
    const sharp = (await import("sharp")).default;
    const foto = await sharp(bruta, { limitInputPixels: 40_000_000 }).rotate().resize({ width: 1280, height: 1280, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 75 }).toBuffer();
    const caminho = `${aviso.empresa_id}/${aviso.data}/${aviso.id}.jpg`;
    const { error } = await db.storage.from(BUCKET).upload(caminho, foto, { contentType: "image/jpeg", upsert: true });
    if (error) throw new Error(`guardar: ${error.message}`);
    const { error: e2 } = await db.from("mkt_erradas").update({ foto: caminho }).eq("id", aviso.id);
    if (e2) throw new Error(`ligar ao aviso: ${e2.message}`);
    return true;
  } catch (e) {
    await registrarErro("marmitas:foto", e);
    return false;
  }
}

/** Endereços para o painel mostrar, válidos por 12 horas (a tela fica aberta o dia todo). */
export async function enderecosDasFotos(db: Db, caminhos: string[]): Promise<Map<string, string>> {
  if (!caminhos.length) return new Map();
  const { data, error } = await db.storage.from(BUCKET).createSignedUrls(caminhos, 12 * 3600);
  if (error) { await registrarErro("marmitas:foto", error); return new Map(); }
  return new Map((data ?? []).flatMap((x) => (x.path && x.signedUrl ? [[x.path, x.signedUrl] as const] : [])));
}
