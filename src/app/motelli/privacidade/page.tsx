import type { Metadata } from "next";
import { CONTATO_EMAIL, CORES, FONTE_TITULO } from "../marca";

export const metadata: Metadata = {
  title: "Política de privacidade · Motelli",
  description: "O que o Motelli, os apps Motelli Entregador e Motelli Marmitas e as conexões com o WhatsApp e o Instagram coletam, por quê, por quanto tempo e como pedir ou apagar seus dados.",
};

// A empresa responsável só aparece aqui, porque a LGPD manda dizer quem
// responde pelos dados. É a razão social do cartão CNPJ (a marca é Motelli;
// o nome da empresa não aparece em mais nenhum lugar público).
const RESPONSAVEL = {
  razaoSocial: "VTM Store Ltda",
  cnpj: "67.140.718/0001-54",
};

const ATUALIZADA_EM = "21 de dezembro de 2026";

// A política é escrita como conversa, não como contrato: quem lê é o
// entregador ou o dono do restaurante, no celular. Cada seção responde uma
// pergunta que essa pessoa faria.
const SECOES: { titulo: string; id?: string; paragrafos: (string | string[])[] }[] = [
  {
    titulo: "Do que esta política trata",
    paragrafos: [
      "Do aplicativo Motelli Entregador, disponível na Google Play, das telas do sistema Motelli que o entregador abre por ele, do aplicativo Motelli Marmitas, da conexão do Motelli com o WhatsApp Business do restaurante e da conexão do Motelli TV (o painel de telas) com o Instagram do estabelecimento. O Motelli é um sistema de gestão para restaurantes; cada restaurante que o usa é responsável pelos dados das pessoas que trabalham com ele, e o Motelli guarda e processa esses dados em nome do restaurante.",
    ],
  },
  {
    titulo: "Quem responde pelos dados",
    paragrafos: [
      `O Motelli é mantido por ${RESPONSAVEL.razaoSocial}, CNPJ ${RESPONSAVEL.cnpj}, que atua como operadora dos dados. O restaurante que cadastrou o entregador é o controlador: é ele quem decide para que os dados servem e quem os vê. Para falar com o Motelli sobre privacidade: ${CONTATO_EMAIL}.`,
    ],
  },
  {
    titulo: "O que o app do entregador coleta",
    paragrafos: [
      "Identificação do entregador: nome e telefone, cadastrados pelo restaurante, e o link pessoal de acesso, que funciona como a senha do entregador dentro do app.",
      "Localização precisa: enquanto o app está em uso e também em segundo plano, com a tela apagada ou o app fechado, durante o período em que o entregador está ativo para entregas. O Android mostra uma notificação fixa sempre que a localização está sendo enviada. A posição vai para o sistema do restaurante que cadastrou o entregador.",
      "Câmera: só para ler o QR code do cupom da entrega. Nenhuma foto é gravada nem enviada.",
      "Dados técnicos: versão do app, modelo do aparelho e horários das operações, usados para o app funcionar e para resolver problemas.",
      "O app não acessa contatos, mensagens, fotos, microfone nem outros aplicativos.",
    ],
  },
  {
    titulo: "Para que a localização serve",
    paragrafos: [
      "Para o restaurante distribuir as entregas, ver onde cada entregador está, dizer ao cliente quando o pedido chega e fechar o acerto do dia. A localização em segundo plano existe porque o entregador está na rua com o celular no bolso: sem ela, o restaurante só saberia a posição quando o app estivesse aberto na tela.",
      "A localização não é usada para publicidade e não é vendida nem cedida a terceiros.",
    ],
  },
  {
    titulo: "Motelli Marmitas",
    id: "marmitas",
    paragrafos: [
      "É o aplicativo de quem trabalha numa empresa que tem convênio de marmitas com um restaurante. A mesma página também abre no navegador. O restaurante é o responsável pelos dados e o Motelli guarda e processa em nome dele.",
      "Cadastro: nome e, se a empresa usar, matrícula. Quem informa é a empresa ou o restaurante. Como não há senha, quem abre a página da empresa pode procurar o próprio nome na lista de quem pede.",
      "Pedidos: os pratos escolhidos, a filial e o dia. Pesquisa, aviso de marmita errada e voto nos pratos: o que a pessoa responder, sempre opcional.",
      "Foto: só se a pessoa quiser mandar uma ao avisar que a marmita veio errada. A câmera ou a galeria só abre quando ela toca no botão, e o app só recebe a foto escolhida. O local e os dados do celular são retirados da foto antes de ela ser guardada.",
      "Avisos: se a pessoa ativar, um código do aparelho serve para avisar que os pedidos abriram ou estão fechando. Dá para desligar no próprio app. Quem entrega os avisos são os serviços do Google e da Apple.",
      "A empresa vê quem pediu e o que pediu, para conferir o convênio. As respostas da pesquisa, os votos e as fotos ficam só com o restaurante. O app não usa localização, não mostra anúncios, não recebe pagamento e não vende nem cede dados.",
      "Esses dados ficam guardados enquanto o convênio existir, ou até a pessoa pedir a exclusão. O aplicativo é para maiores de 16 anos.",
    ],
  },
  {
    titulo: "WhatsApp do restaurante",
    id: "whatsapp",
    paragrafos: [
      "O restaurante pode conectar o número de WhatsApp Business dele ao Motelli, pelo login oficial da Meta. A conexão é sempre feita pelo próprio restaurante e pode ser desfeita por ele a qualquer momento nas configurações do WhatsApp Business ou no Gerenciador de Negócios da Meta.",
      "Com a conexão, o Motelli recebe da Meta a identificação da conta e do número do WhatsApp Business, o status das mensagens enviadas (enviada, entregue, lida, falhou) e as mensagens que os clientes mandam para esse número. Guarda também o telefone do cliente e o texto das mensagens que o sistema envia.",
      "Esses dados servem só para o restaurante falar com os próprios clientes: avisar que o pedido foi recebido, confirmado, saiu para entrega ou foi entregue, e mandar as promoções que o restaurante criar. Quem responde \"SAIR\" deixa de receber promoções na hora; os avisos dos pedidos continuam.",
      "As mensagens não são lidas pelo Motelli para outro fim, não são usadas para publicidade de terceiros e não são vendidas nem cedidas. O registro das mensagens fica guardado enquanto o restaurante usar o Motelli e é apagado quando ele pedir ou deixar de usar o sistema.",
    ],
  },
  {
    titulo: "Instagram do estabelecimento (Motelli TV)",
    id: "instagram",
    paragrafos: [
      "O Motelli TV é o painel que passa vídeos e avisos nas telas de um estabelecimento (academia, restaurante, loja). O estabelecimento pode conectar a conta profissional dele no Instagram ao painel, pelo login oficial da Meta. A conexão é sempre feita pelo próprio estabelecimento e pode ser desfeita por ele a qualquer momento, no botão Desligar Instagram do painel ou nas configurações da conta na Meta.",
      "Com a conexão, o Motelli TV recebe da Meta a identificação e o nome de usuário (o @) da conta conectada. Quando alguém marca essa conta em um story, recebe também o aviso dessa marcação: a identificação da mensagem, a identificação de quem marcou (um número interno do Instagram, sem nome nem telefone), a hora e o endereço onde o Instagram guarda a foto ou o vídeo do story. As outras mensagens da conta são ignoradas e não ficam guardadas.",
      "Esses dados servem só para mostrar, nas telas do próprio estabelecimento, os stories em que ele foi marcado. O story só vai para a tela depois que o estabelecimento aprova (ou na hora, se ele escolher assim) e pode ser tirado a qualquer momento.",
      "O Motelli TV não guarda cópia da foto nem do vídeo: a tela busca direto do Instagram. O story sai das telas em até 24 horas depois da marcação, ou antes, se quem postou apagar. Só chegam stories de perfis abertos, ou de perfis fechados que seguem o estabelecimento. Quem não quiser aparecer pode apagar o story ou pedir ao estabelecimento que o tire.",
      "O Motelli TV não publica nada, não envia nem responde mensagens em nome do estabelecimento, não usa esses dados para publicidade e não os vende nem cede. Ao desligar o Instagram no painel, a conexão e todos os registros de stories dessa conta são apagados na hora.",
    ],
  },
  {
    titulo: "Quem vê os dados",
    paragrafos: [
      "O restaurante que cadastrou o entregador ou que conectou o WhatsApp, e o estabelecimento que conectou o Instagram, pelas telas de gestão deles. O Motelli, para hospedar e manter o sistema. A Meta, que transmite as mensagens de WhatsApp e os avisos do Instagram. Os provedores de nuvem onde o sistema roda, que guardam os dados em nome do Motelli e não os usam para nada mais. Autoridades, quando a lei obrigar.",
    ],
  },
  {
    titulo: "Por quanto tempo",
    paragrafos: [
      "As posições enviadas pelo app do entregador são apagadas automaticamente depois de 90 dias. O cadastro do entregador fica enquanto ele estiver ativo no restaurante e pelo prazo que a lei exigir para registros de trabalho e pagamento. Quando o restaurante desativa o entregador, o link pessoal deixa de funcionar na hora.",
    ],
  },
  {
    titulo: "Seus direitos",
    paragrafos: [
      "Pela Lei Geral de Proteção de Dados (Lei 13.709/2018), você pode pedir para saber quais dados existem sobre você, corrigi-los, pedir que sejam apagados e revogar o consentimento. Peça primeiro ao restaurante, que é o responsável; se preferir, escreva para o Motelli no e-mail acima e a gente encaminha.",
      "Você também pode desligar a localização a qualquer momento nas configurações do celular ou desinstalar o app. Nesse caso o restaurante deixa de receber a sua posição e pode não conseguir distribuir entregas para você.",
    ],
  },
  {
    titulo: "Como pedir a exclusão dos seus dados",
    id: "exclusao",
    paragrafos: [
      `Escreva para ${CONTATO_EMAIL} com o assunto "Excluir meus dados", dizendo o seu nome, o telefone e o restaurante. Em até 15 dias apagamos o seu cadastro, as mensagens de WhatsApp e as posições ligadas a ele, e respondemos confirmando. Só fica o que a lei obriga a guardar (por exemplo, nota fiscal e registros de pagamento), pelo prazo que ela manda.`,
      `O estabelecimento que conectou o Instagram ao Motelli TV apaga tudo sozinho: o botão Desligar Instagram, no painel, remove na hora a conexão e os registros dos stories. Quem foi marcado ou marcou um estabelecimento em um story e quer que o registro seja apagado pode escrever para ${CONTATO_EMAIL} dizendo o @ do estabelecimento; apagamos em até 15 dias.`,
      "O restaurante que desconectar o WhatsApp do Motelli pode pedir pelo mesmo e-mail a exclusão de todos os dados que vieram da Meta; o acesso do Motelli à conta dele é removido na hora da desconexão.",
    ],
  },
  {
    titulo: "Segurança",
    paragrafos: [
      "Toda comunicação do app com o sistema é criptografada (HTTPS). O link pessoal é único, longo e pode ser trocado pelo restaurante. Os dados de cada restaurante ficam separados dos demais.",
    ],
  },
  {
    titulo: "Idade mínima",
    paragrafos: ["O Motelli Entregador é para quem trabalha com entregas e não se destina a menores de 18 anos."],
  },
  {
    titulo: "Mudanças nesta política",
    paragrafos: [
      `Quando algo mudar, a versão nova é publicada nesta página com a data atualizada. Última atualização: ${ATUALIZADA_EM}.`,
    ],
  },
];

export default function PrivacidadePage() {
  return (
    <main style={{ maxWidth: 760, margin: "0 auto", padding: "40px 24px 56px" }}>
      <h1 style={{ fontFamily: FONTE_TITULO, fontSize: "clamp(32px, 5vw, 44px)", letterSpacing: "-0.03em", lineHeight: 1.05, margin: "0 0 12px" }}>
        Política de privacidade
      </h1>
      <p style={{ color: CORES.suave, fontSize: 17, lineHeight: 1.5, margin: "0 0 36px" }}>
        Do Motelli, do app Motelli Entregador e das conexões com o WhatsApp e o Instagram. Escrita para ser lida, não só aceita.
      </p>
      {SECOES.map((s) => (
        <section key={s.titulo} id={s.id} style={{ padding: "22px 0", borderTop: `1px solid ${CORES.linha}` }}>
          <h2 style={{ fontFamily: FONTE_TITULO, fontSize: 21, letterSpacing: "-0.02em", margin: "0 0 10px" }}>{s.titulo}</h2>
          {s.paragrafos.map((p, i) => (
            <p key={i} style={{ margin: "0 0 10px", lineHeight: 1.6, fontSize: 16.5 }}>{p}</p>
          ))}
        </section>
      ))}
    </main>
  );
}
