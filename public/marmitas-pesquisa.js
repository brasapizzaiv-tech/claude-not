// App das marmitas da Kern: como estava a marmita, veio errado, votação de
// pratos e avisos no celular (21/12/2026). Usa $, arr, escapeHtml, toast,
// PUBLICO, colSelecionar e iniciarColaborador, que moram na marmitas.html. Se
// este arquivo não carregar, o pedido continua funcionando igual.
(function () {
  const API = '/api/marmitas/publico';
  const MOTIVOS = ['Fria', 'Sem sal', 'Salgada', 'Dura ou seca', 'Mal passada', 'Veio pouca', 'Gosto ruim'];
  const ERRADAS = [['faltou', 'Faltou alguma coisa'], ['trocado', 'Veio prato trocado'], ['outra', 'Veio a de outra pessoa'], ['nao_chegou', 'Não chegou']];
  const MAX = 5;
  const h = (s) => escapeHtml(s);
  const svg = (p, t, cor) => `<svg aria-hidden="true" width="${t}" height="${t}" viewBox="0 0 24 24" fill="none" stroke="${cor || 'currentColor'}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`;
  const I = {
    boa: '<circle cx="12" cy="12" r="10"/><path d="M8 14s1.5 2 4 2 4-2 4-2M9 9h.01M15 9h.01"/>',
    meio: '<circle cx="12" cy="12" r="10"/><path d="M8 15h8M9 9h.01M15 9h.01"/>',
    ruim: '<circle cx="12" cy="12" r="10"/><path d="M16 16s-1.5-2-4-2-4 2-4 2M9 9h.01M15 9h.01"/>',
    alerta: '<path d="M12 3 2 21h20zM12 10v4M12 17.5h.01"/>',
    voto: '<path d="m9 12 2 2 4-4M5 7a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v12H5zM22 19H2"/>',
    sino: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10 21h4"/>',
    prato: '<path d="M4 11h16a8 8 0 0 1-16 0zM2 20h20M8 7V4M12 7V4M16 7V4"/>',
    camera: '<path d="M4 7h3l2-3h6l2 3h3a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1z"/><circle cx="12" cy="13" r="4"/>',
    celular: '<rect x="6" y="2" width="12" height="20" rx="2"/><path d="M12 7v7M9 11l3 3 3-3M11 18.5h2"/>',
    certo: '<circle cx="12" cy="12" r="10"/><path d="m8 12 3 3 5-6"/>',
  };

  let S = null;          // passo atual da pesquisa; null = tela do pedido
  let depois = null;     // o que fazer quando a pergunta terminar
  let instalar = null;   // convite de instalação do Android
  let dados = null;      // o que o servidor sabe da pessoa lembrada
  let aviso = { liga: false, abrir: true, fechar: true };

  // ---- foto da marmita errada: reduzida no celular, para ir rápido no 4G ----
  async function reduzir(arquivo) {
    const u = URL.createObjectURL(arquivo);
    try {
      const im = new Image();
      im.src = u;
      await im.decode();
      const k = Math.min(1, 1280 / Math.max(im.naturalWidth, im.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k);
      const x = c.getContext('2d');
      x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
      x.drawImage(im, 0, 0, c.width, c.height);
      const d = c.toDataURL('image/jpeg', 0.78);
      if (!d.startsWith('data:image/jpeg')) throw new Error('sem jpeg');
      return d;
    } catch { throw new Error('Não consegui abrir essa foto. Tente tirar outra.'); } finally { URL.revokeObjectURL(u); }
  }
  // Um campo escondido só, fora da tela que é redesenhada.
  const campoFoto = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/*', id: 'pqFoto', hidden: true });
  document.body.appendChild(campoFoto);
  campoFoto.addEventListener('change', async () => {
    const f = campoFoto.files[0], s = S;
    campoFoto.value = '';
    if (!f || !s || s.passo !== 'errada') return;
    s.lendo = true; desenhar();
    try { s.foto = await reduzir(f); } catch (x) { toast(x.message, true, 6000); }
    s.lendo = false;
    if (S === s) desenhar();
  });

  // ---- quem usa este celular ----
  const ler = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch { return null; } };
  const guardar = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch { /* navegador sem memória */ } };
  const eu = () => ler('kern_eu');
  const lembrar = (c) => { if (c && c.id) guardar('kern_eu', { id: c.id, nome: c.nome }); };

  async function pedir(caminho, corpo) {
    const espera = !corpo ? 8000 : corpo.foto ? 45000 : 15000;
    let r;
    const corta = new AbortController();
    const relogio = setTimeout(() => corta.abort(), espera);
    try {
      r = await fetch(API + caminho, corpo
        ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo), signal: corta.signal }
        : { cache: 'no-store', signal: corta.signal });
    } catch { throw new Error('Sem resposta. Confira a internet e tente de novo.'); } finally { clearTimeout(relogio); }
    const d = await r.json().catch(() => null);
    if (!r.ok) throw Object.assign(new Error((d && d.erro) || 'Não deu certo. Tente de novo em instantes.'), { status: r.status });
    return d;
  }

  // ---- peças da tela ----
  const cartao = (t, sub, corpo) => `<div class="card"><h2 class="pq-t" tabindex="-1">${t}</h2>${sub ? `<p class="miudo pq-s">${sub}</p>` : ''}${corpo}</div>`;
  const botao = (a, t, o) => `<button type="button" class="block${o && o.sec ? ' sec' : ''}" data-pq="${a}"${o && o.v != null ? ` data-v="${h(o.v)}"` : ''}${o && o.off ? ' disabled' : ''}>${t}</button>`;
  const linha = (a, ic, t, sub) => `<button type="button" class="pq-linha" data-pq="${a}">${svg(I[ic], 26, '#e30613')}<span><b>${t}</b><small>${sub}</small></span></button>`;
  const ficha = (campo, v, o) => `<button type="button" class="pq-ficha${o.verde ? ' v' : ''}" data-pq="marca" data-c="${campo}" data-v="${h(v)}" aria-pressed="${o.on}"${o.off ? ' disabled' : ''}>${h(o.t || v)}</button>`;
  const texto = (rotulo, dica) => `<label class="pq-r" for="pqTexto">${rotulo}</label><textarea id="pqTexto" rows="2" maxlength="300" placeholder="${h(dica)}">${h(S.texto)}</textarea>`;
  const blocoFoto = () => (S.lendo ? '<p class="miudo" role="status">Preparando a foto...</p>'
    : S.foto ? `<div class="pq-foto"><img src="${S.foto}" alt="Foto que vai junto do aviso">${botao('semFoto', 'Remover foto', { sec: 1, off: S.indo })}</div>`
    : `<p class="pq-r">Mande uma foto (opcional)</p><div class="pq-fotos"><button type="button" class="block" data-pq="foto" data-v="camera">${svg(I.camera, 22)}Tirar foto</button><button type="button" class="block" data-pq="foto" data-v="galeria">Escolher da galeria</button></div>`);
  const fim = (t, sub, bot) => `<div class="card center">${svg(I.certo, 60, '#12905a')}<h2 class="pq-t" tabindex="-1">${t}</h2>${sub ? `<p class="miudo">${sub}</p>` : ''}${bot}</div>`;
  const chave = (c, t, sub) => `<label class="pq-chave"><span><b>${t}</b><small>${sub}</small></span><input type="checkbox" role="switch" data-chave="${c}"${aviso[c] ? ' checked' : ''}></label>`;

  // A marmita da pessoa, vista de cima. A cor é só enfeite: o nome está escrito.
  const COR = [[/feij|lentilha/i, '#cfa694'], [/arroz|risoto|galinhada/i, '#ecdcb4'], [/carreteiro/i, '#dcab74'], [/massa|penne|espaguete|macarr|lasanha|nhoque/i, '#f0cf94'], [/batata|pur[eê]|polenta|aipim|omelete/i, '#f3db8f']];
  function marmita(p, toca) {
    const it = [];
    arr(p.pratos).forEach((n) => { const g = it.find((x) => x.n === n); if (g) g.q++; else it.push({ n, q: 1, cor: (COR.find((c) => c[0].test(n)) || [0, '#ecdcb4'])[1] }); });
    it.forEach((x) => { x.sub = x.q > 1 ? `${x.q} porções` : '1 porção'; });
    if (p.proteina) it.push({ n: p.proteina, sub: 'Proteína', cor: '#e6bd8f' });
    if (p.salada) it.push({ n: p.salada, sub: 'Salada', cor: '#c1dba0' });
    return `<div class="pq-marmita">${it.map((x, i) => {
      const on = S.pratos.has(x.n), classe = `pq-vao${it.length % 2 && i === 0 ? ' cheio' : ''}${on ? ' mal' : ''}`;
      const dentro = `<span>${h(x.n)}</span><em>${on ? 'Marcado' : x.sub}</em>`;
      return toca
        ? `<button type="button" class="${classe}" style="background:${x.cor}" data-pq="marca" data-c="pratos" data-v="${h(x.n)}" aria-pressed="${on}">${dentro}</button>`
        : `<div class="${classe}" style="background:${x.cor}">${dentro}</div>`;
    }).join('')}</div>`;
  }

  function grupos(campo) {
    const g = {}, cheio = S[campo].size >= MAX;
    arr(S.v.opcoes).forEach((o) => { if (campo === 'tira' && S.mais.has(o.nome)) return; (g[o.grupo] = g[o.grupo] || []).push(o.nome); });
    return Object.entries(g).map(([t, l]) => `<p class="pq-r">${h(t)}</p><div class="pq-fichas">${l.map((n) => ficha(campo, n, { on: S[campo].has(n), verde: campo === 'mais', off: cheio && !S[campo].has(n) })).join('')}</div>`).join('');
  }
  const plano = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  function nomes() {
    const q = plano(S.busca || '');
    if (!q) return '';
    if (!S.lista) return '<div class="empty">Procurando...</div>';
    const l = S.lista.filter((c) => plano(c.nome).includes(q)).slice(0, 12);
    return l.length ? l.map((c) => `<button type="button" data-pq="pessoa" data-v="${h(c.id)}">${h(c.nome)}${c.final ? ' (final ' + h(c.final) + ')' : ''}</button>`).join('') : `<div class="empty">${h(S.vazio)}</div>`;
  }
  const hojeSP = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
  const diaNome = (iso) => ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'][new Date(iso + 'T12:00:00Z').getUTCDay()];
  const dataBR = (iso) => iso.slice(8) + '/' + iso.slice(5, 7);

  // ---- telas ----
  const T = {
    nome: () => cartao('Quem é você?', S.sub, `<label class="pq-r" for="pqBusca">Seu nome</label><input type="search" id="pqBusca" autocomplete="off" placeholder="Digite seu nome" value="${h(S.busca || '')}"><div class="resultLista pq-nomes" id="pqNomes">${nomes()}</div>`) + botao('sair', 'Voltar', { sec: 1 }),
    avaliar: () => {
      const p = S.p, ruim = S.nota && S.nota !== 'boa';
      return cartao(`Como estava a marmita ${p.data === hojeSP() ? 'de hoje' : 'de ' + diaNome(p.data)}?`, '', marmita(p, ruim)
        + `<div class="pq-caras">${[['boa', 'Boa'], ['meio', 'Mais ou menos'], ['ruim', 'Ruim']].map(([k, t]) => `<button type="button" data-pq="nota" data-v="${k}" aria-pressed="${S.nota === k}"${S.indo ? ' disabled' : ''}>${svg(I[k], 32)}${t}</button>`).join('')}</div>`
        + (ruim ? `<p class="pq-r">Toque na marmita acima, no que não estava bom</p>${S.pratos.size ? `<p class="pq-r">O que houve?</p><div class="pq-fichas">${MOTIVOS.map((m) => ficha('motivos', m, { on: S.motivos.has(m) })).join('')}</div>` : ''}${texto('Quer contar mais? (opcional)', '')}${botao('avaliar', S.indo ? 'Enviando...' : 'Enviar resposta', { off: !S.pratos.size || S.indo })}` : '')
        + botao('pular', 'Pular', { sec: 1, off: S.indo }))
        + '<p class="miudo center">Só o Brasa vê a sua resposta. A Kern não vê.</p>';
    },
    avaliou: () => fim('Resposta enviada', S.nota === 'boa' ? 'Bom saber que estava boa.' : 'A cozinha do Brasa vai ver o que você marcou.', botao('sair', depois ? 'Continuar para o pedido' : 'Voltar ao início')),
    errada: () => cartao('O que aconteceu?', `Você pediu isto${S.p.numero != null ? `, etiqueta nº ${S.p.numero}` : ''}, ${h(S.p.filial)}:`, marmita(S.p, false)
      + `<div class="pq-fichas">${ERRADAS.map(([k, t]) => ficha('tipo', k, { on: S.tipo === k, t })).join('')}</div>${texto('Conte em poucas palavras (opcional)', 'Ex.: veio sem o bife')}${S.tipo === 'nao_chegou' ? '' : blocoFoto()}${botao('errar', S.indo ? 'Enviando...' : 'Avisar o Brasa', { off: !S.tipo || S.indo || S.lendo })}`) + botao('sair', 'Voltar', { sec: 1 }),
    errou: () => fim('Aviso enviado ao Brasa', `${ERRADAS.find((e) => e[0] === S.tipo)[1]}. ${S.p.numero != null ? `Etiqueta nº ${S.p.numero}, ` : ''}${h(S.p.filial)}.${S.foto && S.resposta ? (S.resposta.foto ? ' A foto foi junto.' : S.resposta.repetida ? '' : ' A foto não foi, mas o aviso chegou.') : ''}`, botao('sair', 'Voltar ao início', { sec: 1 })),
    jaErrou: () => fim('Seu aviso de hoje já foi enviado', 'O Brasa recebeu o que você contou sobre esta marmita.', botao('sair', 'Voltar ao início', { sec: 1 })),
    mais: () => cartao('Quais você quer mais vezes?', `Escolha até ${MAX}. Você marcou ${S.mais.size}.`, grupos('mais') + botao('vai', 'Continuar', { v: 'tira' })) + botao('sair', 'Voltar ao início', { sec: 1 }),
    tira: () => cartao('Quais podem sair?', `Escolha até ${MAX}. Você marcou ${S.tira.size}.`, grupos('tira')
      + `<label class="pq-r" for="pqTexto">Que prato você colocaria? (opcional)</label><input type="text" id="pqTexto" maxlength="120" placeholder="Ex.: lasanha" value="${h(S.texto)}">${botao('votar', S.indo ? 'Enviando...' : 'Enviar voto', { off: S.indo })}`) + botao('vai', 'Voltar', { v: 'mais', sec: 1 }),
    votou: () => fim('Voto enviado', `Você pode mudar até ${dataBR(S.v.ate)}.`, botao('sair', 'Voltar ao início', { sec: 1 })),
    avisos: () => cartao('Avisos no celular', `Para ${h(S.quem.nome)}. <button type="button" class="pq-troca" data-pq="trocar">Não sou eu</button>`,
      `${chave('abrir', 'Quando os pedidos abrirem', `Às ${h(PUBLICO.horaAbertura)} do dia anterior`)}${PUBLICO.avisos.minutos ? chave('fechar', 'Antes de fechar', `${PUBLICO.avisos.minutos} minutos antes, só se você ainda não pediu`) : ''}${botao('ativar', S.indo ? 'Salvando...' : aviso.liga ? 'Salvar' : 'Ativar avisos', { off: S.indo || !(aviso.abrir || aviso.fechar) })}${aviso.liga ? botao('desligar', 'Desligar os avisos', { sec: 1, off: S.indo }) : ''}`) + botao('sair', 'Voltar', { sec: 1 }),
    avisou: () => fim('Avisos ativados', 'Eles chegam mesmo com o aplicativo fechado.', botao('sair', 'Voltar ao início', { sec: 1 })),
    iphone: () => cartao('Colocar no iPhone', 'No iPhone, os avisos funcionam depois que o aplicativo está na Tela de Início.', '<ol class="pq-passos"><li>Abra esta página no Safari.</li><li>Toque em Compartilhar, o quadrado com a seta para cima.</li><li>Escolha Adicionar à Tela de Início e confirme.</li><li>Abra pelo ícone novo da Kern e toque em Receber avisos no celular.</li></ol>') + botao('sair', 'Voltar', { sec: 1 }),
    bloqueado: () => cartao('Os avisos estão bloqueados', 'O celular não deixa este aplicativo avisar.', '<p>Abra as configurações do celular, entre em Notificações, procure Marmitas ou o navegador que você usa e permita os avisos. Depois volte aqui e ative.</p>') + botao('sair', 'Voltar', { sec: 1 }),
  };

  function desenhar() {
    $('#colPedido').classList.toggle('hidden', !!S);
    $('#pqTela').classList.toggle('hidden', !S);
    $('#pqTela').innerHTML = S ? T[S.passo]() : '';
  }
  // Com `novo`, começa do zero; sem, segue no mesmo assunto.
  function mostrar(passo, novo) {
    if (!S || novo) S = Object.assign({ pratos: new Set(), motivos: new Set(), mais: new Set(), tira: new Set(), tipo: '', nota: '', texto: '' }, novo);
    S.passo = passo;
    desenhar();
    window.scrollTo(0, 0);
    const t = $('#pqTela .pq-t');
    if (t) t.focus({ preventScroll: true });
  }
  function fechar() {
    const d = depois;
    S = null; depois = null;
    desenhar();
    window.scrollTo(0, 0);
    if (d) d(); else iniciarColaborador();
  }

  // Quem é? Usa a pessoa lembrada; senão pergunta.
  async function comPessoa(de, sub, vazio, segue) {
    const e = eu();
    if (!e) mostrar('nome', { sub, vazio, segue });
    const lista = await pedir('/nomes?de=' + de);
    if (e) {
      const c = lista.find((x) => x.id === e.id);
      return c ? segue(c) : mostrar('nome', { sub, vazio, segue, lista });
    }
    if (S && S.passo === 'nome') { S.lista = lista; $('#pqNomes').innerHTML = nomes(); }
  }
  const pessoa = (id) => pedir('/pessoa?id=' + encodeURIComponent(id));

  async function mandar(caminho, corpo, proximo) {
    if (S.indo) return;
    S.indo = true;
    desenhar();
    try {
      S.resposta = await pedir(caminho, corpo);
      S.indo = false;
      if (caminho === '/avaliacao' && dados) dados.avaliar = null;
      if (caminho === '/voto') guardar('kern_voto', { votacao: corpo.votacaoId, quem: corpo.colaboradorId, mais: corpo.mais, tira: corpo.tira, sugestao: corpo.sugestao });
      mostrar(proximo);
    } catch (x) {
      S.indo = false;
      if (S.nota === 'boa') S.nota = '';
      desenhar();
      toast(x.message, true, 6000);
    }
  }

  // ---- o que cada botão faz ----
  const A = {
    sair: () => fechar(),
    vai: (v) => mostrar(v),
    pular: () => { guardar('kern_pulou', S.p.id); fechar(); },
    nota: (v) => {
      S.nota = v;
      if (v !== 'boa') return desenhar();
      S.pratos.clear(); S.motivos.clear();
      return A.avaliar();
    },
    marca: (v, c) => {
      if (c === 'tipo') S.tipo = v;
      else if (S[c].has(v)) S[c].delete(v);
      else { S[c].add(v); if (c === 'mais') S.tira.delete(v); }
      desenhar();
      const b = $(`#pqTela [data-c="${c}"][data-v="${CSS.escape(v)}"]`);
      if (b) b.focus({ preventScroll: true });
    },
    avaliar: () => mandar('/avaliacao', { colaboradorId: S.quem.id, pedidoId: S.p.id, nota: S.nota, pratos: [...S.pratos], motivos: [...S.motivos], comentario: S.texto }, 'avaliou'),
    errar: () => mandar('/errada', { colaboradorId: S.quem.id, tipo: S.tipo, comentario: S.texto, foto: S.tipo === 'nao_chegou' ? undefined : S.foto }, 'errou'),
    foto: (v) => {
      if (v === 'camera') campoFoto.setAttribute('capture', 'environment'); else campoFoto.removeAttribute('capture');
      campoFoto.click();
    },
    semFoto: () => { S.foto = null; desenhar(); },
    votar: () => (S.mais.size || S.tira.size || S.texto.trim()
      ? mandar('/voto', { colaboradorId: S.quem.id, votacaoId: S.v.id, mais: [...S.mais], tira: [...S.tira], sugestao: S.texto }, 'votou')
      : toast('Escolha pelo menos um prato', true)),
    pessoa: (v) => { const c = S.lista.find((x) => x.id === v); lembrar(c); return S.segue(c); },
    trocar: () => { guardar('kern_eu', null); return A.abrirAvisos(); },
    abrirErrada: () => comPessoa('hoje', 'Só aparece quem pediu marmita para hoje.', 'Não achei esse nome entre os pedidos de hoje.', async (c) => {
      const d = await pessoa(c.id);
      if (!d.hoje) throw new Error('Não achei marmita sua para hoje.');
      mostrar(d.hoje.avisou ? 'jaErrou' : 'errada', { quem: c, p: d.hoje });
    }),
    abrirVoto: () => comPessoa('todos', 'Cada pessoa vota uma vez.', 'Nome não encontrado.', async (c) => {
      const d = await pessoa(c.id);
      if (!d.votacao) throw new Error('Essa votação já terminou.');
      const g = ler('kern_voto') || {}, v = g.votacao === d.votacao.id && g.quem === c.id ? g : {};
      mostrar('mais', { quem: c, v: d.votacao, mais: new Set(arr(v.mais)), tira: new Set(arr(v.tira)), texto: v.sugestao || '' });
    }),
    abrirAvaliar: () => mostrar('avaliar', { quem: eu(), p: dados.avaliar }),
    abrirAvisos: () => {
      if (precisaInstalarIphone()) return mostrar('iphone', {});
      if (Notification.permission === 'denied') return mostrar('bloqueado', {});
      return comPessoa('todos', 'O aviso de fechar só chega se você ainda não pediu.', 'Nome não encontrado.', (c) => mostrar('avisos', { quem: c }));
    },
    instalar: async () => {
      const i = instalar;
      instalar = null;
      if (i) { i.prompt(); await i.userChoice.catch(() => {}); }
      cartoes();
    },
    // Pede a permissão antes de qualquer espera: o celular só aceita logo depois do toque.
    ativar: async () => {
      const permissao = Notification.requestPermission();
      S.indo = true;
      desenhar();
      try {
        if (await permissao !== 'granted') { S.indo = false; return mostrar(Notification.permission === 'denied' ? 'bloqueado' : 'avisos'); }
        await gravarCelular(S.quem.id, true);
        aviso.liga = true; S.indo = false;
        mostrar('avisou');
      } catch (x) { S.indo = false; desenhar(); toast(x.message || 'Não consegui ativar os avisos.', true, 6000); }
    },
    desligar: async () => {
      S.indo = true;
      desenhar();
      try {
        const s = await assinatura();
        if (s) { await pedir('/avisos/desligar', { endereco: s.endpoint }); await s.unsubscribe(); }
        guardar('kern_avisos', null);
        aviso = { liga: false, abrir: true, fechar: true };
        toast('Avisos desligados');
        fechar();
      } catch (x) { S.indo = false; desenhar(); toast(x.message, true, 5000); }
    },
  };

  // ---- avisos ----
  const podeAvisar = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const noIcone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const ehIphone = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const precisaInstalarIphone = () => ehIphone() && !noIcone();
  const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const bytes = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4)), (c) => c.charCodeAt(0));
  async function assinatura() {
    const reg = await navigator.serviceWorker.getRegistration('/marmitas');
    return reg ? reg.pushManager.getSubscription() : null;
  }
  async function ligarServico() {
    const reg = await navigator.serviceWorker.register('/marmitas-sw.js', { scope: '/marmitas' });
    const w = reg.active ? null : reg.installing || reg.waiting;
    if (w) await new Promise((ok, nao) => {
      const t = setTimeout(() => nao(new Error('O celular demorou para responder. Tente de novo.')), 10000);
      w.addEventListener('statechange', () => { if (w.state === 'activated') { clearTimeout(t); ok(); } });
    });
    return reg;
  }
  async function gravarCelular(id, novo) {
    const nossa = PUBLICO.avisos.chave;
    const reg = await ligarServico();
    let s = await reg.pushManager.getSubscription();
    // Endereço feito com outra chave não recebe mais: refaz.
    if (s && s.options && s.options.applicationServerKey && b64(s.options.applicationServerKey) !== nossa) { await s.unsubscribe(); s = null; }
    if (!s && !novo) return;
    if (!s) s = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(nossa) });
    await pedir('/avisos', { colaboradorId: id, endereco: s.endpoint, p256dh: b64(s.getKey('p256dh')), auth: b64(s.getKey('auth')), abrir: aviso.abrir, fechar: aviso.fechar });
    guardar('kern_avisos', { id, abrir: aviso.abrir, fechar: aviso.fechar, dia: hojeSP() });
  }

  // ---- cartões na tela do pedido ----
  function cartoes() {
    if (!PUBLICO) return;
    const e = eu(), p = [];
    const falta = !!e && arr(PUBLICO.colaboradores).some((c) => c.id === e.id);
    const livre = falta && PUBLICO.aberto && !PUBLICO.semCardapio;
    if (PUBLICO.errada) p.push(linha('abrirErrada', 'alerta', 'Minha marmita de hoje veio errada', 'Avise o Brasa agora'));
    // Quem pode pedir agora responde no caminho do pedido; os outros, por aqui.
    if (dados && dados.avaliar && !livre && ler('kern_pulou') !== dados.avaliar.id) p.push(linha('abrirAvaliar', 'prato', `Como estava a marmita de ${diaNome(dados.avaliar.data)}?`, 'Leva um toque'));
    if (PUBLICO.votacao) p.push(linha('abrirVoto', 'voto', 'Vote nos pratos do cardápio', `Aberta até ${dataBR(PUBLICO.votacao.ate)}`));
    if (PUBLICO.avisos && (podeAvisar() || precisaInstalarIphone())) p.push(linha('abrirAvisos', 'sino', aviso.liga ? 'Avisos ativados' : 'Receber avisos no celular', aviso.liga ? 'Toque para mudar ou desligar' : 'Quando o pedido abrir e antes de fechar'));
    if (instalar && !noIcone()) p.push(linha('instalar', 'celular', 'Instalar o aplicativo', 'Fica com um ícone na tela do celular'));
    $('#pqCartoes').innerHTML = p.join('');
    let c = '';
    if (livre) c = `<button type="button" class="block" style="margin:0" onclick="colSelecionar('${h(e.id)}')">Pedir como ${h(e.nome)}</button><p class="miudo center" style="margin:14px 0 8px">ou procure outro nome</p>`;
    else if (e && dados && !falta) c = `<p class="pq-feito">O pedido de ${h(e.nome)} para ${diaNome(PUBLICO.data)} já está feito.</p><p class="miudo" style="margin:0 0 8px">Para outra pessoa, procure o nome:</p>`;
    $('#pqContinuar').innerHTML = c;
  }
  async function inicio() {
    S = null; depois = null; dados = null;
    desenhar();
    cartoes();
    const e = eu();
    if (e) pessoa(e.id).then((d) => { dados = Object.assign(d, { id: e.id }); cartoes(); }).catch((x) => { if (x.status === 404) { guardar('kern_eu', null); cartoes(); } });
    if (!PUBLICO.avisos || !podeAvisar() || precisaInstalarIphone()) return;
    try {
      const s = await assinatura(), g = ler('kern_avisos') || {};
      aviso = { liga: !!s && Notification.permission === 'granted', abrir: g.abrir !== false, fechar: g.fechar !== false };
      cartoes();
      // Uma vez por dia confirma o endereço, que o navegador troca de vez em quando.
      if (aviso.liga && g.id && g.dia !== hojeSP()) await gravarCelular(g.id, false);
    } catch { /* os avisos são um extra */ }
  }
  /** Antes de montar o pedido: pergunta da última marmita. Problema aqui nunca segura o pedido. */
  async function antesDoPedido(c, segue) {
    lembrar(c);
    if (PUBLICO.pesquisa) {
      try {
        const d = dados && dados.id === c.id ? dados : await Promise.race([pessoa(c.id), new Promise((_, nao) => setTimeout(() => nao(new Error('demorou')), 4000))]);
        dados = Object.assign(d, { id: c.id });
        if (d.avaliar && ler('kern_pulou') !== d.avaliar.id) { mostrar('avaliar', { quem: c, p: d.avaliar }); depois = segue; return; }
      } catch { /* segue para o pedido */ }
    }
    segue();
  }

  document.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-pq]');
    if (!b || b.disabled) return;
    Promise.resolve().then(() => A[b.dataset.pq](b.dataset.v, b.dataset.c)).catch((x) => toast(x.message, true, 5000));
  });
  document.addEventListener('input', (ev) => {
    if (!S) return;
    const a = ev.target;
    if (a.id === 'pqTexto') S.texto = a.value;
    if (a.id === 'pqBusca') { S.busca = a.value; $('#pqNomes').innerHTML = nomes(); }
    if (a.dataset.chave) { aviso[a.dataset.chave] = a.checked; $('[data-pq="ativar"]').disabled = !(aviso.abrir || aviso.fechar); }
  });
  window.addEventListener('beforeinstallprompt', (ev) => { ev.preventDefault(); instalar = ev; cartoes(); });
  window.addEventListener('appinstalled', () => { instalar = null; cartoes(); });

  window.PQ = { inicio, antesDoPedido, ocupado: () => !!S };
})();
