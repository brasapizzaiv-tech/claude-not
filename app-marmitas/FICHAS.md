# Motelli Marmitas: textos das lojas (copiar e colar)

Política: `https://motelli.com.br/privacidade` · Suporte: `https://motelli.com.br` · Contato: `contato@motelli.com.br`
Gráficos: `app-marmitas/graficos` · Gratuito · só Brasil · sem anúncios · nada vai para revisão sem o Rafael mandar.

## Os dois

**Descrição breve (Play, 80):** `Peça a marmita do convênio da sua empresa, avalie e receba os avisos.`
**Subtítulo (Apple, 30):** `Marmita do convênio da empresa`
**Palavras-chave (Apple, 100):** `marmita,almoço,convênio,empresa,refeição,pedido,cardápio,funcionário,quentinha,restaurante`

**Descrição:**

```
O Motelli Marmitas é para quem trabalha numa empresa que tem convênio de marmitas. Na primeira vez, digite o código da empresa. Depois o aplicativo abre direto no cardápio.

O QUE VOCÊ FAZ
• Vê o cardápio do dia e monta a sua marmita.
• Recebe um aviso quando os pedidos abrem e outro antes de fecharem, só se ainda não pediu.
• Conta como estava a comida, com um toque.
• Avisa o restaurante quando a marmita veio errada e manda uma foto, se quiser.
• Vota nos pratos que quer ver no cardápio.

O pagamento segue o combinado da sua empresa. O aplicativo não cobra nada.

QUER CONHECER?
Toque em "Ver uma demonstração" na primeira tela. Ela usa uma empresa de exemplo e nenhum pedido é de verdade.

PARA EMPRESAS E RESTAURANTES
O Motelli Marmitas serve a qualquer empresa com convênio num restaurante que usa o Motelli. Fale com a gente: contato@motelli.com.br
```

## Play

Categoria: Comer e beber · Classificação: NÃO em tudo · Público-alvo: 16 anos ou mais (16–17 e 18+) · ID de publicidade: não usa.
**Acesso ao app:** restrito. Instrução: `Digite o código DEMO na primeira tela, ou toque em "Ver uma demonstração". Não precisa de senha.`

**Segurança dos dados:** coleta sim, criptografado sim, exclusão em `https://motelli.com.br/privacidade#exclusao`, nada compartilhado, finalidade "funcionalidade do app".

| Tipo | Opcional |
|---|---|
| Nome | não |
| Outras informações: pedido de comida, resposta da pesquisa, voto | pedido não, resto sim |
| Fotos | sim |
| IDs do dispositivo (endereço dos avisos) | sim |

## Apple

Categoria: Comidas e bebidas · 4+ · Privacidade (tudo vinculado ao usuário, sem rastreamento, funcionalidade do app): Nome, Fotos ou vídeos, Outros conteúdos do usuário, ID do dispositivo.
SKU: `motelli-marmitas`. Login necessário: não.

**Notas para a revisão** (já respondem as 7 perguntas da regra 2.1, que pararam o Equipe, o Professor e o Vendas):

```
HOW TO REVIEW
On the first screen tap "Ver uma demonstração" (View a demo) or type the code DEMO. No account or password is needed. The demo uses an invented company and sample data; orders made there are not real. In the demo you can pick a name, order a meal, rate the last meal, report a wrong meal with an optional photo, and vote on dishes. "Trocar de empresa" at the bottom goes back to the first screen.

1. SCREEN RECORDING: attached, recorded on a physical iPhone.
2. PURPOSE AND AUDIENCE: Employees of companies that have a meal agreement with a restaurant use it to order the next meal, tell the restaurant how the food was and receive reminders. It replaces paper lists and WhatsApp messages. Each company has its own code, given by the company.
3. ACCESS: code DEMO, as described above.
4. EXTERNAL SERVICES: Supabase (database and file storage), Vercel (hosting), Firebase Cloud Messaging (push notifications). No payment processors, advertising, analytics or AI services.
5. REGIONAL DIFFERENCES: none. The app is in Brazilian Portuguese and distributed in Brazil only.
6. REGULATED INDUSTRY: not applicable.
7. ACCOUNTS, CONTENT AND PAYMENTS: there is no account creation in the app. Comments and photos are private to the restaurant and never shown to other users. Nothing is sold in the app; the meals are physical goods settled under the agreement between the company and the restaurant.

PERMISSIONS
Notifications are requested only after the user taps "Ativar avisos". The camera opens only when the user taps "Tirar foto" to report a wrong meal.
Privacy policy: https://motelli.com.br/privacidade (also linked inside the app).
```

## O que já deu errado nos outros apps, conferido aqui

| Onde | O que aconteceu | No Marmitas |
|---|---|---|
| Play, Entregador | recusou a versão da API (35) e o mínimo do Android (22) | API 36, mínimo 24 |
| Play, Entregador (2 vezes) | pediu permissão sem explicar antes | não usa localização nem declara a câmera; avisos só depois do toque em "Ativar avisos" |
| Play, TeimoFit | permissões demais | só internet, avisos e manter acordado |
| Apple, Equipe 2.1 | conta de teste com telas vazias | demonstração com dados, sem senha, em qualquer tela |
| Apple, Vendas e Professor 2.1 | pediu vídeo e 7 respostas | respostas prontas acima; **falta gravar o vídeo no iPhone** |
| Apple, Equipe 3.2 | app de uma empresa só não vai como público | código por empresa, nada da Kern escrito no app. **É o maior risco**, porque hoje só a Kern usa; plano B: "não listado", que já foi aprovado para o Equipe |
| Apple, TeimoFit 3.1.1 | parecia vender por fora da loja | não vende nada; diz que o pagamento é da empresa |
| iPhone, vários | conteúdo atrás da hora | margem do topo na entrada e na página |
| iPhone, TeimoFit | câmera fechava o app por falta de texto | texto da câmera declarado; o app só tira foto, não grava som |
| iPhone, Equipe | esquecia o código depois de dias | código guardado na memória do app |
| iPhone, build | app fecha ao abrir sem o Firebase | a compilação é pulada se faltar o arquivo |
| Vendas | foi para a loja sem "Sair" | "Trocar de empresa" no rodapé |
| Regra 5.1.1 | a política precisa abrir dentro do app | link na entrada e no rodapé |
| Android 15+ | tela por baixo do relógio e do teclado | margem posta pelo próprio app |
| Android | "voltar" fechava o app no meio | volta uma tela por vez |
