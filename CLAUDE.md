@AGENTS.md

# Layout do painel (out/2026)

Protótipo aprovado em `docs/referencia-layout/` (painel claro, painel escuro e
pedidos do delivery); prints da implementação em `docs/referencia-layout/prints/`.
Tudo que for criado daqui pra frente nasce neste padrão.

## Paleta — só por token, nunca cor escrita na tela

A paleta mora em `src/lib/paleta.ts` (a mesma lista está como reserva no
`globals.css`). A cor da empresa vem do cadastro (`empresas.cor_primaria`) e a
paleta inteira gira pro tom dela; com o laranja do Brasa sai exatamente:

| Papel | Token / classe | Claro | Escuro |
|---|---|---|---|
| Marca / botão principal | `--marca-primaria` · `bg-primaria` | #E57A2C | #E57A2C |
| Texto sobre a marca | `--marca-sobre-primaria` · `text-marca-sobre-primaria` | #1C120C | #140D09 |
| Texto laranja (link, destaque) | `--texto-marca` · `text-texto-marca` (= `orange-600`) | #B44D14 | #FFB25E |
| Texto laranja sobre pêssego | `text-texto-marca-pilula` | #A3440F | #FFB25E |
| Fundo da página | `bg-painel-fundo` | #FFF8EF | #140D09 |
| Superfície (cartão) | `bg-painel-cartao` | #FFFFFF | #1F1611 |
| Superfície 2 (blocos, mesa livre) | `bg-superficie-suave` | #FBF2E8 | #2A1E17 |
| Destaque suave (pêssego) | `bg-destaque` | #FFE7D1 | rgba(229,122,44,.16) |
| Linha / contorno | `border-borda` | #F1E2D2 | #3A2A20 |
| Texto forte / médio / fraco | `text-texto` / `-suave` / `-fraco` | #1C120C / #6E635B / #7A6A5D | #FFF6EC / #B8A595 / #9C8878 |
| Sucesso (etiqueta) | `pilula-ok` | #D9F2E2 + #1E7A43 | rgba(63,217,140,.14) + #5FE3A1 |
| Erro / urgente | `pilula-urgente` · sólido `pilula-urgente-solido` | #FDE1DA + #B42A18 · #D63A22 | rgba(255,116,72,.16) + #FF8A66 · #FF7448 |
| Informação (na rua) | `pilula-info` | #E3ECFB + #2B58A8 | rgba(98,150,255,.16) + #8FB4FF |

- Texto sobre o botão laranja é SEMPRE grafite, nunca branco (branco dá 3,3:1).
- Texto laranja sobre fundo claro só no tom `texto-marca` (#B44D14).
- O cinza `zinc-*` do Tailwind já é o cinza quente; `orange-*` segue a marca.
- Impressão (cupom, nota, PDF, etiqueta) continua em fundo claro e cores fixas.

## Linguagem visual — peças prontas no `globals.css`

- **Moldura** `.pagina`: na raiz de TODA tela do painel (largura toda, mesma
  margem: 30px/26px no computador). Nada de `max-w-*`, `mx-auto` ou `p-*` na
  raiz; o que sobra de largura vira colunas lado a lado (grid), não espaço vazio.
  Só ferramenta de celular (scanner, reservas de hoje, balança) limita a largura.
- **Cartão** `.cartao`: sem borda, raio 20, sombra quente (no escuro, contorno
  interno + sombra escura).
- **Raios**: `rounded-cartao` 20 · `rounded-controle` 14 (botão, campo, busca) ·
  `rounded-mesa` 10 (quadradinho de mesa) · `rounded-full` (etiqueta, filtro,
  contador). Não usar rounded-lg / xl / 2xl.
- **Botão principal** `.btn-principal`: laranja, letra grafite em negrito, 46px,
  brilho laranja embaixo. **Secundário** `.btn-secundario`: superfície com a
  sombra do cartão. Dentro do cartão de foco: `.btn-foco`.
  **Ação que se repete em cada linha** (Pagar, Aprovar) `.btn-grafite`; ação final
  que apaga `.btn-principal.btn-perigo` (vermelho cheio). Nunca verde nem azul.
- **Comando nunca é texto solto** (revisão de 29/11/2026): ação na linha da
  lista, Cancelar/Fechar e "← Voltar" usam `.btn-mini` (contorno, 44px);
  Excluir/Apagar soma `.btn-perigo` (só o que some de vez); ✕ ↑ ↓ + e lixeira
  usam `.btn-icone`; `.link` só para link dentro de uma frase. Liga/desliga é
  chave com o nome escrito (`<Chave>`).
- **Título da tela** `.titulo-pagina` (Space Grotesk 28px). **Campo** `.campo`: input, select
  e textarea (44px, contorno forte, fundo do cartão); largura fica com quem usa.
- **Janela**: `<QuadroJanela>`, `<Janela>` ou `<TelaCheia>` (app de celular), de
  `components/janela.tsx`: já trazem Esc e foco preso. Nunca `fixed inset-0` solto.
- **Rótulo** `.rotulo`: maiúsculas, 13px, espaçamento 0.05em, texto fraco.
- **Letra mínima 13px** (`text-xs`) nas telas de uso diário (dez/2026): nada de
  `text-[11px]`. Menor só na etiqueta impressa, no crédito do mapa,
  no quiosque da balança e no cartão da cozinha.
- **Menu** de 88px com o nome embaixo do ícone (`sidebar.tsx`): nome curto, que
  caiba em 76px. Mudou o nome do grupo, mude também em `abas-areas.ts`.
- **Peças prontas** (dez/2026), para tela nova não montar à mão: `<Botao>`,
  `<Campo>`, `<Etiqueta>`, `<Filtros>`/`<Filtro>` e `<Tabela>` em
  `components/pecas.tsx`; `<Chave>` (salva na hora) e `<ChaveForm>` (dentro de
  formulário) em `components/chave.tsx`; `<QuadroJanela>` (título e botões
  parados, meio rola) em `components/janela.tsx`. Botão que chama o servidor
  continua `<Enviar>`/`<BotaoAcao>`. Exemplo de uso: Formas de pagamento.
- **Editar um item de uma lista** (dez/2026): `<PainelAoLado>` (`painel-ao-lado.tsx`),
  392px à direita no computador e gaveta em tela menor, que continua aberto depois
  de salvar. Junto, `useSairSemSalvar()`. Exemplos: Produtos e Movimentações.
  Janela no centro fica para pergunta curta ou escolha.
- **Ação em vários itens marcados**: `.barra-de-baixo`, que só aparece com algo
  marcado. Barra que acompanha a rolagem precisa dela: o overflow do `<main>`
  prende o `sticky` comum.
- **Pagamento** é uma lógica só (`usar-pagamento.ts`, `usar-forma.ts` em
  `components/caixa`). Caixa e PDV mostram com `<ColunaPagamento>`; Delivery e
  caixa antigo ainda com `<TelaPagamento>`. Mudou a regra, confira as quatro.
- **Tela de uso rápido** (caixa, balcão, comanda, garçom, cozinha): o que se repete
  num toque e à vista; o raro em "Mais opções"; toque que não tem volta ganha
  "Desfazer" em vez de pergunta antes.
- **App da equipe** (`/eu`): "Para fazer agora", "Trabalho" e "Meu espaço", com as
  peças de `eu/[token]/pecas.tsx`. Grupo vazio some, e acesso negado diz o motivo.
- **Falha não vira lista vazia**: leitura que deu erro avisa e oferece "Tentar de
  novo"; só diz "salvo" depois que o servidor confirmou; e repetir o toque depois
  de uma queda de internet não grava duas vezes.
- **Número grande** `.numero-grande` / `font-numero`: Space Grotesk 700, −0.03em.
- **Etiqueta** `.pilula` (pêssego) · `pilula-urgente` · `pilula-ok` · `pilula-info`
  · `pilula-neutra` · `pilula-grafite` · `pilula-urgente-solido`.
- **Bloco de número**: o mais importante do grupo em `bg-destaque` (pêssego), os
  outros em `bg-painel-fundo`/`bg-superficie-suave`.
- **Cartão de foco** `.cartao-foco`: UM por tela, invertido (grafite no claro,
  creme no escuro), rótulo em `text-painel-foco-rotulo`, valor grande e as ações
  principais da tela.
- **Laranja claro** `orange-50…400` não vira no tema escuro: usar `bg-destaque`,
  `border-primaria/50`, `text-texto-marca-pilula`. Em mapa e canvas, `corDaMarca()`.
- **Laranja forte** só no botão principal, no item ativo do menu, nas mesas
  ocupadas e no destaque de gráfico. O resto do destaque é pêssego.
- **Filtros** em pílula com contador: ativo em grafite com contador laranja; os
  outros brancos com sombra; contador vermelho quando pede atenção.
- **Listas** dentro de um cartão, cabeçalho em `.rotulo`, valores à direita em
  `font-numero`, informação secundária como segunda linha da célula principal,
  linha selecionada em pêssego com contorno laranja.
- **Tipografia**: Space Grotesk (número, valor, título) e Instrument Sans
  (interface). A escolha mora em `--fonte-interface`/`--fonte-numero`.
- **Acessibilidade**: alvo de toque ≥ 44px, foco visível (regra global, nunca
  `outline-none`), contraste ≥ 4,5:1 em texto nos dois temas.
- **Mesmo nome pra mesma coisa**: etapas do delivery só de `NOME_ETAPA`
  (`src/lib/etapas-delivery.ts`): Novo, Aceito, Na cozinha, Pronto, Na rua,
  Entregue. Título da tela igual ao do menu ou da aba. Nome e logo da empresa por
  `lerMarca()` / `useNomeEmpresa()`, nunca escritos. Erro em vermelho, sucesso em verde.
- **Nome das ações** (TXT-04): **Excluir** = some de vez (lixeira); **Desativar** =
  sai da lista, volta depois; **Tirar** = sai da conta/seleção mas continua onde
  estava (ícone ✕); **Cancelar** = só nota fiscal e pedido; **Fechar** = fecha a
  janela. Erro de reserva diz o que fazer ("Confira a internet e tente de novo");
  lista vazia aponta o botão de criar.
