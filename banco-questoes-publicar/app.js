/* Banco de questões: site estático, sem etapa de compilação.
   Conteúdo: dados/indice.json abre com o site e dados/partes/<prova>.json traz os textos quando são precisos.
   dados/questoes.json guarda as questões avulsas; sem indice.json, ele pode conter o banco inteiro.
   Alterações feitas na tela ficam neste navegador; "Exportar banco" gera o arquivo para publicar. */
(async () => {
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const app = $('#app'), L = 'ABCDEFG', V = [1, 2, 4, 8, 16, 32, 64], DIF = ['', 'Fácil', 'Média', 'Difícil'], POR = 10;
  const embutido = window.self !== window.top; // em visualização embutida o navegador bloqueia impressão e downloads
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // Notação simples: x^{2} vira sobrescrito e H_{2}O vira subscrito
  const fmt = s => esc(s).replace(/\^\{([^}]*)\}/g, '<sup>$1</sup>').replace(/_\{([^}]*)\}/g, '<sub>$1</sub>');
  const puro = s => String(s ?? '').replace(/[\^_]\{([^}]*)\}/g, '$1');
  let memoria = {}, tCopia, bd = null;
  // IndexedDB guarda o que não cabe no localStorage: questões importadas e PDFs
  bd = await new Promise(ok => { try { const r = indexedDB.open('banco-questoes', 1); r.onupgradeneeded = () => { r.result.createObjectStore('kv'); r.result.createObjectStore('pdf'); }; r.onsuccess = () => ok(r.result); r.onerror = r.onblocked = () => ok(null); } catch { ok(null); } });
  const bdOp = (loja, modo, fn) => new Promise((ok, no) => { if (!bd) return no(new Error('sem banco')); const t = bd.transaction(loja, modo), r = fn(t.objectStore(loja)); t.oncomplete = () => ok(r.result); t.onerror = t.onabort = () => no(t.error); });
  const bdLer = async (k, p) => { try { return (await bdOp('kv', 'readonly', s => s.get(k))) ?? p; } catch { return p; } };
  memoria = await bdLer('preferencias', {});
  try { Object.keys(localStorage).filter(c => c.startsWith('bq.') && c !== 'bq.locais').forEach(c => { memoria[c.slice(3)] = JSON.parse(localStorage.getItem(c)); }); } catch { }
  // Pede ao navegador, no primeiro clique, para não apagar os dados quando faltar espaço
  addEventListener('click', () => navigator.storage?.persist?.().catch(() => { }), { once: true });
  const busca = s => puro(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  // Preferências sem login: localStorage, com cópia no IndexedDB para o caso de uma das duas ser apagada
  const copiarMemoria = () => { clearTimeout(tCopia); tCopia = setTimeout(() => bdOp('kv', 'readwrite', s => s.put(memoria, 'preferencias')).catch(() => { }), 300); };
  const ler = (k, p) => { try { return JSON.parse(localStorage.getItem('bq.' + k)) ?? memoria[k] ?? p; } catch { return memoria[k] ?? p; } };
  const gravar = (k, v) => { if (k !== 'locais') { memoria[k] = v; copiarMemoria(); } try { localStorage.setItem('bq.' + k, JSON.stringify(v)); return true; } catch { if (bd && k !== 'locais') return true; avisar('Este navegador não conseguiu salvar. Exporte o banco para não perder alterações.'); return false; } };
  let tAviso;
  function avisar(t) { const a = $('#aviso'); a.textContent = t; a.classList.add('on'); clearTimeout(tAviso); tAviso = setTimeout(() => a.classList.remove('on'), 3500); }

  /* Banco dividido. Do índice, cada questão nasce só com os dados de filtro; `_` (invisível em cópias e na exportação)
     diz que falta o texto. carregar() baixa a parte da prova e completa a questão no lugar. */
  const partes = new Map(); // prova -> { v: versão, qs, p: promessa, erro }
  function lerIndice(ind, soltas) {
    const m = new Map();
    soltas.forEach(q => { if (!q.excluida) m.set(q.id, q); });
    const fora = new Map(soltas.map(q => [q.id, q]));
    ind?.partes.forEach(([prova, v, origem, ano, l]) => {
      const qs = l.map(([n, t, numero, pagina, gabarito, alts, pal, x = {}]) => {
        const { ruim, resp, ...mais } = x, [materia, topico] = ind.topicos[t];
        const q = { id: n[0] === '#' ? n.slice(1) : `${prova}-q${n}`, materia, topico, serie: null, dificuldade: null, origem, ano, enunciado: '', alternativas: Array(alts).fill(''), gabarito, prova, numero, pagina, ...mais };
        Object.defineProperty(q, '_', { value: { falta: true, pal, ruim, resp } });
        // Questão avulsa com o mesmo código substitui a da prova, no mesmo lugar
        const s = fora.get(q.id); if (!s) m.set(q.id, q); else if (!s.excluida) { m.delete(q.id); m.set(q.id, s); } return q;
      });
      partes.set(prova, { v, qs, p: null, erro: false });
    });
    return [...m.values()];
  }
  const semTexto = q => !!q?._?.falta;
  // As partes têm a versão no endereço: uma vez baixadas, ficam guardadas no navegador e só mudam quando a prova muda
  const COFRE = 'bq-partes'; let cofre;
  const abrirCofre = () => cofre ??= (async () => { try { return await caches.open(COFRE); } catch { return null; } })();
  async function baixarParte(prova, x) {
    const u = `dados/partes/${encodeURIComponent(prova)}.json?v=${x.v}`, c = await abrirCofre();
    for (let i = 0; ; i++) try {
      let r = await c?.match(u).catch(() => null); const novo = !r;
      if (novo) { r = await fetch(u); if (!r.ok) throw new Error(r.status); }
      const guarda = novo && c ? r.clone() : null, d = await r.json(); guarda && c.put(u, guarda).catch(() => { });
      Object.assign(apoios, d.a); x.qs.forEach(q => { if (d.q[q.id]) { Object.assign(q, d.q[q.id]); q._.falta = false; } else x.erro = true; }); return;
    } catch (e) { if (i > 1) throw e; await new Promise(k => setTimeout(k, 600 * 3 ** i)); }
  }
  // Baixa o que falta para estas questões, até 12 provas por vez. Devolve quantas provas falharam
  async function carregar(qs, passo) {
    const l = [...new Set(qs.filter(semTexto).map(q => q.prova))]; let i = 0, prontas = 0, falhas = 0;
    await Promise.all(Array.from({ length: Math.min(12, l.length) }, async () => {
      while (i < l.length) { const n = l[i++], x = partes.get(n); await (x.p ??= baixarParte(n, x).catch(() => { x.erro = true; })); if (x.erro) falhas++; passo?.(++prontas / l.length); }
    }));
    return falhas;
  }
  const comErro = q => semTexto(q) && partes.get(q.prova)?.erro;
  // Apaga do navegador as versões antigas
  setTimeout(async () => { if (!partes.size) return; const c = await abrirCofre(); if (!c) return; for (const k of await c.keys()) { const u = new URL(k.url), n = decodeURIComponent(u.pathname.split('/').pop().slice(0, -5)); if (partes.get(n)?.v !== u.searchParams.get('v')) c.delete(k); } }, 8000);

  let materias, base, baseProvas, baseVisuais, catalogo, baseProp, apoios;
  try {
    const pega = async u => { const r = await fetch(u); if (!r.ok) throw new Error(u); return r.json(); };
    let indice; const op = (u, p) => pega(u).catch(() => p);
    [materias, indice, base, apoios, baseProvas, baseVisuais, catalogo, baseProp] = await Promise.all([pega('dados/materias.json'), op('dados/indice.json', null), op('dados/questoes.json', null), op('dados/apoios.json', {}), op('dados/provas.json', []), op('dados/personagens.json', []), op('dados/catalogo.json', { arquivos: [], paginas: [] }), op('dados/proporcoes.json', {})]);
    if (!indice && !base) throw new Error('sem questões');
    base = lerIndice(indice, base || []);
  } catch (e) {
    app.innerHTML = `<div class="vazio"><h1>Não foi possível carregar as questões</h1><p>${location.protocol === 'file:' ? 'O navegador bloqueia a leitura dos dados quando o arquivo é aberto direto da pasta. Publique o site ou use um servidor local, como explica o README.' : 'Confira se a pasta “dados” foi publicada junto com o site e se os arquivos JSON são válidos.'}</p></div>`;
    return;
  }

  let locais = await bdLer('locais', null), provasLocais = await bdLer('provas', {});
  if (!locais) { locais = ler('locais', {}); try { await bdOp('kv', 'readwrite', s => s.put(locais, 'locais')); localStorage.removeItem('bq.locais'); } catch { } }
  let excluidas = ler('excluidas', []), resp = ler('respostas', {});
  let prova = ler('prova', { titulo: 'Avaliação', escola: '', ids: [], gabarito: true }), sim = ler('simulado', null);
  let f = { materia: '', topico: '', serie: '', dif: '', origem: '', tipo: '', status: '', motivo: '', texto: '', prova: '', pag: 0, ...ler('filtros', {}) };
  let banco, idx, provas; let lote = [], ocupado = false, duelo = ler('duelo', { a: '', b: '' }); const rascunho = ler('rascunho', {}), abertas = new Set();
  // Personagens: os publicados vêm de dados/personagens.json; os deste navegador têm prioridade
  let visuais = ler('visuais', {}), oficina = '';
  const visuaisBase = Object.fromEntries((Array.isArray(baseVisuais) ? baseVisuais : []).map(({ id, ...v }) => [id, v]));
  const visual = k => visuais[k] || visuaisBase[k] || {};
  const mudarVisual = m => { const k = duelo[oficina]; if (!k) return; visuais[k] = { ...visual(k), ...m }; gravar('visuais', visuais); };
  const vestir = (k, f) => { const v = visual(k); return { ...f, original: f.nome, nome: v.nome?.trim() || f.nome, visual: v }; };
  let aba = ler('aba', 'importar'), revisao = [], editando = null, relogio;
  const nomeProva = p => [p.banca, p.ano, p.fase ? (p.banca === 'ENEM' ? p.fase + 'º dia' : /^(FUVEST|ITA|IME|UNICAMP|UNESP)$/.test(p.banca) ? p.fase + 'ª fase' : 'prova ' + p.fase) : '', p.titulo].filter(Boolean).join(' ');
  // Edição: todos os dias, fases e partes da mesma banca no mesmo ano. Provas sem ano contam sozinhas
  let edicoes = new Map(), daProva = new Map(), propCache = null;
  const edicao = v => v?.startsWith('p:') ? daProva.get(v.slice(2)) || v : v;
  const antigas = o => { let n = 0; Object.keys(o).forEach(k => { const e = edicao(k); if (e !== k) { o[e] ??= o[k]; delete o[k]; n++; } }); return n; };
  function montar() {
    const m = new Map(base.map(q => [q.id, q]));
    Object.values(locais).forEach(q => m.set(q.id, q));
    excluidas.forEach(i => m.delete(i));
    banco = [...m.values()]; idx = m;
    const pv = new Map(baseProvas.map(p => [p.id, p])); Object.values(provasLocais).forEach(p => pv.set(p.id, p)); excluidas.forEach(i => i.startsWith('prova:') && pv.delete(i.slice(6)));
    provas = [...pv.values()].sort((a, b) => a.banca.localeCompare(b.banca) || (b.ano || 0) - (a.ano || 0) || (a.fase || 0) - (b.fase || 0));
    edicoes = new Map(); daProva = new Map(); propCache = null;
    provas.forEach(p => { const id = p.ano ? `e:${p.banca}|${p.ano}` : 'p:' + p.id; daProva.set(p.id, id); if (!edicoes.has(id)) edicoes.set(id, { id, banca: p.banca, ano: p.ano, nome: p.ano ? `${p.banca} ${p.ano}` : nomeProva(p), provas: [], qs: [] }); edicoes.get(id).provas.push(p); });
    banco.forEach(q => { if (q.prova) edicoes.get(daProva.get(q.prova))?.qs.push(q); });
    if (antigas(visuais)) gravar('visuais', visuais); antigas(visuaisBase);
    prova.ids = prova.ids.filter(i => m.has(i));
    if (sim) { sim.ids = sim.ids.filter(i => m.has(i)); if (!sim.ids.length) sim = null; }
  }
  montar();
  const mat = id => materias.find(m => m.id === id), nomeMat = id => mat(id)?.nome || id;
  const op = (v, t, s) => `<option value="${esc(v)}"${String(v) === String(s) ? ' selected' : ''}>${esc(t)}</option>`;
  const opMat = (s, v) => (v ? op('', v, s) : '') + materias.map(m => op(m.id, m.nome, s)).join('');
  const opTop = (m, s, v) => (v ? op('', v, s) : '') + (mat(m)?.topicos || []).map(t => op(t.nome, t.nome, s)).join('');
  const opSerie = (s, v) => op('', v, s) + [1, 2, 3].map(n => op(n, n + 'ª série', s)).join('');
  const opDif = (s, v) => (v ? op('', v, s) : '') + [1, 2, 3].map(n => op(n, DIF[n], s)).join('');
  // Rótulo de cada alternativa: letra, C/E (certo ou errado) ou 01, 02, 04... (somatório)
  const rot = (q, i) => q.tipo === 'ce' ? 'CE'[i] : q.tipo === 'soma' ? String(V[i]).padStart(2, '0') : L[i];
  const mostrar = (q, r) => q.tipo === 'ce' ? ({ A: 'Certo', B: 'Errado' })[r] || r : r;
  const marcou = (q, i, r) => q.tipo === 'soma' ? !!(r & V[i]) : L[i] === r;
  const correta = (q, i) => marcou(q, i, q.gabarito);
  const plural = (n, a, b) => `${n.toLocaleString('pt-BR')} ${n === 1 ? a : b}`;
  const embaralhar = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0;[a[i], a[j]] = [a[j], a[i]]; } return a; };

  // Texto de busca guardado por questão: com milhares de questões, refazer a cada letra seria lento
  const cacheBusca = new WeakMap();
  const textoBusca = q => { if (semTexto(q)) return busca(q.topico + ' ' + nomeMat(q.materia)); let b = cacheBusca.get(q); if (!b) cacheBusca.set(q, b = busca([q.enunciado, ...apoiosDe(q).map(k => apoios[k].texto), q.topico, nomeMat(q.materia), ...q.alternativas].join(' '))); return b; };
  // Fila de revisão: por que a questão pede conferência
  const MOTIVOS = { divergem: 'Divergem', incerta: 'Pouca certeza', leitura: 'Falha na leitura' }, motivoDe = q => MOTIVOS[q.motivo] ? q.motivo : 'incerta';
  let desfazer = null;
  const opMotivo = () => { const n = {}; let t = 0; banco.forEach(q => { if (q.revisar) { t++; n[motivoDe(q)] = (n[motivoDe(q)] || 0) + 1; } }); return op('', `Todos (${t.toLocaleString('pt-BR')})`, f.motivo) + Object.entries(MOTIVOS).map(([k, v]) => op(k, `${v} (${(n[k] || 0).toLocaleString('pt-BR')})`, f.motivo)).join(''); };
  const barraRevisao = q => { if (!q.revisar || !q.materia) return ''; const l = q.opcoes?.length ? q.opcoes : [[q.materia, q.topico]];
    return `<div class="rever"><p>${motivoDe(q) === 'leitura' ? 'O texto pode ter saído com falha. Confira no PDF e confirme a matéria:' : l.length > 1 ? 'Qual é a classificação certa?' : 'A classificação está certa?'}</p><div class="acoes">${l.map(([m, t]) => `<button class="b" data-a="classificar" data-id="${esc(q.id)}" data-m="${esc(m)}" data-t="${esc(t)}"><span><b>${esc(nomeMat(m))}</b>, ${esc(t)}</span></button>`).join('')}<button class="lk" data-a="editar" data-id="${esc(q.id)}">Outra</button></div></div>`; };
  function filtrar(ignorar, semBusca) {
    const t = busca(semBusca ? '' : f.texto).split(/\s+/).filter(Boolean);
    return banco.filter(q => (ignorar || ((!f.materia || q.materia === f.materia) && (!f.topico || q.topico === f.topico)))
      && (!f.prova || q.prova === f.prova) && (!f.serie || q.serie == f.serie) && (!f.dif || q.dificuldade == f.dif) && (!f.origem || (q.origem || 'Sem origem') === f.origem) && (!f.tipo || (f.tipo === 'obj') === !!q.alternativas.length)
      && (!f.status || (f.status === 'revisar' ? (q.revisar || (!q.materia && !q.topico)) && (!f.motivo || motivoDe(q) === f.motivo) : f.status === 'novas' ? !resp[q.id] : f.status === 'erradas' ? resp[q.id] && !pontos(resp[q.id]) : f.status === 'parciais' ? !resp[q.id]?.ok && resp[q.id]?.parcial : resp[q.id]?.ok))
      && (!t.length || (b => t.every(p => b.includes(p)))(textoBusca(q))));
  }
  const info = q => `<b>${esc(nomeMat(q.materia) || (q.revisar ? 'Sem matéria' : 'Fora do ensino médio'))}</b>${q.revisar ? '<span class="tag b2">Revisar</span>' : ''}<span>${esc(q.topico)}</span>${q.serie ? `<span>${esc(q.serie)}ª série</span>` : ''}<span>${DIF[q.dificuldade] || ''}</span><span>${esc([q.origem, q.ano].filter(Boolean).join(' '))}</span>`;
  // Figuras: arquivos da pasta do site ou, nas provas importadas aqui, imagens guardadas neste navegador (idb:)
  const urls = new Map(), figura = (u, alt, c = '') => u.startsWith('idb:') ? `<img class="fig ${c}" data-idb="${esc(u.slice(4))}" alt="${alt}">` : `<img class="fig ${c}" src="${esc(u)}" alt="${alt}" loading="lazy">`;
  async function urlDe(k) { if (!urls.has(k)) urls.set(k, bdOp('pdf', 'readonly', s => s.get(k)).then(b => b ? URL.createObjectURL(b) : '').catch(() => '')); return urls.get(k); }
  const carregarFiguras = r => Promise.all($$('img[data-idb]', r).map(async i => { const k = i.dataset.idb; delete i.dataset.idb; const u = await urlDe(k); if (u) i.src = u; else i.remove(); }));
  new MutationObserver(() => carregarFiguras(app)).observe(app, { childList: true, subtree: true });
  document.addEventListener('error', e => { if (e.target.matches?.('img.fig')) { const d = e.target.closest('.comoprova'); if (d) { d.nextElementSibling?.removeAttribute('hidden'); d.remove(); } else e.target.remove(); } }, true);
  // Com fórmula, mostra a questão como foi impressa; o texto lido continua servindo à busca e ao leitor de tela
  // Resposta esperada das discursivas: texto ou, quando há contas e figuras, a imagem publicada pela banca
  const respostaDe = q => (q.respostaImg ? `<div class="comoprova">${figura(q.respostaImg, 'Resposta esperada, como a banca publicou', 'larga')}</div>` : '') + (fmt(q.resolucao) ? `<div class="txt">${fmt(q.resolucao)}</div>` : '');
  const corpo = q => q.recorte ? `<div class="comoprova">${figura(q.recorte, 'Questão como foi impressa na prova. Texto lido: ' + esc(puro(q.enunciado).slice(0, 600)), 'larga')}</div><div class="enun" hidden>${fmt(q.enunciado)}</div>` : `<div class="enun">${fmt(q.enunciado)}</div>${q.imagem ? `<img src="${esc(q.imagem)}" alt="Figura da questão">` : ''}${(q.figuras || []).map((u, i) => figura(u, `Figura ${i + 1} da questão`)).join('')}`;
  // Texto, figura ou tabela que vale para várias questões da prova (dados/apoios.json). Fica aberto na primeira questão da tela que o usa
  // No celular a página impressa fica pequena: tocar na imagem amplia, e ela rola de lado
  document.addEventListener('click', e => { if (e.target.matches?.('img.fig.larga')) e.target.parentElement.classList.toggle('ampliada'); });
  const apAbertos = new Map(); app.addEventListener('click', e => { const d = e.target.closest('.apoio>summary')?.parentElement; if (d) apAbertos.set(d.dataset.k, !d.open); });
  const apoiosDe = q => (q.apoio || []).filter(k => apoios[k]);
  const apoio = (q, antes) => apoiosDe(q).map(k => { const a = apoios[k]; return `<details class="apoio" data-k="${esc(q.id + '|' + k)}" ${(apAbertos.get(q.id + '|' + k) ?? !antes?.apoio?.includes(k)) ? 'open' : ''}><summary>${esc(a.t)}</summary>${a.figura ? `<div class="comoprova">${figura(a.figura, esc(a.t) + '. Texto lido: ' + esc(puro(a.texto).slice(0, 1500)), 'larga')}</div><div class="enun" hidden>${fmt(a.texto)}</div>` : `<div class="enun">${fmt(a.texto)}</div>`}</details>`; }).join('');
  const textoAlt = a => a === '(ver na imagem)' ? '<span class="nota">ver na imagem</span>' : fmt(a);

  // PDF guardado no site abre no leitor daqui; sem ele, o link leva à página certa no site oficial da banca
  const botaoPdf = (p, pag, t) => !p ? '' : p.arquivo ? `<button class="lk" data-a="ver-pdf" data-id="${esc(p.id)}" data-p="${esc(pag)}">${t}</button>` : /^https?:/.test(p.url || '') ? `<a class="lk" href="${esc(p.url)}#page=${esc(pag)}" target="_blank" rel="noopener">${t}</a>` : '';
  // Enquanto o texto não chega, a questão mostra que está carregando
  const espera = q => comErro(q) ? `<div class="espera"><p>Não foi possível carregar esta questão. Confira a internet.</p><button class="b" data-a="tentar">Tentar de novo</button></div>` : '<div class="espera" role="status"><p>Carregando questão…</p></div>';
  function cartaoQ(q, n, antes) {
    if (semTexto(q)) return `<article class="q" id="q-${esc(q.id)}"><header><span>Questão ${n}</span>${info(q)}</header>${espera(q)}</article>`;
    const r = resp[q.id], marcada = r ? r.letra : rascunho[q.id], disc = !q.alternativas.length, aberta = abertas.has(q.id);
    const alts = q.alternativas.map((a, i) => {
      const c = r ? (correta(q, i) ? 'ok' : marcou(q, i, r.letra) ? 'nok' : '') : marcou(q, i, marcada) ? 'sel' : '';
      return `<li><button class="alt ${c}" data-a="marcar" data-id="${esc(q.id)}" data-l="${L[i]}" aria-pressed="${marcou(q, i, marcada)}" ${r ? 'disabled' : ''}><span class="bolha">${rot(q, i)}</span><span>${textoAlt(a)}</span></button></li>`;
    }).join('');
    const mostra = r || aberta;
    const cab = r && !disc ? (r.ok ? 'Resposta certa.' : `Você marcou ${mostrar(q, r.letra)}. A resposta é ${mostrar(q, q.gabarito)}.`) : disc ? 'Resposta esperada' : q.gabarito ? `Gabarito: ${mostrar(q, q.gabarito)}` : 'Questão sem gabarito cadastrado';
    const na = prova.ids.includes(q.id);
    return `<article class="q" id="q-${esc(q.id)}"><header><span>Questão ${n}</span>${info(q)}</header>${barraRevisao(q)}${apoio(q, antes)}${corpo(q)}
${q.tipo === 'soma' && !r ? `<p class="nota" style="margin-top:10px">Marque todas as corretas. Soma: ${marcada || 0}</p>` : ''}${disc ? '' : `<ul class="alts">${alts}</ul>`}
${mostra ? `<div class="res ${r ? (r.ok ? 'c' : r.parcial ? 'p' : 'e') : ''}">${r && disc ? `<p class="nota">Sua correção: <b>${r.ok ? 'certa' : r.parcial ? 'parcial' : 'errada'}</b></p>` : ''}<b>${cab}</b>${respostaDe(q) || (q.gabarito ? '' : disc && q.prova ? 'A banca não publicou a resposta desta questão. Se você tiver uma, use Editar para incluir.' : 'Edite a questão para incluir a resposta.')}</div>` : ''}${disc && aberta && !r ? `<div class="crit"><b>Como você se saiu?</b><p><b>Certa:</b> respondeu a todos os itens, com as ideias da resposta esperada. Em contas, chegou ao mesmo resultado e unidade.</p><p><b>Parcial:</b> acertou só parte dos itens, ou o raciocínio está certo mas faltou uma ideia ou o resultado final.</p><p><b>Errada:</b> deixou em branco, fugiu do que foi pedido ou contradiz a resposta esperada.</p></div>` : ''}
<div class="acoes">
${r ? `<button class="b" data-a="refazer" data-id="${esc(q.id)}">Refazer</button>` : aberta ? (disc ? `${[['certa', 'Certa'], ['parcial', 'Parcial'], ['errada', 'Errada']].map(([v, t]) => `<button class="b" data-a="auto" data-v="${v}" data-id="${esc(q.id)}">${t}</button>`).join('')}` : '') : disc || !q.gabarito ? `<button class="b p" data-a="abrir" data-id="${esc(q.id)}">Ver resposta</button>` : `<button class="b p" data-a="conferir" data-id="${esc(q.id)}" ${marcada ? '' : 'disabled'}>Conferir</button>`}
<button class="b" data-a="prova" data-id="${esc(q.id)}">${na ? 'Tirar da prova' : 'Pôr na prova'}</button>
${q.pagina ? botaoPdf(provas.find(p => p.id === q.prova), q.pagina, 'Ver no PDF') : ''}<button class="lk" data-a="editar" data-id="${esc(q.id)}">Editar</button></div></article>`;
  }

  function telaQuestoes() {
    // A busca por palavra precisa do texto de todas as questões que passam nos outros filtros
    const faltam = busca(f.texto).trim() ? filtrar(true, true).filter(q => semTexto(q) && !comErro(q)) : [], buscando = faltam.length > 0;
    const geral = filtrar(true, buscando), lista = buscando ? [] : filtrar(), pags = Math.max(1, Math.ceil(lista.length / POR));
    if (!buscando) f.pag = Math.min(f.pag, pags - 1);
    const ini = f.pag * POR, vis = lista.slice(ini, ini + POR), cont = (m, t) => geral.filter(q => q.materia === m && (!t || q.topico === t)).length;
    const origens = [...new Set(banco.map(q => q.origem || 'Sem origem'))].sort();
    const temFiltro = f.prova || f.serie || f.dif || f.origem || f.tipo || f.status || f.texto;
    app.innerHTML = `<div class="tela">
<aside class="materias" aria-label="Matérias e tópicos"><button data-a="materia" data-m="" aria-pressed="${!f.materia}"><span>Todas as matérias</span><span>${geral.length}</span></button>
${materias.map(m => `<button data-a="materia" data-m="${m.id}" aria-pressed="${f.materia === m.id && !f.topico}"><span>${esc(m.nome)}</span><span>${cont(m.id)}</span></button>${f.materia === m.id ? m.topicos.map(t => `<button class="sub" data-a="topico" data-t="${esc(t.nome)}" aria-pressed="${f.topico === t.nome}"><span>${esc(t.nome)}</span><span>${cont(m.id, t.nome)}</span></button>`).join('') : ''}`).join('')}</aside>
<section><h1>${esc(f.topico || (f.materia ? nomeMat(f.materia) : 'Todas as matérias'))}</h1>
<div class="escolha"><label>Matéria<select id="f-materia">${opMat(f.materia, 'Todas')}</select></label><label>Tópico<select id="f-topico" ${f.materia ? '' : 'disabled'}>${opTop(f.materia, f.topico, 'Todos')}</select></label></div>
<div class="filtros"><label class="busca">Buscar no enunciado<input id="f-texto" type="search" value="${esc(f.texto)}" placeholder="Ex.: probabilidade, Kant, pH"></label>
<label>Série<select id="f-serie">${opSerie(f.serie, 'Todas')}</select></label><label>Dificuldade<select id="f-dif">${opDif(f.dif, 'Todas')}</select></label>
<label>Origem<select id="f-origem">${op('', 'Todas', f.origem)}${origens.map(o => op(o, o, f.origem)).join('')}</select></label>
<label>Tipo<select id="f-tipo">${[['', 'Todos'], ['obj', 'Objetivas'], ['disc', 'Discursivas']].map(([v, t]) => op(v, t, f.tipo)).join('')}</select></label>
<label>Situação<select id="f-status">${[['', 'Todas'], ['novas', 'Não respondidas'], ['erradas', 'Que errei'], ['parciais', 'Parciais'], ['certas', 'Que acertei'], ['revisar', 'Classificação a revisar']].map(([v, t]) => op(v, t, f.status)).join('')}</select></label>${f.status === 'revisar' ? `<label>Motivo da revisão<select id="f-motivo">${opMotivo()}</select></label>` : ''}</div>
<div class="resumo">${f.prova ? `<b>${esc(nomeProva(provas.find(p => p.id === f.prova) || { banca: 'Prova removida' }))}</b>` : ''}<span>${buscando ? 'Buscando…' : plural(lista.length, 'questão encontrada', 'questões encontradas')}</span>${desfazer && f.status === 'revisar' ? `<button class="lk" data-a="desfazer-rev">Desfazer última (${esc(desfazer.nome)})</button>` : ''}${temFiltro ? '<button class="lk" data-a="limpar">Limpar filtros</button>' : ''}${!buscando && busca(f.texto).trim() && filtrar(true, true).some(comErro) ? '<span>Parte dos textos não carregou. <button class="lk" data-a="tentar">Tentar de novo</button></span>' : ''}${lista.length ? '<button class="lk" data-a="simular-filtro">Fazer simulado com estas</button>' : ''}</div>
<div id="lista">${vis.map((q, i) => cartaoQ(q, ini + i + 1, vis[i - 1])).join('') || (buscando ? '<div class="espera"><p>Na primeira busca, o site baixa os textos das questões. <b id="andamento" role="status">0%</b></p><div class="trilho"><i id="barra-busca" style="width:0"></i></div></div>' : '<p class="vazio">Nenhuma questão combina com esses filtros. Limpe os filtros ou adicione questões neste tópico.</p>')}</div>
${pags > 1 ? `<div class="pag"><button class="b" data-a="pag" data-d="-1" ${f.pag ? '' : 'disabled'}>Anterior</button><span>${f.pag + 1} de ${pags}</span><button class="b" data-a="pag" data-d="1" ${f.pag < pags - 1 ? '' : 'disabled'}>Próxima</button></div>` : ''}</section>
<aside class="cartao" aria-label="Cartão-resposta"><h2>Cartão-resposta</h2><p>Questões desta página</p>${vis.map((q, i) => linhaCartao(q, ini + i + 1, (resp[q.id]?.letra) || rascunho[q.id], !!resp[q.id])).join('')}</aside></div>`;
    if (buscando) completar(faltam, p => { const t = Math.round(p * 100) + '%', a = $('#andamento'); if (a) { a.textContent = t; $('#barra-busca').style.width = t; } });
    else completar(vis).then(() => { if (!navigator.connection?.saveData) carregar(lista.slice(ini + POR, ini + 2 * POR)); });
  }
  // Baixa o que falta e redesenha, se a pessoa ainda estiver na mesma tela
  let vez = 0;
  async function completar(qs, passo) { const l = qs.filter(q => semTexto(q) && !comErro(q)), eu = vez; if (!l.length) return; await carregar(l, p => { if (eu === vez) passo?.(p); }); if (eu === vez) desenhar(); }
  const linhaCartao = (q, n, marcada, corrigida) => `<button data-a="ir" data-id="${esc(q.id)}" aria-label="Ir para a questão ${n}"><b>${n}</b>${q.alternativas.length ? q.tipo === 'soma' ? `<em>soma ${marcada || ''}</em>` : q.alternativas.map((_, i) => `<i class="${corrigida ? (correta(q, i) ? 'ok' : L[i] === marcada ? 'nok' : '') : L[i] === marcada ? 'm' : ''}">${rot(q, i)}</i>`).join('') : '<em>discursiva</em>'}</button>`;

  function telaProva() {
    const qs = prova.ids.map(i => idx.get(i));
    app.innerHTML = `<h1>Montar prova</h1><div class="duas"><section>
<div class="par"><label>Título<input id="p-titulo" value="${esc(prova.titulo)}"></label><label>Escola ou turma<input id="p-escola" value="${esc(prova.escola)}" placeholder="Opcional"></label></div>
<div class="acoes" style="margin:16px 0 20px">${embutido ? '' : `<button class="b p" data-a="imprimir" ${qs.length ? '' : 'disabled'}>Imprimir ou salvar em PDF</button>`}
<button class="b" data-a="copiar-prova" ${qs.length ? '' : 'disabled'}>Copiar texto</button><button class="b" data-a="simular-prova" ${qs.length ? '' : 'disabled'}>Resolver como simulado</button>
<label class="linha"><input type="checkbox" id="p-gab" ${prova.gabarito ? 'checked' : ''}>Incluir gabarito no fim</label></div>
<div class="acoes"><h2>${plural(qs.length, 'questão', 'questões')}</h2>${qs.length ? '<button class="lk" data-a="embaralhar">Embaralhar ordem</button><button class="lk" data-a="esvaziar">Esvaziar</button>' : ''}</div>
${qs.map((q, i) => `<div class="item"><b>${i + 1}</b><div>${semTexto(q) ? (comErro(q) ? 'Não foi possível carregar esta questão.' : 'Carregando…') : fmt(q.enunciado.length > 190 ? puro(q.enunciado).slice(0, 190) + '…' : q.enunciado)}<br><small>${esc([nomeMat(q.materia), q.topico, (DIF[q.dificuldade] || '').toLowerCase(), q.prova && !q.prova.startsWith('modelo') ? [q.origem, q.ano].filter(Boolean).join(' ') : ''].filter(Boolean).join(', '))}</small></div><div class="bt"><button class="ic" data-a="mover" data-i="${i}" data-d="-1" aria-label="Subir questão ${i + 1}" ${i ? '' : 'disabled'}>↑</button><button class="ic" data-a="mover" data-i="${i}" data-d="1" aria-label="Descer questão ${i + 1}" ${i < qs.length - 1 ? '' : 'disabled'}>↓</button><button class="ic" data-a="prova" data-id="${esc(q.id)}" aria-label="Tirar questão ${i + 1}">×</button></div></div>`).join('') || '<p class="vazio">A prova está vazia. Sorteie questões no painel desta página ou use “Pôr na prova” em qualquer questão.</p>'}
</section>${painelSorteio('g', 'Sortear questões', 'Acrescentar à prova', 'sortear')}</div>`;
    completar(qs);
  }
  const PADRAO = { materia: '', topico: '', modelo: '', so: '', n: 10 }, MAX = 200;
  const sorteio = { ...PADRAO, ...ler('sorteio', {}) }; delete sorteio.serie; delete sorteio.dif;
  // Quantas questões de cada matéria há em cada edição, na ordem em que aparecem na prova.
  // Vem das questões do banco; para edições sem questões aqui, de dados/proporcoes.json
  function proporcoes() {
    if (propCache) return propCache;
    const r = {}; for (const [b, anos] of Object.entries(baseProp || {})) for (const [a, l] of Object.entries(anos)) (r[b] ??= {})[a] = l;
    edicoes.forEach(e => {
      const c = {}, fase = Object.fromEntries(e.provas.map(p => [p.id, p.fase || 1]));
      e.qs.forEach(q => { if (!mat(q.materia)) return; const x = c[q.materia] ??= { n: 0, s: 0 }; x.n++; x.s += fase[q.prova] * 1000 + (parseInt(q.numero) || 0); });
      const l = Object.entries(c).sort((x, y) => x[1].s / x[1].n - y[1].s / y[1].n).map(([m, x]) => [m, x.n]);
      if (l.length) (r[e.banca] ??= {})[e.ano || e.nome.replace(e.banca, '').trim()] = l;
    });
    return propCache = r;
  }
  // Modelo escolhido: "BANCA" (soma de todas as edições) ou "BANCA|ANO"
  function modelo() {
    if (!sorteio.modelo) return null;
    const [banca, ano] = sorteio.modelo.split('|'), anos = proporcoes()[banca]; if (!anos || (ano && !anos[ano])) return null;
    const eds = ano ? [anos[ano]] : Object.values(anos), soma = new Map(), pos = {};
    eds.forEach(l => l.forEach(([m, n], i) => { soma.set(m, (soma.get(m) || 0) + n); (pos[m] ??= []).push(i / l.length); }));
    const med = l => l.reduce((a, b) => a + b, 0) / l.length, tam = eds.map(l => l.reduce((t, x) => t + x[1], 0)).sort((a, b) => a - b);
    return { banca, ano, nome: ano ? `${banca} ${ano}` : banca, tamanho: tam[tam.length >> 1], partes: [...soma].sort((a, b) => med(pos[a[0]]) - med(pos[b[0]])) };
  }
  // Reparte n vagas na proporção dos pesos; as sobras vão para os maiores restos
  function repartir(partes, n) {
    const t = partes.reduce((s, p) => s + p[1], 0); if (!t) return [];
    const l = partes.map(([m, p]) => ({ m, x: p / t * n, n: Math.floor(p / t * n) })); let falta = n - l.reduce((s, p) => s + p.n, 0);
    [...l].sort((a, b) => (b.x - b.n) - (a.x - a.n)).forEach(p => { if (falta > 0) { p.n++; falta--; } });
    return l;
  }
  const quantas = () => Math.max(1, Math.min(MAX, Math.round(+sorteio.n) || PADRAO.n));
  const previa = m => `<b>${plural(quantas(), 'questão', 'questões')}:</b> ${repartir(m.partes, quantas()).filter(p => p.n).map(p => `${esc(nomeMat(p.m))} ${p.n}`).join(', ')}.`;
  const opModelo = () => op('', 'Livre, escolher a matéria', sorteio.modelo) + Object.entries(proporcoes()).sort((a, b) => (a[0] === 'Modelo') - (b[0] === 'Modelo') || a[0].localeCompare(b[0])).map(([b, anos]) => { const k = Object.keys(anos).sort((x, y) => b === 'Modelo' ? x.localeCompare(y) : y - x); return `<optgroup label="${esc(b)}">${k.length > 1 ? op(b, `${b}, média das ${k.length} edições`, sorteio.modelo) : ''}${k.map(a => op(`${b}|${a}`, `${b} ${a}`, sorteio.modelo)).join('')}</optgroup>`; }).join('');
  const painelSorteio = (p, titulo, botao, acao) => { const m = modelo(); return `<aside class="painel"><h2>${titulo}</h2>
<label>Proporção de matérias<select id="${p}-modelo">${opModelo()}</select></label>
${m ? '' : `<label>Matéria<select id="${p}-materia">${opMat(sorteio.materia, 'Todas')}</select></label><label>Tópico<select id="${p}-topico" ${sorteio.materia ? '' : 'disabled'}>${opTop(sorteio.materia, sorteio.topico, 'Todos')}</select></label>`}
<label>Quantidade<input id="${p}-n" type="number" min="1" max="${MAX}" value="${esc(sorteio.n)}"></label>
${m ? `${Math.min(MAX, m.tamanho) !== quantas() ? `<button class="lk" data-a="tamanho" data-n="${Math.min(MAX, m.tamanho)}">Usar o tamanho da prova: ${Math.min(MAX, m.tamanho)}</button>` : ''}<p class="nota" id="previa">${previa(m)}</p>${banco.some(q => daBanca(q, m.banca)) ? `<label class="linha"><input type="checkbox" id="${p}-so" ${sorteio.so ? 'checked' : ''}>Só questões da banca ${esc(m.banca)}</label>` : ''}` : ''}
<button class="b p" data-a="${acao}">${botao}</button></aside>`; };
  const daBanca = (q, b) => !!q.prova && edicoes.get(daProva.get(q.prova))?.banca === b;
  // Devolve os ids e o que faltou. As de classificação incerta só entram quando as outras acabam
  function sortear(excluir, soObjetivas) {
    const fora = new Set(excluir), m = modelo(), n = quantas(), so = m && sorteio.so && banco.some(q => daBanca(q, m.banca));
    const c = banco.filter(q => !fora.has(q.id) && (q._ ? !q._.ruim : q.recorte || !q.alternativas.some(a => a.includes('no PDF)'))) && (!soObjetivas || (q.alternativas.length && q.gabarito && q.tipo !== 'soma')) && (m ? !so || daBanca(q, m.banca) : (!sorteio.materia || q.materia === sorteio.materia) && (!sorteio.topico || q.topico === sorteio.topico)));
    if (!m) return { ids: embaralhar(c).slice(0, n).map(q => q.id), faltou: [] };
    const monte = {}; embaralhar(c).sort((a, b) => !!a.revisar - !!b.revisar).forEach(q => (monte[q.materia] ??= []).push(q.id));
    const cotas = repartir(m.partes, n), faltou = cotas.filter(p => p.n > (monte[p.m]?.length || 0)).map(p => p.m);
    return { ids: cotas.flatMap(p => (monte[p.m] || []).slice(0, p.n)), faltou };
  }
  const avisoFalta = s => s.faltou.length ? ` Faltaram questões de ${s.faltou.map(nomeMat).join(', ')}.` : '';
  // Junta os textos da prova montada; sem internet, avisa e não continua
  async function prontas(qs) { if (!qs.some(semTexto)) return true; avisar('Carregando as questões.'); qs.forEach(q => { if (comErro(q)) liberar(q.prova); }); if (!await carregar(qs)) return true; avisar('Não foi possível carregar todas as questões. Confira a internet e tente de novo.'); return false; }
  const liberar = p => { const x = partes.get(p); if (x?.erro) { x.erro = false; x.p = null; } };
  function textoProva() {
    const qs = prova.ids.map(i => idx.get(i));
    return [prova.titulo, prova.escola, 'Nome: ____________________  Data: ___/___/____', '', ...qs.flatMap((q, i) => [...apoiosDe(q).filter(k => !qs[i - 1]?.apoio?.includes(k)).map(k => `[${tituloImpresso(k, qs)}]\n${puro(apoios[k].texto)}\n`), `${i + 1}) ${puro(q.enunciado)}`, ...q.alternativas.map((a, k) => `${rot(q, k).toLowerCase()}) ${puro(a)}`), '']), ...(prova.gabarito ? ['GABARITO', ...qs.map((q, i) => `${i + 1} - ${mostrar(q, q.gabarito) || puro(q.resolucao) || (q.respostaImg ? 'resposta em imagem: use a opção de imprimir' : 'sem gabarito')}`)] : [])].filter((l, i) => i !== 1 || l).join('\n');
  }
  // Na prova montada os números mudam: o título usa a numeração nova
  const tituloImpresso = (k, qs) => { const n = qs.flatMap((q, i) => q.apoio?.includes(k) ? [i + 1] : []); return n.length > 1 ? `Material para as questões ${n.slice(0, -1).join(', ')} e ${n.at(-1)}` : `Material para a questão ${n[0]}`; };
  async function imprimir() {
    const qs = prova.ids.map(i => idx.get(i)); if (!await prontas(qs)) return;
    $('#impressao').innerHTML = `<div class="cab"><h1>${esc(prova.titulo)}</h1>${prova.escola ? `<div>${esc(prova.escola)}</div>` : ''}<p>Nome: ______________________________________  Data: ____/____/______</p></div>${qs.map((q, i) => `<div class="pq"><b>Questão ${i + 1}</b>${q.origem && q.origem !== 'Autoral' ? ` (${esc([q.origem, q.ano].filter(Boolean).join(' '))})` : ''}${apoiosDe(q).filter(k => !qs[i - 1]?.apoio?.includes(k)).map(k => `<div class="apoio"><p><i>${esc(tituloImpresso(k, qs))}</i></p>${apoios[k].figura ? figura(apoios[k].figura, '', 'larga') : `<div class="enun">${fmt(apoios[k].texto)}</div>`}</div>`).join('').replaceAll(' loading="lazy"', '')}${corpo(q).replaceAll(' loading="lazy"', '')}${q.alternativas.length ? q.modo === 'tudo' ? '' : `<ol>${q.alternativas.map((a, k) => `<li>${rot(q, k).toLowerCase()}) ${fmt(a)}</li>`).join('')}</ol>` : '<div class="esp"></div>'}</div>`).join('')}${prova.gabarito ? `<div class="gab"><h2>Gabarito</h2>${qs.map((q, i) => `<p><b>${i + 1}.</b> ${mostrar(q, q.gabarito) || respostaDe(q).replaceAll(' loading="lazy"', '') || 'sem gabarito'}</p>`).join('')}</div>` : ''}`;
    await carregarFiguras($('#impressao')); await Promise.all($$('#impressao img').map(i => i.decode?.().catch(() => { }))); window.print();
  }

  const tempo = ms => { const s = Math.max(0, ms / 1000 | 0), p = n => String(n).padStart(2, '0'); return `${p(s / 3600 | 0)}:${p((s / 60 | 0) % 60)}:${p(s % 60)}`; };
  async function iniciar(ids) {
    ids = ids.filter(i => idx.get(i)?.alternativas.length && idx.get(i).gabarito && idx.get(i).tipo !== 'soma');
    if (!ids.length) return avisar('Não há questões objetivas com gabarito nessa seleção.');
    if (!await prontas(ids.map(i => idx.get(i)))) return;
    sim = { ids, r: {}, inicio: Date.now(), fim: null }; gravar('simulado', sim);
    if (location.hash === '#simulado') desenhar(); else location.hash = 'simulado';
  }
  function telaSimulado() {
    if (!sim) { app.innerHTML = `<h1>Simulado</h1><div class="duas"><p class="vazio">Escolha a proporção de matérias e a quantidade. As respostas só são corrigidas no fim, e o tempo fica marcado. Questões discursivas não entram.</p>${painelSorteio('g', 'Novo simulado', 'Começar', 'comecar')}</div>`; return; }
    const qs = sim.ids.map(i => idx.get(i)), fim = !!sim.fim, ac = qs.filter(q => sim.r[q.id] === q.gabarito).length, feitas = Object.keys(sim.r).length;
    const por = {}; qs.forEach(q => { const p = por[q.materia] ??= { n: 0, ok: 0 }; p.n++; if (sim.r[q.id] === q.gabarito) p.ok++; });
    app.innerHTML = `<div class="tela" style="grid-template-columns:minmax(0,1fr) auto"><section>
${fim ? `<h1>Você acertou ${ac} de ${qs.length}</h1><div class="nums"><div><b>${Math.round(ac / qs.length * 100)}%</b>de acerto</div><div><b>${tempo(sim.fim - sim.inicio)}</b>de prova</div></div>${Object.entries(por).map(([m, p]) => barra(nomeMat(m), p)).join('')}<div class="acoes" style="margin-top:22px"><button class="b p" data-a="novo-sim">Novo simulado</button></div>`
        : `<h1>Simulado</h1><div class="barra-sim"><span><b id="relogio">${tempo(Date.now() - sim.inicio)}</b></span><span id="feitas">${feitas} de ${qs.length} respondidas</span><span class="acoes"><button class="lk" data-a="novo-sim">Desistir</button><button class="b p" data-a="finalizar">Finalizar</button></span></div>`}
${qs.map((q, i) => `<article class="q" id="q-${esc(q.id)}"><header><span>Questão ${i + 1}</span>${fim ? info(q) : `<b>${esc(nomeMat(q.materia))}</b>`}</header>${semTexto(q) ? espera(q) : apoio(q, qs[i - 1]) + corpo(q)}<ul class="alts">${q.alternativas.map((a, k) => { const m = sim.r[q.id] === L[k], c = fim ? (L[k] === q.gabarito ? 'ok' : m ? 'nok' : '') : m ? 'sel' : ''; return `<li><button class="alt ${c}" data-a="marcar-sim" data-id="${esc(q.id)}" data-l="${L[k]}" aria-pressed="${m}" ${fim ? 'disabled' : ''}><span class="bolha">${rot(q, k)}</span><span>${textoAlt(a)}</span></button></li>`; }).join('')}</ul>${fim ? `<div class="res ${sim.r[q.id] === q.gabarito ? 'c' : 'e'}"><b>${!sim.r[q.id] ? `Em branco. A resposta é ${mostrar(q, q.gabarito)}.` : sim.r[q.id] === q.gabarito ? 'Resposta certa.' : `A resposta é ${mostrar(q, q.gabarito)}.`}</b>${fmt(q.resolucao)}</div>` : ''}</article>`).join('')}
${fim ? '' : '<div class="acoes"><button class="b p" data-a="finalizar">Finalizar e corrigir</button></div>'}</section>
<aside class="cartao" style="width:232px;max-height:calc(100vh - 32px);overflow:auto"><h2>Cartão-resposta</h2>${qs.map((q, i) => linhaCartao(q, i + 1, sim.r[q.id], fim)).join('')}</aside></div>`;
    completar(qs);
    if (!fim) relogio = setInterval(() => { const r = $('#relogio'); if (r) r.textContent = tempo(Date.now() - sim.inicio); }, 1000);
  }

  // Discursiva corrigida pelo próprio aluno: certa vale 1, parcial vale meio
  const pontos = r => r?.ok ? 1 : r?.parcial ? .5 : 0, num = n => n.toLocaleString('pt-BR');
  const barra = (nome, p, sub) => `<div class="bar ${sub ? 't' : ''}"><span>${esc(nome)}</span><div class="trilho"><i style="width:${p.ok / p.n * 100}%"></i></div><span>${num(p.ok)} de ${p.n} (${Math.round(p.ok / p.n * 100)}%)</span></div>`;
  function telaDesempenho() {
    const r = banco.filter(q => resp[q.id]), ok = r.reduce((n, q) => n + pontos(resp[q.id]), 0), parc = r.filter(q => !resp[q.id].ok && resp[q.id].parcial).length, err = r.filter(q => !pontos(resp[q.id])).length;
    if (!r.length) { app.innerHTML = '<h1>Desempenho</h1><p class="vazio">Seu aproveitamento por matéria e tópico aparece aqui depois da primeira questão respondida. <a href="#questoes">Ir para as questões</a></p>' + cartaoLembrar(); return; }
    const soma = l => ({ n: l.length, ok: l.reduce((n, q) => n + pontos(resp[q.id]), 0) });
    app.innerHTML = `<h1>Desempenho</h1><div class="nums"><div><b>${r.length}</b>respondidas de ${banco.length}</div><div><b>${Math.round(ok / r.length * 100)}%</b>de acerto</div>${parc ? `<div><b>${parc}</b>${parc > 1 ? 'parciais' : 'parcial'}</div>` : ''}<div><b>${err}</b>para revisar</div></div>${parc ? '<p class="nota">No percentual, cada resposta parcial vale meio acerto.</p>' : ''}
${materias.map(m => { const l = r.filter(q => q.materia === m.id); return l.length ? `${barra(m.nome, soma(l))}${m.topicos.map(t => { const x = l.filter(q => q.topico === t.nome); return x.length ? barra(t.nome, soma(x), true) : ''; }).join('')}` : ''; }).join('')}
<div class="acoes" style="margin-top:28px">${err ? '<button class="b p" data-a="rever">Rever as que errei</button>' : ''}${parc ? '<button class="b" data-a="rever" data-s="parciais">Rever as parciais</button>' : ''}<button class="b" data-a="zerar">Zerar respostas</button></div>${cartaoLembrar()}`;
  }

  function telaGerenciar() {
    const alt = Object.keys(locais).length + Object.keys(provasLocais).length + excluidas.length;
    app.innerHTML = `<h1>${editando?.id ? 'Editar questão' : 'Adicionar questões'}</h1><div class="abas">${[['importar', 'Importar prova'], ['escrever', editando?.id ? 'Editar questão' : 'Escrever questão'], ['arquivo', 'Exportar e restaurar']].map(([k, t]) => `<button class="b ${aba === k ? 'p' : ''}" data-a="aba" data-k="${k}" aria-pressed="${aba === k}">${t}</button>`).join('')}</div>
${aba === 'importar' ? abaImportar() : aba === 'escrever' ? abaEscrever() : `<div class="form"><h2>${banco.length.toLocaleString('pt-BR')} questões no banco</h2><p>${alt ? `Há ${plural(alt, 'alteração feita', 'alterações feitas')} só neste navegador.` : 'Nenhuma alteração neste navegador.'} Para publicar para todos, exporte os arquivos de questões, provas e personagens, substitua os da pasta dados do site e copie os PDFs para a pasta provas.${partes.size ? ' O arquivo de questões traz as avulsas e o que você criou, mudou ou excluiu; as provas do site continuam na pasta dados/partes.' : ''}</p>
<div class="acoes">${embutido ? '' : `<button class="b p" data-a="exportar">Exportar questões</button><button class="b" data-a="exportar-provas">Exportar lista de provas</button><button class="b" data-a="exportar-personagens">Exportar personagens</button>`}<button class="b" data-a="copiar-json">${partes.size ? 'Copiar minhas questões' : 'Copiar banco'} (JSON)</button><label class="b" for="arq-json">Carregar JSON</label><input id="arq-json" type="file" accept=".json" hidden>${alt ? '<button class="b" data-a="descartar">Descartar alterações locais</button>' : ''}</div></div>`}`;
  }
  const abaImportar = () => revisao.length ? `<h2>Confira antes de salvar</h2><p style="margin:6px 0 14px">${plural(revisao.length, 'questão encontrada', 'questões encontradas')}. A classificação é automática: revise as marcadas.</p>
<div class="acoes" style="margin-bottom:16px"><button class="b p" data-a="salvar-rev">Salvar selecionadas</button><button class="b" data-a="cancelar-rev">Cancelar</button></div>
${revisao.map((q, i) => `<div class="rev" data-i="${i}"><div class="acoes"><label class="linha"><input type="checkbox" id="r-ok-${i}" data-r="ok" ${q.ok ? 'checked' : ''}>Questão ${q.numero}</label><span class="tag ${q.confianca === 'alta' ? '' : 'b2'}">${q.confianca === 'alta' ? 'Classificação confiável' : q.confianca === 'baixa' ? 'Revise a classificação' : 'Sem classificação'}</span>${q.alternativas.length && !q.gabarito ? '<span class="tag b2">Sem gabarito</span>' : ''}${q.alternativas.length ? '' : '<span class="tag b2">Discursiva</span>'}</div>
<div class="enun">${fmt(q.enunciado.slice(0, 500))}${q.enunciado.length > 500 ? '…' : ''}</div>${q.alternativas.length ? `<p class="nota">${q.alternativas.map((a, k) => `<b>${L[k]}</b> ${fmt(a)}`).join('  ')}</p>` : ''}
<div class="g4"><label>Matéria<select id="r-materia-${i}" data-r="materia">${opMat(q.materia, 'Escolha')}</select></label><label>Tópico<select id="r-topico-${i}" data-r="topico">${opTop(q.materia, q.topico, 'Escolha')}</select></label><label>Dificuldade<select id="r-dificuldade-${i}" data-r="dificuldade">${opDif(q.dificuldade)}</select></label>${q.alternativas.length ? `<label>Gabarito<select id="r-gabarito-${i}" data-r="gabarito">${op('', '?', q.gabarito)}${q.alternativas.map((_, k) => op(L[k], L[k], q.gabarito)).join('')}</select></label>` : ''}</div></div>`).join('')}`
    : lote.length ? telaLote() : `<div class="solta" id="solta"><h2>Solte aqui as provas em PDF ou Word</h2><p style="max-width:56ch">Pode mandar várias de uma vez, com os gabaritos. O site guarda o PDF, separa as questões e classifica cada uma.</p><input id="arq" type="file" multiple accept=".docx,.pdf,.txt"><label class="b p" for="arq">Escolher arquivos</label><p class="nota">Nomeie como “fuvest-2020.pdf” e “fuvest-2020-gabarito.pdf” para juntar tudo sozinho. Figuras ficam no PDF, que abre na página da questão. PDF escaneado precisa de OCR para ter as questões separadas.</p></div>
<div class="form" style="margin-top:22px"><label>Ou cole o texto da prova<textarea id="cola" rows="7" placeholder="1) Enunciado da questão&#10;a) primeira alternativa&#10;b) segunda alternativa&#10;…&#10;&#10;GABARITO&#10;1-B"></textarea></label><div class="acoes"><button class="b p" data-a="separar">Separar questões</button><button class="lk" data-a="exemplo">Usar um exemplo</button></div></div>`;
  const vaziaQ = () => ({ materia: f.materia || 'matematica', topico: f.topico, serie: 1, dificuldade: 2, origem: 'Autoral', ano: null, enunciado: '', alternativas: ['', '', '', '', ''], gabarito: '', resolucao: '', imagem: '' });
  function abaEscrever() {
    const q = editando ||= vaziaQ();
    return `<form class="form" id="fq"><div class="g3"><label>Matéria<select id="e-materia">${opMat(q.materia, q.materia ? '' : 'Escolha')}</select></label><label>Tópico<select id="e-topico">${opTop(q.materia, q.topico)}</select></label><label>Série<select id="e-serie">${opSerie(q.serie, 'Não definida')}</select></label>
<label>Dificuldade<select id="e-dificuldade">${opDif(q.dificuldade || '', 'Não definida')}</select></label><label>Origem<input id="e-origem" value="${esc(q.origem)}" placeholder="Ex.: Enem"></label><label>Ano<input id="e-ano" type="number" min="1950" max="2100" value="${esc(q.ano)}"></label></div>
<label>Enunciado<textarea id="e-enunciado" required rows="6">${esc(q.enunciado)}</textarea></label><p class="nota">Use x^{2} para sobrescrito e H_{2}O para subscrito.</p>
<label>Endereço da imagem<input id="e-imagem" value="${esc(q.imagem)}" placeholder="Opcional. Ex.: imagens/grafico1.png"></label>
<h3>Alternativas</h3><p class="nota">Deixe todas em branco para uma questão discursiva.</p>${(q.tipo === 'soma' ? [0, 1, 2, 3, 4, 5, 6] : [0, 1, 2, 3, 4]).map(i => `<div class="altf"><span class="bolha">${q.tipo === 'ce' ? 'CE'[i] || '' : rot(q, i)}</span><input id="e-alt${i}" aria-label="Alternativa ${rot(q, i)}" value="${esc(q.alternativas[i])}"></div>`).join('')}
<div class="g3">${q.tipo === 'soma' ? `<label>Soma das corretas<input id="e-gabarito" type="number" min="1" max="127" value="${esc(q.gabarito)}"></label>` : `<label>Gabarito<select id="e-gabarito">${op('', 'Escolha', q.gabarito)}${[...(q.tipo === 'ce' ? 'AB' : 'ABCDE')].map(l => op(l, mostrar(q, l), q.gabarito)).join('')}</select></label>`}</div>
<label>Resolução<textarea id="e-resolucao" rows="4">${esc(q.resolucao)}</textarea></label>
<div class="acoes"><button class="b p">Salvar questão</button>${q.id ? `<button type="button" class="b" data-a="nova">Cancelar edição</button><button type="button" class="lk" data-a="excluir" data-id="${esc(q.id)}">Excluir questão</button>` : ''}</div></form>`;
  }
  const novoId = () => 'u-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  function mudarBanco() {
    bdOp('kv', 'readwrite', s => { s.put(provasLocais, 'provas'); return s.put(locais, 'locais'); }).catch(() => gravar('locais', locais));
    gravar('excluidas', excluidas); montar(); gravar('prova', prova); }

  // Leitura de arquivos: as bibliotecas só são carregadas quando usadas
  const script = u => new Promise((ok, no) => { if ($(`script[src="${u}"]`)) return ok(); const s = document.createElement('script'); s.src = u; s.onload = ok; s.onerror = () => { s.remove(); no(new Error('Não foi possível carregar o leitor de arquivos.')); }; document.head.append(s); });
  // Em página de duas colunas, lê a esquerda inteira antes da direita
  function textoPagina(itens, vista) {
    const meio = (vista[0] + vista[2]) / 2; itens = itens.filter(i => i.str || i.hasEOL);
    const cheios = itens.filter(i => i.str.trim()), x = i => i.transform[4], y = i => i.transform[5];
    const cruza = cheios.filter(i => x(i) < meio - 12 && x(i) + i.width > meio + 12).length, dir = cheios.filter(i => x(i) >= meio - 12).length;
    if (cheios.length > 20 && cruza < cheios.length * .08 && dir > cheios.length * .2 && dir < cheios.length * .8) itens = [...cheios.filter(i => x(i) < meio - 12), ...cheios.filter(i => x(i) >= meio - 12)];
    let t = '', a = null;
    for (const i of itens) {
      if (a && i.str) { const h = Math.max(a.height, i.height, 6); if (Math.abs(y(i) - y(a)) > h * .7) { if (!t.endsWith('\n')) t += '\n'; } else if (x(i) - (x(a) + a.width) > h * .15 && !/\s$/.test(t)) t += ' '; }
      t += i.str; if (i.str) a = i;
    }
    return t;
  }
  async function textoDe(arq, guarda) {
    const n = arq.name.toLowerCase();
    if (n.endsWith('.txt')) return arq.text();
    if (n.endsWith('.docx')) { await script('vendor/mammoth.browser.min.js'); return (await mammoth.extractRawText({ arrayBuffer: await arq.arrayBuffer() })).value.replace(/\n{2,}/g, '\n'); }
    if (n.endsWith('.pdf')) {
      await script('vendor/pdf.min.js'); pdfjsLib.GlobalWorkerOptions.workerSrc = 'vendor/pdf.worker.min.js';
      const pdf = await pdfjsLib.getDocument({ data: await arq.arrayBuffer(), isEvalSupported: false }).promise; let t = '';
      const pags = [], pos = [];
      for (let p = 1; p <= pdf.numPages; p++) { const g = await pdf.getPage(p); pags.push(textoPagina((await g.getTextContent()).items, g.view)); if (guarda) pos.push(await Recortes.lerPagina(g)); g.cleanup(); }
      if (guarda) Object.assign(guarda, { pdf, pos, leituras: [[...pags], pos.map(x => x.fluxo)] }); else pdf.destroy();
      // Cabeçalhos e rodapés: linhas curtas que se repetem em boa parte das páginas
      const rep = new Map(), chave = l => l.trim().replace(/\d+/g, '#');
      pags.forEach(x => new Set(x.split('\n').map(chave)).forEach(k => rep.set(k, (rep.get(k) || 0) + 1)));
      const fora = l => { const k = chave(l); return k.length > 3 && k.length < 90 && !/^quest/i.test(k) && !/^\(?[A-Ea-e][).\s]/.test(k) && rep.get(k) >= Math.max(3, pags.length * .4); };
      // Número de página: número sozinho que cresce junto com as páginas
      const saltos = new Map(), sos = pags.map((x, i) => [...new Set(x.split('\n').filter(l => /^\s*\d{1,3}\s*$/.test(l)).map(l => +l - i))]);
      sos.flat().forEach(n => saltos.set(n, (saltos.get(n) || 0) + 1));
      const [salto, vezes] = [...saltos].sort((a, b) => b[1] - a[1])[0] || [];
      if (vezes >= Math.max(3, pags.length * .6)) pags.forEach((x, i) => { const l = x.split('\n'), k = l.findLastIndex(y => /^\s*\d{1,3}\s*$/.test(y) && +y === i + salto); if (k >= 0) { l.splice(k, 1); pags[i] = l.join('\n'); } });
      t = pags.map((x, i) => `\u0001${i + 1}\n` + x.split('\n').filter(l => !fora(l)).join('\n')).join('\n');
      if (t.replace(/\u0001\d+/g, '').trim().length < 40) return '';
      return t;
    }
    throw new Error(n.endsWith('.doc') ? 'Salve o arquivo como .docx e tente de novo.' : 'Formato não aceito. Use .docx, .pdf ou .txt.');
  }
  async function separar(texto) {
    await lerModelo(); revisao = Classificador.separar(texto, materias).map(q => ({ ...q, ...classificarQ(q) })).map(q => ({ ...q, ...(q.confianca === 'nenhuma' ? { materia: '', topico: '' } : {}), dificuldade: 2, ok: true }));
    if (!revisao.length) return avisar('Nenhuma questão numerada foi encontrada. Comece cada uma com “1)” ou “Questão 1”.');
    desenhar(); scrollTo(0, 0);
  }
  const slug = s => busca(s).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const respostasDe = t => { const a = Classificador.lerTabela(t), b = Classificador.lerGabarito(t); return Object.keys(a).length >= Object.keys(b).length ? a : b; };
  const DISC = { fisica: 'Física', portugues: 'Português', ingles: 'Inglês', matematica: 'Matemática', quimica: 'Química' };
  // Cada banca tem seu formato; prova de uma só disciplina restringe a classificação a ela
  // Áreas fixas do Enem ajudam a classificar pelo número da questão
  function areaEnem(ano, n) {
    const L_ = ['portugues', 'literatura'], H = ['historia', 'geografia', 'filosofia', 'sociologia'], N = ['fisica', 'quimica', 'biologia'], I = ['ingles'], M = ['matematica']; if (!(ano >= 2009) || !n) return null;
    if (ano >= 2017) return n <= 5 ? I : n <= 45 ? L_ : n <= 90 ? H : n <= 135 ? N : M; if (ano === 2009) return n <= 45 ? N : n <= 90 ? H : n <= 135 ? L_ : M; return n <= 45 ? H : n <= 90 ? N : n <= 95 ? I : n <= 135 ? L_ : M;
  }
  let modeloCls = null, modeloSem = null;
  async function lerModelo() { modeloCls ??= await fetch('dados/modelo.json').then(r => r.ok ? r.json() : null).catch(() => null); modeloSem ??= await fetch('dados/semantico.json').then(r => r.ok ? r.json() : null).catch(() => null); return modeloCls; }
  const classificarQ = (q, it) => { const ids = it?.disciplina ? [it.disciplina] : it?.banca === 'ENEM' ? areaEnem(it.ano, q.numero) : null, ms = ids ? materias.filter(m => ids.includes(m.id)) : materias, t = (q.item ? (q.item + ' ').repeat(2) : '') + q.enunciado.slice(-1800) + ' ' + (q.tipo === 'ce' ? '' : q.alternativas.join(' ')); return modeloCls ? Classificador.classificarDuplo(t, ms, modeloCls, modeloSem) : Classificador.classificar(t, ms); };
  async function separarProva(it, t, g) {
    await lerModelo(); let qs = [];
    if (g.leituras) qs = Separador.separar(g.leituras, it.banca || '', 0).map(q => ({ ...q, gabarito: null, resolucao: '' }));
    if (qs.length < 3) { const v = separarDa(it, t); if (v.length > qs.length) qs = v; }
    qs = qs.map(q => { const c = classificarQ(q, it); return { ...q, ...c, confianca: q.sep ? 'baixa' : c.confianca, ...(q.sep ? { motivo: 'leitura' } : {}) }; });
    if (g.pdf && qs.length) try { it.nota = 'Recortando figuras'; await Recortes.aplicar(g.pdf, g.pos, qs, p => { it.parte = p; atualizaLote(); }); } catch (e) { console.warn(e); }
    qs.forEach(q => { delete q.sep; delete q.item; }); return qs;
  }
  const separarDa = (it, t) => Classificador.separar(t, it.disciplina ? materias.filter(m => m.id === it.disciplina) : materias, /^(unb|rio branco)$/i.test(it.banca) ? 'ce' : /^ufsc$/i.test(it.banca) ? 'soma' : '');
  function identificar(nome, texto) {
    const achado = catalogo.arquivos.find(a => a.nome === nome.toLowerCase().replace(/ \(\d+\)(?=\.pdf$)/, '') || decodeURIComponent(a.url.split('/').pop()).toLowerCase() === nome.toLowerCase());
    if (achado) return { banca: achado.banca, ano: achado.ano, fase: achado.fase, disciplina: achado.disciplina, gabaritoNome: achado.tipo === 'gabarito' };
    const n = nome.replace(/\.[^.]+$/, '').toUpperCase().replace(/[_\-.]+/g, ' ').replace(/([A-Z])(\d)/g, '$1 $2');
    const a = Classificador.origem(n), b = Classificador.origem(texto.slice(0, 3000).toUpperCase());
    const fase = n.match(/FASE\s*([12])\b/) || n.match(/(?<!\d)([12])\s*[ªA]?\s*FASE/) || n.match(/\b(?:DIA)\s*([12])\b/);
    const nomeBanca = b => /^(RIO BRANCO|CACD|IRBR)$/.test(b) ? 'Rio Branco' : b === 'UNB' ? 'UnB' : b, disciplina = Object.keys(DISC).find(d => busca(nome).includes(d)) || null;
    return { disciplina, banca: nomeBanca(a.origem || b.origem), ano: a.ano || +(n.match(/\b(?:19|20)\d{2}\b/)?.[0]) || (!a.origem || a.origem === b.origem ? b.ano : null), fase: fase ? +fase[1] : null };
  }
  async function importar(arqs, fixos) {
    if (!arqs.length || ocupado) return;
    ocupado = true; lote = arqs.map((a, i) => ({ arq: a, fixo: fixos?.[i], estado: 'fila', banca: '', ano: null, fase: null, qs: [] })); desenhar();
    for (const it of lote) {
      it.estado = 'lendo'; atualizaLote();
      try {
        const g = {}, t = await textoDe(it.arq, g); Object.assign(it, identificar(it.arq.name, t), it.fixo || {});
        const igual = baseProvas.find(p => p.nomeArquivo && p.nomeArquivo === (it.arq.name.toLowerCase().replace(/ \(\d+\)(?=\.pdf$)/, '')) && base.some(q => q.prova === p.id)); if (igual) { g.pdf?.destroy(); it.estado = 'erro'; it.nota = 'Esta prova já está no banco do site'; continue; }
        const gab = respostasDe(t), ng = Object.keys(gab).length;
        it.qs = !t || it.gabaritoNome || /gab/i.test(it.arq.name) ? [] : await separarProva(it, t, g); g.pdf?.destroy();
        if (it.qs.length && ng >= 20 && !it.gabaritoNome) it.qs.forEach(q => { if (!q.gabarito && !q.tipo && q.alternativas.length && 'ABCDE'.indexOf(gab[q.numero]) >= 0 && /gabarito/i.test(t.slice(-6000))) q.gabarito = gab[q.numero]; });
        if (it.gabaritoNome || /gab/i.test(it.arq.name) || (it.qs.length < 5 && ng >= 20)) { it.tipo = 'gabarito'; it.gab = gab; it.qs = []; it.nota = ng ? `Gabarito com ${ng} respostas` : 'Não consegui ler as respostas'; it.estado = ng ? 'ok' : 'erro'; }
        else { it.tipo = 'prova'; it.estado = 'ok'; it.nota = !t ? 'Sem texto selecionável: só o PDF será guardado' : it.qs.length ? '' : 'Nenhuma questão numerada encontrada: só o arquivo será guardado'; }
      } catch (e) { it.estado = 'erro'; it.nota = e.message?.length < 90 ? e.message : 'Não foi possível ler o arquivo.'; }
      await new Promise(r => setTimeout(r)); // devolve o controle à tela entre um arquivo e outro
    }
    ocupado = false; desenhar();
  }
  const atualizaLote = () => { const n = lote.filter(i => i.estado === 'ok' || i.estado === 'erro').length, e = $('#lote-n'); if (e) { e.textContent = `Lendo ${n + 1} de ${lote.length}: ${lote[n]?.arq.name || ''}`; $('#lote-b').style.width = (n + (lote[n]?.parte || 0)) / lote.length * 100 + '%'; } };
  function telaLote() {
    if (ocupado) return `<h2 id="lote-n">Lendo ${lote.length} arquivos</h2><div class="trilho" style="margin-top:14px"><i id="lote-b" style="width:0"></i></div>`;
    const ok = lote.filter(i => i.estado === 'ok'), tot = ok.reduce((s, i) => s + i.qs.length, 0), inc = ok.reduce((s, i) => s + i.qs.filter(q => q.confianca !== 'alta').length, 0);
    return `<h2>${plural(tot, 'questão encontrada', 'questões encontradas')} em ${plural(lote.length, 'arquivo', 'arquivos')}</h2><p style="margin:6px 0 14px">Confira banca e ano. ${inc ? `${plural(inc, 'questão ficará marcada', 'questões ficarão marcadas')} para revisar a classificação.` : ''}</p>
<div class="acoes"><button class="b p" data-a="salvar-lote" ${ok.length ? '' : 'disabled'}>Salvar provas</button><button class="b" data-a="cancelar-lote">Cancelar</button></div>
${lote.map((it, i) => `<div class="rev lt"><div><b>${esc(it.arq.name)}</b><p class="nota">${it.nota ? `<span class="${it.estado === 'erro' ? 'tag b2' : ''}">${esc(it.nota)}</span>` : `${plural(it.qs.length, 'questão', 'questões')}, ${it.qs.filter(q => q.gabarito).length} com gabarito, ${it.qs.filter(q => q.confianca !== 'alta').length} a revisar`}</p></div>${it.estado === 'ok' ? `<div class="g3"><label>Banca<input id="l-b-${i}" data-lote="${i}" data-k="banca" value="${esc(it.banca)}" placeholder="Ex.: FUVEST"></label><label>Ano<input id="l-a-${i}" type="number" data-lote="${i}" data-k="ano" value="${esc(it.ano)}"></label><label>Fase ou dia<select id="l-f-${i}" data-lote="${i}" data-k="fase">${op('', 'Única', it.fase)}${op(1, '1', it.fase)}${op(2, '2', it.fase)}</select></label></div>` : ''}</div>`).join('')}`;
  }
  function aplicarGabarito(id, gab) {
    let n = 0;
    // Números repetidos (língua estrangeira do Enem) ficam só com a primeira opção
    const vistos = new Set();
    banco.filter(q => q.prova === id && q.alternativas.length && q.tipo !== 'soma').forEach(q => { if (vistos.has(q.numero)) return; vistos.add(q.numero); let g = gab[q.numero]; if (q.tipo === 'ce') g = { C: 'A', E: 'B' }[g]; if (g && 'ABCDE'.indexOf(g) < q.alternativas.length) { locais[q.id] = { ...q, gabarito: g }; n++; } });
    return n;
  }
  async function juntarGabarito(id, arq) {
    avisar('Lendo ' + arq.name);
    try { if (!await prontas(banco.filter(q => q.prova === id))) return; const n = aplicarGabarito(id, respostasDe(await textoDe(arq))); mudarBanco(); desenhar(); avisar(n ? `${plural(n, 'resposta preenchida', 'respostas preenchidas')}. Confira se a versão da prova é a mesma.` : 'Nenhuma resposta desse arquivo combinou com as questões da prova.'); }
    catch (e) { avisar(e.message || 'Não foi possível ler o arquivo.'); }
  }
  async function salvarLote() {
    const itens = lote.filter(i => i.estado === 'ok'), pv = itens.filter(i => i.tipo === 'prova'), gs = itens.filter(i => i.tipo === 'gabarito');
    if (itens.some(i => !i.banca)) return avisar('Preencha a banca de todos os arquivos.');
    ocupado = true; let semPdf = 0, ligados = 0; navigator.storage?.persist?.();
    for (const it of pv) {
      const nome = it.arq.name; let id = slug([it.banca, it.ano, it.fase && 'fase ' + it.fase, it.disciplina].filter(Boolean).join(' ')), k = 2; const raiz = id;
      while (provas.concat(Object.values(provasLocais)).some(p => p.id === id && p.nomeArquivo !== nome)) id = raiz + '-' + k++;
      Object.keys(locais).forEach(q => { if (locais[q].prova === id) delete locais[q]; }); // reimportar substitui
      excluidas = excluidas.filter(x => x !== 'prova:' + id && !x.startsWith(id + '-q'));
      const pdf = /\.pdf$/i.test(nome);
      provasLocais[id] = { id, banca: it.banca, ano: it.ano, fase: it.fase, titulo: [DISC[it.disciplina], id === raiz ? '' : `(${k - 1})`].filter(Boolean).join(' '), disciplina: it.disciplina || null, nomeArquivo: nome, arquivo: pdf ? `provas/${id}.pdf` : null };
      const vistos = {};
      const imgs = []; await bdOp('pdf', 'readwrite', s => s.delete(IDBKeyRange.bound(`fig:${id}-q`, `fig:${id}-q\uffff`))).catch(() => { }); urls.clear();
      it.qs.forEach(({ confianca, origem, ano, recortes, ...q }) => { const v = vistos[q.numero] = (vistos[q.numero] || 0) + 1, qid = `${id}-q${q.numero}${v > 1 ? '-' + v : ''}`; (recortes || []).forEach(r => { const k = `fig:${qid}:${r.nome}`; imgs.push([k, r.blob]); if (r.nome === 'q') q.recorte = 'idb:' + k; else (q.figuras ??= []).push('idb:' + k); }); if (!q.recorte) delete q.modo;
        locais[qid] = { ...q, id: qid, prova: id, serie: null, dificuldade: null, origem: it.banca, ano: it.ano, ...(confianca === 'alta' ? {} : { revisar: true }), ...(confianca === 'nenhuma' ? { materia: '', topico: '' } : {}) }; });
      if (imgs.length) try { await bdOp('pdf', 'readwrite', s => { let u; imgs.forEach(([k, b]) => u = s.put(b, k)); return u; }); } catch { semPdf++; }
      provasLocais[id].leitura = 2;
      if (pdf) try { await bdOp('pdf', 'readwrite', s => s.put(it.arq, id)); } catch { semPdf++; }
    }
    mudarBanco();
    for (const g of gs) { const alvo = provas.filter(p => p.banca === g.banca && p.ano == g.ano && (!g.fase || !p.fase || p.fase == g.fase)); if (alvo.length === 1 && aplicarGabarito(alvo[0].id, g.gab)) ligados++; }
    if (gs.length) mudarBanco();
    ocupado = false; lote = [];
    avisar([pv.length && plural(pv.length, 'prova salva', 'provas salvas'), gs.length && `${ligados} de ${gs.length} gabaritos ligados`, semPdf && `${semPdf} PDFs não couberam neste navegador`].filter(Boolean).join('. ') + '.');
    location.hash = 'provas';
  }

  // Lista de provas nos sites oficiais; o que já foi importado sai da lista
  function telaCatalogo() {
    const tenho = new Set(provas.map(p => p.nomeArquivo?.toLowerCase())), falta = catalogo.arquivos.filter(a => !tenho.has(a.nome) && !tenho.has(a.url.split('/').pop().toLowerCase()));
    const bancas = [...new Set([...catalogo.paginas, ...catalogo.arquivos].map(x => x.banca))];
    return `<section class="banca" id="oficiais"><h2>Buscar nos sites das bancas</h2><p class="nota" style="max-width:70ch;margin:6px 0 10px">Baixe os PDFs do site oficial e solte todos em “Adicionar PDFs”. Os nomes são reconhecidos. Para baixar tudo de uma vez, use o programa baixar_provas.py, que vem no pacote do site.</p>
${bancas.map(b => { const l = falta.filter(a => a.banca === b), p = catalogo.paginas.filter(x => x.banca === b); return `<details class="cat"><summary><b>${esc(b)}</b> <span class="nota">${l.length ? plural(l.length, 'arquivo', 'arquivos') : 'página oficial'}</span></summary>${p.map(x => `<p><a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.texto)}</a></p>`).join('')}<ul>${l.map(a => `<li><a href="${esc(a.url)}" target="_blank" rel="noopener">${esc(a.nome.replace(/\.pdf$/, '').replace(/-/g, ' '))}</a></li>`).join('')}</ul></details>`; }).join('')}</section>`;
  }
  const antigasLocais = () => Object.values(provasLocais).filter(p => p.leitura !== 2 && /\.pdf$/i.test(p.nomeArquivo || ''));
  function telaProvas() {
    const qt = new Map(), gb = new Map(), rv = new Map(); banco.forEach(q => { if (!q.prova) return; qt.set(q.prova, (qt.get(q.prova) || 0) + 1); if (q.gabarito || q._?.resp || q.resolucao || q.respostaImg) gb.set(q.prova, (gb.get(q.prova) || 0) + 1); if (q.revisar) rv.set(q.prova, (rv.get(q.prova) || 0) + 1); });
    const bancas = [...new Set(provas.map(p => p.banca))];
    app.innerHTML = `<div class="acoes" style="justify-content:space-between"><h1>Provas</h1><button class="b p" data-a="add-provas">Adicionar PDFs</button></div>${antigasLocais().length ? `<div class="painel" style="margin:14px 0 24px;max-width:820px"><h2>Leitura melhorada</h2><p>${plural(antigasLocais().length, 'prova foi importada', 'provas foram importadas')} neste navegador com o leitor antigo. Refaça para corrigir a separação e trazer figuras e fórmulas. Suas respostas continuam.</p><div class="acoes"><button class="b p" data-a="reler">Refazer a leitura</button></div></div>` : ''}
${bancas.map(b => { const l = provas.filter(p => p.banca === b); return `<section class="banca"><div class="acoes"><h2>${esc(b)}</h2><span class="nota">${plural(l.length, 'prova', 'provas')}, ${plural(l.reduce((s, p) => s + (qt.get(p.id) || 0), 0), 'questão', 'questões')}</span>${l.length > 1 ? `<button class="lk" data-a="lutar" data-id="b:${esc(b)}">Analisar todas juntas</button>` : ''}</div>
${b === 'Modelo' ? '<p class="nota">Exemplo feito com as questões autorais deste banco, separadas por série.</p>' : ''}
${l.map(p => `<div class="pv"><div><b>${esc(nomeProva(p))}</b><p class="nota">${plural(qt.get(p.id) || 0, 'questão', 'questões')}, ${gb.get(p.id) || 0} com resposta${rv.get(p.id) ? `, <button class="lk" data-a="rever-prova" data-id="${esc(p.id)}">${rv.get(p.id)} a revisar</button>` : ''}</p></div><div class="acoes">${qt.get(p.id) ? `<button class="b" data-a="lutar" data-id="p:${esc(p.id)}">Analisar</button><button class="lk" data-a="ver-prova" data-id="${esc(p.id)}">Questões</button>` : ''}${botaoPdf(p, 1, 'Abrir PDF')}${provasLocais[p.id] ? `<label class="lk" for="gb-${esc(p.id)}">Juntar gabarito</label><input id="gb-${esc(p.id)}" data-gab="${esc(p.id)}" type="file" accept=".pdf,.docx,.txt" hidden>` : ''}<button class="lk" data-a="excluir-prova" data-id="${esc(p.id)}">Excluir</button></div></div>`).join('')}</section>`; }).join('') || '<p class="vazio">Nenhuma prova ainda. Adicione PDFs para analisar e comparar.</p>'}${telaCatalogo()}`;
  }

  function telaArena() {
    const eds = [...edicoes.values()].filter(e => e.qs.length), bancas = [...new Set(eds.map(e => e.banca))];
    if (!eds.length) { app.innerHTML = '<h1>Arena</h1><p class="vazio">A arena precisa de pelo menos uma prova com questões. <a href="#gerenciar">Adicionar provas</a></p>'; return; }
    duelo.a = edicao(duelo.a); duelo.b = edicao(duelo.b);
    const existe = v => v === 'voce' || !!edicoes.get(v)?.qs.length || (v.startsWith('b:') && bancas.includes(v.slice(2)));
    if (!existe(duelo.a) || duelo.a === 'voce') duelo.a = eds[0].id;
    if (!existe(duelo.b)) duelo.b = eds[1] ? eds[eds.length - 1].id : 'voce';
    const opcoes = s => bancas.map(b => { const l = eds.filter(e => e.banca === b); return `<optgroup label="${esc(b)}">${l.length > 1 ? op('b:' + b, `${b}, todas (${l.length})`, s) : ''}${l.map(e => op(e.id, e.nome, s)).join('')}</optgroup>`; }).join('');
    const ficha = v => { if (v === 'voce') return Arena.voce({ banco, resp, materias }); const l = v.startsWith('b:') ? eds.filter(e => e.banca === v.slice(2)) : [edicoes.get(v)]; return Arena.ficha({ nome: v.startsWith('b:') ? `${l[0].banca} (${plural(l.length, 'edição', 'edições')})` : l[0].nome, provas: l, qs: l.flatMap(e => e.qs), chave: q => daProva.get(q.prova), materias }); };
    app.innerHTML = `<div class="arena"><div class="escolhas"><h1>Arena</h1><label>Prova<select id="d-a">${opcoes(duelo.a)}</select></label><label>Contra<select id="d-b">${op('voce', 'Você', duelo.b)}${opcoes(duelo.b)}</select></label></div>${Arena.comparar(vestir(duelo.a, ficha(duelo.a)), vestir(duelo.b, ficha(duelo.b)), { esc, materias, nomeMat, editar: oficina })}</div>`;
  }

  // Leitor de PDF em tela cheia, uma página por vez
  let pdfAberto = null;
  async function abrirPdf(id, pagina = 1) {
    const d = $('#leitor'), p = provas.find(x => x.id === id);
    d.innerHTML = `<div class="barra-pdf"><b>${esc(nomeProva(p))}</b><span class="acoes"><button class="ic" data-a="pdf-pag" data-d="-1" aria-label="Página anterior">←</button><span id="pdf-n">Abrindo…</span><button class="ic" data-a="pdf-pag" data-d="1" aria-label="Próxima página">→</button><button class="b" data-a="fechar-pdf">Fechar</button></span></div><div class="folha"><canvas></canvas></div>`;
    if (!d.open) d.showModal();
    try {
      await script('vendor/pdf.min.js'); pdfjsLib.GlobalWorkerOptions.workerSrc = 'vendor/pdf.worker.min.js';
      let dados = null; try { dados = await (await bdOp('pdf', 'readonly', s => s.get(id)))?.arrayBuffer(); } catch { }
      if (!dados) { const r = await fetch(p.arquivo); if (!r.ok) throw 0; dados = await r.arrayBuffer(); }
      pdfAberto?.doc.destroy(); pdfAberto = { doc: await pdfjsLib.getDocument({ data: dados, isEvalSupported: false }).promise, n: +pagina };
      await paginaPdf(0);
    } catch { const n = $('#pdf-n'); if (n) n.innerHTML = p.url ? `<a href="${esc(p.url)}#page=${esc(pagina)}" target="_blank" rel="noopener">Abrir no site oficial da banca</a>` : 'O PDF não está neste navegador nem na pasta provas do site.'; }
  }
  async function paginaPdf(delta) {
    const a = pdfAberto; if (!a || a.desenhando) return; a.desenhando = true;
    a.n = Math.max(1, Math.min(a.doc.numPages, a.n + delta));
    try {
      const g = await a.doc.getPage(a.n), folha = $('#leitor .folha'), c = $('canvas', folha), b = g.getViewport({ scale: 1 }), larg = Math.min(folha.clientWidth - 24, 1000), dpr = Math.min(devicePixelRatio || 1, 2), v = g.getViewport({ scale: larg / b.width * dpr });
      c.width = v.width; c.height = v.height; c.style.width = larg + 'px'; await g.render({ canvasContext: c.getContext('2d'), viewport: v }).promise; $('#pdf-n').textContent = `${a.n} de ${a.doc.numPages}`; folha.scrollTop = 0;
    } finally { a.desenhando = false; }
  }
  const copiar = async t => { try { await navigator.clipboard.writeText(t); avisar('Copiado.'); } catch { avisar('O navegador não permitiu copiar.'); } };
  // Na exportação, as imagens guardadas no navegador vão dentro do arquivo
  const embute = async u => { if (!u?.startsWith('idb:')) return u; const b = await bdOp('pdf', 'readonly', s => s.get(u.slice(4))).catch(() => null); return b ? new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(b); }) : null; };
  const comImagens = l => Promise.all(l.map(async q => { if (!q.recorte?.startsWith('idb:') && !q.figuras?.some(u => u.startsWith('idb:'))) return q; const o = { ...q }; if (q.recorte) { o.recorte = await embute(q.recorte); if (!o.recorte) delete o.recorte; } if (q.figuras) o.figuras = (await Promise.all(q.figuras.map(embute))).filter(Boolean); return o; }));
  // Com o banco dividido, o arquivo leva só o que não está nas partes: avulsas, criadas ou alteradas aqui e a marca das excluídas
  const minhas = () => partes.size ? [...banco.filter(q => !q._), ...excluidas.filter(i => !i.startsWith('prova:') && base.some(q => q._ && q.id === i)).map(id => ({ id, excluida: true }))] : banco;
  const json = (l = minhas()) => '[\n' + l.map(q => JSON.stringify(q)).join(',\n') + '\n]\n';
  // Confirmação em dois toques, sem janelas do navegador
  function confirma(b, t) { if (b.dataset.sim) return true; const o = b.textContent; b.dataset.sim = 1; b.textContent = t; setTimeout(() => { if (b.isConnected) { delete b.dataset.sim; b.textContent = o; } }, 4000); return false; }

  // Levar as preferências para outro aparelho: um código de texto, sem conta e sem servidor
  const LEVAR = ['visuais', 'respostas', 'prova', 'filtros', 'duelo', 'sorteio'];
  const b64 = { de: b => { let s = ''; for (const x of b) s += String.fromCharCode(x); return btoa(s); }, para: s => Uint8Array.from(atob(s), c => c.charCodeAt(0)) };
  const passa = async (b, T) => new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new T('deflate-raw'))).arrayBuffer());
  const gerarCodigo = async () => 'BQ1.' + b64.de(await passa(new TextEncoder().encode(JSON.stringify(Object.fromEntries(LEVAR.map(k => [k, { visuais, respostas: resp, prova, filtros: f, duelo, sorteio }[k]])))), CompressionStream));
  async function usarCodigo(c) {
    c = c.replace(/\s+/g, ''); if (!c.startsWith('BQ1.')) throw 0;
    const d = JSON.parse(new TextDecoder().decode(await passa(b64.para(c.slice(4)), DecompressionStream))), obj = x => x && typeof x === 'object' && !Array.isArray(x) ? x : {}, txt = o => Object.fromEntries(Object.entries(obj(o)).filter(([, v]) => ['string', 'number'].includes(typeof v)).map(([k, v]) => [k, String(v)]));
    for (const [k, v] of Object.entries(obj(d.visuais))) visuais[k] = txt(v);
    for (const [k, v] of Object.entries(obj(d.respostas))) if (v && (v.letra === null || /^([A-G]|\d{1,3})$/.test(v.letra)) && !(resp[k]?.em > v.em)) resp[k] = { letra: v.letra, ok: v.ok === true, ...(v.parcial === true && v.ok !== true ? { parcial: true } : {}), em: +v.em || 0 };
    const p = obj(d.prova); if (Array.isArray(p.ids)) prova = { titulo: String(p.titulo ?? ''), escola: String(p.escola ?? ''), gabarito: p.gabarito !== false, ids: p.ids.filter(i => idx.has(i)) };
    Object.assign(f, txt(d.filtros), { pag: 0 }); Object.assign(duelo, txt(d.duelo)); { const { serie, dif, ...x } = txt(d.sorteio); Object.assign(sorteio, x); } antigas(visuais);
    Object.entries({ visuais, respostas: resp, prova, filtros: f, duelo, sorteio }).forEach(([k, v]) => gravar(k, v));
  }
  const cartaoLembrar = () => `<section class="painel" id="lembrar" style="margin-top:36px;max-width:820px"><h2>Suas preferências</h2><p>O site lembra seus personagens, filtros, prova em montagem, respostas e a última seção aberta. Não há login: tudo fica só neste navegador. Em computador compartilhado, use “Esquecer tudo” ao sair.</p>
<div class="acoes"><button class="b" data-a="levar">Copiar código para outro aparelho</button><button class="lk" data-a="esquecer">Esquecer tudo</button></div>
<label>Código de outro aparelho<textarea id="codigo" rows="2" style="min-height:64px" placeholder="Cole aqui o código que começa com BQ1"></textarea></label><div class="acoes"><button class="b p" data-a="usar-codigo">Usar código</button></div></section>`;

  const telas = { provas: telaProvas, arena: telaArena, questoes: telaQuestoes, prova: telaProva, simulado: telaSimulado, desempenho: telaDesempenho, gerenciar: telaGerenciar };
  function desenhar() {
    clearInterval(relogio); vez++;
    const t = telas[location.hash.slice(1)] ? location.hash.slice(1) : 'questoes';
    const foco = document.activeElement?.id, pos = foco === 'f-texto' ? document.activeElement.selectionStart : null;
    telas[t](); gravar('tela', t);
    $$('#nav a').forEach(a => a.hash === '#' + t ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
    $('#n-prova').textContent = prova.ids.length ? `(${prova.ids.length})` : '';
    if (foco && document.getElementById(foco)) { const e = document.getElementById(foco); e.focus({ preventScroll: true }); if (pos != null) e.setSelectionRange(pos, pos); }
  }
  const filtro = m => { Object.assign(f, { pag: 0 }, m); gravar('filtros', f); desenhar(); };
  // Atualiza só a questão tocada, para não perder a posição nem o foco
  function redesenhaQ(id, foco) {
    const el = document.getElementById('q-' + id); if (!el) return desenhar();
    const n = +el.querySelector('header span').textContent.replace(/\D/g, ''), q = idx.get(id);
    el.outerHTML = cartaoQ(q, n);
    const l = $$('.cartao button').find(b => b.dataset.id === id); if (l) l.outerHTML = linhaCartao(q, n, resp[id]?.letra || rascunho[id], !!resp[id]);
    $('#n-prova').textContent = prova.ids.length ? `(${prova.ids.length})` : '';
    document.getElementById('q-' + id).querySelector(foco || '.acoes button')?.focus({ preventScroll: true });
  }

  const A = {
    materia: d => { filtro({ materia: d.m, topico: '' }); }, topico: d => filtro({ topico: f.topico === d.t ? '' : d.t }),
    limpar: () => filtro({ prova: '', serie: '', dif: '', origem: '', tipo: '', status: '', texto: '' }),
    pag: d => { f.pag += +d.d; gravar('filtros', f); desenhar(); scrollTo(0, 0); },
    ir: d => document.getElementById('q-' + d.id)?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' }),
    marcar: d => { const q = idx.get(d.id); rascunho[d.id] = q.tipo === 'soma' ? (rascunho[d.id] || 0) ^ V[L.indexOf(d.l)] : d.l; gravar('rascunho', rascunho); redesenhaQ(d.id, `[data-l="${d.l}"]`); },
    conferir: d => { const q = idx.get(d.id); resp[d.id] = { letra: rascunho[d.id], ok: rascunho[d.id] === q.gabarito, em: Date.now() }; gravar('respostas', resp); redesenhaQ(d.id); },
    abrir: d => { abertas.add(d.id); redesenhaQ(d.id); },
    auto: d => { resp[d.id] = { letra: null, ok: d.v === 'certa', ...(d.v === 'parcial' ? { parcial: true } : {}), em: Date.now() }; gravar('respostas', resp); redesenhaQ(d.id); },
    refazer: d => { delete resp[d.id]; delete rascunho[d.id]; abertas.delete(d.id); gravar('respostas', resp); redesenhaQ(d.id); },
    prova: d => { const i = prova.ids.indexOf(d.id); if (i < 0) prova.ids.push(d.id); else prova.ids.splice(i, 1); gravar('prova', prova); if (document.getElementById('q-' + d.id)) redesenhaQ(d.id, '[data-a=prova]'); else desenhar(); },
    tentar: () => { partes.forEach((x, p) => liberar(p)); desenhar(); },
    classificar: async d => {
      if (!await prontas([idx.get(d.id)])) return;
      const q = idx.get(d.id), { revisar, motivo, opcoes, ...n } = q; desfazer = { id: d.id, local: locais[d.id], nome: nomeMat(d.m) };
      locais[d.id] = { ...n, materia: d.m, topico: d.t }; mudarBanco(); desenhar(); avisar(`Classificada em ${nomeMat(d.m)}, ${d.t}.`);
    },
    'desfazer-rev': () => { if (!desfazer) return; if (desfazer.local) locais[desfazer.id] = desfazer.local; else delete locais[desfazer.id]; desfazer = null; mudarBanco(); desenhar(); },
    'rever-prova': d => { Object.assign(f, { prova: d.id, materia: '', topico: '', serie: '', dif: '', origem: '', tipo: '', status: 'revisar', motivo: '', texto: '', pag: 0 }); gravar('filtros', f); location.hash = 'questoes'; },
    editar: async d => { if (!await prontas([idx.get(d.id)])) return; editando = { imagem: '', ...idx.get(d.id) }; aba = 'escrever'; location.hash = 'gerenciar'; scrollTo(0, 0); },
    mover: d => { const i = +d.i, j = i + +d.d;[prova.ids[i], prova.ids[j]] = [prova.ids[j], prova.ids[i]]; gravar('prova', prova); desenhar(); },
    embaralhar: () => { prova.ids = embaralhar(prova.ids); gravar('prova', prova); desenhar(); },
    esvaziar: (d, b) => { if (confirma(b, 'Toque de novo para esvaziar')) { prova.ids = []; gravar('prova', prova); desenhar(); } },
    sortear: () => { const s = sortear(prova.ids), n = s.ids.length; prova.ids.push(...s.ids); gravar('prova', prova); desenhar(); avisar(!n ? 'Não há mais questões com esses critérios.' : n < quantas() && !s.faltou.length ? `Só havia ${plural(n, 'questão', 'questões')} com esses critérios.` : `${plural(n, 'questão acrescentada', 'questões acrescentadas')}.${avisoFalta(s)}`); },
    tamanho: d => { sorteio.n = +d.n; gravar('sorteio', sorteio); desenhar(); },
    imprimir, 'copiar-prova': async () => { if (await prontas(prova.ids.map(i => idx.get(i)))) copiar(textoProva()); }, 'simular-prova': () => iniciar([...prova.ids]),
    'simular-filtro': () => iniciar(embaralhar(filtrar().filter(q => q.gabarito)).slice(0, 45).map(q => q.id)), comecar: async () => { const s = sortear([], true); await iniciar(s.ids); if (s.ids.length && s.faltou.length) avisar(`Simulado com ${plural(s.ids.length, 'questão', 'questões')}.${avisoFalta(s)}`); },
    'marcar-sim': d => { sim.r[d.id] = d.l; gravar('simulado', sim); const el = document.getElementById('q-' + d.id); $$('.alt', el).forEach(b => { const m = b.dataset.l === d.l; b.classList.toggle('sel', m); b.setAttribute('aria-pressed', m); }); $('#feitas').textContent = `${Object.keys(sim.r).length} de ${sim.ids.length} respondidas`; const l = $$('.cartao button').find(b => b.dataset.id === d.id); $$('i', l).forEach(i => i.className = i.textContent === rot(idx.get(d.id), L.indexOf(d.l)) ? 'm' : ''); },
    finalizar: (d, b) => { const falta = sim.ids.length - Object.keys(sim.r).length; if (falta && !confirma(b, `${falta} em branco. Finalizar?`)) return; sim.fim = Date.now(); sim.ids.forEach(i => { if (sim.r[i]) resp[i] = { letra: sim.r[i], ok: sim.r[i] === idx.get(i).gabarito, em: sim.fim }; }); gravar('respostas', resp); gravar('simulado', sim); desenhar(); scrollTo(0, 0); },
    'novo-sim': (d, b) => { if (!sim.fim && !confirma(b, 'Toque de novo para desistir')) return; sim = null; gravar('simulado', null); desenhar(); scrollTo(0, 0); },
    rever: d => { Object.assign(f, { prova: '', materia: '', topico: '', serie: '', dif: '', origem: '', tipo: '', texto: '', status: d.s || 'erradas', pag: 0 }); gravar('filtros', f); location.hash = 'questoes'; },
    zerar: (d, b) => { if (confirma(b, 'Toque de novo para apagar')) { resp = {}; gravar('respostas', resp); Object.keys(rascunho).forEach(k => delete rascunho[k]); desenhar(); } },
    aba: d => { aba = d.k; gravar('aba', aba); desenhar(); }, nova: () => { editando = null; desenhar(); },
    excluir: (d, b) => { if (!confirma(b, 'Toque de novo para excluir')) return; delete locais[d.id]; if (base.some(q => q.id === d.id)) excluidas.push(d.id); editando = null; mudarBanco(); desenhar(); avisar('Questão excluída neste navegador.'); },
    separar: () => separar($('#cola').value), exemplo: () => { $('#cola').value = '1) Uma urna tem 2 bolas azuis e 3 verdes. Qual é a probabilidade de sortear uma azul?\na) 1/5\nb) 2/5\nc) 1/2\nd) 3/5\ne) 2/3\n\n2) Em qual organela ocorre a maior parte da produção de ATP da célula?\na) Ribossomo\nb) Lisossomo\nc) Mitocôndria\nd) Núcleo\ne) Vacúolo\n\n3) Explique o conceito de etnocentrismo e dê um exemplo.\n\nGABARITO\n1-B 2-C'; },
    'cancelar-rev': () => { revisao = []; desenhar(); },
    'salvar-rev': () => { const s = revisao.filter(q => q.ok), falta = s.filter(q => !q.materia || !q.topico).length; if (!s.length) return avisar('Selecione ao menos uma questão.'); if (falta) return avisar(`Escolha matéria e tópico em ${plural(falta, 'questão', 'questões')}.`); s.forEach(({ ok, numero, confianca, ...q }) => { const id = novoId(); locais[id] = { id, serie: null, ...q, dificuldade: +q.dificuldade, gabarito: q.gabarito || null }; }); revisao = []; mudarBanco(); desenhar(); avisar(`${plural(s.length, 'questão salva', 'questões salvas')} neste navegador.`); },
    'exportar-provas': () => A.exportar({}, null, provas, 'provas.json'),
    exportar: async (d, b, l, nome) => { if (!l) { avisar('Preparando o arquivo.'); l = await comImagens(minhas()); } const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([json(l)], { type: 'application/json' })); a.download = nome || 'questoes.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); },
    'copiar-json': () => copiar(json()),
    'salvar-lote': salvarLote, 'cancelar-lote': () => { lote = []; desenhar(); },
    reler: async () => {
      const arqs = [], fixos = [], sem = []; let rep = 0;
      for (const p of antigasLocais()) {
        // Se a mesma prova já veio com o site, fica a do site
        if (baseProvas.some(b => b.nomeArquivo === p.nomeArquivo.toLowerCase() && base.some(q => q.prova === b.id))) { Object.keys(locais).forEach(q => { if (locais[q].prova === p.id) delete locais[q]; }); delete provasLocais[p.id]; rep++; continue; }
        const b = await bdOp('pdf', 'readonly', s => s.get(p.id)).catch(() => null); if (!b) { sem.push(p.nomeArquivo); continue; } arqs.push(new File([b], p.nomeArquivo, { type: 'application/pdf' })); fixos.push({ banca: p.banca, ano: p.ano, fase: p.fase, disciplina: p.disciplina });
      }
      if (rep) mudarBanco(); if (sem.length) avisar(`Sem o PDF guardado: ${sem.join(', ')}. Adicione de novo.`); else if (rep) avisar(`${plural(rep, 'prova repetida trocada', 'provas repetidas trocadas')} pela versão do site.`);
      if (arqs.length) { aba = 'importar'; location.hash = 'gerenciar'; await importar(arqs, fixos); } else desenhar();
    },
    'add-provas': () => { aba = 'importar'; location.hash = 'gerenciar'; },
    'ver-prova': d => { Object.assign(f, { prova: d.id, materia: '', topico: '', serie: '', dif: '', origem: '', tipo: '', status: '', texto: '', pag: 0 }); gravar('filtros', f); location.hash = 'questoes'; },
    levar: async () => { let c; try { c = await gerarCodigo(); } catch { return avisar('Este navegador não consegue gerar o código.'); } $('#codigo').value = c; try { await navigator.clipboard.writeText(c); avisar('Código copiado. Cole no outro aparelho.'); } catch { $('#codigo').select(); avisar('Copie o código que apareceu no campo.'); } },
    'usar-codigo': async () => { try { await usarCodigo($('#codigo').value); desenhar(); scrollTo(0, 0); avisar('Preferências carregadas.'); } catch { avisar('Código inválido ou incompleto.'); } },
    esquecer: (d, b) => { if (!confirma(b, 'Toque de novo para esquecer')) return; const z = o => Object.keys(o).forEach(k => delete o[k]); [visuais, resp, rascunho].forEach(z); sim = null; prova = { titulo: 'Avaliação', escola: '', ids: [], gabarito: true }; Object.assign(f, { materia: '', topico: '', serie: '', dif: '', origem: '', tipo: '', status: '', texto: '', prova: '', pag: 0 }); Object.assign(duelo, { a: '', b: '' }); Object.assign(sorteio, PADRAO); Object.entries({ visuais, respostas: resp, rascunho, simulado: null, prova, filtros: f, duelo, sorteio, aba: 'importar' }).forEach(([k, v]) => gravar(k, v)); aba = 'importar'; desenhar(); scrollTo(0, 0); avisar('Preferências apagadas deste navegador.'); },
    personalizar: d => { oficina = oficina === d.l ? '' : d.l; desenhar(); $('.oficina')?.scrollIntoView({ block: 'nearest' }); },
    visual: d => { mudarVisual({ [d.k]: d.v }); desenhar(); },
    'visual-original': () => { delete visuais[duelo[oficina]]; gravar('visuais', visuais); desenhar(); },
    'fechar-oficina': () => { const l = oficina; oficina = ''; desenhar(); $(l === 'a' ? '#vestir-0' : '#vestir-1')?.focus(); },
    'exportar-personagens': () => A.exportar({}, null, Object.entries({ ...visuaisBase, ...visuais }).map(([id, v]) => ({ id, ...v })), 'personagens.json'),
    lutar: d => { duelo.a = edicao(d.id); if (edicao(duelo.b) === duelo.a) duelo.b = 'voce'; gravar('duelo', duelo); location.hash = 'arena'; },
    treinar: d => { Object.assign(f, { prova: '', materia: d.m, topico: d.t, serie: '', dif: '', origem: '', tipo: '', status: '', texto: '', pag: 0 }); gravar('filtros', f); location.hash = 'questoes'; },
    'excluir-prova': (d, b) => { if (!confirma(b, 'Excluir prova e questões?')) return; banco.filter(q => q.prova === d.id).forEach(q => { delete locais[q.id]; if (base.some(x => x.id === q.id)) excluidas.push(q.id); }); delete provasLocais[d.id]; if (baseProvas.some(p => p.id === d.id)) excluidas.push('prova:' + d.id); bdOp('pdf', 'readwrite', s => { s.delete(IDBKeyRange.bound(`fig:${d.id}-q`, `fig:${d.id}-q\uffff`)); return s.delete(d.id); }).catch(() => { }); mudarBanco(); desenhar(); },
    'ver-pdf': d => abrirPdf(d.id, d.p), 'pdf-pag': d => paginaPdf(+d.d), 'fechar-pdf': () => $('#leitor').close(),
    descartar: (d, b) => { if (confirma(b, 'Toque de novo: apaga provas e PDFs')) { locais = {}; provasLocais = {}; excluidas = []; bdOp('pdf', 'readwrite', s => s.clear()).catch(() => { }); mudarBanco(); desenhar(); } }
  };
  document.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b && !b.disabled) A[b.dataset.a]?.(b.dataset, b); });
  let tBusca;
  document.addEventListener('input', e => {
    const { id, value } = e.target;
    if (id === 'f-texto') { clearTimeout(tBusca); tBusca = setTimeout(() => filtro({ texto: value }), 250); }
    if (id === 'p-titulo' || id === 'p-escola') { prova[id.slice(2)] = value; gravar('prova', prova); }
    if (id === 'g-n') { sorteio.n = value; gravar('sorteio', sorteio); const m = modelo(), e = $('#previa'); if (m && e) e.innerHTML = previa(m); }
    if (id === 'v-nome') { mudarVisual({ nome: value }); const h = $(`.lut.l${oficina === 'a' ? 0 : 1} h2`); if (h) h.textContent = value.trim() || e.target.placeholder; }
    if (editando && /^e-/.test(id) && e.target.tagName !== 'SELECT') lerForm();
  });
  function lerForm() { const v = k => $('#e-' + k)?.value ?? ''; Object.assign(editando, { materia: v('materia'), topico: v('topico'), serie: +v('serie') || null, dificuldade: +v('dificuldade') || null, origem: v('origem').trim(), ano: +v('ano') || null, enunciado: v('enunciado'), imagem: v('imagem').trim(), alternativas: (editando.tipo === 'soma' ? [0, 1, 2, 3, 4, 5, 6] : [0, 1, 2, 3, 4]).map(i => v('alt' + i)), gabarito: editando.tipo === 'soma' ? +v('gabarito') || null : v('gabarito'), resolucao: v('resolucao') }); }
  document.addEventListener('change', e => {
    const el = e.target, { id, value } = el;
    if (id === 'f-materia') filtro({ materia: value, topico: '' });
    else if (/^f-(topico|serie|dif|origem|tipo|status|motivo)$/.test(id)) filtro({ [id.slice(2)]: value });
    else if (id === 'g-materia') { sorteio.materia = value; sorteio.topico = ''; gravar('sorteio', sorteio); desenhar(); }
    else if (id === 'g-modelo') { sorteio.modelo = value; gravar('sorteio', sorteio); desenhar(); $('#g-modelo')?.focus(); }
    else if (id === 'g-so') { sorteio.so = el.checked ? '1' : ''; gravar('sorteio', sorteio); }
    else if (/^g-/.test(id)) { sorteio[id.slice(2)] = value; gravar('sorteio', sorteio); }
    else if (id === 'p-gab') { prova.gabarito = el.checked; gravar('prova', prova); }
    else if (id === 'arq') importar([...el.files]);
    else if (el.dataset.gab) { const g = el.files[0]; if (g) juntarGabarito(el.dataset.gab, g); }
    else if (el.dataset.lote) { lote[+el.dataset.lote][el.dataset.k] = el.dataset.k === 'banca' ? value.trim() : +value || null; }
    else if (id === 'd-a' || id === 'd-b') { duelo[id.slice(2)] = value; gravar('duelo', duelo); desenhar(); }
    else if (id === 'arq-json') el.files[0]?.text().then(async t => {
      const l = JSON.parse(t); if (!Array.isArray(l)) throw 0; let n = 0;
      const igual = o => JSON.stringify(Object.entries(o || {}).sort((a, b) => a[0] < b[0] ? -1 : 1));
      await carregar(l.map(q => idx.get(q?.id)).filter(Boolean));
      l.forEach(q => { if (q?.excluida && base.some(b => b.id === q.id) && !excluidas.includes(q.id)) { excluidas.push(q.id); n++; } });
      l.forEach(q => { if (!q || !q.enunciado || (q.materia && !mat(q.materia))) return; const i = /^[\w-]+$/.test(q.id) ? q.id : novoId(); if (igual(idx.get(i)) === igual(q)) return; const alt = (Array.isArray(q.alternativas) ? q.alternativas : []).slice(0, 7).map(String); locais[i] = { ...q, id: i, alternativas: alt, gabarito: q.tipo === 'soma' ? +q.gabarito || null : alt.length && 'ABCDE'.slice(0, alt.length).includes(q.gabarito || '?') ? q.gabarito : null, topico: q.topico || mat(q.materia)?.topicos[0].nome || '' }; excluidas = excluidas.filter(x => x !== i); n++; });
      mudarBanco(); desenhar(); avisar(`${plural(n, 'questão nova ou alterada', 'questões novas ou alteradas')}.`);
    }).catch(() => avisar('O arquivo não é um banco de questões válido.'));
    else if (el.dataset.r) { const q = revisao[+el.closest('.rev').dataset.i]; q[el.dataset.r] = el.type === 'checkbox' ? el.checked : value; if (el.dataset.r === 'materia') { q.topico = ''; const s = $('#r-topico-' + el.closest('.rev').dataset.i); s.innerHTML = opTop(value, '', 'Escolha'); } }
    else if (editando && /^e-/.test(id)) { if (id === 'e-materia') $('#e-topico').innerHTML = opTop(value, ''); lerForm(); }
  });
  document.addEventListener('submit', e => {
    if (e.target.id !== 'fq') return; e.preventDefault(); lerForm();
    const q = { ...editando, enunciado: editando.enunciado.trim() }, cheias = q.alternativas.map(a => a.trim()), n = cheias.filter(Boolean).length;
    if (!q.enunciado) return avisar('Escreva o enunciado.');
    if (!q.materia || !q.topico) return avisar('Escolha matéria e tópico.');
    delete q.revisar; delete q.motivo; delete q.opcoes;
    if (n && (n < 2 || cheias.slice(0, n).some(a => !a))) return avisar('Preencha as alternativas em ordem, sem pular letras.');
    q.alternativas = cheias.slice(0, n);
    if (q.tipo === 'soma' ? n && !(q.gabarito > 0 && q.gabarito < 2 ** n) : n && !'ABCDE'.slice(0, n).includes(q.gabarito || '?')) return avisar('Escolha o gabarito entre as alternativas preenchidas.');
    if (!n) q.gabarito = null; if (!q.imagem) delete q.imagem;
    q.id ||= novoId(); locais[q.id] = q; delete resp[q.id]; gravar('respostas', resp); mudarBanco();
    editando = null; Object.assign(f, { prova: '', materia: q.materia, topico: q.topico, serie: '', dif: '', origem: '', tipo: '', status: '', texto: '', pag: 0 }); gravar('filtros', f); location.hash = 'questoes'; avisar('Questão salva neste navegador.');
  });
  const arrasta = (e, on) => { const s = e.target.closest?.('#solta'); if (s) { e.preventDefault(); s.classList.toggle('em', on); } return s; };
  document.addEventListener('dragover', e => arrasta(e, true)); document.addEventListener('dragleave', e => arrasta(e, false));
  document.addEventListener('drop', e => { if (arrasta(e, false)) importar([...e.dataTransfer.files]); });
  addEventListener('hashchange', () => { desenhar(); scrollTo(0, 0); });
  // Sem endereço de seção, volta para onde a pessoa parou
  if (!location.hash && telas[ler('tela', '')]) history.replaceState(null, '', '#' + ler('tela', ''));
  desenhar();
})();
