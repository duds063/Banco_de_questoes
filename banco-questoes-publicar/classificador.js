/* Separa o texto de uma prova em questões e sugere matéria, tópico, origem e ano.
   Funciona por palavras-chave: para melhorar o acerto, edite "palavras" em dados/materias.json. */
(function (raiz) {
  const normal = s => ' ' + s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ') + ' ';
  const escapar = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const cache = new Map();
  function regra(palavra) {
    if (!cache.has(palavra)) {
      const p = normal(palavra).trim();
      const curta = p.length <= 4;
      const fim = /\w$/.test(p) ? (curta ? '(?!\\w)' : '') : '';
      cache.set(palavra, { re: new RegExp((/^\w/.test(p) ? '(?<!\\w)' : '') + escapar(p) + fim, 'g'), peso: p.includes(' ') ? 3 : p.length > 7 ? 2 : 1 });
    }
    return cache.get(palavra);
  }

  function classificar(texto, materias) {
    const t = normal(texto);
    const notas = [];
    for (const m of materias) {
      let soma = 0, melhor = { nome: m.topicos[0].nome, pontos: 0 };
      for (const tp of m.topicos) {
        let pontos = 0;
        for (const p of tp.palavras) {
          const r = regra(p), n = (t.match(r.re) || []).length;
          if (n) pontos += r.peso * (1 + Math.min(n - 1, 2) * 0.3);
        }
        soma += pontos;
        if (pontos > melhor.pontos) melhor = { nome: tp.nome, pontos };
      }
      notas.push({ materia: m.id, topico: melhor.nome, pontos: melhor.pontos + soma * 0.5 });
    }
    // Texto em inglês: palavras muito comuns do idioma decidem.
    const ingles = (t.match(/ (the|is|are|of|and|to|in|that|which|with|for|was) /g) || []).length;
    const portugues = (t.match(/ (de|que|em|um|uma|os|as|para|com|do|da) /g) || []).length;
    if (ingles > 3 && ingles > portugues) { const i = notas.find(n => n.materia === 'ingles'); if (i) i.pontos += 12; }
    notas.sort((a, b) => b.pontos - a.pontos);
    const [a, b] = notas;
    const confianca = a.pontos === 0 ? 'nenhuma' : a.pontos >= 3 && a.pontos >= (b ? b.pontos : 0) * 1.5 ? 'alta' : 'baixa';
    return { materia: a.materia, topico: a.topico, confianca };
  }

  /* Classificação treinada nas provas do banco (dados/modelo.json): palavras e pares de palavras com peso por matéria e por tópico.
     As palavras-chave de materias.json entram junto e decidem o tópico quando apontam um com clareza. */
  function preparar(m) {
    if (m.pronto) return m; for (const p of [m.materia, m.topico]) { p.ix = new Map(p.termos.split(' ').map((t, i) => [t, i])); const b = atob(p.w); p.pesos = new Int8Array(b.length); for (let i = 0; i < b.length; i++) p.pesos[i] = b.charCodeAt(i); } m.pronto = true; return m;
  }
  function notasModelo(p, t) {
    const w = t.match(/[a-z]{2,}/g) || [], n = new Map(), C = p.classes.length; w.forEach((x, i) => { for (const g of i ? [x, w[i - 1] + '_' + x] : [x]) { const k = p.ix.get(g); if (k !== undefined) n.set(k, (n.get(k) || 0) + 1); } });
    let s = 0; n.forEach((v, k) => { v = (1 + Math.log(v)) * p.idf[k]; n.set(k, v); s += v * v; }); s = Math.sqrt(s) || 1; const o = p.b.slice(); n.forEach((v, k) => { for (let c = 0; c < C; c++) o[c] += v / s * p.pesos[k * C + c] * p.esc; }); return o;
  }
  const chance = o => { const m = Math.max(...o), e = o.map(x => Math.exp(x - m)), s = e.reduce((a, b) => a + b, 0); return e.map(x => x / s); };
  function classificarModelo(texto, materias, modelo) {
    preparar(modelo); const t = normal(texto), P = {}; materias.forEach(m => P[m.id] = m.topicos.map(tp => tp.palavras.reduce((s, p) => { const r = regra(p), n = (t.match(r.re) || []).length; return n ? s + r.peso * (1 + Math.min(n - 1, 2) * .3) : s; }, 0)));
    const M = modelo.materia, ids = M.classes.filter(c => P[c]); if (!ids.length) return classificar(texto, materias);
    const a = notasModelo(M, t), pr = chance(ids.map(c => a[M.classes.indexOf(c)] + .35 * Math.log1p(Math.max(...P[c])))), i = pr.indexOf(Math.max(...pr)), id = ids[i], m = materias.find(x => x.id === id);
    const pts = P[id], ord = pts.map((v, k) => [v, k]).sort((x, y) => y[0] - x[0]); let k = ord[0][1];
    if (!(ord[0][0] >= 3 && ord[0][0] >= 1.5 * (ord[1]?.[0] || 0))) { const b = notasModelo(modelo.topico, t), n = m.topicos.map((tp, z) => (b[modelo.topico.classes.indexOf(id + '|' + tp.nome)] ?? -9) + .45 * Math.log1p(pts[z])); k = n.indexOf(Math.max(...n)); }
    return { materia: id, topico: m.topicos[k].nome, confianca: pr[i] >= .6 ? 'alta' : 'baixa', chances: Object.fromEntries(ids.map((c, z) => [c, pr[z]])) };
  }

  /* Segunda opinião, por proximidade de sentido (dados/semantico.json): cada palavra é um ponto num espaço em que palavras
     de sentido parecido ficam perto. A questão vira a média das suas palavras e recebe os votos dos grupos de questões mais próximos. */
  const bytes = s => { const b = atob(s), o = new Int8Array(b.length); for (let i = 0; i < b.length; i++) o[i] = b.charCodeAt(i); return o; };
  function proximidade(texto, materias, s) {
    if (!s.pronto) { s.ix = new Map(s.palavras.split(' ').map((p, i) => [p, i])); s.W = bytes(s.w); s.C = bytes(s.centros); s.tp = s.topicos.map(t => t.split('|')); const p = {}; let t = 0; s.ct.forEach((k, i) => { const v = s.cn[i] ** .3; p[s.tp[k][0]] = (p[s.tp[k][0]] || 0) + v; t += v; }); s.peso = Object.fromEntries(Object.entries(p).map(([m, v]) => [m, Math.sqrt(Math.max(v / t, .004))])); s.pronto = true; }
    const n = new Map(), d = s.dim, v = new Float64Array(d); for (const w of texto.toLowerCase().match(/[a-zà-úç]{3,}/g) || []) { const k = s.ix.get(w); if (k !== undefined) n.set(k, (n.get(k) || 0) + 1); }
    if (n.size < 4) return null; let soma = 0; n.forEach((q, k) => { const p = (1 + Math.log(q)) * s.idf[k]; soma += p; for (let j = 0; j < d; j++) v[j] += p * s.W[k * d + j] * s.esc; });
    let norma = 0; for (let j = 0; j < d; j++) { v[j] = v[j] / soma - s.media[j]; norma += v[j] * v[j]; } norma = Math.sqrt(norma) || 1;
    const ids = new Set(materias.map(m => m.id)), sim = s.ct.map((t, i) => { let x = 0; for (let j = 0; j < d; j++) x += v[j] * s.C[i * d + j]; return [x * s.cesc / norma, i]; }).sort((a, b) => b[0] - a[0]);
    const nota = Object.fromEntries([...ids].map(i => [i, 1e-9])), topo = {}; sim.slice(0, 12).forEach(([x, i]) => { const [m] = s.tp[s.ct[i]]; if (ids.has(m)) nota[m] += Math.exp(12 * x) * s.cn[i] ** .3 / s.peso[m]; });
    const vistos = {}; for (const [x, i] of sim) { const [m, t] = s.tp[s.ct[i]]; if (!ids.has(m) || (vistos[m] = (vistos[m] || 0) + 1) > 8) continue; (topo[m] ??= {})[t] = (topo[m][t] || 0) + Math.exp(12 * x); }
    const total = Object.values(nota).reduce((a, b) => a + b, 0); return { chances: Object.fromEntries(Object.entries(nota).map(([m, x]) => [m, x / total])), topico: m => Object.entries(topo[m] || {}).sort((a, b) => b[1] - a[1])[0]?.[0] };
  }
  /* Junta as duas opiniões. Com 90% de certeza ou mais, a proximidade decide sozinha (menos para Inglês, em que uma fonte citada
     em inglês engana). Fora isso, marca para revisar quando divergem sem que o conjunto convença, ou quando há pouca certeza */
  function classificarDuplo(texto, materias, modelo, sem) {
    const a = classificarModelo(texto, materias, modelo), b = a.chances && sem ? proximidade(texto, materias, sem) : null, { chances, ...so } = a; if (!b) return so;
    const ids = Object.keys(chances), j = {}; let t = 0; ids.forEach(m => t += j[m] = Math.exp(.7 * Math.log(chances[m] + .01) + .3 * Math.log((b.chances[m] || 0) + .01))); ids.forEach(m => j[m] /= t);
    const melhor = o => ids.reduce((x, y) => (o[y] || 0) > (o[x] || 0) ? y : x), m = melhor(j), m1 = melhor(chances), m2 = melhor(b.chances), top = k => k === a.materia ? a.topico : classificarModelo(texto, materias.filter(x => x.id === k), modelo).topico;
    const certa = b.chances[m2] >= .9 && (m2 !== 'ingles' || m1 === 'ingles'), motivo = certa ? '' : m1 !== m2 && j[m] < .8 ? 'divergem' : j[m] < .5 ? 'incerta' : ''; if (!motivo) { const r = certa ? m2 : m; return { materia: r, topico: top(r), confianca: 'alta' }; }
    const op = [...new Set([m, m1, m2])]; if (op.length < 2) { const s = ids.filter(x => x !== m).sort((x, y) => j[y] - j[x])[0]; if (s && j[s] > .05) op.push(s); }
    return { materia: m, topico: top(m), confianca: 'baixa', motivo, opcoes: op.map(x => [x, top(x)]) };
  }

  const PROVAS = /\b(ENEM(?:\s+PPL)?|FUVEST|UNICAMP|UNESP|UERJ|UNIFESP|UFRJ|UFMG|UFPR|UFSC|UFRGS|UFSM|UFG|UFC|UFBA|UFPE|UNB|PUC(?:[-\s]?[A-Z]{2,3})?|ITA|IME|FGV|MACKENZIE|OBMEP|OBM|OBF|OBQ|OBB|ONHB|OBA|OBG|CANGURU|RIO BRANCO|CACD|IRBR)\b[\s,\-–/(]*((?:19|20)\d{2})?/;
  function origem(texto) {
    texto = texto.replace(/\bFUV(?=[\s\d_-])/g, 'FUVEST ');
    const r = texto.match(PROVAS);
    return r ? { origem: r[1].replace(/\s+/g, ' '), ano: r[2] ? +r[2] : null } : { origem: '', ano: null };
  }

  function lerGabarito(texto) {
    // Prefere maiúsculas; em tabelas com várias versões, fica com a primeira coluna
    const ler = re => { const m = {}; for (const r of texto.matchAll(re)) if (+r[1] > 0 && +r[1] <= 200 && !m[+r[1]]) m[+r[1]] = r[2].toUpperCase(); return m; };
    const a = ler(/(?<!\d)(\d{1,3})\s*[-.:)–]?\s*\(?([A-E])(?![\wÀ-ú])/g), b = ler(/(?<!\d)(\d{1,3})\s*[-.:)–]?\s*\(?([a-e])(?![\wÀ-ú])/g);
    return Object.keys(a).length >= Object.keys(b).length ? a : b;
  }

  // Tabelas em que uma linha traz os números e a seguinte traz as respostas (padrão Cebraspe)
  function lerTabela(texto) {
    const m = {}, linhas = texto.split('\n').map(l => l.trim().replace(/^(item|itens|quest[ãa]o|quest[õo]es|gabarito|resposta)\s*:?\s*/i, '').split(/\s+/).filter(Boolean));
    linhas.forEach((l, i) => {
      if (l.length < 3 || !l.every(x => /^\d{1,3}$/.test(x))) return;
      const r = linhas[i + 1] || []; if (r.length !== l.length || !r.every(x => /^[A-EX*#]$/.test(x))) return;
      l.forEach((n, k) => { if (+n && /[A-E]/.test(r[k]) && !m[+n]) m[+n] = r[k]; });
    });
    return m;
  }

  // Certo ou errado (UnB e Instituto Rio Branco): cada item vira uma questão, com o texto-base junto
  function separarCE(texto, materias) {
    const itens = []; let base = [], atual = null, q = 0, esperado = 1, pagina = null, fechou = false;
    for (const l of texto.replace(/\r/g, '').split('\n')) {
      const pg = l.match(/^\u0001(\d+)$/); if (pg) { pagina = +pg[1]; continue; }
      const cab = l.match(/^\s*quest[ãa]o\s+(\d{1,3})\s*$/i);
      if (cab) { q = +cab[1]; esperado = 1; base = []; atual = null; continue; }
      const r = l.match(/^\s*(\d{1,3})\s+(\S.*[a-zà-ú].*)$/i);
      if (r && +r[1] === esperado && (atual || /julgue|assinale|certo|errado|calcule|itens?\b/i.test(base.join(' ')))) {
        atual = { q, n: esperado++, linhas: [r[2]], base: base.length ? base : itens[itens.length - 1]?.base || [], pagina }; itens.push(atual); base = []; fechou = /[.!?]\s*$/.test(l);
      } else if (atual && !fechou && l.trim()) { atual.linhas.push(l); fechou = /[.!?]\s*$/.test(l); }
      else if (atual && !base.length && /^\s*[B-E]\s+\S/.test(l) && atual.linhas.some(y => y.trim().startsWith(String.fromCharCode(l.trim().charCodeAt(0) - 1) + ' '))) atual.linhas.push(l);
      else if (l.trim()) base.push(l);
    }
    return itens.map(i => {
      const { enunciado, itens: alts } = alternativas(i.linhas), item = enunciado.join(' ').replace(/\s+/g, ' ').trim(), apoio = i.base.join(' ').replace(/\s+/g, ' ').trim();
      const calculo = !alts.length && /^calcule/i.test(item), tudo = apoio + ' ' + item;
      return { numero: i.q ? `${i.q}.${i.n}` : i.n, pagina: i.pagina, enunciado: (apoio ? apoio + '\n\n' : '') + item, alternativas: calculo ? [] : alts.length ? alts : ['Certo', 'Errado'], ...(calculo || alts.length ? {} : { tipo: 'ce' }), gabarito: null, resolucao: '', ...origem(''), ...classificar(tudo, materias) };
    });
  }

  function alternativas(linhas, soma) {
    if (soma) {
      const pos = []; let k = 0; const V = ['01', '02', '04', '08', '16', '32', '64'];
      linhas.forEach((l, i) => { if (k < 7 && new RegExp('^\\s*' + V[k] + '\\s*[.)]\\s*\\S').test(l)) { pos.push(i); k++; } });
      if (pos.length > 1) return { enunciado: linhas.slice(0, pos[0]), itens: pos.map((p, i) => [linhas[p].replace(/^\s*\d+\s*[.)]\s*/, ''), ...linhas.slice(p + 1, pos[i + 1] ?? linhas.length)].join(' ').replace(/\bRESPOSTA\b.*$/, '').replace(/\s+/g, ' ').trim()), soma: true };
    }
    const achar = re => {
      const pos = []; let prox = 0;
      linhas.forEach((l, i) => { const r = l.match(re); if (r && prox < 5 && r[1].toUpperCase() === 'ABCDE'[prox]) { pos.push(i); prox++; } });
      return pos;
    };
    let re = /^\s*\(?([A-Ea-e])\s*[).\-–]\s*(?=\S)/, pos = achar(re);
    if (pos.length < 2) { re = /^\s*([A-E])\s+(?=\S)/; pos = [];
      // Sem parênteses, procura de trás para frente: o enunciado também pode começar com "A ..."
      for (const fim of ['E', 'D']) {
        const p = []; let i = linhas.length - 1;
        for (const letra of 'ABCDE'.slice(0, 'ABCDE'.indexOf(fim) + 1).split('').reverse()) { while (i >= 0 && linhas[i].match(re)?.[1] !== letra) i--; if (i < 0) break; p.unshift(i--); }
        if (p.length === 'ABCDE'.indexOf(fim) + 1) { pos = p; break; }
      }
    }
    if (!pos.length) return { enunciado: linhas, itens: [] };
    const itens = pos.map((p, i) => [linhas[p].replace(re, ''), ...linhas.slice(p + 1, pos[i + 1] ?? linhas.length)].join(' ').replace(/\s+/g, ' ').trim());
    return { enunciado: linhas.slice(0, pos[0]), itens };
  }

  function separar(texto, materias, modo) {
    if (modo === 'ce') { const r = separarCE(texto.replace(/\u00a0/g, ' '), materias); if (r.length) return r; }
    // ITA marca as alternativas como "A ( )"
    texto = texto.replace(/\r/g, '').replace(/\u00a0/g, ' ').replace(/(^|\s)([A-E])\s*\(\s*\)\s*/gm, '$1$2) ');
    let gabaritos = {};
    const cortes = [...texto.matchAll(/^[ \t]*gabarito\b(?![ \t]*[:\-–]?[ \t]*\(?[A-Ea-e]\)?[ \t]*$)/gim)].map(r => r.index);
    const corte = cortes.length ? cortes[cortes.length - 1] : 0;
    if (corte > texto.length * 0.4 && Object.keys(lerGabarito(texto.slice(corte))).length) { gabaritos = lerGabarito(texto.slice(corte)); texto = texto.slice(0, corte); }
    // Alternativas na mesma linha: "a) 1  b) 2  c) 3"
    const mesma = /(?:^|\s)\(?([A-Da-d])\)\s*\S.*?\s\(?([B-Eb-e])\)\s*\S/;
    texto = texto.split('\n').map(l => { const r = l.match(mesma); return r && r[2].charCodeAt(0) === r[1].charCodeAt(0) + 1 ? l.replace(/\s+(?=\(?[a-eA-E]\)\s*\S)/g, '\n') : l; }).join('\n');
    const blocos = []; let atual = null, pagina = null;
    const fechada = b => b.linhas.some(l => /^\s*\(?[Dd]\s*[).\-–]|^\s*D\s+\S/.test(l)); // já tem alternativas até a D
    for (const l of texto.split('\n')) {
      const pg = l.match(/^\u0001(\d+)$/); if (pg) { pagina = +pg[1]; continue; }
      // Número sozinho na linha (estilo FUVEST): só vale se for o próximo da sequência
      const so = l.match(/^\s*0?(\d{1,3})\s*$/);
      if (so && (atual ? (+so[1] === atual.numero + 1 && fechada(atual)) || (+so[1] === atual.numero && !fechada(atual)) : +so[1] === 1)) {
        if (atual && +so[1] === atual.numero) { atual.linhas = []; atual.pagina = pagina; }
        else { atual = { numero: +so[1], linhas: [], pagina }; blocos.push(atual); }
        continue;
      }
      const forte = l.match(/^\s*quest[ãa]o\s*(?:n?[º°.]?\s*)?(\d{1,3})\s*[-.:)–]?\s*(.*)$/i) || l.match(/^\s*(\d{1,3})\s*[ªa]\s*QUEST[ÃA]O\s*(?:Valor:?\s*[\d,.]+)?\s*(.*)$/);
      const fraca = !forte && l.match(modo === 'soma' ? /^\s*(\d{1,3})\s*\)\s+(.*\S.*)$/ : /^\s*(\d{1,3})\s*[).\-–]\s+(.*\S.*)$/);
      const n = forte ? +forte[1] : fraca ? +fraca[1] : null;
      if (forte || (fraca && (atual ? n === atual.numero + 1 : n < 200))) { atual = { numero: n, linhas: [(forte || fraca)[2]], pagina }; blocos.push(atual); }
      else if (atual) atual.linhas.push(l);
    }
    let sobra = '';
    return blocos.map(b => {
      let resposta = gabaritos[b.numero] || null, resolucao = '';
      const linhas = []; let emResolucao = false;
      for (const l of b.linhas) {
        const g = l.match(/^\s*(?:gabarito|resposta(?: correta)?|letra)\s*[:\-–]?\s*\(?([A-Ea-e])\)?\s*\.?\s*$/i);
        const s = l.match(/^\s*(?:resolu[çc][ãa]o|coment[áa]rio)\s*[:\-–]\s*(.*)$/i);
        if (g) resposta = g[1].toUpperCase();
        else if (s) { emResolucao = true; resolucao = s[1]; }
        else if (emResolucao) resolucao += ' ' + l.trim();
        else linhas.push(l);
      }
      // Texto de apoio da questão seguinte que ficou grudado na última alternativa
      if (sobra) { linhas.unshift(sobra, ''); sobra = ''; }
      const apoio = linhas.findIndex((l, i) => i > 3 && /^\s*(texto|leia|observe|considere|note e adote).{0,60}quest(ão|ões)/i.test(l) && linhas.slice(0, i).some(x => /^\s*\(?[Ee]\s*[).\-–]/.test(x)));
      if (apoio > 0) sobra = linhas.splice(apoio).join('\n');
      const { enunciado, itens, soma } = alternativas(linhas, modo === 'soma');
      // Junta linhas quebradas pelo PDF e mantém parágrafos separados por linha em branco.
      const corpo = enunciado.join('\n').trim().replace(/([^\n])\n(?!\n)/g, '$1 ').replace(/ {2,}/g, ' ').replace(/\n{2,} ?/g, '\n\n').trim();
      const tudo = corpo + ' ' + itens.join(' ');
      return { numero: b.numero, pagina: b.pagina, ...(soma ? { tipo: 'soma' } : {}), enunciado: corpo, alternativas: itens, gabarito: itens.length && !soma ? resposta : null, resolucao: resolucao.trim(), ...origem(tudo), ...classificar(tudo, materias) };
    }).filter(q => q.enunciado.length > 5);
  }

  raiz.Classificador = { classificar, classificarModelo, proximidade, classificarDuplo, separar, origem, lerGabarito, lerTabela };
  if (typeof module !== 'undefined') module.exports = raiz.Classificador;
})(typeof window !== 'undefined' ? window : globalThis);
