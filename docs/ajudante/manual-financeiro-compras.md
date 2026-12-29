# Manual: Estoque, compras e financeiro

## O caminho de uma compra, do começo ao fim

1. **Contagem** (menu Compras → Contagem de estoque): a equipe conta o que tem. Ao finalizar, a contagem vira a base da compra e também do CMV.
2. **Cotação** (Cotações): o sistema sugere quanto comprar (estoque ideal − o que foi contado, arredondado pra fechar fardos). Você ajusta as quantidades, convida os fornecedores e manda o link pelo WhatsApp. Cada fornecedor responde os preços pelo link.
3. **Comparar preços e gerar pedidos**: na comparação você escolhe de quem comprar cada item e clica em "Gerar pedidos". Sai um pedido por fornecedor, que você envia pelo WhatsApp no passo "Pedidos". Produto com um fornecedor só (exclusivo) nem passa pela comparação: vai direto pro pedido dele, não aparece pros outros fornecedores no link da cotação e ninguém entra nele sozinho. O fornecedor desse produto só muda quando alguém muda no cadastro do produto (coluna "Fornecedores" em Produtos); comprar uma vez de outro, dar entrada na nota de outro ou editar o produto não mexe nisso. Fornecedor desativado não conta.
4. **Chegada da mercadoria**: o app da equipe mostra em "Para fazer agora" o cartão "Entregas para conferir" (o que chega hoje ou atrasou) e, em "Trabalho", o quadro "Entregas" quando só tem pedido a caminho. Os dois abrem a mesma lista. Quando o fornecedor chega, a pessoa toca nele ("Chegou — conferir") e conta o que recebeu, ou marca "Não veio". Depois das 15 h, se algo previsto para o dia ficou sem resposta, a lista abre sozinha uma vez, com o botão "Os outros ainda não chegaram" (pergunta de novo no dia seguinte). O que foi marcado "Não veio" continua na lista com "Chegou agora — conferir", para quando aparecer depois. O dia previsto de cada fornecedor sai da data remarcada, do prazo da cotação ou, sem eles, do histórico (quantos dias esse fornecedor costuma levar). No painel, a tela Conferência mostra o pedido para o escritório revisar e clicar em "Confirmar conferência".
5. **Nota fiscal**: a nota do fornecedor entra em Notas de entrada e é ligada ao pedido. Assim o sistema compara pedido × recebido × nota e aponta as divergências.
6. **Contas a pagar**: ao lançar a nota no financeiro ("Lançar no financeiro", na tela da nota) ela vira conta a pagar. Se o pedido foi conferido sem nota ligada, a própria conferência lança a compra no financeiro. Com nota ligada, a conta a pagar é a da nota (não lança duas vezes).
7. **CMV**: a contagem da semana seguinte fecha a conta: Estoque inicial + Compras − Estoque final = o que foi consumido.

Ao confirmar a conferência, o preço recebido atualiza o "Último preço" do produto, que é usado nas próximas cotações e no CMV.

---

## Produtos (/produtos)

### Para que serve
Lista de tudo que o restaurante compra e conta no estoque: unidade, estoque ideal, fardo, fornecedores e último preço.

### Como fazer
- **Achar**: digite o nome ou a marca na busca (não precisa de acento) ou escolha a categoria. Os filtros são "Ativos", "Sem fornecedor" e "Desativados".
- **Cadastrar**: clique em "+ Novo produto", preencha e clique em "Salvar". O cadastro abre ao lado da lista (no celular, por cima) e tem três partes: "Básico", "Contagem" e "Fiscal". "Salvar" grava as três de uma vez.
- **Mudar um produto**: botão "Editar" na linha. Se você mudou algo e tentar trocar de produto, fechar ou sair da tela, o sistema pergunta antes.
- **Mudar o ideal rápido**: digite direto na coluna "Ideal". Salva ao apertar Enter ou sair do campo (aparece um ✓). Com o cadastro fechado e a tela larga, a coluna "Fardo" funciona igual e aparece a chave "Exclusivo".
- **Ligar fornecedores**: clique no botão "3 fornecedores", "sem fornecedor" ou "só desativado" da linha (ou em "Fornecedores", no cadastro), marque e salve. Ligue "Fornecedor exclusivo" se o produto só vem de um (aí ele vai direto pro pedido desse fornecedor, sem cotação). Mesmo sem o exclusivo, produto que tem um fornecedor só é tratado igual: pedido direto e fora da cotação dos outros. Para abrir o produto pra mais fornecedores, marque os outros aqui. Editar o produto (nome, estoque, validade) não muda os fornecedores; só trocar a categoria liga os fornecedores da categoria nova, e nunca no produto exclusivo ou de um fornecedor só.
- **Vários de uma vez**: marque as caixinhas. Aparece uma barra embaixo com "Ligar a um fornecedor", "Tornar exclusivos", "Como contar" (pedir a quantidade ou só perguntar se precisa comprar) e, com exatamente 2 marcados, "Mesclar os 2".
- **Mesclar**: para o mesmo produto cadastrado duas vezes. Você escolhe qual fica; todo o histórico do outro passa pra ele. Não dá para desfazer.
- **Desativar**: no cadastro, botão "Desativar". O produto sai da contagem, das cotações e da lista; o histórico fica. Para voltar: filtro "Desativados" → "Ativar de novo".
- **Hortifrúti / Feira**: no filtro "Sem fornecedor", o botão "Ligar à Feira" liga de uma vez os produtos que não têm fornecedor nenhum.

### Campos do cadastro
- **Estoque ideal** (Básico): quanto você quer ter sempre. A sugestão da cotação é ideal − contado.
- **Unidades por fardo** (Contagem): se preenchido, a sugestão arredonda para fardos inteiros.
- **Tamanhos da embalagem** (Contagem): para produto que vem em vários tamanhos (ex.: 1; 1,04; 1,7 kg). Na contagem cada caixa diz o tamanho e o sistema mostra o total real.
- **"Só perguntar se precisa comprar"** (Contagem): para item difícil de contar. A pessoa responde "precisa" ou "tem". Se precisa, a cotação sugere o estoque ideal (ou um fardo). Esses itens não entram no valor do estoque do CMV.
- **Validade depois de aberto** (Contagem): dias usados nas etiquetas. **ICMS-ST** e os outros campos de "Fiscal": informados pelo contador.
- **Números**: use vírgula para quebrado (1,5). "1.250" em unidade, caixa ou pacote é mil duzentos e cinquenta; em kg e L o sistema pede para escrever 1250 ou 1,25.

### Regras e avisos
- Produto sem nenhum fornecedor ativo não aparece pra ninguém na cotação. "Só desativado" quer dizer que todos os fornecedores dele foram desativados: escolha outro.
- Ao ligar "Exclusivo" num produto que tem 2 ou mais fornecedores, o sistema abre a janela para escolher qual fica. "Tornar exclusivos", em vários de uma vez, pula esses produtos e avisa quantos.
- Se os dois produtos mesclados têm unidades diferentes, aparece um aviso: as quantidades antigas passam como se fossem na unidade do que fica. Confira antes.

---

## Categorias de produtos (/categorias)

### Para que serve
As seções dos produtos (Bebidas, Limpeza etc.). Elas organizam a contagem, a cotação e dizem em qual conta do DRE a compra cai. Fica na aba "Categorias" da área Produtos (Compras → Produtos). Quem tem a permissão de Produtos pode usar.

### Como fazer
- "Nova categoria" cria; o lápis muda o nome; a lixeira exclui.
- Em "Linha no DRE" escolha onde a compra desses produtos entra no financeiro. "Não lançar" deixa sem conta. Salva na hora.
- "Ver N" abre a lista de Produtos já filtrada.

### Regras e avisos
- Excluir uma categoria com produtos pergunta antes: os produtos ficam sem categoria.

---

## Fornecedores (/fornecedores)

### Para que serve
Cadastro de quem vende para o restaurante, usado nas cotações, pedidos, notas e cobranças.

### Como fazer
- Filtros "Ativos", "Sempre convidados", "Sem WhatsApp" e "Inativos", e a busca por nome, CNPJ ou contato.
- Clicar no nome abre o quadro do fornecedor ao lado: WhatsApp, "Editar", a chave "Sempre convidar", o que foi comprado nos últimos 90 dias, "Ver as notas", "Ver os pedidos" e "Desativar".
- "Novo fornecedor" abre o cadastro (nome, contato, telefone, WhatsApp etc.).
- **O que este fornecedor vende**: marque as categorias de produto; ele fica ligado a todos os produtos delas, inclusive os novos. Não entra em produto exclusivo nem em produto que hoje tem um fornecedor só (esses se ligam um a um, em Produtos), e desmarcar a categoria não tira o fornecedor do produto exclusivo.
- **"Sempre convidar"**: entra sozinho em toda cotação nova que tenha item dele.
- **Notas dele**: a despesa (DRE) e o tipo que já vêm preenchidos nas notas desse fornecedor.
- "Desativar" tira das cotações; no filtro "Inativos" há "Reativar".
- Sem WhatsApp cadastrado, não dá para abrir a conversa de cotação ou pedido.

---

## Contagem de estoque (/contagens)

### Para que serve
Contar o estoque. A contagem finalizada é a base da cotação e do CMV.

### Como fazer
- **Contagem no painel**: "Nova contagem" já abre para contar. Digite quanto tem de cada produto (aceita conta: 12+8, 3*12) e aperte Enter para ir ao próximo. O botão "0" marca o que acabou. Salva sozinho, sem botão de salvar. Ponto no número: em unidade, caixa, pacote ou fardo, "1.200" é mil e duzentos; em kg e litro, "1.200" é 1,2. Ao sair do campo a tela mostra como leu. Vale também no link do celular.
- **Filtros**: "Faltam" (o que ainda não foi contado), "Conferir" (número que parece errado) e "Todos".
- **Terminar**: "Finalizar". A janela mostra o que ficou em branco e o que falta conferir. Depois, "Fazer cotação" já abre a cotação com essa contagem. Para corrigir uma contagem finalizada: três pontos (ou "Mais") → "Reabrir".
- **Dividir entre a equipe**: na contagem, "Dividir entre a equipe". Escolha quem conta cada seção (ou "Dar tudo" para uma pessoa). Em "Links para mandar" há "Copiar" e "Mandar" (WhatsApp) de cada pessoa. Seção sem ninguém não entra na contagem, a não ser que nenhuma tenha dono.
- **"Contagem de uma seção"** (era "Contagem avulsa"): marque as seções, escolha a pessoa e clique em "Criar a contagem". O link aparece para mandar.
- **"Quem está contando agora"**: na lista de contagens, mostra quanto cada pessoa já contou, com "Mandar os links" e "Mudar quem conta".

### Regras e avisos
- **Em branco**: ao finalizar, o que ficou em branco é gravado como 0 e entra na cotação. A janela diz quais são: "Voltar" para contar, ou "Finalizar" assim mesmo. O que alguém contou pelo link nesse meio tempo continua valendo.
- **Número maior do que podia ter** (filtro "Conferir"): o número é maior que a última contagem mais o que chegou depois. Pode ser erro de digitação ou mercadoria que chegou sem nota lançada. Conte de novo e clique em "Está certo".
- Em cada produto aparecem a última contagem, o que chegou depois e quanto se gasta por semana, para ajudar a conferir.
- "Excluir" só aparece em contagem ainda não finalizada. A finalizada já entrou no CMV: reabra antes. Contagem ligada a uma cotação ou pedido também não pode ser excluída.
- "Essa contagem já foi finalizada. Reabra antes de mudar." aparece se alguém tenta salvar uma contagem já fechada.
- **Link antigo não aceita contagem**: o link de cada pessoa vale para aquela contagem. Quando já existe uma contagem mais nova com as mesmas categorias, o link velho mostra "Este link é de uma contagem antiga" e não grava nada. Se a pessoa também está na contagem nova (e ela não foi finalizada), o link velho já abre a nova sozinho; se a aba estava aberta no celular, aparece o botão "Abrir a contagem nova", que leva junto o que já foi digitado. Se a pessoa não está na contagem nova, mande o link novo (Contagens → abrir a contagem → "Dividir entre a equipe" → "Links para mandar"). Uma avulsa de só uma parte das categorias não derruba o link de quem ainda está contando as outras. No app da equipe, "Você tem contagem para fazer" mostra só a contagem atual: a antiga que ficou em rascunho não aparece mais.
- **Contagem que "não registrou"**: confira se a pessoa não contou por um link antigo. Antes de 07/12/2026 o link velho aceitava e gravava dentro da contagem antiga (em rascunho); olhe a lista de Contagens pelas datas anteriores.

## Agendamentos de contagem (/contagens/agendamentos)

### Para que serve
No dia e horário marcados, o sistema cria a contagem sozinho e ela aparece no app de cada colaborador.

### Como fazer
1. Clique em "Marcar contagem".
2. Dê um nome (ex.: "Contagem da salada"), escolha de quanto em quanto tempo (Todo dia, Toda semana, A cada 15 dias), o dia e a hora (de 15 em 15 minutos, até 23:45).
3. Em "Quem conta" escolha: "Igual à última vez" (usa a divisão da contagem anterior), "Entre todos, em rodízio" ou "Eu escolho" (diz quem conta cada seção).
4. Clique em "Salvar". Na lista há "Editar", a chave "Ligada"/"Pausada" (para parar só por um tempo) e, nos três pontos, "Excluir".

Dica: divida uma contagem à mão uma vez; depois o "Igual à última vez" repete sozinho.

## Consumo do estoque (/contagens/consumo)

Mostra quanto sai de cada produto por semana: **tinha + chegou − tem agora**, entre duas contagens seguidas. A compra conta no dia em que chegou (o "Chegou" da equipe ou a conferência). A média é das últimas 8 semanas e o gráfico mostra as últimas 12. Contagem que deu consumo negativo (estoque subiu sem nota nem pedido) e entrada fora de proporção (nota em peças, contagem em caixa) ficam fora da conta.

Cada linha diz quanto se gasta por semana e para quanto tempo dá o que tinha na última contagem. Toque no produto para ver as 12 semanas. Filtros: "Todos", "Acaba nesta semana" e "A conferir" (uma nota ou contagem parece errada). "Como é feita a conta" explica o cálculo.

---

## Cotações (/cotacoes)

### Para que serve
Escolher o que comprar e pedir preço aos fornecedores.

### Como fazer
A cotação tem quatro passos, sempre no alto da tela: **Itens → Fornecedores → Comparar → Pedidos**. Na lista, "Abrir" leva direto ao passo em que ela está. Filtros da lista: "Em andamento", "Pedidos feitos" e "Todas" (as antigas sem pedido só aparecem em "Todas").

1. **Criar**: "Nova cotação", escolha a contagem (ou sem contagem, usando só o ideal) e até quando aceitar preço, e clique em "Criar cotação".
2. **Itens**: cada produto mostra o contado, o ideal, quanto gasta, a sugestão e "A cotar". Na primeira vez a sugestão já vem preenchida. "Preencher com a sugestão" preenche de novo. A tela salva sozinha ao parar de digitar; em "Mais" há "Desfazer".
   - **Estoque ideal na própria cotação**: o número da coluna "Ideal" é um campo. Mudou e saiu do campo (ou Enter), grava no cadastro do produto (vale para as próximas cotações) e refaz a sugestão; se o "A cotar" ainda era a sugestão, ele troca sozinho, e se foi digitado à mão fica como está.
   - **Sugestão de aumentar o ideal**: em "Mais" → "Quanto o ideal deve durar" escolha 1, 1,5 ou 2 semanas (a tela lembra a escolha). Produto que gasta por semana mais do que o ideal aguenta nesse tempo aparece no filtro "Ideal baixo", com o botão "Subir para N" (N = gasto por semana × semanas, pra cima, fechando fardo). "Aumentar os N ideais baixos" faz todos de uma vez, com confirmação. Só sugere aumentar, nunca baixar, e só com o consumo medido nas últimas 8 semanas.
3. **"Pedidos de um fornecedor só"** (em "Mais"): faz já o pedido dos produtos que só têm um fornecedor, para enviar sem esperar a comparação.
4. **Fornecedores**: "Convidar" (ou "Convidar todos", em "Mais"). "Mandar" abre o WhatsApp Web com a mensagem e o link; é só apertar Enviar e voltar: "Mandar o próximo" segue a fila. Quem já recebeu e não respondeu tem o botão "Lembrar"; quem respondeu, "Ver a resposta". Nos três pontos de cada um: "Copiar o link", "Mandar o link de novo", "Já mandei" e "Tirar da cotação". Com a extensão de envio do WhatsApp no Chrome, dá para mandar para todos os pendentes de uma vez. "Um link para várias empresas" serve para um vendedor que atende mais de uma. "Mudar o texto" troca a mensagem (aceita {link}, {itens}, {nome}, {empresa}, {prazo}).
   - **O link já lembra a última vez**: cada item mostra o que aquele fornecedor mandou na última cotação (últimos 90 dias), com o botão "Mesmo preço", e no topo "Repetir os preços da última vez" preenche tudo de uma vez; ele troca só o que mudou. Ao digitar, aparece "Mesmo preço da última vez", "Subiu X%" ou "Baixou X%" (acima de 30% fica vermelho, pra pegar erro de digitação). Embalagem, tamanho (quanto vem na caixa), ST, observação, foto, outras marcas, pedido mínimo e condição de pagamento já vêm preenchidos da última vez; o preço só entra se ele tocar ou digitar. **O link também mostra por quanto a gente comprou de outro**: no item que na última compra (últimos 90 dias) foi de outro fornecedor aparece "Compramos de outro fornecedor (data): R$ X por embalagem", sem o nome de quem vendeu, pra ele ver se consegue fazer menos; ao digitar aparece "X% acima do que pagamos" (vermelho), "X% abaixo do que pagamos" (verde) ou "Embalagem diferente da que compramos". Não aparece no item que compramos dele mesmo, em produto exclusivo/pedido direto (sem preço), nem pra quem na última vez já tinha preço igual ou menor que o pago (aí só ensinaria que dava pra cobrar mais). O valor é o do pedido gerado na cotação anterior.
5. **Prazo**: no passo Fornecedores, "Mais 2 horas", "Mais 1 dia" ou "Outro dia" (ou "Mudar o prazo"). Quando vence, o link trava e a cotação fecha sozinha; escolher um prazo novo reabre com o mesmo link. Em "Mudar o prazo" fica também o prazo das próximas cotações.
6. "Mais" → "Fechar a cotação" encerra; "Reabrir" volta a abrir.

### Comparar preços
- Cada produto mostra os preços do mais barato para o mais caro. O mais barato já vem escolhido, mesmo quando é de outra marca (a marca aparece ao lado do fornecedor e vai escrita no pedido). Clique num preço para escolher de quem comprar. Laranja = escolhido, contorno verde = mais barato, "+%" = quanto está acima do mais barato. Do lado aparece quanto vai custar e se subiu ou baixou desde a última compra.
- Clique na quantidade do produto para mudar a quantidade, ver todos os preços com o que o fornecedor explicou, "Dividir entre fornecedores" ou marcar "Conferido". "Tabela inteira" mostra todos os fornecedores lado a lado. Filtros: "Todos", "Falta escolher", "Subiu de preço".
- O total do fornecedor (cartão "Por fornecedor") fica marcado quando está abaixo do pedido mínimo dele. As escolhas ficam salvas e abrem em qualquer computador.
- **"Gerar pedidos"** cria um pedido por fornecedor, incluindo os exclusivos ("Pedido direto — fornecedor exclusivo", sem preço; o preço se confirma na entrega/nota).
- **Adiantar um fornecedor**: em "Por fornecedor", três pontos → "Fazer já o pedido": sai só o pedido dele, sem esperar os outros. Se a escolha mudou depois, aparece "Pedido desatualizado" e "Atualizar o pedido".
- **"Nova cotação com os itens que faltam"**: cria outra cotação só com o que ainda não foi pedido.

### Ver pedidos
Um pedido por fornecedor com itens e total. "Enviar pedido" abre o WhatsApp com o texto pronto e marca como enviado. Nos três pontos: "Copiar o texto", "Já enviei", "Enviar de novo", "Não enviei" e "Excluir o pedido". Clique no nome do fornecedor para ver e mudar os itens.

Enquanto o pedido não chegou nem foi conferido, dá para mexer nele ali mesmo:
- **Mudar a quantidade**: digite na linha; salva ao sair do campo ou no Enter.
- **Colocar outro produto** (lembrou de mais uma coisa para comprar daquele fornecedor): botão "Colocar outro produto" embaixo dos itens → busque o produto pelo nome → toque nele → digite a quantidade → "Colocar no pedido". Ele entra sem preço (compra direta; o preço se confirma na entrega ou na nota) e fica com a etiqueta "colocado à mão". Gerar os pedidos de novo pela comparação não tira esse item. Produto que já está no pedido aparece apagado na busca: mude a quantidade na linha dele. Se o pedido já tinha sido enviado, use "Enviar de novo" para o fornecedor receber a lista completa. Produto que ainda não existe se cadastra antes em Produtos.
- **Tirar um item**: "✕" da linha. Item que veio da cotação sai do pedido e da cotação; item colocado à mão sai só do pedido.
- **Excluir pedido**: some de vez; os itens continuam na cotação.

### Regras e avisos
- Cotação com base em contagem só cota os produtos daquela contagem (mais os que você adicionou).
- Depois de "Gerar pedidos" a cotação fica **travada**: não dá para gerar de novo por cima, para não perder pedidos e conferências. Para pedir o que faltou, use "Nova cotação com os itens que faltam".
- "Os pedidos desta cotação já foram gerados. Para refazer, apague os pedidos e reabra a cotação." Os pedidos se apagam na Conferência: abra o pedido, "Mais" e "Excluir o pedido".
- Pedido que já chegou ou foi conferido não muda mais pela comparação ("já chegou ou foi conferido").
- "A cotação já foi fechada — não dá mais para adiantar."
- "Excluir" uma cotação apaga também as respostas dos fornecedores.

---

## Conferência (/conferencia)

### Para que serve
Conferir a mercadoria que chegou contra o pedido, ligar a nota e registrar o que veio diferente.

### Como fazer
- A lista abre em "Para conferir". Os outros filtros são "Com diferença", "Sem nota" e "Todos". Mostra os últimos 60 dias; "Mostrar os mais antigos" traz o resto. Ao lado ficam o que foi cobrado a mais no mês e as "Entregas esperadas".
- **Conferir**: clique em "Conferir". Cada produto mostra o Pedido, quanto Chegou (já vem com o que a equipe contou no app), o Preço cotado e o Preço da nota (ou o Preço pago, quando não tem nota ligada). O que difere aparece em vermelho embaixo do produto, na hora em que você digita.
- Nos três pontos do produto: o que a equipe contou, preço pago, observação e "Tirar do pedido".
- "Veio algo que não estava no pedido": escolha o produto e escreva quanto chegou.
- **"Confirmar conferência"** fecha (depois vira "Atualizar conferência"). Para parar no meio: "Mais" e "Salvar sem confirmar".
- **Nota do fornecedor**: se a nota já entrou, ela aparece com o botão "Ligar". Com nota ligada há "Abrir a nota" e "Desligar".
- **Entrega**: se a equipe avisou que não veio ou passou do dia, use "Remarcar" (na lista ou no pedido) ou "Encerrar o aviso" (não vem mais, ou já foi resolvido).
- **"Cobrar no WhatsApp"**: abre a lista do que faltou ou veio diferente para mandar ao vendedor. A mensagem dá para mudar antes.
- **"Pedido manual"**: para compra feita direto, sem cotação. Escolha o fornecedor, o dia, os produtos com quantidade e preço e clique em "Criar e conferir". Dá também para "Mandar no WhatsApp".
- **Excluir o pedido**: dentro do pedido, em "Mais". Remove o pedido e o lançamento dele no financeiro, e não dá para desfazer.
- **Pedido sem nota que já foi pago em dinheiro** (saiu do cofre ou do caixa): pedido conferido e sem nota ligada mostra, no alto da tela dele, o cartão "Já foi pago em dinheiro?" com os pagamentos em dinheiro de valor parecido perto da data do pedido ("Pago pelo cofre: …", "Pago no caixa: …"), o de mesmo valor primeiro. Clique em "Ligar" no pagamento certo e confirme. Se o pagamento não aparece, use a busca do cartão (pela descrição ou pelo valor que saiu). Ao clicar em "Confirmar conferência", se existe um pagamento parecido, a tela não volta para a lista: fica no pedido com esse cartão no alto.
- Depois de ligado, o cartão mostra "Já pago", o valor, de onde saiu e o dia, com o botão "Desfazer ligação".

### Regras e avisos
- "Este pedido está ligado à nota … Tire a nota do pedido antes de excluir."
- Sem contagem da equipe, as divergências de quantidade só aparecem quando alguém confirmar o recebimento no app ou no painel.
- Ao confirmar, o preço recebido vira o novo preço de referência do produto.
- Confirmar um pedido sem nota cria a conta a pagar "Compra conferida — fornecedor". Ligar o pedido ao pagamento em dinheiro tira essa conta do Contas a pagar: a despesa passa a ser o pagamento que já estava lançado (do cofre ou do caixa), que ganha o fornecedor e a categoria da compra. Vale o valor que saiu de verdade, mesmo diferente do total do pedido. Nada é lançado em dobro e o saldo do cofre e do caixa não muda.
- Um pagamento paga um pedido só: o que já está ligado a um pedido não aparece para outro.
- "Esse pedido tem nota ligada: a conta a pagar é a da nota." — pedido com nota não liga a pagamento em dinheiro; dê baixa na conta da nota.
- "A conta desse pedido já está marcada como paga." — reabra a conta no Contas a pagar antes de ligar.
- "Desfazer ligação": a conta do pedido volta a ficar em aberto e o pagamento volta a ser como era. O mesmo acontece sozinho se o pagamento for desfeito no Cofre ou no caixa.
- Só aparecem pagamentos em dinheiro que entraram no financeiro: saída do cofre feita por "Pagar conta" e retirada do caixa com categoria. Retirada sem categoria não aparece.

## Divergências (/conferencia/divergencias)

Relatório do que veio diferente do pedido (não veio, quantidade diferente, preço acima do cotado, cobrado sem receber, item fora do pedido), por mês ou em "Outro período" ("De", "Até", "Ver"). A lista é por fornecedor, do que mais cobrou a mais para o que menos; "Cobrar" abre a mensagem para o WhatsApp dele, e clicar no nome mostra ao lado pedido por pedido. Preço da nota 1,5 vez ou mais o cotado vira aviso de "unidade diferente" (nota em caixa/fardo): diga na nota quanto vem em cada uma.

---

## Pedidos da equipe (/solicitacoes)

### Para que serve
Compras para repor e manutenções que o pessoal pediu pelo app.

### Como fazer
- Abas "Pendentes", "Compradas / feitas", "Rejeitadas", "Todas", com filtros por tipo, pessoa e "só urgentes". Urgentes ficam no topo.
- Em cada pedido: "✓ Comprado" (ou "✓ Feito"), "✕ Rejeitar" (ou "Não vai fazer"), "recado" (aparece no app da pessoa), "reabrir" e "apagar". Marcando vários, dá para fazer de uma vez.
- "+ Anotar pedido" registra um pedido feito de boca.

---

## Compras internas (/retiradas)

### Para que serve
O "fiado" dos funcionários: o que cada um pega ou compra do restaurante, e os acertos.

### Como fazer
- **"+ Nova compra"**: escolha a pessoa, o produto do catálogo (opcional) ou escreva o item, valor, peso (opcional) e observação. Clique em "Lançar".
- **"Por funcionário"**: mostra Comprado, Pago e Em aberto de cada um.
  - "Quitar": paga tudo que está em aberto da pessoa.
  - "Receber parte": a pessoa paga só uma parte; quita as compras mais antigas e divide a que não couber. O que sobrar continua em aberto.
- Clicar na situação de uma compra alterna "Pago" / "Em aberto". "Acertos (quitações)" mostra quando cada um acertou e quanto. "Produtos e preços" é o catálogo.

---

## Movimentações (/financeiro)

### Para que serve
Tudo o que entrou e saiu no mês, numa lista só, com três números no topo: "Entrou" (faturamento e outras receitas), "Saiu" (contas do mês, pagas ou não) e "Sobrou". O resultado oficial é o do DRE; o botão "Ver DRE" abre o mês que está na tela.

### Como fazer
Lançar uma despesa ou receita à mão:
1. Clique em "+ Lançar". O painel abre ao lado da lista (no celular, por cima).
2. Escolha "Saiu" ou "Entrou", digite o **Valor**, busque a **Categoria** pelo nome e, se quiser, escreva a **Descrição**.
3. Escolha "Já paguei" (a data já vem em hoje) ou "Vou pagar" (coloque o vencimento; a conta vai para Contas a pagar).
4. Clique em "Lançar". O aviso verde confirma, e o painel fica pronto para o próximo. Se faltar algo, o aviso vermelho diz o quê e nada do que foi digitado se perde.

Em "Mais opções" ficam: **Mês da despesa**, **Emissão da nota**, **Vencimento**, **Lançado em**, **Banco**, **Tipo de pagamento** e **Repetir**.
- **Mês da despesa** é o que vale no DRE. Pagou em agosto uma conta de julho? Ponha julho aqui e a data em que pagou no "Pago em".
- **Repetir**: "Parcelado" divide o valor; "Mensal fixo" repete o valor. Diga as "Vezes" e a "Frequência"; o painel mostra quantas contas vão nascer antes de lançar. Repetido entra sempre em aberto, e a baixa de cada um é em Contas a pagar.

Corrigir ou apagar: clique em "Editar" na linha; o mesmo painel abre preenchido, com "Salvar" e "Excluir".

As setas trocam o mês. "Tudo", "Entradas" e "Saídas" filtram a lista, e a busca acha pela descrição, categoria, fornecedor ou valor.

### Regras e avisos
- As linhas "Faturamento do almoço" e "Faturamento da noite" entram sozinhas, do caixa. Não lance o faturamento à mão.
- Só lançamento manual tem "Editar". Os outros aparecem como "automático" e se corrigem onde nasceram (nota, conferência, caixa, cofre).
- "Sobrou" pode ficar um pouco maior que o DRE: o DRE ainda desconta a taxa das maquininhas, calculada pela conferência, enquanto ela não for lançada. Nesse caso o número avisa "sem a taxa dos cartões".
- "fora do resultado": sócios, empréstimos e investimentos aparecem na lista mas não entram em "Saiu" nem em "Sobrou", como no DRE.
- Se a internet cair na hora de lançar, clique em "Lançar" de novo: não entra duas vezes.
- Com um lançamento pela metade, trocar de mês, de tela ou fechar a aba pergunta antes de perder o que foi digitado.

## Categorias do DRE (/financeiro/categorias)

Fica na aba "Categorias do DRE", ao lado de Movimentações. Cada conta lançada entra numa destas categorias, e é assim que o DRE se monta.

- A lista vem junta por lugar no DRE e grupo, com quantas contas cada categoria tem. Filtros "Ativas", "Sem uso" e "Desativadas", e busca por nome ou grupo.
- Para criar: "Nova categoria"; preencha "Nome", "Onde entra no DRE" (Receita, Deduções, CMV, CMO variável, Tarifas, Despesa fixa, Financeiras, Impostos, Não operacional) e "Grupo", e clique em "Criar categoria". Onde entra no DRE não muda depois.
- Para mudar: toque na categoria. No painel dá para trocar o nome e o grupo ("Salvar"), "Desativar"/"Reativar" e "Excluir".
- **Categoria em uso não se exclui**, por isso o botão "Excluir" nem aparece: desative. Ela some das listas novas e o histórico continua certo.
- Categorias com a etiqueta "Do sistema" (Dinheiro, PIX/Transferência, Cartão, Vendas do Fiado, Saldo, Compras (Pedidos), CMO Eventual / Diaristas) são procuradas pelo nome pelo fechamento de caixa, pela conferência e pelos diaristas. Trocar o nome quebra essa ligação, e o sistema pergunta antes.

---

## Fechamento de caixa (/financeiro/caixa)

Fechamentos **digitados do sistema antigo**. Os caixas do sistema novo ficam em Operação → Caixa → aba Fechamentos. "+ Novo fechamento" pede os totais do dia e o valor por forma de pagamento; ao salvar, o faturamento entra como receita no financeiro, cada forma na sua categoria.

---

## CMV / Consumo (/financeiro/cmv)

### Para que serve
Mostra o CMV real da semana: quanto de mercadoria foi consumido, em reais e em % do faturamento.

### Como funciona
- **Conta** (no alto da tela): Estoque inicial + Compras − Estoque final = Consumo da semana. O estoque é valorizado pelo preço de referência de cada produto.
- **Semana = segunda a domingo.** A contagem de segunda de manhã é o estoque inicial; a contagem da segunda seguinte (ou a do sábado, no caso das bebidas) é o estoque final. Contagens feitas com até 2 dias de diferença contam como uma só "virada" (ex.: estoque, bebidas e limpeza da mesma semana).
- **Compras**: pela data de emissão da nota quando existe nota; senão, pelo pedido conferido. Itens da nota destinados a sócios ou funcionário não contam.
- **Faturamento**: vem sozinho da planilha importada ou do caixa do sistema, almoço e noite (o número claro dentro do campo). Digite por cima só para corrigir um turno; apagar volta ao automático.
- **CMV %** = consumo ÷ faturamento, comparado com a meta (padrão 29%). "Mudar a meta" troca a meta na tela.

### Como fazer
- Troque a semana nas setas, volte com "Semana atual" ou escolha um dia no calendário.
- Dá para corrigir direto na lista o "Inicial", o "Final" e as "Compras". Grava ao sair do campo. "Não entendi" embaixo do campo quer dizer que o valor não foi lido e nada mudou; "Não gravou" é falha na hora de salvar: tente de novo.
- Compras corrigida à mão fica com o campo laranja; "Voltar compras para R$ …" desfaz.
- A caixinha ao lado do produto (no celular, "Tirar do CMV") tira ele da conta. A caixinha da categoria tira ou põe a categoria inteira, e pergunta antes. O que saiu fica no filtro "Fora do CMV", com "Pôr no CMV".
- O filtro "Comprar" mostra o que está abaixo do estoque ideal (ou do mínimo, se o produto não tem ideal). "Subiram de preço" compara com a semana anterior.

### Regras e avisos
- Precisa de pelo menos duas contagens finalizadas.
- **Semana em andamento**: sem a contagem final, o CMV ainda não fecha; a tela mostra as compras e o faturamento até agora e "Compras sobre o faturamento" (uma prévia, não o CMV). A correção manual de Compras só vale depois que a semana fecha.
- Itens de "precisa comprar?" (sem quantidade) não entram no valor do estoque.

---

## Contas a pagar (/financeiro/contas)

### Para que serve
Ver e dar baixa nos boletos e contas, e baixar o relatório para a contabilidade. Quem tem só a permissão "Contas a pagar" vê apenas esta tela do financeiro.

### Como fazer
- No alto, três números de tudo que está em aberto: "Vencidas", "Vencem hoje" e "Esta semana, com hoje" (até domingo). Tocar num deles mostra só aquelas contas; tocar de novo volta.
- Situação: "Em aberto", "Pagas", "Todas". Nas abertas, as vencidas vêm juntas em cima e o resto dia por dia; as sem vencimento ficam no fim. Em Pagas e Todas vêm as mais novas primeiro, em partes: "Mostrar mais" traz o resto. O total e a busca são sempre de todas, não só das que estão na tela.
- **Busca**: fornecedor, categoria, forma de pagamento, banco ou valor. Não achou nas abertas? "Procurar em todas, abertas e pagas".
- **Filtros**: o botão "Filtros" abre vencimento, pagamento, lançamento, competência, categoria, banco, tipo de pagamento e a ordem dentro do dia (nome ou valor). O número no botão diz quantos estão ligados. "Limpar filtros" tira tudo.
- **Pagar uma conta**: clique em "Pagar". A data ao lado já vem em hoje; toque nela para trocar. Aparece um aviso com "Desfazer". Conta paga: "⋯" e "Reabrir"; o sistema pergunta antes. Conta já ligada ao extrato, ao caixa ou ao cofre não reabre por ali: desfaça primeiro onde ela foi ligada.
- **Pagar várias**: marque as caixinhas. Na barra de baixo, confira a quantidade e o total, a data, e clique em "Dar baixa com pagamento hoje". "Marcar as N da lista" marca todas as que estão na lista. Também tem "Desfazer".
- **O "⋯" da linha** mostra as datas da conta (vencimento, competência, emissão, lançamento) e o que mais dá para fazer com ela.
- **Boleto com valor diferente da nota** (juros, custas, desconto): "⋯", "Ajustar valor" e digite o valor cobrado. Em conta de nota, a diferença vira um lançamento à parte em despesas bancárias e o valor da mercadoria (CMV) não muda. Precisa da permissão Financeiro.
- **Um boleto que paga mais de uma nota** (pediu na segunda, complementou na terça e veio tudo junto): marque as contas das notas, todas do mesmo fornecedor, e clique em "Juntar num boleto só"; confira o valor do boleto inteiro e confirme. Elas viram uma linha só, com "boleto de 2 notas", e as custas entram uma vez só. Para desfazer: "⋯" e "Separar as notas". Se uma das notas já está paga, junte pela tela da nota (Notas → abrir a nota): o boleto inteiro fica como pago.
- **Conta "Compra conferida" que já foi paga em dinheiro** (pedido sem nota, pago na hora com dinheiro do cofre ou do caixa): na linha dela, "⋯" e "Já foi pago em dinheiro". Abre a lista dos pagamentos em dinheiro de valor parecido perto da data do pedido; clique em "Ligar" no certo e confirme. A conta some das abertas e o pagamento já lançado passa a ser a despesa do pedido. Não use "Pagar" nesse caso: daria a despesa duas vezes. Para desfazer, abra o pedido na Conferência e clique em "Desfazer ligação".
- **Nova conta**: o botão do alto abre o mesmo painel de Movimentações, já em "Vou pagar". Só aparece para quem tem a permissão Financeiro. Com uma conta pela metade, trocar a lista (Pagas, Todas, os números do alto, os filtros) ou sair da tela pergunta antes.
- "Baixar Excel" gera a planilha com os filtros aplicados.

### Regras e avisos
- "Desfazer" só vale para o que aquele toque pagou. Se a conta já foi ligada ao extrato do banco, ao caixa ou ao cofre, desfaça por lá.
- "Já estava paga": outra pessoa deu baixa antes; nada foi pago de novo.

---

## Orçamento (/financeiro/orcamento)

O que se espera do mês contra o que o DRE já tem. Troque o mês nas setas, preencha "Previsto (R$)" em cada categoria e clique em "Salvar orçamento".

- O realizado é o mesmo do DRE: as vendas do caixa, as contas lançadas e as taxas de cartão. As vendas chegam por turno (almoço e noite), sem categoria: ponha o previsto da receita em qualquer linha da receita e compare pelo total do grupo.
- Filtros "Passou do previsto" e "Gastou sem previsto".
- Se um valor não der para ler, o sistema diz qual é e não salva nada.
- O grupo "Não operacional" aparece na lista, mas não entra no resultado, como no DRE.

---

## Conciliação bancária (/financeiro/banco)

### Para que serve
Casar cada movimento do extrato com um lançamento do financeiro.

### Como fazer
1. Escolha o banco ao lado de "Importar extrato", clique nele e escolha o arquivo OFX (repetidas são ignoradas).
2. Escolha o mês (o número diz quantos faltam) e, se quiser, o banco. Filtros "Falta conciliar", "Conciliados" e "Tudo".
3. Cada linha mostra o que passou "No banco" e o que foi achado "No sistema". Achou o par: "Conciliar". Par longe da data avisa que pode ser de outro mês e mostra "Conciliar assim mesmo". "Lançar a nota" lança uma nota pendente já paga.
4. Várias de uma vez: "Marcar as N certas" e, no cartão escuro, "Conciliar as N marcadas". Só entram as que têm par perto da data ou categoria de sempre.
5. A tela lembra como a mesma transação foi lançada antes: Tarifa Pix, cesta, juros do cheque especial, parcela do empréstimo, FGTS e consórcio mostram a categoria e "Lançado assim N vezes", com o botão "Lançar assim". Boleto de fornecedor só deixa a categoria já escolhida no painel, porque pode ter nota a caminho.
6. Sem par, "Lançar" (ou toque na linha) abre o painel: "Lançar novo" (categoria e "Lançar R$ …"), "Dividir em mais categorias" (a soma tem que bater; a tela diz quanto falta) ou "Já está lançado" (busque o lançamento e "Conciliar").
   Boleto com várias partes (custas, categorias ou mais de uma nota) é conciliado inteiro: todas as partes ficam pagas.
7. "Desfazer" tira a conciliação; se o lançamento nasceu do extrato, ele é excluído junto, e a tela pergunta antes.
8. "Excluir do extrato", dentro do painel, apaga o movimento. A tela pergunta antes; importando o mesmo arquivo de novo, ele volta.

### Regras e avisos
- "Essa transação já está conciliada. Atualize a tela." aparece quando outra aba já conciliou.

---

## Maquininhas (/financeiro/maquininhas)

### Para que serve
Conferir as máquinas de cartão sem a Sifra: o que passou na máquina contra o que caiu na conta, e a taxa que cada uma cobrou. Fica em Financeiro → Conferir o dinheiro → Maquininhas. São três partes: "Conferência", "Relatório do mês" e "Taxas combinadas".

### Como fazer
1. Suba os extratos OFX dos bancos (Sicredi, Sicoob, Banrisul) em Conciliação bancária. Sem extrato, a tela avisa "Falta extrato" e mostra "Importar extrato".
2. Em "Conferência", escolha o mês nas setas. "Por máquina" mostra, para cada uma (Sicredi débito e crédito, Vero, Banricard, Lecard, Alelo, VR, Pluxee, Ticket), quanto passou, a taxa combinada, quanto caiu e a taxa cobrada.
3. Toque na máquina para ver o dia a dia dela embaixo: cada depósito com os dias de venda que ele paga. "Certo" bateu; "Caiu a menos" e "Não caiu" pedem atenção; "Caiu a mais" é depósito sem venda no sistema. O filtro "Com diferença" mostra só esses.
4. "Relatório do mês" segue o formato do da Sifra (vendas por bandeira, despesas adicionais, taxa média por tipo e dos vales).
5. Negociou taxa nova? Em "Taxas combinadas", troque e clique em "Salvar taxas". Ali também ficam o aluguel e a conectividade: "Mais uma despesa" acrescenta, "✕" tira.

### Regras e avisos
- O débito cai no dia útil seguinte; o crédito do Sicredi é antecipado e cai na segunda-feira. Os vales pagam cada um no seu ciclo (só o total do mês).
- Cartão lançado no caixa sem o pinpad conta como Sicredi.
- Até 26/11/2026 o delivery rodava no Suitable com as mesmas máquinas: nesses meses os depósitos aparecem "a mais".
- A taxa do mês vai pro DRE como "Tarifas de cartão" quando o mês não tem a taxa real lançada.

---

## Fatura do cartão (/financeiro/fatura)

### Para que serve
Lançar cada compra da fatura do cartão na sua categoria, em vez de uma linha só de "cartão de crédito".

### Como fazer
1. Baixe a fatura no aplicativo do banco (PDF ou CSV; foto escaneada não serve) e clique em "Escolher o arquivo da fatura".
2. Escolha a categoria de cada compra (campo com contorno vermelho = sem categoria; o filtro "Sem categoria" mostra só essas). "Usar nas outras N iguais" repete a categoria no mesmo estabelecimento; "✕" tira da lista.
3. Confira o total no cartão escuro e, em "Pagamento", "Mês no DRE", "Vencimento", "Banco", "Já foi paga" e, se quiser, o "Débito no extrato", que já fica conciliado. A tela avisa quando o valor do débito é diferente do total.
4. Clique em "Lançar as N compras". Enquanto faltar categoria, o botão diz quantas faltam.

Da próxima vez os estabelecimentos já vêm classificados. Se lançar duas vezes: "Essa fatura já foi lançada… Confira em Contas a pagar."

---

## Vendas (/financeiro/vendas)

"Notas e faturamento": compara, dia a dia, as notas de venda (NFC-e) emitidas com o faturamento, e mostra quanto ficou sem nota. Escolha "Este mês", "Mês passado" ou as datas. "Importar planilha" carrega a planilha de custo (.xlsx), que passa a valer no lugar do caixa naqueles dias. "Importar notas" carrega notas emitidas fora do sistema.

## Produtos vendidos (/financeiro/vendidos)

Tudo que saiu no salão, balcão, balança e delivery, pelas comandas. Escolha o período ("Hoje", "Ontem", "7 dias", "Este mês" ou as datas), "Dia e noite", "Dia" ou "Noite" (a noite começa às 17h) e "Ver por" (Produto, Categoria, Turno, Forma de pagamento, Garçom, Origem). "Só o que foi pago" filtra o que já foi pago. Do lado ficam a comida do buffet e os cancelados. "Baixar planilha" baixa a lista.

## Buffet: livre × quilo (/financeiro/buffet)

Almoço, pelas pesagens da balança: quanto o livre rende, quanto as mesmas pessoas pagariam no quilo e o efeito de subir o livre, semana a semana. "Pode perder" é quanto a receita do livre pode cair antes do "só quilo" render menos que hoje. A conta supõe que ninguém muda de hábito.

## DRE (/financeiro/dre)

O resultado do mês, da receita bruta até o resultado, cada linha com o % da receita. Troque o mês nas setas; toque num grupo para abrir as contas dele. "Contas sem valor" inclui as categorias zeradas. A receita vem da planilha nos dias importados e do caixa do sistema nos outros. As despesas entram pelo mês da competência. O que é fora da operação aparece ao lado, com o "Depois de tudo". As tarifas de cartão vêm do que foi lançado nas categorias "Cartão de Crédito e Débito" e "Tickets" (de jan a out/2026, o relatório da Sifra); sem lançamento, o DRE calcula pela tela Maquininhas e avisa.

---

## Cofre (/cofre)

### Para que serve
Controlar o dinheiro em espécie guardado, nota por nota e moeda por moeda. Precisa da permissão "Cofre".

### Como fazer
- **Primeiro passo**: "Começar a contagem". Conte tudo o que tem no cofre; isso vira o saldo inicial.
- **"Esperando entrar ou sair do cofre"**: troco para abrir o caixa, dinheiro dos caixas fechados e sangrias. Use "Guardar no cofre", "Contar e guardar", "Contar e tirar" ou "Corrigir".
- **Botões**: "Pagar uma conta", "Troco pro motoboy", "Depósito no banco", "Chegou troco", "Trocar notas", "Mínimo e máximo" e "Conferir cofre".
- **Pagar uma conta**: busque a conta em aberto ("Pagar e dar baixa" dá baixa no Contas a Pagar). Se não está lá, preencha descrição e categoria e use "Pagar e lançar no financeiro". O pagamento da semana de um funcionário é feito na tela Semana e 10% (ela tira o envelope do cofre); se foi pago por aqui, ligue depois a semana a esse pagamento em Semana e 10% → "Mais" → "Já foi pago".
- **Trocar notas**: o que sai e o que entra têm que dar o mesmo valor.
- **Mínimo e máximo** (em quantidade de notas/moedas): abaixo do mínimo aparece "encomendar troco" → "Marcar como encomendado"; acima do máximo, para depositar. 0 e 0 = não controlar.
- O histórico das movimentações tem "Desfazer".

### Regras e avisos
- "Não tem essa quantidade no cofre." Confira as notas e moedas que saem, ou faça a conferência do cofre antes.
- Se a contagem não bate com o esperado, o sistema pergunta se registra assim mesmo. Na conferência do cofre, diferença exige escrever o motivo.
- "O mínimo não pode ser maior que o máximo."
- "Essa conta já está paga."
- Ao desfazer um pagamento, a conta volta para o Contas a Pagar (ou é apagada, se foi criada pelo cofre). Adiantamento já descontado no acerto da semana não pode ser desfeito pelo cofre.

---

## Quem pode acessar

Cada tela depende da permissão dada em Usuários e permissões: Produtos e Categorias, Contagem de estoque, Cotações, Conferência, Fornecedores, Pedidos da equipe, Compras internas, Financeiro (completo), Contas a pagar (só baixa de boletos) e Cofre. Quem não tem a permissão não vê o item no menu.
