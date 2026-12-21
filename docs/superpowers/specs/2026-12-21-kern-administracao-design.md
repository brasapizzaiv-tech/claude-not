# Administração do Kern dentro do painel

Pedido do Rafael em 21/12/2026. Prévia aprovada ("só uma coisa para corrigir": é **o Kern**, masculino).

**Por quê:** a administração mora numa página separada (`/marmitas#admin`), com outra cara. Tem que ficar no nosso painel, e o administrativo do Kern entra com uma senha que só abre a parte dele. Quem pede marmita continua com a mesma página e o mesmo aplicativo.

## O que faz
- **Delivery → Kern**, com abas: Pedidos, Cardápio, Funcionários, Relatório, Pesquisa, Ajustes. Quem tem acesso ao Delivery vê; criar e trocar senha do Kern é só do dono.
- **`/kern`**: entrada com senha; mostra Pedidos, Funcionários e Relatório conforme a permissão.
- **Etiqueta que falta:** a tela conta os pedidos do dia que nunca foram para a impressora e imprime só esses.
- O Kern não imprime etiqueta (gastava a impressora do Brasa) e **nunca vê a pesquisa**: o aplicativo promete ao funcionário "A sua empresa não vê".

## Como
- As telas novas usam a mesma API (`/api/marmitas`): as regras e as permissões ficam num lugar só.
- Três jeitos de entrar na API: senha no cabeçalho (página antiga), login do painel com acesso ao Delivery, e o cookie do Kern (`x-entrada: kern` faz valer só o cookie, para o dono poder testar a entrada do Kern).
- O cookie é assinado com a senha guardada da pessoa: trocar a senha ou excluir o acesso derruba na hora quem estiver dentro. Sem tabela nova.
- **Outros caminhos vistos:** login comum do sistema para o Kern (não: a proteção do banco libera por empresa, não por tela); refazer as regras em ações novas (não: duas cópias da mesma regra).

## Não muda
Horários, rotação de 4 semanas, número da marmita, trava de tentativas de senha, etiqueta. A página antiga fica no ar até o Rafael aprovar a nova funcionando.
