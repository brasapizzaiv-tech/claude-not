// Empresa de demonstração do aplicativo Motelli Marmitas (/marmitas?demo=1).
// Responde no lugar do servidor, com gente e pratos inventados: nada do que se
// faz aqui vira pedido, aviso ou voto de verdade.
(function () {
  const soma = (n) => new Date(Date.now() + n * 864e5).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
  const gente = ['Ana Exemplo', 'Bruno Exemplo', 'Carla Exemplo', 'Diego Exemplo', 'Elisa Exemplo'].map((nome, i) => ({ id: 'd' + i, nome }));
  const card = { pratos: ['Arroz branco', 'Feijão', 'Massa caseira', 'Batata assada'], proteinas: ['Bife acebolado', 'Frango grelhado'], salada: 'Alface' };
  const opcoes = [['Massas', 'Massa caseira'], ['Massas', 'Penne ao molho sugo'], ['Batata, polenta e outros', 'Batata assada'], ['Batata, polenta e outros', 'Polenta frita'], ['Carnes', 'Bife acebolado'], ['Carnes', 'Frango grelhado'], ['Carnes', 'Peixe frito']].map(([grupo, nome]) => ({ grupo, nome }));
  const votacao = { id: 'demo', ate: soma(15) };
  const feito = { pediu: new Set(), avaliou: new Set(), avisou: new Set() };
  const marmita = (id, data) => ({ id: id + data, data, numero: 7, filial: 'Matriz', pratos: ['Arroz branco', 'Feijão', 'Massa caseira'], proteina: 'Bife acebolado', salada: 'Alface' });
  const rotas = {
    '': () => ({ nomeConvenio: 'Empresa Exemplo', data: soma(1), aberto: true, semCardapio: false, horaLimite: '08:30', horaAbertura: '14:00', proximosBloqueios: [], filiais: ['Matriz', 'Centro'], colaboradores: gente.filter((c) => !feito.pediu.has(c.id)), cardapioHoje: card, pesquisa: true, errada: true, votacao, avisos: { minutos: 30 } }),
    '/nomes': () => gente,
    '/pessoa': (u) => { const id = u.searchParams.get('id'); return { avaliar: feito.avaliou.has(id) ? null : marmita(id, soma(-1)), hoje: { ...marmita(id, soma(0)), avisou: feito.avisou.has(id) }, votacao: { ...votacao, opcoes } }; },
    '/pedido': (u, b) => { feito.pediu.add(b.colaboradorId); return { ok: true }; },
    '/avaliacao': (u, b) => { feito.avaliou.add(b.colaboradorId); return { ok: true }; },
    '/errada': (u, b) => { feito.avisou.add(b.colaboradorId); return { ok: true, foto: !!b.foto }; },
    '/voto': () => ({ ok: true }), '/avisos': () => ({ ok: true }), '/avisos/desligar': () => ({ ok: true }),
  };
  const real = window.fetch.bind(window);
  window.fetch = async (alvo, o) => {
    const u = new URL(typeof alvo === 'string' ? alvo : alvo.url, location.href);
    if (!u.pathname.startsWith('/api/marmitas')) return real(alvo, o);
    const r = rotas[u.pathname.replace('/api/marmitas/publico', '')];
    return new Response(JSON.stringify(r ? r(u, JSON.parse((o && o.body) || '{}')) : { erro: 'Não existe na demonstração' }), { status: r ? 200 : 404, headers: { 'Content-Type': 'application/json' } });
  };
  document.title = 'Pedidos de marmita (demonstração)';
  document.querySelectorAll('.klogo').forEach((x) => x.remove());
  const rodape = document.querySelector('#pqRodape');
  rodape.textContent = 'Demonstração: nenhum pedido feito aqui é de verdade.';
})();
