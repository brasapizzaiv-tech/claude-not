# Kern: pesquisa das marmitas e aplicativo com avisos

Pedido do Rafael em 21/12/2026. Prévia aprovada: "pode construir". Junto pediu um aplicativo que avise quando os pedidos abrem e quando estão para fechar.

**Por quê:** os funcionários da Kern reclamam da comida e às vezes a marmita vai errada; hoje isso chega solto. Medido: 89% dos pedidos têm outro da mesma pessoa em até 3 dias, então a pergunta entra na hora de pedir de novo.

## O que faz
1. **Como estava?** Ao escolher o nome, se há marmita entregue nos últimos 7 dias sem resposta, pergunta Boa / Mais ou menos / Ruim. Se não foi boa: tocar nos pratos e nos motivos, comentário opcional. Dá para pular. Uma resposta por marmita. Se a pergunta falhar, o pedido segue.
2. **Veio errado.** Botão da hora de entrega até 14:00, só para quem pediu no dia. Aviso na hora no Motelli Equipe de quem o Rafael escolher. Um por marmita. Foto opcional (câmera ou galeria): reduzida no celular, refeita no servidor (sai o local e os dados do aparelho), guardada em bucket fechado e vista só no painel. Se a foto falhar, o aviso vai assim mesmo.
3. **Votação.** Aberta no painel com data de fim; até 5 "quero mais" e 5 "pode sair"; sugestão livre; voto pode mudar até o fim. Arroz branco e feijão fora. Grafias diferentes do mesmo prato contam juntas.
4. **Painel** (Delivery > Kern > Pesquisa): avisos do dia, dias da semana, pratos com reclamação, votação, comentários. Só o Brasa vê; o acesso ADM KERN não mostra nada disso.
5. **Avisos no celular.** A pessoa ativa com o nome dela e escolhe: "quando abrir" e "antes de fechar". O de fechar (30 min antes, ajustável, 0 desliga) só vai para quem ainda não pediu. Não sai em domingo, feriado, dia bloqueado ou sem cardápio.

## Caminhos do aplicativo
- **Instalar pelo próprio link.** Construído de manhã e retirado em 21/12: o Rafael queria aplicativo das lojas.
- **App nas lojas (escolhido em 21/12): Motelli Marmitas**, `br.com.motelli.marmitas`. Um aplicativo para qualquer empresa com convênio: a pessoa digita o código da empresa (Kern = KERN) e abre a página dela. A Apple recusou o Motelli Equipe como público por ser de uma empresa só (regra 3.2); por isso o código e a empresa de demonstração (DEMO, dados inventados que não chegam ao servidor). O link no navegador continua valendo, sem avisos.
- WhatsApp: custo por mensagem e não é o que foi pedido.

## Regras do projeto que valem
- Tabelas novas com `empresa_id`, RLS sem política (só o servidor), migration 0371 nos dois bancos.
- O aplicativo entrega o token do Firebase; o envio usa o mesmo caminho do Motelli Equipe (`src/lib/push.ts`).
- Nada no pedido atual muda de regra. Publicar só com OK e fora do serviço.

## Partes
`src/lib/marmitas-regras.ts` (janela e cardápio, puro) · `src/lib/marmitas-cfg.ts` (lê a configuração) · `src/lib/kern-pesquisa.ts` (regras puras) · `src/lib/kern-publico.ts` (rotas abertas) · `src/lib/push.ts` (Firebase) · `src/app/api/convenio/ativar` (código da empresa) · `public/marmitas-demo.js` (demonstração) · `src/lib/kern-avisos.ts` + `/api/kern/avisos` (rotina de 5 em 5 min) · `public/marmitas-pesquisa.js`, `marmitas-sw.js`, `marmitas.webmanifest` · painel em `delivery/kern/pesquisa`.

## Casos que não podem quebrar
- Dois toques em Enviar: a segunda resposta não duplica.
- Página aberta de ontem: o servidor confere de novo o dia e a hora.
- Pedido apagado ou pessoa removida da lista: não recebe aviso, resposta recusada com texto claro.
- Celular que desinstalou: o endereço morto é apagado.
- Rotina rodando duas vezes no mesmo dia: o aviso sai uma vez só.
