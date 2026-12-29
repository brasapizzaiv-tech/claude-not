# Manual: Delivery, cadastros e configurações

## Início (tela inicial, /dashboard)

**Para que serve:** resumo do dia: faturamento, comandas abertas, caixa, salão, delivery, pendências e quem está na casa. Qualquer usuário logado abre. Quem só tem a permissão de recepção cai direto nas reservas de hoje; quem só tem a de garçom, no app do garçom.

**Como fazer:**
1. No campo "Buscar mesa, comanda, cliente…": um número abre a mesa (ex.: 12); número com # abre a comanda (ex.: #318); um nome abre a lista de clientes filtrada.
2. "Ver outro dia" escolhe outra data; "Hoje" volta.
3. No cartão do caixa: "Abrir o caixa", ou "Fechar caixa" e "Sangria" quando já está aberto.

**Regras e avisos:**
- Tudo é do dia escolhido e comparado com o mesmo dia da semana anterior (sexta com sexta).
- "Faturamento do dia" vem dividido em Dia e Noite (a noite começa às 16h). Receber fiado não conta como venda nova.
- "Itens em atraso" soma rodízio parado há mais de 8 minutos, delivery com mais de 45 minutos sem entregar e etiquetas.
- "Precisa de você" mostra delivery atrasado, checklists não concluídos, cotações sem resposta e "Cardápio do dia ainda não publicado", conforme a permissão de cada um.

---

## Delivery (/delivery)

Menu Operação. Precisa da permissão "Delivery".

**Para que serve:** tocar os pedidos de entrega e retirada (app do cliente, iFood, WhatsApp, telefone, Instagram, balcão, convênio). Pedido novo do app toca som e aparece na hora.

**Como fazer:**
1. A tela abre em lista. "Ver em quadro" mostra colunas por etapa; "Ver no mapa" mostra pedidos e motoboys. Cada entrega é um pino com o número do pedido e a cor da etapa (entregue fica menor e cinza); tocar no pino mostra cliente, endereço, horários, entregador, total e o botão "Abrir pedido". O mapa abre com todos os pedidos do turno, inclusive os entregues, e segue os filtros de cima; embaixo ele avisa quantas entregas ficaram de fora por endereço não localizado. O motoboy anda no mapa quase ao vivo (uns 10 segundos atrás), com o rastreamento ligado no app dele; some depois de 20 minutos sem posição. Depois que você arrasta ou dá zoom, o mapa fica onde você deixou; "Mostrar tudo no mapa" enquadra de novo.
2. Filtros: "Em andamento", "Novos", "Na cozinha", "Prontos", "Na rua", "Entregues", turno, entrega/retirada, motoboy e origem. No filtro de motoboy, cada nome mostra quantas entregas tem, e "Sem motoboy" mostra as que ainda não têm ninguém. A busca acha número, cliente ou telefone.
3. Som: clique no sino (o navegador só toca depois de um clique na página).
4. Aceitar: escolha o tempo prometido e clique em "Aceitar pedido" (ou "Aceitar" no quadro).
5. O botão principal segue a etapa: "Mandar pra cozinha", "Marcar como pronto", "Saiu para entrega", "Marcar como entregue" (retirada: "Cliente retirou"). "Mudar etapa…" pula direto para qualquer etapa.
6. Motoboy: escolha na caixa de entregador. Não é obrigatório para despachar.
7. "Recusar" ou "Cancelar": o motivo é obrigatório e o cliente vê.
8. "Pedido por telefone" (ou F9) abre o novo pedido. As outras telas ficam nas abas do topo: Pedidos, Novo pedido, Entregadores, Acerto, Caixa dos motoboys, Kern (pedido automático do convênio de marmitas), Relatórios, Config, Áreas de entrega e iFood. O que é venda pelo app fica na entrada "App do delivery" do menu, com as abas Vitrine do app, Cupons, Cashback, Campanhas, Gatilhos automáticos e WhatsApp. O botão "Cardápio" ao lado leva ao cardápio.

**Regras e avisos:**
- Pedido do app imprime na cozinha ao ser aceito; agendado só imprime ao ir para "em preparo".
- "Atrasado" = mais de 45 minutos sem entregar. A numeração recomeça em 1 a cada turno.
- Faixa "pedidos entregues em outros dias ainda não foram recebidos": abra o pedido e use "Receber", ou cancele com o motivo.
- Cancelar pedido já pago pede "Cancelar mesmo assim" e NÃO devolve o dinheiro nem tira a venda do caixa ou do fiado. Pix pelo app se devolve em Caixa → Pix: toque no Pix e use "Devolver ao cliente". Cancelar devolve o uso do cupom.
- Pedido em "Saldo cliente" (convênio/fiado) entra sozinho no caixa e na conta do cliente ao ser entregue. Se falhar: "Entregue, mas não lançou no caixa…"; use "Receber" depois.

## Pedido aberto (/delivery/[pedido])

**Para que serve:** ver itens, endereço, linha do tempo e últimos pedidos do cliente, e receber o pagamento.

**Como fazer:**
1. "Reimprimir" manda a comanda de novo. Se aparecer "O pedido está salvo, mas não foi para a impressora", é aqui que se manda outra vez: não faça o pedido de novo. "NFC-e" emite a nota (pergunta o CPF; vazio = sem CPF).
2. Receber: o botão "Receber R$ …" abre a tela "Pagamento": botão de convênio, "Funcionário" (30% em dinheiro ou Compra da equipe, 20% em cartão ou Pix, em um item), "Desconto" (R$ ou %), "5% no dinheiro" (vem desligado) e várias formas de pagamento no mesmo pedido (dinheiro com troco, cartão e Pix pelo pinpad deste computador, QR Pix, Saldo cliente, Compra da equipe, Vale-presente com código, Cortesia com motivo). No alto aparece "Cliente disse: …" (a forma que ele escolheu e o troco). Lance as formas até fechar e clique em "Finalizar".
   - O desconto dado nessa tela aparece no pedido como "Desconto no caixa", separado do desconto que já veio no pedido (cupom, cashback).
   - *O boy é quem cobra (entrega):* lance a forma (ou duas formas, com o valor de cada) e clique em "Só salvar (o boy cobra na entrega)". Nada entra no caixa; o desconto digitado fica guardado no pedido e a tela oferece "Reimprimir a via" da entrega. O valor entra no caixa no acerto do boy. "Só salvar" não aceita cartão já passado no pinpad, Saldo cliente, Compra da equipe, Vale-presente nem Cortesia, nem mais de duas formas.
3. Acréscimo não existe no delivery (o que soma no pedido é a taxa de entrega). Os 5% do dinheiro valem só sobre os itens, não sobre a taxa de entrega.
   - Pedido que o cliente já pagou no caixa do salão (pela comanda): no lugar de "Receber" aparece "Marcar como pago", que só marca o pedido; nada entra no caixa de novo.
   - "Desfazer recebimento" tira a venda do caixa e também o desconto que tinha sido dado na tela de pagamento (ele dependia da forma); o desconto do pedido (cupom, cashback) fica.
4. "desmarcar" tira só a etiqueta de pago; o que entrou no caixa fica.
5. "Alterar cliente" (ao lado do telefone): corrige nome e telefone do pedido. Em pedido que já saiu, foi entregue ou cancelado também corrige o endereço (rua, número, bairro, cidade, complemento, referência). Com "Corrigir também o cadastro do cliente" marcado, o cadastro fica igual e o próximo pedido já vem certo. Pedido que ainda não saiu troca o endereço em "Editar pedido" (que refaz a taxa e também guarda no cadastro).
6. O que o cliente pediu antes: em "Últimos pedidos do cliente", toque na linha do pedido (número e data). Abre ali mesmo os itens, a taxa, o desconto e o valor daquele dia; "Abrir este pedido" leva para o pedido antigo inteiro. Ficam os 5 mais recentes, achados pelo telefone do pedido (pedido do iFood não mostra, porque o telefone de lá é igual para todos).

**Regras e avisos:**
- O pedido foi lançado no nome da pessoa errada: em "Alterar cliente", use a busca do alto ("É outra pessoa? Busque no cadastro"), por nome ou telefone, e toque no cliente certo. O nome e o telefone dele entram nos campos; confira e toque em "Trocar cliente". O pedido passa pra ele e o cadastro de quem estava antes não muda (não escreva o nome novo por cima do antigo com a caixinha do cadastro marcada: isso troca o nome no cadastro da pessoa errada). Se o cliente certo não está no cadastro, toque em "Não está no cadastro: cliente novo", escreva nome e telefone e ele já fica cadastrado. "Voltar pro cliente de antes" desiste da troca.
- Na troca de cliente a entrega continua no endereço que está no pedido, a não ser que você puxe o do cadastro. Pedido que ainda não saiu: depois de escolher o cliente certo, toque em "Entregar no endereço do cadastro". A tela mostra o endereço, a área e a taxa nova antes de salvar ("A taxa de entrega passa de R$ 6,00 pra R$ 8,00"); ao tocar em "Trocar cliente" o pedido fica com o endereço do cadastro, o ponto no mapa, a taxa e o total refeitos (com a tele grátis do dia, se valer), e se o pedido já está na cozinha sai uma via de entrega nova. "Deixar no endereço do pedido" desiste. O mesmo botão aparece sem trocar de cliente, pra levar o pedido pro endereço que está no cadastro de quem já está nele. Pedido já pago ou com o Pix do app esperando: o endereço muda, mas o valor fica como foi cobrado (a tela avisa quanto seria). Cadastro sem endereço não mostra o botão; endereço fora das áreas de entrega ou que o mapa não acha é recusado com a explicação (aí troque o cliente e acerte no "Editar pedido"). Pra escrever um endereço que não está no cadastro, use o "Editar pedido". Pedido que já saiu ou foi entregue: o botão "Usar o endereço do cadastro" preenche os campos com o endereço do cliente escolhido (o valor não muda).
- Cliente com mais de um endereço (casa, trabalho): ao tocar em "Entregar no endereço do cadastro" a tela pergunta "Qual endereço?" e mostra a lista; toque no certo e ela faz a conta da área e da taxa daquele. Com um endereço só, vai direto. Em pedido que já saiu, cada endereço do cliente escolhido vira um botão "Usar: …".
- Vários endereços por cliente: cada cliente tem uma lista de endereços de entrega. Ela se enche sozinha: todo pedido de entrega (app, painel, Editar pedido) guarda o endereço na lista do cliente; a mesma rua com o mesmo número conta como um endereço só. No "Novo pedido" e no "Editar pedido", quem tem mais de um aparece com os botões "Endereços de (nome)" em cima dos campos: um toque preenche e já calcula a taxa. No app de pedidos, o cliente que já pediu naquele aparelho vê "Seus endereços (toque pra usar)". Pra dar nome ("Casa", "Trabalho"), corrigir, cadastrar outro ou excluir: Ajustes > Clientes > "Editar" > "Endereços de entrega". O endereço escrito no alto do cadastro continua sendo o da nota fiscal e fica com o do último pedido.
- A troca de cliente é recusada em dois casos: o pedido usou cashback de quem estava nele (abra o Editar pedido, apague o desconto do cashback e salve: o cashback volta pro saldo do cliente de antes e a troca passa a funcionar; pedido já pago ou que já saiu não dá pra editar, então cancele e lance de novo no nome certo) ou foi recebido em Saldo cliente (acerte a conta em Caixa → Saldo cliente antes). Pedido já entregue que gerou cashback: o cashback fica com o cliente de antes e a tela avisa.
- "Alterar cliente" não mexe em dinheiro: em pedido que já saiu, a taxa de entrega, a área e o total ficam como foram cobrados. Se o endereço novo cai em outra área, a tela avisa quanto custaria. Trocou o telefone: use "Enviar status no WhatsApp" para mandar a mensagem ao número certo.
- "O caixa está fechado. Abra o caixa antes de receber."
- "Este pedido já está pago." / "Este pedido já foi recebido no caixa do salão."
- "Saldo cliente" exige pedido ligado a cliente cadastrado; senão, receba no caixa do salão vinculando o cliente.
- No pinpad o valor é o total exato; se mudou: "O total do pedido mudou… Atualize a tela." Se a maquininha cobrou e o caixa falhou, anote o NSU.

## Pedidos do iFood (no Delivery) e a aba iFood (/delivery/ifood)

**Para que serve:** o pedido feito no aplicativo do iFood entra sozinho no Delivery, com a origem "iFood", toca o som e imprime como os outros. O que se faz aqui (aceitar, pronto, saiu) o iFood fica sabendo e avisa o cliente.

**Como fazer:**
1. Pedido novo do iFood aparece em "Novos" com a etiqueta "iFood nº …". Aceite em até 8 minutos, senão o iFood cancela sozinho. Na aba "iFood" dá para ligar "Aceitar pedido sozinho".
2. Siga as etapas normalmente: "Mandar pra cozinha", "Marcar como pronto", "Saiu para entrega", "Marcar como entregue". Cada mudança é avisada ao iFood na hora. Se o iFood recusar, a etapa não muda e a tela mostra o motivo.
3. O pedido aberto mostra o bloco "iFood": código de coleta (o entregador do iFood diz esse código), quem entrega (a casa ou o iFood), o "Código de entrega do cliente" (só na entrega da casa: mostra se a entrega foi confirmada com código), o localizador para ligar para o cliente, CPF/CNPJ na nota, pagamento, cupons (e quem paga cada um) e taxas.
4. Cancelar: use "Cancelar no iFood" (ou "Recusar" no pedido novo). A tela mostra só os motivos que o iFood aceita naquele momento. O pedido sai do quadro quando o iFood confirmar (alguns segundos). Se o iFood recusar o cancelamento, o pedido continua e a tela avisa.
   - Se aparecer "O iFood não deixa mais cancelar este pedido: lá ele já foi encerrado": se foi entregue, feche a janela e use "Marcar como entregue"; se o pedido não vale mais, use "Cancelar só aqui" (tira do quadro sem mandar nada ao iFood).
5. Cliente pediu para cancelar pelo iFood: aparece o aviso no pedido com "Aceitar" e "Recusar" (recusar exige o motivo).
6. Ligar a loja: aba "iFood" → cole o "ID da loja no iFood" (está no Portal do Parceiro do iFood) → "Ligar loja". A loja precisa ter autorizado o aplicativo antes. A chave "Receber pedidos aqui" desliga a entrada dos pedidos nesta tela (não fecha a loja no iFood).
7. A loja no iFood (aba "iFood", dentro do cartão da loja): mostra se a loja está "aberta no iFood" ou "fechada no iFood" e a lista "O que o iFood confere pra loja abrir" (ligação com o sistema, horário, pausa), cada item com "ok" ou "falta".
   - Pausar: em "Pausar a loja" escolha "por 30 minutos", "por 1 hora", "por 2 horas", "até o fim de hoje" ou "num período que eu escolho" (aí aparecem "Começa" e "Termina"), escreva o motivo se quiser e toque em "Pausar loja". Durante a pausa ninguém consegue pedir; pedido que já entrou continua. O iFood aceita pausa de no máximo 7 dias. Já tem pausa marcada nesse período? A tela recusa ("Já existe uma pausa da loja nesse período"): tire a pausa antiga ou escolha outro período.
   - Reabrir antes da hora: em "Pausas", toque em "Tirar pausa". Pausa criada há menos de um minuto o iFood ainda não deixa tirar: espere um minuto.
   - Horário: "Horário no app do iFood" mostra os sete dias. "Mudar horário" → em cada dia, "Abrir neste dia" ou acerte as horas, "+ outro horário" para um segundo turno, ✕ para tirar → "Salvar horário". Dia sem horário fica fechado. Turno não passa da meia-noite: feche às 23:59 e abra outro no dia seguinte. Dois turnos do mesmo dia não podem se cruzar (a tela avisa qual dia acertar).
   - A pausa e o horário que você acabou de mudar aparecem na hora nesta tela. Já a situação da loja ("aberta no iFood" / "fechada no iFood") e a lista do que o iFood confere podem levar uns dois minutos para acompanhar: toque em "Atualizar", ao lado de "O que o iFood confere pra loja abrir".
   - Se aparecer "O iFood ainda não mostra pra este aplicativo se a loja está aberta ou fechada" (ou "O iFood ainda não deixa este aplicativo mexer na loja"), a pausa e o horário ainda se fazem no Portal do Parceiro do iFood.
8. Avaliações dos clientes (aba "iFood" → "Avaliações dos clientes", /delivery/ifood/avaliacoes): mostra a "Nota da loja no iFood", quantas avaliações existem e quantas contam na nota, e a lista com nota, comentário, data e número do pedido. Em "Período" escolha "De" e "Até" e toque em "Filtrar"; "Ver todas" tira o filtro. "Mais novas" e "Mais antigas" trocam de página.
   - Responder: só a avaliação com a etiqueta "esperando sua resposta" (nota abaixo de 5 com comentário) tem o botão "Responder". Escreva de 10 a 300 letras e toque em "Enviar resposta". O cliente vê a resposta no app do iFood e tem 5 dias para mudar a nota. Sem resposta em 6 dias, o iFood publica a avaliação sem ela.
   - Nota 5 e nota sem comentário são publicadas na hora e não aceitam resposta. "descartada pelo iFood" e "invalidada pelo iFood" não contam na nota.
   - "O iFood não aceitou o texto da resposta": tire xingamento, nome, telefone ou endereço do cliente e link, e envie de novo. "Esta avaliação não aceita mais resposta": ela já foi respondida ou publicada; atualize a tela.
   - Se aparecer "O iFood ainda não liberou as avaliações para este aplicativo", veja e responda pelo Portal do Parceiro do iFood, em Avaliações. As regras completas estão no link "Política de Avaliações do iFood", na própria tela.

**Regras e avisos:**
- Pedido do iFood não se edita aqui: itens, valores, endereço e cliente são os do iFood. Não tem "Editar pedido", "Trocar pra retirada", "Alterar cliente" nem "Adicionar itens".
- O telefone que aparece é o número protegido do iFood (com o localizador); por isso o sistema não manda WhatsApp para esse cliente. Quem avisa o cliente é o iFood.
- "Pago no iFood": o cliente já pagou tudo no aplicativo. O pedido já entra como pago (não tem "Receber" nem "Desfazer recebimento" e não trava o fechamento do caixa), a via da entrega sai como "PEDIDO PAGO" e o app do entregador não manda cobrar. Pagamento na entrega (dinheiro com troco, cartão) aparece no bloco "iFood" e o boy cobra normalmente.
- "Entrega do iFood": quem leva é o entregador do iFood; o pedido vai até "pronto" e o iFood cuida do resto. Esse pedido não aparece para os motoboys da casa no app do entregador. Retirada também para em "pronto" até o cliente buscar.
- Código de entrega do iFood (só quando a casa entrega): o cliente recebe um código no app do iFood dele e fala para o motoboy na porta. Esse código não aparece no sistema (não é o "código de coleta"): só o iFood sabe se confere. No app do entregador, o "Entreguei" de um pedido do iFood pede o "Código de entrega do iFood" e o botão vira "Conferir código e entregar". Código certo: a entrega fecha e o iFood conclui o pedido na hora.
  - "Código não confere. Peça de novo ao cliente.": o motoboy pede o código de novo e digita outra vez. A entrega não fecha com código errado.
  - Cliente sem o código, ou "Não consegui conferir o código com o iFood agora": o botão "Entregar sem o código" só aparece depois de uma tentativa (um código que não conferiu, ou o iFood sem responder). Aí o motoboy toca em "Entregar sem o código" e depois em "Entregar sem código". A entrega fecha do mesmo jeito e o pedido fica marcado para a loja ver.
  - No painel, o bloco "iFood" do pedido mostra em "Código de entrega do cliente": "entrega confirmada com código" (com a hora e se foi o entregador, a loja ou o próprio iFood que avisou que o código foi conferido), "entregue sem código" (com o motivo) ou "Ainda não conferido". Também mostra quantos códigos errados foram digitados.
  - A loja também pode conferir: no mesmo bloco, digite o código que o cliente falou e toque em "Conferir código" (motoboy sem o app, ou que entregou sem código e conseguiu o código depois). Conferido, o pedido passa para "entregue" sozinho em alguns segundos.
  - Sem o código, o iFood encerra o pedido sozinho cerca de 4 horas depois. "Marcar como entregue" no painel continua funcionando sem código.
- Pedido agendado do iFood: o horário de começar o preparo aparece no bloco "iFood". Se o pedido for para a cozinha antes, o iFood só é avisado do preparo quando esse horário chegar.
- "O sistema ainda está sem as chaves do aplicativo do iFood.": falta configurar as chaves no servidor (fale com o suporte).
- "Esta loja ainda não autorizou o aplicativo.": autorize o aplicativo no Portal do Parceiro do iFood e tente de novo.
- O valor pago no aplicativo do iFood NÃO entra no caixa nem no financeiro: o repasse do iFood é lançado à parte. "Marcar como entregue" funciona mesmo se o iFood estiver fora do ar.
- Em Saúde do sistema aparecem "iFood (loja aberta no aplicativo)" e "Pedidos do iFood": se o sinal do iFood parar em horário de serviço, a loja pode aparecer fechada para o cliente.

## Novo pedido ("Pedido por telefone", /delivery/novo)

**Para que serve:** lançar pedido que chegou por telefone, WhatsApp, Instagram ou balcão. Já nasce aceito e imprime na cozinha.

**Como fazer:**
1. Toque nos produtos ("Buscar produto..."); pizza em "Montar pizza".
2. Digite o telefone (cliente conhecido traz nome e endereço) e o "Nome".
3. "Entrega" ou "Retirada". Na entrega, preencha o endereço: com rua e número a taxa aparece sozinha, e se houver promoção valendo (ex.: tele grátis) a tela já mostra "Tele grátis" e tira a taxa do total. Sem número, ou pra repetir, clique em "Calcular taxa de entrega" (ou digite a taxa). A "Cidade" é escolhida na lista das cidades atendidas (Config → "Endereço e cidades"); a primeira da lista já vem marcada, troque quando o cliente for de outra.
4. Escolha "Forma" e "Origem"; em dinheiro, "Troco para quanto?". Opcional: agendar, desconto com motivo, observação.
5. "Criar pedido".

**Regras e avisos:**
- "Adicione itens ao pedido." / "Informe o nome do cliente." / "O pedido mínimo é R$ … (sem contar a entrega)."
- Taxa: "Preencha a rua primeiro."; o endereço do restaurante precisa estar nas Configurações; "fora da área!" quando não cai em nenhuma área.
- "Nenhuma impressora da cozinha recebe esses itens (confira em Impressoras)."

## Áreas e tele (/delivery/areas)

**Para que serve:** desenhar as áreas de entrega no mapa, cada uma com sua taxa, e criar promoções da tele.

**Como fazer:**
1. Clique no mapa para marcar os cantos (mínimo 3). Arraste um canto para mover; arraste a bolinha do meio para criar canto; botão direito apaga. "↶ Desfazer ponto" e "limpar" ajudam.
2. Nome, cor, "Taxa cliente (R$)", e opcionais "Motoboy (R$)" e "Tempo (min)". "Salvar área". Na lista: "Desligar"/"Ligar" ou lixeira.
3. Promoção: nome, "Entrega grátis" / "Desconto em %" / "Desconto em R$", áreas e dias (nenhum = todos), mínimo, validade e horário. "Criar promoção".

**Regras e avisos:** as áreas só valem quando a cobrança escolhida em Config → "Taxa de entrega" é "Por área"; se estiver "Pela distância", a tela avisa em amarelo que as áreas não estão valendo. Erros: "Dê um nome pra área.", "Desenhe a área no mapa (pelo menos 3 pontos)."

## Configurações do delivery (/delivery/config)

**Para que serve:** ligar e desligar o delivery, horários, como cobrar a entrega, endereço e cidades, aviso no app, metas da TV, numeração dos pedidos e testes de WhatsApp e Pix.

**Como fazer:** a tela é dividida em nove partes, na lista da esquerda (no celular, toque na parte para abrir e em "Voltar às configurações" para sair). Cada parte tem o próprio botão de salvar e grava só o que é dela.
1. "Funcionamento": a chave "Delivery ligado" fecha ou abre na hora (feriado, imprevisto). A chave "Aceitar os pedidos do app sozinho" faz o pedido já entrar aceito: imprime na cozinha e o cliente recebe a confirmação.
2. "Horários" (dia marcado "Fechado" em Equipe → Feriados e eventos não aceita pedido no app nem agendado, mesmo com turno nesse dia; vale também para as férias coletivas): em Almoço e em Noite, toque nos dias em que abre e preencha "Começa a agendar" e "Pedido na hora, das" / "até". Embaixo: "Um horário a cada (min)", "Pedidos por horário", "Antecedência (min)", "Tempo de entrega (min)" e "Pedido mínimo (R$)" (sem a taxa, vale na retirada). "Salvar horários". O primeiro horário que o cliente consegue agendar no app fica à frente pelo MAIOR entre a antecedência e o tempo de entrega (ou de retirada) que está no topo do Delivery: com a entrega em 60 min, às 20:00 o primeiro horário é 21:00, mesmo com antecedência de 30. Assim o agendado não passa na frente de quem pediu pra agora. Pedido agendado lançado pelo painel não tem essa trava (quem atende decide).
3. "Taxa de entrega": escolha UM jeito. "Por área" (o valor vem das áreas desenhadas; "Abrir as áreas no mapa") ou "Pela distância" (aí aparecem "Taxa base (R$)", "Valor por km (R$)" e "Distância máxima (km)", com um exemplo de quanto paga um endereço a 2 km). O sistema nunca mistura os dois; o Novo pedido e o app do cliente calculam sozinhos pelo jeito escolhido, e o outro fica guardado. "Salvar taxa".
4. "Endereço e cidades": o endereço do restaurante (ao salvar, vira o ponto de partida no mapa; confira o pino) e as "Cidades que atende": escreva o nome e coloque na lista, "Colocar primeiro" muda qual já vem escolhida no pedido do painel e o ✕ tira. Com mais de uma, o cliente do app precisa escolher a cidade antes de calcular a entrega. "Salvar endereço".
5. "Aviso no app": o texto que aparece no topo do app; em branco não mostra nada.
6. "Metas da TV": a meta de buffet, marmitas, rodízio e pizzas. O dia em branco usa o número da coluna Padrão.
7. "Numeração": os turnos (nome, começa e acaba), "Colocar turno", "Salvar turnos".
8. "WhatsApp": conectar o número e mandar um teste. 9. "Pix": teste de cobrança de R$ 0,01.

**Regras e avisos:**
- Se tocar em outra parte sem salvar, a tela pergunta antes.
- Pedido "pra agora" só na janela de "Pedido na hora"; o agendamento abre antes, para horário dessa janela no mesmo dia. Turno sem dia marcado fica desligado.
- Turnos da numeração: não podem se sobrepor nem repetir nome; "Extra" é reservado para horário fora dos turnos. Turno que passa da meia-noite conta no dia em que começou. Mudança vale só para pedidos novos.
- Sem a chave do mapa, a distância é aproximada (linha reta).
- "Salvo, mas não achei esse endereço no mapa": o ponto de partida continua onde estava; escreva o endereço com número, cidade e estado e salve de novo.

## Cupons (/delivery/cupons)

**Para que serve:** códigos de desconto que o cliente digita no carrinho do app.

**Como fazer:** "Novo cupom": o "Código", o desconto (toque em % ou R$ e escreva o valor) e, se quiser, "Pedido mínimo", "Vale até", "Quantas vezes no total" e a chave "Uma vez por cliente". "Criar cupom". Para mudar um cupom que já existe, toque nele na lista: o painel ao lado abre com as mesmas regras; mude e toque em "Salvar" (só o código não muda). No pé do painel ficam "Desativar"/"Ativar" e a lixeira (excluir). Em cima, os filtros "Valendo", "Vencidos", "Esgotados" e "Desativados".

**Cupom vencido (reativar):** toque no cupom, escolha a data nova em "Vale até" e toque em "Salvar". Data vazia = cupom sem validade. Cupom esgotado: aumente "Quantas vezes no total" e salve. "Desativar"/"Ativar" é outra coisa: desliga o cupom sem mexer na data. Em Nova campanha, cupom vencido ou esgotado não aparece na lista (a tela diz qual ficou de fora); em Gatilhos, um aviso vermelho aparece quando um gatilho ligado está mandando cupom vencido ou esgotado.

**Cupom lançado pelo painel:** no "Novo pedido" e no "Editar pedido" tem o campo "Cupom", embaixo do Desconto: digite o código e toque em "Aplicar". O desconto do cupom é calculado sobre os itens (sem a entrega), aparece numa linha própria no total ("Cupom CÓDIGO") e soma com o desconto dado à mão. Valem as mesmas regras do app: cupom ativo, dentro da validade, com usos sobrando, pedido mínimo e "uma vez por cliente" (pelo telefone); a tela diz qual regra barrou e o que fazer (cupom vencido: mudar a data em Cupons). "Tirar cupom" tira o desconto e devolve o uso. Mudou os itens de um pedido com cupom: o desconto do cupom é refeito ao salvar. Pedido já pago ou com o Pix do app esperando não aceita cupom (o total não pode mudar). Pedido do iFood não tem cupom daqui.

**Regras e avisos:** o código fica em maiúsculas, só letras e números. Excluir apaga de vez; para só parar, use "Desativar". A lista marca "Venceu" e "Esgotou".

## Cashback (/delivery/cashback)

**Para que serve:** devolver ao cliente uma porcentagem do pedido como saldo.

**Como fazer:** a chave no alto liga e desliga na hora, sem mexer nas regras. Em "Como funciona": "O cliente ganha (%)", "Vale por (dias)", "Pode usar por pedido, no máximo (R$)" (vazio = sem limite), "Onde o cliente ganha" ("Cardápio online", "Lançado no painel", "Balcão") e "Não ganha cashback em" (combos, promoções e formas de pagamento; o que está escuro fica de fora). "Salvar regras".

**Regras e avisos:** só o dono muda. À esquerda aparecem o saldo guardado pelos clientes, quantos têm saldo e as "Últimas movimentações"; tocar no nome abre o pedido.

## Campanhas (/delivery/campanhas)

**Para que serve:** mensagens pelo WhatsApp oficial para grupos de clientes, em lotes, no horário marcado, com vendas e total vendido por campanha.

**Como fazer:**
1. "Nova campanha", em quatro passos ("Continuar"):
   - "Para quem": o nome da campanha (só você vê) e quem recebe: "Todos com WhatsApp", "Compraram há pouco", "Não compram há um tempo", "Compram sempre", "Nunca compraram" ou "Têm saldo de cashback". A tela conta os clientes sozinha e mostra ao lado, em "Vai para", quantos são, em quantos dias sai e o custo previsto.
   - "Mensagem": o cupom (opcional), o modelo aprovado pela Meta e o que entra em cada espaço do texto. Ao lado, "Como chega no celular"; "Testar no meu WhatsApp" manda só para o seu número.
   - "Quando e limite": os dias, o horário e "Parar depois de quantas mensagens" (em branco = todos).
   - "Revisar": confira e toque em "Lançar campanha". "Guardar rascunho", no alto, guarda para lançar depois.
2. Dentro da campanha: "Lançar", "Pausar", "Retomar", "Cancelar campanha"; "Do envio até a compra" mostra na lista, enviadas, entregues, leram, pelo link e compraram; "Quem não recebeu" explica o motivo.

**Regras e avisos:**
- Fica de fora quem respondeu SAIR ou não quer promoções. Fora do horário, espera o próximo dia marcado; público maior que o limite diário leva vários dias.
- "Continuar" não deixa passar com algo faltando e diz o que é. Imagem só JPG ou PNG até 5 MB.
- "Não consegui contar os clientes": toque em "Contar de novo"; a campanha não se perde.
- Cancelar: quem está na fila não recebe.
- Parar depois de N mensagens (teto): contam todas as que saíram, inclusive as que falharam. Ao chegar no teto a campanha fica Concluída e quem sobrou na fila aparece como "Ficou fora do limite". Na tela da campanha, em "Como foi feita", na linha "Limite" (ou no botão "Aumentar o limite"): número maior ou vazio devolve os guardados pra fila (campanha concluída volta a enviar no próximo horário); número que já foi alcançado encerra na hora. Serve pra testar uma campanha numa parte da lista antes de mandar pra todos.
- Valeu a pena? (tela da campanha, e colunas Compraram, Vendas, Custo e Retorno na lista de campanhas e no Resultado dos Gatilhos): Custo na Meta = mensagens enviadas × o preço por mensagem de marketing informado em Modelos e limites (sem o preço aparece "—" e um aviso). Compraram depois = quem recebeu e fez a 1ª compra em até 3 dias (delivery, app ou balcão com o nome na comanda; pelo link ou não; pedido ainda aberto já conta; cancelado e convênio não). Conta pela pessoa (telefone), não pelo cadastro: quem tem dois cadastros com o mesmo telefone (o importado e o criado pelo app, com ou sem o 9) entra do mesmo jeito. Retorno "R$ 1 → R$ X" = vendas dessas pessoas pra cada real gasto. Parte delas compraria mesmo sem a mensagem.
- Voltaram a comprar (tela da campanha, logo abaixo do Valeu a pena?): a recompra. Das pessoas que compraram depois da mensagem, quantas pediram de novo depois daquela primeira compra, em 30, 60 e 90 dias (cada prazo soma o anterior e conta do dia da primeira compra de cada pessoa), com quantos pedidos, o valor e quantos foram com cupom e sem cupom. "contando até dd/mm" = o prazo ainda não fechou pra todo mundo, o número ainda pode subir. Retorno com a recompra = primeira compra + o que pediram de novo em 90 dias, pra cada real gasto na Meta. Conta pela pessoa (telefone), como o Valeu a pena?; cancelado e convênio não entram. O bloco só aparece quando alguém comprou depois da mensagem. Pedido sem cupom é o melhor sinal de que o cliente voltou de vez.
- Campanha com botão (resposta automática e lembrete): pela regra da Meta, pagar a mensagem da campanha NÃO abre as 24 horas de conversa; só uma mensagem do cliente abre, e tocar num botão da mensagem conta. Como usar: (1) em Modelos e limites, "Novo modelo", escolha "Campanha com botão (resposta automática)" ou preencha o campo "Botão de resposta" (até 25 letras, ex.: "Quero meu cupom") e envie pra aprovação da Meta; (2) na campanha, ao escolher um modelo com botão no passo "Mensagem", aparece "Quando a pessoa tocar em ...": a chave "Responder sozinho" com a "Resposta na hora" (texto livre, já vem sugerido com o cupom e o link) e a chave "Lembrar quem tocou e não pediu", com "Depois de quantas horas" (de 1 a 23; padrão 20). Nos textos, {nome}, {cupom} e {link} são trocados na hora; *assim* sai em negrito no WhatsApp. O lembrete é um só por pessoa, sai dentro do horário dos automáticos e não vai pra quem já pediu depois do toque, pra quem respondeu SAIR, se as 24 horas já fecharam ou se o cupom venceu. Se o cupom já venceu quando o cliente toca, ele recebe o aviso de que o cupom encerrou, com o link do cardápio. O botão "Parar promoções" continua valendo como SAIR. Na tela da campanha, o bloco "Respostas do botão" mostra Tocaram no botão, Receberam a resposta, Receberam o lembrete e Tocaram e compraram, os textos em "Ver as mensagens", e "Testar no meu WhatsApp" (manda a mensagem pro seu número; tocando no botão a resposta chega; custa uma mensagem e não entra nos números). Esses textos livres não pagam o preço de marketing; a Meta dá uma cota grátis de conversas de atendimento por mês e cobra o que passar dela. Modelo sem botão continua funcionando como antes. Por enquanto só nas campanhas (os Gatilhos não respondem ao botão).
- Limite por dia (Delivery → WhatsApp, "Máximo de mensagens por dia") acompanha o limite que a Meta dá ao número (começa em 250; em 12/12/2026 a Meta liberou 2.000). Vale para campanhas e gatilhos somados.

## Gatilhos automáticos (/delivery/gatilhos, aba em App do delivery)

**Para que serve:** mensagens que saem sozinhas: Comprou, Primeira compra, Cupom, Comprou de campanha, Cashback, Expiração de cashback, Inativo, Em risco, Nunca comprou, Aniversariante, Carrinho abandonado.

**Como fazer:** as mensagens ficam em dois grupos, "Vender de novo" e "Avisar e agradecer". Toque no nome para abrir o painel ao lado: escolha o modelo, o que entra em cada espaço e o cupom, veja como chega e toque em "Salvar". A chave na linha liga e desliga na hora, sem mexer na mensagem. Embaixo, "Últimos envios" diz quem recebeu e se comprou. "Horário e limites" leva para Modelos e limites.

**Regras e avisos:** a chave só liga depois de escolher a mensagem ("Falta escolher a mensagem"). Se o texto usa o código do cupom, é preciso escolher o cupom. O mesmo cliente recebe no máximo uma a cada X dias, na faixa de horário de Modelos e limites. O "Carrinho abandonado" só sai para quem montou o carrinho com a casa aceitando pedido e enquanto ainda dá para pedir naquele mesmo turno: com a casa fechada (à noite num dia sem noite, domingo, feriado marcado "Fechado", delivery fechado na mão) ninguém recebe a mensagem nem o cupom.

## Modelos e limites do WhatsApp (/delivery/whatsapp, aba "WhatsApp" em App do delivery)

**Para que serve:** ver os modelos na Meta (Aprovado, Em análise, Recusado, Pausado pela Meta, Desativado), criar modelo e definir limites.

**Como fazer:**
1. Novo modelo: texto sugerido (opcional), nome (letras minúsculas, números e _), Marketing ou Utilidade, texto, exemplo de cada variável, rodapé (até 60 letras). "Enviar pra aprovação".
2. Limites: máximo por dia, intervalo dos gatilhos por cliente, horário dos gatilhos e preço por mensagem (só estimativa). "Salvar limites".

**Regras e avisos:** promoção e convite são marketing; agradecimento e aviso de cashback são utilidade (mais barato); a Meta pode mudar. Número novo começa com 250 pessoas por dia. Modelo com imagem se cria no gerenciador da Meta.

## Atendente do WhatsApp (IA) (/delivery/whatsapp/atendente, aba "Atendente (IA)" em App do delivery)

**Para que serve:** a IA lê o que os clientes escrevem no WhatsApp da loja. Ela pode só guardar na tela o que responderia (rascunho, nada é enviado) ou responder os clientes sozinha, nos assuntos que o dono liberar.

**Como fazer:**
1. Em "Como ela está" há três interruptores. "Ler as mensagens e escrever rascunhos": os rascunhos aparecem uns 2 minutos depois que um cliente escreve, e nada é enviado. "Responder os clientes sozinha": a IA passa a enviar a resposta pelo WhatsApp da loja; pergunta antes de ligar e desliga na hora (volta a só escrever o rascunho). "Anotar pedido pela conversa" (nasce desligado): ela passa a anotar o pedido ali mesmo, em vez de só mandar o link (veja "Pedido pela conversa" abaixo).
2. "Assuntos em que ela responde sozinha": um interruptor por assunto. Nascem ligados horário, cardápio, entrega, fazer pedido, marmita, rodízio e buffet, pagamento e cumprimento; nascem desligados situação do pedido, reserva, cupom, reclamação, fornecedor e outro. Nos desligados ela só escreve o rascunho e a conversa fica para a equipe.
3. "Avisar o cliente quando for assunto para a equipe" (nasce desligado): ligado, ela manda um recado curto dizendo que alguém da equipe continua o atendimento; desligado, ela fica quieta.
4. Em "O que a IA sabe", escreva o que não está no cadastro: dias e preço do rodízio e do buffet, como funciona a reserva, marmitas, formas de pagamento no salão. Toque em "Salvar". Horário e taxa do delivery, o cardápio do app e o cardápio do dia publicado pela cozinha ela lê sozinha ("Ver tudo o que a IA lê do cadastro" mostra): o buffet de hoje e do próximo dia publicado, e, separado, o que dá para escolher em cada marmita (pratos quentes e carne, com quantos de cada), seguindo as marcas de cada prato em Cardápio do dia. Dia sem cardápio publicado ela não inventa: passa para a equipe. Dos pedidos que aquele telefone fez nos últimos 2 dias ela lê a situação, os itens, o total (itens, taxa e desconto) e a forma de pagamento, então responde "quanto deu?" e "o que veio no meu pedido?". Mudar um pedido já feito (trocar a forma de pagamento, o endereço, um item, cancelar) continua com a equipe: ela diz o que sabe e chama uma pessoa.
5. Em cada rascunho: "O cliente escreveu", "A IA mandaria" (ou "A IA mandou", com a etiqueta "Enviada ao cliente às HH:MM") e "A equipe respondeu pelo celular". Marque "Boa" ou "Ruim" (no ruim dá pra escrever o que estava errado), ou toque em "Corrigir" para mudar só o pedaço errado e "Salvar correção". "Tirar a nota" desfaz; "Corrigir de novo" reabre a correção.
   - **Explicar o que ela errou e deixar a IA refazer:** em "Corrigir", no campo "O que ela errou, ou o que você queria", escreva do seu jeito (ex.: "ele queria saber do rodízio, não da pizza para entrega"). Para falar em vez de digitar, toque em "Falar", fale e depois em "Parar de ouvir": a fala vira texto no campo (dá pra corrigir antes de continuar). Toque em "Refazer com a IA": ela escreve a resposta nova no campo "Como a resposta devia ter sido", lendo a sua explicação, a pergunta do cliente, a resposta antiga e o que a equipe respondeu pelo celular. Confira, mude o que quiser e toque em "Salvar correção". Pode explicar de outro jeito e refazer quantas vezes quiser.
   - "Refazer com a IA" não envia nada ao cliente e não muda a nota do rascunho; só "Salvar correção" guarda. A explicação fica guardada junto com a correção e vai como exemplo para as próximas respostas (as 12 correções mais recentes). Cada "Refazer" é uma consulta paga à IA, do mesmo tamanho de uma resposta dela.
   - O botão "Falar" usa o reconhecimento de voz do navegador (Chrome, Edge, Safari) e pede para liberar o microfone na primeira vez; em navegador sem esse recurso o botão não aparece. Se aparecer "O navegador não deixou usar o microfone", libere o microfone para o site no cadeado ao lado do endereço.
6. Filtros no topo: Para avaliar, Todas, Boas, Corrigidas, Ruins, Faltou saber. Em "Por assunto", "Ver" mostra só aquele assunto, com a porcentagem de boas.

**Regras e avisos:** a IA decide entre responder, chamar uma pessoa (reserva, reclamação, pedido com problema, o que ela não sabe) ou ficar quieta (só "obrigado", figurinha). Com "Anotar pedido pela conversa" desligado ela não anota pedido: manda o link. Com a resposta automática ligada, ela só envia quando: o assunto está liberado; a mensagem tem até 20 minutos (ligar o interruptor não responde o que ficou para trás); a loja ainda não respondeu e o cliente não escreveu de novo; ninguém da equipe respondeu pelo celular naquela conversa na última hora (curtida, figurinha, foto ou arquivo sem texto, como o cardápio em PDF, não conta); e ela ainda não respondeu 8 vezes àquele cliente em 24 horas (16 com o pedido pela conversa ligado, porque montar um pedido leva mais mensagens). Quando não envia, o rascunho mostra "Não enviou:" com o motivo. Na primeira mensagem do dia ela diz que é a atendente virtual. As 12 correções mais recentes do dono vão para a IA como exemplo nas respostas seguintes. "Faltou saber" lista o que ela não achou; vale escrever a resposta em "O que a IA sabe". A coluna da equipe (e o "ficar quieta quando a equipe está na conversa") só funciona depois que o campo smb_message_echoes for assinado nos Webhooks do app do WhatsApp, no painel da Meta. Com a resposta automática ligada ela responde em uns 15 a 20 segundos: espera 7 segundos de silêncio (para juntar mensagens seguidas) e pensa a resposta. Só com o rascunho ligado, espera 90 segundos de silêncio. Cada produto é lido com o horário do cadastro cruzado com os turnos do delivery: pizza cadastrada "todos os dias" aparece para ela como sexta e sábado à noite, se é só aí que o link abre à noite. Ela não marca reserva nem oferece marcar (manda o link de reservas, se ele estiver em "O que a IA sabe"). Antes de mandar o link ela olha a agenda de Reservas dos próximos 60 dias, com a mesma conta do site: turno fechado pela equipe sem motivo, ou no limite de lugares ou de reservas, é LOTADO. Aí ela não manda o link: diz que as reservas daquele dia estão lotadas, que haverá algumas mesas por ordem de chegada, e chama a equipe para dizer se tem disponibilidade. Se a equipe fechou o turno e escreveu um motivo (ex.: evento), ela só diz que não estamos recebendo reservas para aquele dia e chama a equipe. Sobrando menos de 20 lugares, ela sabe o maior grupo que ainda cabe. Para ela parar de mandar o link num dia, basta fechar o turno em Reservas. Ela também não oferece o cardápio de hoje depois das 14:00 e só chama o cliente pelo nome quando o nome do WhatsApp parece nome de gente. Perguntada sobre a partir de que horas dá para pedir, ela diz os dois horários de "Horários e agendamento": quando abre o pedido agendado e quando abre o pedido para agora. O que já abriu no dia ela não anuncia com a hora de abertura, só até quando vai. Pergunta aberta ("vocês estão atendendo hoje?") recebe as duas coisas: o que tem no salão naquele turno (rodízio e à la carte, ou buffet, conforme "O que a IA sabe") e a entrega/retirada pelo link. O app do cliente também mostra os dois enquanto está fechado. Ela sabe quando a casa está fechada e quando não tem ninguém da equipe na loja: considera a equipe presente de 3 horas antes de abrir até 1 hora depois de fechar cada turno de "Horários e agendamento", e ninguém nos dias sem turno e nos dias marcados "Fechado" em Feriados. Com a loja vazia, o recado de assunto para a equipe muda: diz que estamos fechados, que a equipe não está presente e que alguém responde quando a casa voltar (com o dia). Dentro da mesma conversa ela não cumprimenta de novo: vai direto à resposta. A saudação automática do WhatsApp Business do celular (a mensagem que o próprio aplicativo manda quando o cliente escreve pela primeira vez) não conta como alguém da equipe: a IA responde mesmo assim e não repete o que a saudação diz. Promoção da taxa de entrega cadastrada em Áreas de entrega ela conta quando está valendo; e, assim que o cliente passa rua, número e cidade, o sistema põe na resposta o valor da entrega naquele endereço (grátis, a taxa, ou fora da área), sem esperar o resumo. Se ele manda rua, número e bairro sem a cidade, a conta sai com a cidade da loja e a linha diz "se for em" essa cidade. Se o cliente quer mais carnes (ou pratos quentes) do que vem na marmita e a casa vende aquela comida no grupo Adicionais com preço, ela oferece como adicional pago e o sistema cobra a mais barata das escolhidas; sem preço de adicional no cardápio, ela diz a regra. Cliente que pediu SAIR não entra. A tela guarda 7 dias de números. "Envio falhou" quer dizer que a Meta recusou a mensagem; aparece também na Saúde.

**Pedido pela conversa (interruptor "Anotar pedido pela conversa"):** ligado, a IA anota o que o cliente pede: as marmitas do cardápio do dia (só com o cardápio de HOJE publicado pela cozinha, com os pratos e carnes marcados para cada marmita e a regra de quantos de cada) as pizzas, quando o link também as vende (tamanho, sabores até o limite do tamanho e borda; sabor em falta não entra), e os itens sem escolha do app (bebida, doce, porção). Combo e o resto do cardápio continuam pelo link. Ela sabe o preço de cada sabor e de cada borda em cada tamanho, e escreve a lista de sabores quando o cliente pergunta. A localização que o cliente manda ela não abre: pede o endereço por escrito. Ela pergunta de uma vez o que falta: entrega ou retirada, endereço (e a cidade, quando a casa atende mais de uma; se o telefone já recebeu em algum endereço, ela oferece esse), forma de pagamento (as do app: dinheiro com troco, cartão na entrega, Pix agora quando o Pix está configurado; forma que pede código fica de fora) e se é para agora ou para um dos horários de hoje. Quem confere tudo contra o cadastro, calcula a taxa de entrega (com a promoção de tele, se houver) e o total é o sistema, não a IA: ele manda o resumo "Confere o seu pedido" com o total e pede o SIM. O pedido só é criado quando o cliente responde SIM (ou "pode", "confirma", "ok", um joinha) logo depois de uma mensagem que pediu o SIM, sem mudar nem perguntar nada; "sim, mas troca o feijão" não confirma, vira resumo novo. O resumo vale 40 minutos. Se o preço ou a taxa mudou entre o resumo e o SIM, o pedido não é criado e o cliente recebe o resumo novo. O pedido nasce no Delivery como os do link (origem WhatsApp): com o aceite automático ligado já vai para a cozinha (e o cliente recebe a confirmação uma vez só, pela conversa, com o número, o total e o link para acompanhar); com o aceite desligado, fica esperando a equipe aceitar no painel e o cliente é avisado quando aceitarem; com Pix agora, o cliente recebe o código copia e cola numa mensagem sozinha (vale 15 minutos) e o pedido só segue depois de o Pix cair; pedido agendado espera a hora. Pela conversa não tem cupom nem cashback, e só pedido para hoje. Pedido de verdade só nasce com "Responder os clientes sozinha" ligado e o assunto "Quer fazer um pedido" liberado; só com o rascunho ligado, a tela mostra o resumo que ela mandaria (etiqueta "Resumo do pedido") e nada é criado. Quando alguém da equipe respondeu pelo celular naquela conversa na última hora, ela não cria pedido. Etiquetas no rascunho: "Resumo do pedido", "Pedido criado" e "Pedido não confirmado" (não deu para criar, ou a criação não terminou: confira no Delivery se o pedido existe). Cada resposta leva uns 15 a 20 segundos.

**Conversas antigas do celular (cartão na mesma tela):** a Meta entrega as conversas dos últimos 6 meses do WhatsApp Business do celular (o que o cliente escreveu e o que a equipe respondeu; sem grupos e sem os arquivos de foto e áudio), pra IA aprender como a casa responde. Só dá pra pedir nas 24 horas depois de conectar o número e uma vez por conexão; "Conectar WhatsApp" (Delivery → Configurações) já pede sozinho, mas só quando consegue ver que a linha history está assinada nos Webhooks do app na Meta (sem ela as conversas não chegam e a chance se perde); se não estiver, ou se não der pra conferir, ele não pede e o cartão mostra o botão "Pedir o histórico agora", que pergunta antes se a linha está assinada. Situações do cartão: "Ainda não puxadas" (o prazo passou; "Como puxar" mostra o passo a passo: assinar a linha history nos Webhooks do app na Meta, desconectar no celular em WhatsApp Business → Configurações → Conta → Plataforma empresarial → Desconectar conta, tocar em "Conectar de novo" e aceitar compartilhar o histórico), "Pedido à Meta", "Chegando" com a porcentagem, "Completo", "Recusado no celular" (o compartilhamento não foi aceito) e "A Meta não aceitou" (com "Tentar de novo" enquanto estiver no prazo). Enquanto o número está desconectado, os avisos de pedido e as campanhas não saem: fazer numa hora sem movimento. O cartão mostra só quantas mensagens foram guardadas e o período; quando os dados de um cliente são apagados, as conversas antigas dele saem junto.

**Jeito da casa (cartão no topo da mesma tela):** a IA estuda as conversas antigas guardadas e monta um resumo de como a equipe responde: o jeito de falar, o caminho de cada assunto e as respostas de sempre. Toque em "Estudar as conversas antigas" e confirme. Ela lê uma amostra das trocas de pergunta e resposta (as mais recentes de cada conversa), sem as listas de transmissão e com telefone, e-mail, documento e chave Pix escondidos. A leitura anda sozinha de 5 em 5 minutos, em partes, e leva de 10 a 20 minutos; dá pra sair da tela. Quando termina aparece "Proposta para você aprovar": leia, corrija direto no texto e toque em "Aprovar e usar" (ou "Excluir proposta"). Só o texto aprovado passa a ser lido pela atendente, que continua em modo silencioso. "Para você conferir" lista preços, horários e regras que apareceram nas conversas e podem ter mudado: eles não entram sozinhos; o que estiver certo vai em "O que a IA sabe". Depois de aprovado o texto fica no cartão pra corrigir ("Salvar o texto"; apagar tudo e salvar faz a IA deixar de usar) e "Estudar de novo" faz outra proposta. Se o texto aprovado disser um preço ou horário diferente do cadastro ou de "O que a IA sabe", valem o cadastro e "O que a IA sabe". O cartão só aparece quando há conversa antiga guardada, e o estudo precisa de pelo menos 30 trocas. O custo de cada estudo aparece na proposta. Se parar com erro quatro vezes seguidas, aparece "O estudo parou": exclua e estude de novo.

## Entregadores (/delivery/entregadores)

**Para que serve:** cadastrar motoboys, dar acesso ao app de entregas, definir quanto ganham e ver onde estão.

**Como fazer:**
1. "Novo entregador": "Fixo, da equipe" (escolha a pessoa; já entra com a regra dos fixos) ou "Eventual" (nome e telefone). Marque Almoço/Noite e toque em "Adicionar".
2. Toque no nome para abrir o painel ao lado. Acesso: "Gerar código" (ou "Trocar o código") e "Mandar no WhatsApp"; ou "QR code e link" e ele toca em "Ler QR code" no app.
3. Celular perdido ou link vazado: "QR code e link" → "Trocar o link".
4. "Quanto ganha": fixo do almoço, fixo da noite, grátis dentro do fixo, cada grátis a mais, por tele (vazio = pela área) e troco que leva. A frase embaixo explica quanto ele ganha com esses valores. "Salvar". "Desativar"/"Reativar" fica no pé do painel.
5. "Ver no mapa" na linha mostra onde ele está. Os filtros separam ativos, fixos, eventuais e desativados.

**Regras e avisos:** o código vale uma vez e por 7 dias; quem já entrou continua entrando. "No app agora" = posição de até 3 minutos. Fora do turno dele, ganha só a área. Pedido do iFood que a casa entrega: no "Entreguei" o app pede o código de entrega que o cliente fala (veja "Pedidos do iFood").

## Caixa dos motoboys (/delivery/entregadores/caixa)

**Para que serve:** no fim do turno, conferir o dinheiro e as maquininhas do motoboy e lançar os pedidos dele no caixa.

**Como fazer:** confira a forma de cada pedido (troque se ele marcou errado), o "Troco que levou", o dinheiro em "Contei" e a "Soma dos comprovantes". Pagou de dois jeitos? Toque em "Dividido" e escreva quanto foi em dinheiro. A diferença aparece na hora. "Fechar o caixa de (nome)". Embaixo ficam os fechados de hoje.

**Regras e avisos:**
- "O caixa está fechado. Abra o caixa antes de fechar o do motoboy."
- Não bateu: pede "Fechar mesmo assim" e a diferença fica registrada.
- "Chegou entrega nova desse motoboy. Atualize a tela e confira de novo."
- Pix online já sai pago e não aparece. O caixa do salão só fecha depois que todos os motoboys fecharem.

## Acerto do dia (/delivery/entregadores/acerto)

**Para que serve:** calcular o pagamento de cada entregador no dia (fixo + teles) e registrar; aparece em "Meus ganhos" no app dele.

**Como fazer:** escolha o dia no alto (abre em hoje), toque no nome do entregador, ajuste o "Fixo" ou ponha um "Acréscimo" se precisar e toque em "Registrar acerto de R$ …". A chave "Paguei com dinheiro do caixa" vem ligada: já lança a saída no caixa aberto e a despesa; desligue se pagou de outro jeito. "Como é feita a conta" explica o cálculo.

**Regras e avisos:** antes das 15h é almoço, depois noite. No almoço, a regra dos fixos cobre as primeiras teles grátis e paga as seguintes; tele cobrada paga a área. Confira o recebido com o caixa antes.

## Marmitas do Kern: pedidos e etiquetas (/delivery/kern)

**Para que serve:** ver os pedidos de marmita do dia, imprimir as etiquetas e a lista de conferência. As outras partes ficam nas abas da mesma tela: Pedidos, Cardápio, Funcionários, Relatório, Pesquisa e Ajustes.

**Como fazer:**
1. Abra Delivery, aba "Kern". As setas mudam o dia (pulam o domingo) e as pílulas filtram a filial.
2. "Imprimir as que faltam" manda só as etiquetas que ainda não saíram. "Imprimir todas" manda de novo e pede confirmação. A impressora é a marcada para marmitas em Impressoras; sem ela, abre uma folha no navegador.
3. "Lista de conferência" abre uma folha A4 por filial para conferir a entrega.
4. "Lançar pedido": digite o nome, toque na pessoa, escolha filial, até 4 porções, proteína e salada. O lápis edita, a lixeira exclui.

**Regras e avisos:** a lista se atualiza sozinha a cada minuto e antes de imprimir. Pedido lançado para hoje depois das 08:35 não entra sozinho na entrega: atualize em Ajustes, "Gerar ou atualizar os pedidos de hoje". "Fora do cardápio" quer dizer que o cardápio mudou depois do pedido.

## Cardápio do Kern e dias sem marmita (/delivery/kern/cardapio)

**Para que serve:** cuidar das 4 semanas de cardápio, que se repetem sozinhas, e fechar dias.

**Como fazer:**
1. Escolha a semana e toque em "Editar" no dia. Para mudar uma data só, ligue "Mudar só em" antes de salvar; dá para mudar até a hora em que os pedidos desse dia abrem. "Voltar ao cardápio da semana" desfaz.
2. "Trocar a semana que vale" muda qual semana vale agora ou na próxima; as seguintes continuam a ordem.
3. "Fechar um dia" tira a marmita daquela data. "Liberar o dia" desfaz. Feriado marcado como fechado em Feriados entra sozinho e se muda lá.

## Funcionários e relatório do Kern (/delivery/kern/funcionarios e /delivery/kern/relatorio)

**Para que serve:** a lista de quem pode pedir marmita e o total por filial e por funcionário.

**Como fazer:** em Funcionários, adicione um nome ou cole vários, um por linha (quem já está não entra de novo). Excluir tira da lista, mas os pedidos antigos continuam no relatório. Em Relatório, escolha o período e toque em "Baixar planilha".

## Pesquisa das marmitas do Kern (/delivery/kern/pesquisa)

**Para que serve:** ver o que os funcionários do Kern acharam das marmitas, resolver marmita que veio errada e fazer votação de pratos. Só o Brasa vê; o Kern não vê as respostas.

**Como fazer:**
1. Abra Delivery, aba "Kern", "Pesquisa". "Semana anterior" e "Próxima semana" mudam o período.
2. Marmita errada: resolva com a pessoa e toque em "Marcar resolvido" ("Voltar para resolver" desfaz). Se a pessoa mandou foto, ela aparece ao lado; toque nela para abrir grande.
3. Votação: escolha até que dia fica aberta, desmarque os pratos que não quer na lista e toque em "Abrir a votação". "Encerrar agora" fecha antes; "Reabrir" volta enquanto o prazo não passou. Só uma por vez.

**No aplicativo do Kern:** antes do pedido seguinte a pessoa responde "Boa", "Mais ou menos" ou "Ruim" sobre a última marmita (até 7 dias) e pode pular. "Minha marmita de hoje veio errada" aparece da hora da entrega até as 14:00; ali a pessoa diz o que aconteceu e pode tirar uma foto ou escolher uma da galeria (opcional). Cada pessoa vota uma vez e pode mudar o voto até o fim.

## Ajustes do Kern: senhas, horários, filiais e avisos (/delivery/kern/ajustes)

**Para que serve:** dar acesso ao administrativo do Kern e ajustar horários, filiais, pedido de entrega e avisos.

**Como fazer:**
1. "Criar senha" (só o dono): escreva o nome, ligue o que a pessoa pode fazer e gere. A senha aparece uma vez só: copie e mande com o endereço que está no cartão. "Mudar" troca o que ela pode fazer ou gera outra senha; excluir tira o acesso na hora.
2. Horários: quando os pedidos abrem na véspera, quando fecham (no máximo 08:30) e a hora da entrega.
3. Filiais e pedido de entrega: ligue "Criar os pedidos sozinho", escolha o item cobrado e o cliente de cada filial. De segunda a sábado, às 08:35, cada filial vira um pedido no Delivery em "Saldo cliente", que vira conta a receber. Filial sem cliente não gera pedido.
4. Pesquisa e avisos: ligue ou desligue a pergunta e o aviso de marmita errada, marque quem da equipe recebe no celular (precisa do aplicativo Motelli Equipe) e quantos minutos antes os funcionários são avisados de que os pedidos vão fechar.
5. "Lista no WhatsApp" (só o dono muda): cinco minutos depois de fechar os pedidos (08:35), a lista de conferência vai em PDF para os números cadastrados, só nos dias com pedido. Na primeira vez, toque em "Enviar para aprovação" e espere a Meta aprovar o modelo da mensagem. Depois adicione cada número com o DDD, escolha se recebe todas as filiais ou só uma, use "Enviar teste" (vai com nomes inventados) e ligue "Mandar sozinho". Embaixo de cada nome aparece se a lista de hoje foi enviada, entregue ou lida. Se entrar pedido depois das 08:35, "Mandar a lista de hoje agora" manda de novo para todos. Se não sair, o sistema tenta 3 vezes e avisa na Saúde do sistema.

**O que o administrativo do Kern faz com a senha:** entra pelo endereço com /kern, vê os pedidos do dia e abre a lista de conferência. Se estiver ligado, lança pedido de dia ainda aberto, cuida dos funcionários e vê o relatório. Pode trocar a própria senha em "Trocar senha", no topo: escreve a de hoje e a nova, com 10 caracteres ou mais, letras e números, sem sequência (1234) e sem Kern, Brasa, marmita ou o nome do acesso. Os outros aparelhos com a senha antiga saem na hora. Quem esquecer pede outra ao Brasa (Ajustes, "Mudar", "Trocar a senha"). Não imprime etiqueta, não edita nem exclui pedido, não vê a pesquisa e não entra no resto do sistema.

**Avisos no celular do Kern:** funcionam só dentro do aplicativo Motelli Marmitas (já está na Play Store; na App Store está em análise). A pessoa toca em "Receber avisos no celular". Um aviso sai quando os pedidos abrem e outro antes de fechar, só para quem ainda não pediu. Dia sem entrega ou sem cardápio publicado não avisa. Pelo link no navegador dá para pedir, responder e votar, mas não chegam avisos.

## Relatórios do delivery (/delivery/relatorios)

**Para que serve:** "Hoje", "7 dias" ou "30 dias": pedidos, faturamento, ticket médio, a receber e cancelados; tabelas por origem, bairro, forma de pagamento e entregador.

## Vitrine do app (/delivery/vitrine)

**Para que serve:** mudar o que o cliente vê no app: banner do topo, sugestões "Quer adicionar?" e cupons automáticos. Vale na hora. Mostra números dos últimos 7 dias.

**Como fazer:**
1. Destaques do topo: "+ Novo", título, subtítulo, produto ou pizza, selo, foto; "Salvar destaque" ou "Apagar".
2. Sugestões: "+ item" em cada grupo; ✕ para tirar.
3. Gatilhos de cupom ("Boas-vindas", "Ficou parado sem escolher", "Carrinho abandonado"): ligue, escolha o cupom e os minutos.
4. "Pré-visualizar no celular".

**Regras e avisos:** com a casa fechada, "Ficou parado sem escolher" e "Carrinho abandonado" não aparecem no app (a pessoa não tinha como pedir); o de boas-vindas aparece normalmente. O preço do banner é o do cardápio. No máximo um cupom por cliente por dia; nunca com produto em promoção ou outro cupom, nem no carrinho. O cupom tem que estar ativo em Cupons.

---

## Cardápio do dia (/cardapio-do-dia)

Menu Site e apps. Precisa da permissão "Cardápio do dia (site)".

**Para que serve:** montar o cardápio do buffet (site e TV), marcar os pratos das marmitas do delivery, escolher as saladas e trocar as marmitas do convênio num dia.

**Como fazer:**
1. Escolha o dia (setas ou data). Dia vazio: "Começar a partir de:" copia do mesmo dia da semana anterior ou do último preenchido.
2. Em Proteínas, Carboidratos e Especial do dia, clique ou busque os pratos (Enter põe o primeiro; dá para digitar prato novo). Ao lado, marque as marmitas (Tradicional, Do Dia; Premium no sábado).
3. Confira "LIVRE (R$)" e "KG (R$)".
4. "Publicar no site" (ou "Salvar e publicar"). Também: "Salvar rascunho"/"Salvar sem publicar", "Publicar o que está salvo", "Tirar do ar", "Apagar".
5. "Catálogo de pratos": cadastre vários (um por linha) ou tire do catálogo.
6. Saladas: marque e clique em "Salvar só para este dia" ou "Gravar como padrão de (dia)"; "+ nova salada" e "Adicionar".
7. Marmitas do convênio: pratos (até 4), proteínas e salada do dia; "Gravar só este dia".

**Regras e avisos:**
- Status: "no ar", "no ar · com alterações não publicadas" ou "rascunho". "Histórico de publicações" mostra quem fez.
- Marmita sem prato não pode ser pedida. Prato sem preço de adicional não entra como adicional (preço no cardápio do salão).
- Site e TV mostram sempre a tabela de preços do buffet.
- Marmitas do convênio só mudam antes de abrirem os pedidos do dia.
- **Prato repetido:** a IA lê cada prato do catálogo e guarda o ingrediente de destaque (berinjela, abobrinha, peixe...) e o jeito de preparo marcante (lasanha, empanado, escondidinho...). Se dois pratos do dia repetem, aparece o aviso "Prato repetido" (no celular, cada prato mostra "repete ..."). Frango, carne, arroz, feijão, batata e massa podem repetir; a sobremesa não conta no preparo. Ao publicar com repetido, o sistema pergunta: "Voltar" (não publica) ou "Publicar mesmo assim" com o motivo. Aí quem tem a caixinha "Receber aviso no celular quando o cardápio for publicado com prato repetido" (em Colaboradores) recebe a notificação, e o aviso fica em "Publicados com prato repetido" na tela do painel ("Visto" tira o destaque).
- **Corrigir o que a IA leu:** no "Catálogo de pratos", clique na linha de ingredientes embaixo do prato e ajuste (separado por vírgula) e o preparo. Prato corrigido à mão a IA não muda mais.
- **Ideias para este dia:** "Sobras de (dia anterior)" sugere o que fazer com a sobra de cada prato (ex.: carreteiro → bolinho de carreteiro) e "Faz tempo que não sai" mostra pratos bem usados que não aparecem há 14 dias ou mais. Um toque põe o prato no cardápio; depois é só salvar e publicar.
- Prato novo é lido pela IA na hora de publicar; os outros são lidos sozinhos de 10 em 10 minutos.

---

## Fichas técnicas (/fichas-tecnicas)

Menu Cozinha. Precisa da permissão "Fichas técnicas (custo dos pratos)". A chefe no celular não vê custo.

**Para que serve:** a receita de cada prato (ingredientes, quantidade e quanto rende pronto) e o **custo por kg com o preço de hoje**. O preço vem do produto do estoque (último preço de compra, que muda a cada nota lançada). As 156 receitas da planilha "FICHA TÉCNICA v04" (set/2025) foram importadas; a coluna "R$/kg 2025" mostra o que a planilha dizia.

**Como fazer:**
1. A lista mostra cada ficha com "Rende", "R$/kg hoje", "R$/kg 2025" e a diferença. Filtros: busca, categoria, "Com pendência" e "Mais caras primeiro".
2. "Nova ficha": escreva o nome e clique; a ficha abre para preencher.
3. Na ficha: nome, categoria, "Rende (kg pronto)", "Rende o quê" (1 forma, porção), "Usada dentro de outras fichas" (molho, massa, base) e observações. "Salvar".
4. Ingredientes: quantidade e unidade (kg, g, L, ml, un) mudam ao sair do campo. "Ligar a um produto ou ficha" (ou "Trocar") abre a busca: "Produto do estoque" ou "Outra ficha" (ex.: o molho branco dentro da lasanha). "Deixar sem ligação" usa o preço da planilha. O ✕ tira o ingrediente da ficha.
5. Quando a unidade da receita não bate com a do produto (receita em kg, produto vendido por unidade), aparece "1 un = __ kg": diga quanto vem em uma unidade. Vale pra todas as fichas com esse produto.
6. "Prato do cardápio do dia": ligue a ficha ao prato pra o custo aparecer no cardápio.
7. "Excluir ficha" apaga de vez (não dá se ela for usada dentro de outra).

**Regras e avisos:**
- "pra ligar" / "ingrediente(s) pra acertar": ingrediente sem produto, produto sem preço, ou unidade sem conversão. Enquanto isso o custo usa o valor da planilha de 2025.
- Líquido em litro com receita em kg conta 1 L ≈ 1 kg.
- Custo por kg = soma dos ingredientes ÷ quanto rende pronto. Sem rendimento, não dá o custo por kg.

## Clientes (/clientes)

Menu Ajustes. Abre para quem tem Salão, PDV, Delivery ou Financeiro.

**Para que serve:** cadastro de clientes (NF-e, fiado, delivery, campanhas).

**Como fazer:** busque por nome, telefone, CNPJ ou CPF, ou use os filtros "Todos", "Com cashback" e "Sem benefícios". A lista mostra 50 por vez: "Mostrar mais" traz os próximos. Clique na linha para abrir o painel do cliente ao lado (no celular, por cima): cashback, endereços de entrega, cadastro e compras antigas.

"Novo cliente" ou, no painel, "Editar cadastro": nome ou razão social (obrigatório), telefone, CNPJ ou CPF, inscrição estadual, e-mail, "Limite do fiado" (vazio = sem limite), "Promoções pelo WhatsApp", aniversário, "Sem benefícios" e o endereço do cadastro, que sai na nota. "Salvar". Se fechar com mudanças sem salvar, o sistema pergunta antes.

**Cashback:** no painel, "Ver e ajustar" mostra o que entrou e saiu e deixa acertar o saldo.

**Endereços de entrega:** no "Editar cadastro" tem também o bloco "Endereços de entrega": a lista dos endereços em que o cliente recebe (entra sozinha a cada pedido de entrega). "+ Adicionar endereço" cadastra outro, com um nome opcional ("Casa", "Trabalho"); "Alterar" corrige; "Excluir" tira da lista (os pedidos já feitos não mudam, e o endereço volta se o cliente pedir pra lá de novo). Esse bloco salva na hora, no "Salvar endereço", sem precisar do "Salvar" do cliente.

**Regras e avisos:** "Excluir", no fim do painel, apaga nome, telefone, endereço e CPF/CNPJ de todo o sistema (pedidos, reservas, vales, mensagens); valores, fiado e notas ficam. Não dá para desfazer. Quem deve fiado não pode ser excluído.

## Formas de pagamento (/formas-pagamento)

Só o dono.

**Para que serve:** as formas que aparecem no Caixa, PDV, Delivery, App do cliente e Fiado. O tipo decide troco, pinpad, nota automática e código fiscal.

**Como fazer:** "Nova forma": nome, tipo, nome no app (opcional), "Pede código no pagamento" (opcional), onde aparece; "Criar forma". Na tabela: clique nos canais para ligar/desligar, "sim"/"não" ativa, setas mudam a ordem, editar, apagar.

**Tipos:** Dinheiro (troco); Pix (QR do Pix online); Pix na maquininha, Crédito, Débito e Vale refeição/alimentação (pinpad); Cartão sem dizer qual (sem pinpad, bandeira à mão); Cortesia (sem receber, pede motivo, sem nota); Vale-presente já pago; Outro (só registra).

**Regras e avisos:**
- "Dê um nome à forma." / "Já existe uma forma com esse nome."
- Apagar não muda vendas antigas; para parar de usar, desative.
- Aviso quando "Cartão (sem dizer qual)" está no mesmo canal das formas com pinpad: escolhido por engano, a venda fica sem passar na maquininha.
- Fixas, fora da lista: "Saldo cliente", "Compra da equipe" e "Pix agora".

## Config fiscal (/fiscal)

Só o dono.

**Para que serve:** dados da empresa e do emissor de NF-e/NFC-e.

**Como fazer:** preencha Empresa (razão social, CNPJ, IE, regime tributário, endereço; a UF e o município se escolhem da lista e o código do IBGE vai junto), Emissor (emissor, ambiente "Homologação (teste)" ou "Produção (valendo)", séries, token, token de homologação, CSC e ID) e Padrões (NCM do buffet, CFOP e CSOSN). "Salvar configuração fiscal". "Emitir nota de teste" confere tudo em homologação.

**Regras e avisos:**
- O certificado fica no painel do emissor. Token e CSC salvos não aparecem; para trocar, cole o novo (vazio mantém).
- Homologação e produção têm tokens diferentes: trocou o ambiente, troque o token.
- Em produção toda NFC-e vale de verdade e a nota de teste não roda; o teste é uma venda de R$ 1 no caixa (cancelável em até 30 minutos).
- "Reforma tributária (IBS e CBS)": só cadastro, não muda a nota que sai hoje. "Como a empresa paga o IBS e a CBS" fica em "Esperando o contador" até ele responder. "Calculadora da Receita" está "Desligada" e não se liga por esta tela.

## Perfis fiscais (/fiscal/perfis)

Só o dono.

**Para que serve:** NCM, CEST, CFOP, CSOSN, origem, unidade e PIS/COFINS por grupo de produtos.

**Como fazer:** "1. Perfis fiscais": "+ Novo perfil" e "Salvar" (marque "Perfil homologado pelo contador" só depois da conferência). "2. Perfil por categoria do cardápio": escolha o perfil de cada categoria. "3. Exceções por item": só quando o item foge da categoria; a lista ao lado da busca mostra "Todos os produtos", "Sem perfil fiscal" ou "Só com exceção".

**Regras e avisos:** o item usa o perfil dele, senão o da categoria, senão o padrão da Config fiscal. "NCM tem 8 dígitos.", "CEST tem 7 dígitos", "CFOP tem 4 dígitos." Excluir perfil faz quem usava voltar ao padrão. Perfil errado gera multa.

**Reforma tributária no perfil:** dentro de "Editar", o quadro "Reforma tributária (IBS e CBS)" tem a situação tributária (CST), a classificação (cClassTrib) e a atividade no Simples, escolhidas da lista oficial da Receita. Escolher a classificação já põe o CST dela. É só cadastro: a nota ainda não leva nada disso. Quem diz a classificação certa é o contador; sem a resposta dele, deixe como está. O botão "Testar cálculo" só aparece quando a calculadora da Receita está instalada: usa uma alíquota de TESTE (a do exemplo da Receita, não a da empresa), não salva nada no perfil e não muda nota.

## Alíquotas do Simples do mês (/fiscal/aliquotas)

Só o dono.

**Para que serve:** guardar, mês a mês, quanto de CBS e de IBS a empresa do Simples paga, a partir de janeiro de 2027. Os números saem do PGDAS-D, o programa em que o contador calcula o DAS.

**Como fazer:** em "Lançar um mês", escolha o mês, de onde veio (PGDAS-D ou contador), o anexo (restaurante é o Anexo I), digite CBS e IBS em porcentagem e toque em "Salvar alíquotas". Em "Meses lançados" dá para "Editar" e "Excluir".

**Regras e avisos:** é só cadastro por enquanto, nada vai para a nota. "Esse mês já está lançado para esse anexo. Use Editar na lista." O IBS só fica vazio quando a empresa passou do sublimite.

## Notas de entrada (/notas)

Menu Compras. Precisa da permissão "Notas Fiscais".

**Para que serve:** trazer notas de compra (SEFAZ, XML ou QR do cupom de mercado), revisar e lançar como conta a pagar. O arquivo XML de cada nota fica guardado para baixar depois.

**Como fazer:**
1. "Buscar na SEFAZ"; ou "Importar XML" com os arquivos .xml; ou "Ler cupom" (QR code do cupom de mercado). No celular, os dois últimos ficam em "Mais".
2. Filtros "Para lançar", "Lançadas", "Canceladas" e "Todas", e a busca por fornecedor ou número. A tela mostra os últimos 60 dias; as notas antigas ficam em "Ver as antigas sem lançar" (ou "Ver as antigas"), e "Procurar em todas" leva a busca para elas.
3. "Lançar" abre a nota para revisar e lançar.
4. Nota que a SEFAZ mandou só com o valor fica com a etiqueta "Sem itens": "Pedir itens" na linha, ou no cartão "Notas sem os itens" ("Pedir os itens das N", "Escolher quais", "Buscar itens agora"). Depois de pedida ela mostra "Itens a caminho" e os itens chegam sozinhos em alguns minutos.
5. Estornar e marcar como cancelada ficam dentro da nota, no botão "Mais".

**Regras e avisos:**
- A SEFAZ libera cerca de 1 busca por hora (o cartão "SEFAZ" mostra a última e a próxima); a busca também roda sozinha.
- "Esta nota já foi importada." / "Arquivo não parece uma NF-e válida."
- Enviar de novo o XML de uma nota antiga não duplica nada: só guarda o arquivo dela ("O arquivo XML dela ficou guardado agora.").

## Revisar e lançar uma nota (/notas/[nota])

**Como fazer:**
1. Em "Itens da nota", escolha o produto de cada linha. Nos três pontos da linha: quanto vem em cada caixa (ou o total que veio), em que tamanho é contado, para quem é (casa, sócios ou funcionário) e "Cadastrar produto novo".
2. Em "Lançar a conta": fornecedor ("Trocar", ou "Cadastrar novo" com o CNPJ da nota), "Mês da despesa", "Tipo" (Mercadoria ou Serviço; serviço pede a despesa, e "Usar sempre para este fornecedor" fixa) e "Vence em".
3. Parcelado: "Dividir em parcelas" (escolha quantas e "Dividir", ou escreva cada uma). A chave "Em N vezes" liga e desliga o lançamento por parcela.
4. Boleto com custas ou desconto: "Boleto com outro valor". Na mesma janela dá para juntar um boleto que paga duas ou mais notas do mesmo fornecedor ("Juntar num boleto só") e depois "Separar as notas". Se o valor do boleto fecha com a soma, a tela avisa "Este boleto parece juntar…".
5. "Lançar no financeiro".
6. No cartão "Pedido", "Ligar" junta a nota ao pedido de compra.
7. No alto: "Ver a nota" (inteira, com "Imprimir ou salvar em PDF") e "Mais": "Baixar o XML", "Copiar a chave de acesso" (44 números), "Dia em que a mercadoria entrou", "Marcar como cancelada" (nota ainda não lançada) e "Estornar" (nota lançada).

**Regras e avisos:**
- Sem fornecedor não lança; serviço sem despesa também não.
- Estornar tira as contas do Contas a pagar e volta a nota para lançar; não deixa se houver parcela paga ("Desfaça o pagamento no Contas a pagar antes."). Cancelar tira as contas do financeiro. Nota cancelada por engano pode ser lançada de novo.
- Item para funcionário vai para Compras internas; para os sócios sai do estoque e do CMV. Em nota já lançada, estorne e lance de novo (vale também para mudar parcelas).
- "Marcada como lançada, mas não tem conta a pagar": lance de novo só se o pagamento não foi lançado por fora.
- "Ver a nota" e "Baixar o XML" só aparecem quando o arquivo está guardado (o sistema guarda desde dezembro de 2026). Nota mais antiga: envie o XML dela em "Importar XML"; se tem menos de 90 dias, o dono pode usar "Desde o início (90 dias)" no SEFAZ automático. Cupom lido pelo QR e rascunho à mão não têm arquivo.
- A folha de "Ver a nota" é um espelho para conferência; o documento com validade fiscal é o arquivo XML.

## SEFAZ automático (/notas/sefaz)

Só o dono (aba em Notas de entrada).

**Para que serve:** guardar o certificado A1 e o CNPJ para buscar notas na SEFAZ.

**Como fazer:** no cartão "Certificado A1", escolha o arquivo .pfx, escreva a senha, o CNPJ, o vencimento e o estado e toque em "Salvar". "Buscar agora" busca na hora. Faltam notas: "Últimos 15 dias" ou "Desde o início (90 dias)". "Desde o início" também guarda o arquivo XML das notas desse período que ainda não tinham.

**Regras e avisos:** certificado só no servidor; avisa 30 dias antes de vencer (serve também à nota fiscal e ao Pix). Cerca de 1 busca por hora; continua de onde parou. Sem configurar: "Configure o certificado e o CNPJ primeiro."

## Saúde do sistema (/saude)

Dono, ou quem tem Salão ou Central de Impressões.

**Para que serve:** último sinal das peças de fora do painel (programas dos computadores, balança, pinpads, relógio de ponto, SEFAZ, rotinas, WhatsApp): "Funcionando", "Atenção", "Parado" ou "Sem sinal agora".

**Como fazer:** veja "Precisa de atenção". Em "Fila de impressão": "Imprimir de novo" ou "Tirar da fila".

**Regras e avisos:** comanda da cozinha com mais de 1 hora fica segurada (confira antes de mandar). "Desistiu depois de 5 falhas" = parou de tentar. Tirado da fila só sai se mandar de novo pela tela de origem. "Erros do servidor" só o dono vê.

## Usuários e permissões (/usuarios)

Só o dono.

**Como fazer:** nome, e-mail (login), senha (mínimo 6), permissões ou "Acesso total (dono)"; "Criar usuário". "Editar acesso" → "Salvar acesso" ou nova senha → "Salvar senha". "Excluir" tira o acesso.

**Regras e avisos:** "Preencha nome, e-mail e uma senha de pelo menos 6 caracteres." Ninguém exclui a si mesmo. Só do dono: Usuários, Config fiscal, Perfis fiscais, Formas de pagamento, Aparência e SEFAZ automático.

## Aparência da empresa (/aparencia)

Só o dono.

**Para que serve:** cores da empresa em todas as telas (painel, apps e cardápio do cliente).

**Como fazer:** "Cor principal", "Escuro da marca" e "Texto sobre o escuro"; confira a prévia; "Salvar cores" ou "Desfazer".

**Regras e avisos:** os outros tons são calculados sozinhos; cor clara demais deixa a letra do botão escura sozinha. "Empresa deste acesso" mostra de qual empresa é o acesso.
