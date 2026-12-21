# Site novo do Brasa (21/12/2026)

**Para quê:** encher o rodízio pelo site e mostrar o almoço do dia. O site antigo abria com o deck escuro, sem comida.

**Decidido com o Rafael:** fundo escuro no café da marca (não gosta de branco; o tom madeira foi mostrado e ficou de fora), fotos do Pires e do Nicolas Kunkel, abertura que muda com o dia.

**Caminhos vistos:** (1) trocar só fotos e cores do site antigo, mais rápido, mas a reserva continuaria escondida; (2) refazer a página num arquivo só, igual ao que já existe, mantendo endereço, anúncios e reserva (**escolhido**); (3) passar para dentro do Next, sem ganho para quem visita.

**Como ficou:** `public/site/index.html` + `public/site/img/novo/` + `gabarito.woff2`.
- Dias, preços, folgas e férias saem de um lugar só: `noDia()`, `FECHADOS` e `ESPECIAL`. O preço de hoje vem do sistema (`/api/cardapio`) quando ele responde.
- Sexta e sábado, depois do almoço, o rodízio vem antes do almoço.
- Reserva: mesma `/api/reservas` e mesmos campos. Depois de enviar, o botão trava até a pessoa mexer em algo, e aparece "Abrir o WhatsApp" para quando o celular barra a janela.
- `scripts/site.test.mjs` protege fotos, links antigos, campos da reserva, anúncios e cookies.

**Fora daqui:** a tela `/feriados` ainda não fecha dias no site sozinha (a reserva já recusa); cada folga nova entra em `FECHADOS` e no bloco do Google.
