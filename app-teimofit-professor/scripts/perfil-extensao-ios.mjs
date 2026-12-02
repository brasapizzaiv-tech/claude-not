// Perfil de assinatura da extensão "TreinoAoVivo" (Live Activity do treino),
// pela API do App Store Connect — roda no CI, num Mac, depois do passo que
// instala o certificado. Usa a MESMA chave da API que já envia o app
// (APPSTORE_KEY_ID / APPSTORE_ISSUER_ID / APPSTORE_P8_BASE64).
//
// A extensão é um "app" à parte pra Apple: tem identificador próprio
// (br.com.teimofit.professor.TreinoAoVivo) e precisa do seu perfil da App Store.
// Este script:
//   1. registra o identificador, se ainda não existe;
//   2. acha o certificado "Apple Distribution" que está no Mac (pelo número
//      de série) entre os certificados da conta;
//   3. reaproveita o perfil com o nome combinado, se está ativo e com esse
//      certificado — senão apaga o velho e cria outro;
//   4. instala o perfil no Mac e escreve tem=1 em $GITHUB_OUTPUT.
//
// Se a API recusar (a chave sem permissão de "Certificados, Identificadores e
// Perfis", por exemplo), avisa e escreve tem=0: o app sai sem a Live
// Activity, mas sai.
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const {
  KEY_ID,
  ISSUER_ID,
  P8_B64,
  EXT_ID = "br.com.teimofit.professor.TreinoAoVivo",
  IOS_PROFILE_EXT_NAME: PERFIL = "TeimoFit Professor Treino ao Vivo App Store",
  CERT_SERIAL = "",
  GITHUB_OUTPUT,
} = process.env;

function saida(tem) {
  if (GITHUB_OUTPUT) fs.appendFileSync(GITHUB_OUTPUT, `tem=${tem}\n`);
}

function token() {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const agora = Math.floor(Date.now() / 1000);
  const cabeca = b64({ alg: "ES256", kid: KEY_ID, typ: "JWT" });
  const corpo = b64({ iss: ISSUER_ID, iat: agora, exp: agora + 15 * 60, aud: "appstoreconnect-v1" });
  const chave = crypto.createPrivateKey(Buffer.from(P8_B64, "base64").toString("utf8"));
  const assinatura = crypto.sign("sha256", Buffer.from(`${cabeca}.${corpo}`), {
    key: chave,
    dsaEncoding: "ieee-p1363",
  });
  return `${cabeca}.${corpo}.${assinatura.toString("base64url")}`;
}

let jwt = "";
async function api(metodo, caminho, corpo) {
  const r = await fetch("https://api.appstoreconnect.apple.com" + caminho, {
    method: metodo,
    headers: { Authorization: `Bearer ${jwt}`, "Content-Type": "application/json" },
    body: corpo ? JSON.stringify(corpo) : undefined,
  });
  const texto = await r.text();
  if (!r.ok) throw new Error(`${metodo} ${caminho.split("?")[0]} → ${r.status}: ${texto.slice(0, 600)}`);
  return texto ? JSON.parse(texto) : {};
}

const serieLimpa = (s) => String(s || "").replace(/^serial=/i, "").replace(/[^0-9a-f]/gi, "").replace(/^0+/, "").toUpperCase();

async function principal() {
  if (!KEY_ID || !ISSUER_ID || !P8_B64) throw new Error("faltam os segredos da API do App Store Connect");
  jwt = token();

  // 1) identificador
  const ids = await api("GET", `/v1/bundleIds?filter[identifier]=${encodeURIComponent(EXT_ID)}&limit=200`);
  let bundle = ids.data.find((b) => b.attributes.identifier === EXT_ID);
  if (!bundle) {
    bundle = (
      await api("POST", "/v1/bundleIds", {
        data: {
          type: "bundleIds",
          attributes: { identifier: EXT_ID, name: "TeimoFit Professor Treino ao Vivo", platform: "IOS" },
        },
      })
    ).data;
    console.log("ok identificador criado:", EXT_ID);
  } else {
    console.log("ok identificador já existe:", EXT_ID);
  }

  // 2) certificado (o mesmo que está no Mac)
  const certs = await api("GET", "/v1/certificates?filter[certificateType]=DISTRIBUTION,IOS_DISTRIBUTION&limit=200");
  const validos = certs.data.filter((c) => new Date(c.attributes.expirationDate) > new Date());
  const serie = serieLimpa(CERT_SERIAL);
  let cert = serie ? validos.find((c) => serieLimpa(c.attributes.serialNumber) === serie) : null;
  if (!cert && !serie && validos.length === 1) cert = validos[0];
  if (!cert) {
    throw new Error(
      `certificado de distribuição do Mac (série ${serie || "?"}) não encontrado na conta; ` +
        `séries na conta: ${validos.map((c) => serieLimpa(c.attributes.serialNumber)).join(", ") || "nenhuma"}`,
    );
  }
  console.log("ok certificado:", cert.attributes.name || cert.id);

  // 3) perfil
  const lista = await api(
    "GET",
    `/v1/profiles?filter[name]=${encodeURIComponent(PERFIL)}&include=bundleId,certificates&limit=50`,
  );
  const amanha = Date.now() + 24 * 3600 * 1000;
  const doNome = lista.data.filter((p) => p.attributes.name === PERFIL);
  let perfil = doNome.find(
    (p) =>
      p.attributes.profileState === "ACTIVE" &&
      p.attributes.profileType === "IOS_APP_STORE" &&
      new Date(p.attributes.expirationDate).getTime() > amanha &&
      p.relationships?.bundleId?.data?.id === bundle.id &&
      (p.relationships?.certificates?.data ?? []).some((c) => c.id === cert.id),
  );
  if (perfil) {
    console.log("ok perfil reaproveitado:", PERFIL);
  } else {
    for (const velho of doNome) {
      await api("DELETE", `/v1/profiles/${velho.id}`);
      console.log("perfil velho apagado:", velho.id);
    }
    perfil = (
      await api("POST", "/v1/profiles", {
        data: {
          type: "profiles",
          attributes: { name: PERFIL, profileType: "IOS_APP_STORE" },
          relationships: {
            bundleId: { data: { type: "bundleIds", id: bundle.id } },
            certificates: { data: [{ type: "certificates", id: cert.id }] },
          },
        },
      })
    ).data;
    console.log("ok perfil criado:", PERFIL);
  }

  // 4) instala no Mac
  const pasta = path.join(os.homedir(), "Library", "MobileDevice", "Provisioning Profiles");
  fs.mkdirSync(pasta, { recursive: true });
  const arquivo = path.join(pasta, `${perfil.attributes.uuid}.mobileprovision`);
  fs.writeFileSync(arquivo, Buffer.from(perfil.attributes.profileContent, "base64"));
  console.log("ok perfil instalado:", perfil.attributes.uuid);
}

try {
  await principal();
  saida(1);
} catch (erro) {
  console.log(`::warning::Live Activity fora deste build: ${erro.message}`);
  saida(0);
}
