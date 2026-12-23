/* Lê as páginas do PDF com posição, descobre onde fica cada questão e recorta dali as figuras.
   Quando a fórmula se desmonta na leitura, recorta a própria questão, como foi impressa. Tudo roda no navegador. */
(function (raiz) {
  const nz = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');
  const CAB = /^[^\wÀ-ú]*(?:(?:QUEST[ÃA]O|Quest[ãa]o)\s*(?:n[º°o.]*\s*)?0?(\d{1,3})(?=$|[\s.:])(?!\s*(?:e|a|,)\s)|(\d{1,2})\s?[ªa]\s*QUEST[ÃA]O)/;
  const cabeca = t => { const m = t.trim().match(CAB); return m ? +(m[1] || m[2]) : null; };
  const inter = (a, b) => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1])), area = r => Math.max(0, r[2] - r[0]) * Math.max(0, r[3] - r[1]);
  const uniao = (a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];
  function junta(R, g) { R = R.map(r => [...r]); for (let i = 0; i < R.length; i++) for (let j = 0; j < R.length; j++) if (i !== j) { const a = R[i], b = R[j]; if (a[0] - g < b[2] && b[0] - g < a[2] && a[1] - g < b[3] && b[1] - g < a[3]) { R[i] = uniao(a, b); R.splice(j, 1); i = -1; break; } } return R; }

  async function lerPagina(pg) {
    const v = pg.getViewport({ scale: 1 }), itens = (await pg.getTextContent()).items; let fluxo = ''; const linhas = []; let l = null;
    for (const i of itens) {
      fluxo += (i.str || '') + (i.hasEOL ? '\n' : ''); if (!i.str) continue;
      const [a, b, c, d, x, y] = pdfjsLib.Util.transform(v.transform, i.transform), h = Math.hypot(c, d); if (Math.abs(b) > .3 * Math.abs(a || 1e-6)) continue;
      const vazio = !i.str.trim(); if (vazio && !l) continue;
      const novo = !l || Math.abs(y - l.y) > .6 * Math.max(h, l.h) || x - l.x > 1.2 * Math.max(h, l.h) + 6 || x < l.x - .5 * Math.max(h, l.h) - 3;
      if (vazio && novo) continue;
      if (novo) linhas.push(l = { p: [], b: [x, y - h * .85, x + i.width, y + h * .25], y, h });
      else if (x - l.x > .15 * Math.max(h, 6) && !/\s$/.test(l.p[l.p.length - 1].s) && !vazio) l.p[l.p.length - 1].s += ' ';
      l.p.push({ s: i.str, h: vazio ? l.h : h, y }); if (!vazio) { l.b = uniao(l.b, [x, y - h * .85, x + i.width, y + h * .25]); if (h > l.h) { l.h = h; l.y = y; } } l.x = x + i.width;
    }
    linhas.forEach(l => l.s = l.p.map(p => p.s).join('')); return { W: v.width, H: v.height, linhas: linhas.filter(l => l.s.trim()).sort((a, b) => a.b[1] - b.b[1] || a.b[0] - b.b[0]), fluxo };
  }
  // Expoentes e índices: letra menor e fora da linha de base vira ^{ } ou _{ }
  function marcas(linhas, r) {
    linhas.forEach(({ p, h: m }) => { for (let i = 0; i < p.length; i++) {
      if (p[i].h < .88 * m) continue; const pt = []; let k = i;
      for (; k < p.length; k++) { const x = p[k].s, u = x.trim();
        if (p[k].h < .8 * m && u) { if (!k || u.length > 5 || !/^[\d+\-−–a-zA-Zº°,]+$/.test(u)) break; const dy = p[k].y - p[i].y; pt.push([dy < -.12 * m ? '^' : dy > .06 * m ? '_' : '', u]); if (/\s$/.test(x)) { k++; break; } }
        else if (p[k].h >= .8 * m) { const a = pt.length ? x.match(/^\S*/)[0] : x.match(/\S*$/)[0]; if (!a) break; pt.push(['', a]); if (pt.length > 1 && a !== x) { k++; break; } } else break; }
      if (pt.length > 1 && pt.some(x => x[0]) && !pt[0][0]) r.set(JSON.stringify(pt), pt);
    } }); return r;
  }
  const escRe = s => s.replace(/[.*+?^${}()|[\]\\\-]/g, '\\$&');
  function aplicarMarcas(t, M) { M.forEach(pt => { if (pt.map(p => p[1]).join('').length < 2 || !/[\dA-Za-z)\]]$/.test(pt[0][1])) return; t = t.replace(new RegExp('(?<![\\w^_{])' + pt.map(p => escRe(p[1]).replace('−', '[−-]')).join(' ?') + '(?![\\w}])', 'g'), pt.map(p => p[0] ? `${p[0]}{${p[1]}}` : p[1]).join('').replace(/\$/g, '$$$$')); }); return t; }

  const ESC = 2, CEL = 6; // pontos -> pixels; lado da célula em pixels
  async function pintar(pg) { const v = pg.getViewport({ scale: ESC }), c = document.createElement('canvas'); c.width = Math.ceil(v.width); c.height = Math.ceil(v.height); const x = c.getContext('2d', { willReadFrequently: true }); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); await pg.render({ canvasContext: x, viewport: v }).promise; return c; }
  // Manchas de tinta que não são texto: figuras, gráficos e tabelas
  function manchas(c, pag) {
    const { data, width: w, height: h } = c.getContext('2d').getImageData(0, 0, c.width, c.height), gw = Math.ceil(w / CEL), gh = Math.ceil(h / CEL), g = new Uint8Array(gw * gh);
    for (let y = 0; y < h; y += 2) for (let x = 0, i = y * w * 4; x < w; x += 1, i += 4) if (data[i] < 236 || data[i + 1] < 236 || data[i + 2] < 236) g[(y / CEL | 0) * gw + (x / CEL | 0)] = 1;
    let cheio = 0; g.forEach(v => cheio += v); if (cheio > .8 * g.length && pag.linhas.length < 5) return null;
    const tinta = g.slice(); pag.linhas.forEach(({ b }) => { for (let y = Math.max(0, b[1] * ESC / CEL | 0); y <= Math.min(gh - 1, b[3] * ESC / CEL | 0); y++) for (let x = Math.max(0, b[0] * ESC / CEL | 0); x <= Math.min(gw - 1, b[2] * ESC / CEL | 0); x++) g[y * gw + x] = 0; });
    const vis = new Uint8Array(g.length), R = [];
    for (let s = 0; s < g.length; s++) { if (!g[s] || vis[s]) continue; const f = [s]; vis[s] = 1; let x0 = gw, y0 = gh, x1 = 0, y1 = 0, n = 0;
      while (f.length) { const i = f.pop(), x = i % gw, y = i / gw | 0; n++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const X = x + dx, Y = y + dy, k = Y * gw + X; if (X >= 0 && Y >= 0 && X < gw && Y < gh && g[k] && !vis[k]) { vis[k] = 1; f.push(k); } } }
      const r = [x0, y0, x1 + 1, y1 + 1].map(v => v * CEL / ESC), W = r[2] - r[0], H = r[3] - r[1]; if (H < 9 && pag.linhas.some(l => cabeca(l.s) !== null && Math.abs((l.b[1] + l.b[3]) / 2 - (r[1] + r[3]) / 2) < 16)) continue;
      if ((W < 12 && H > .3 * pag.H) || (W > .85 * pag.W && H > .6 * pag.H) || n < 4) continue; R.push({ r, n }); }
    return junta(R.map(x => x.r), 6).filter(r => { const W = r[2] - r[0], H = r[3] - r[1]; if (W < 28 || H < 24) return false; const tx = pag.linhas.reduce((s, l) => s + (inter(l.b, r) > .6 * area(l.b) ? l.s.length : 0), 0); if (tx <= 150) return true; let n = 0; R.forEach(x => { if (inter(x.r, r) > 0) n += x.n; }); return n > 2.6 * (W + H) * ESC / CEL; });
  }
  function figuras(pag, base, rep, TX) {
    if (!base) return []; const L = pag.linhas, corpo = l => cabeca(l.s) !== null || (l.s.trim().split(/\s+/).length >= 4 && (TX.includes(nz(l.s)) || TX.includes(nz(l.s.trim().replace(/^\S+\s/, ''))))), S = [];
    base.forEach(core => {
      if (rep.get(chave(core)) >= 4 || rep.get(tam(core)) >= 5 || core[1] > .925 * pag.H || core[3] < .05 * pag.H) return; let r = [...core];
      for (let z = 0; z < 3; z++) L.forEach(l => { const b = l.b; if (corpo(l) && inter(b, core) < .5 * area(b)) return; if (inter(b, r) > .5 * area(b) || (l.s.trim().length <= 46 && inter([b[0] - 7, b[1] - 7, b[2] + 7, b[3] + 7], r) > 0 && b[2] - b[0] < Math.max(110, .9 * (r[2] - r[0])))) r = uniao(r, b); });
      L.forEach(l => { const b = l.b; if (corpo(l) && inter(b, r) > 0 && inter(b, core) < .5 * area(b)) { const q = .25 * (core[3] - core[1]); if (b[3] < core[1] + q) r[1] = Math.max(r[1], Math.min(b[3] + 2, core[1] + 6)); else if (b[1] > core[3] - q) r[3] = Math.min(r[3], Math.max(b[1] - 2, core[3] - 6)); } });
      const d = L.filter(l => inter(l.b, r) > .5 * area(l.b)).map(l => l.s).join(' '); if ((/(?:^|\s)RESPOSTA\b/.test(d) && r[3] - r[1] < 75) || /\brascunho\b/i.test(d) || /\b01\D{1,3}02\D{1,3}03\D{1,3}04\D{1,3}05\b/.test(d)) return; S.push(r);
    });
    return junta(S, 2).filter(r => r[2] - r[0] >= 38 && r[3] - r[1] >= 28 && area(r) < .8 * pag.W * pag.H);
  }
  const chave = r => r.map(x => Math.round(x / 4)).join(), tam = r => 't' + Math.round((r[2] - r[0]) / 2) + ',' + Math.round((r[3] - r[1]) / 2);

  /* pdf: documento do PDF.js; pags: resultado de lerPagina; Q: questões separadas. Preenche q.recortes = [{nome, blob}] e q.modo */
  async function aplicar(pdf, pags, Q, avanco) {
    const K = Q.length; if (!K || !pags.some(p => p.linhas.length > 5)) return;
    const N = Q.map(q => nz(q.enunciado + ' ' + q.alternativas.join(' '))), TX = N.join('|'), rep = new Map(), M = [], conta = (m, k) => m.set(k, (m.get(k) || 0) + 1);
    const cz = t => t.trim().replace(/\d+/g, '#'), rl = new Map(); pags.forEach(p => new Set(p.linhas.map(l => cz(l.s))).forEach(k => conta(rl, k)));
    for (let i = 0; i < pags.length; i++) { const g = await pdf.getPage(i + 1), c = await pintar(g); M.push(manchas(c, pags[i])); c.width = 0; g.cleanup(); avanco?.(i / pags.length); await new Promise(r => setTimeout(r)); }
    M.forEach(l => { new Set((l || []).map(chave)).forEach(k => conta(rep, k)); new Set((l || []).map(tam)).forEach(k => conta(rep, k)); });
    const E = [], duas = [];
    pags.forEach((p, pi) => {
      const L = p.linhas.filter(l => !(rl.get(cz(l.s)) >= Math.max(4, .3 * pags.length) && (l.b[1] < .1 * p.H || l.b[3] > .9 * p.H)) && !(l.b[1] > .93 * p.H && l.s.trim().length < 12)), pag = { ...p, linhas: L }, m = p.W / 2, cor = L.filter(l => l.s.trim().length > 12), e = cor.filter(l => l.b[2] < m + 8).length, d = cor.filter(l => l.b[0] > m - 8).length, dc = duas[pi] = cor.length > 6 && e > .22 * cor.length && d > .22 * cor.length && e + d > .75 * cor.length;
      const it = [...L.map(l => ({ b: l.b, t: 't', s: l.s })), ...figuras(pag, M[pi], rep, TX).map(b => ({ b, t: 'f', s: '' }))], larg = it.filter(x => dc && x.b[0] < m - 25 && x.b[2] > m + 25 && (x.t === 'f' || x.s.trim().length > 20)), cortes = larg.map(x => x.b[1]);
      it.forEach(x => { const y = x.t === 't' ? (x.b[1] + x.b[3]) / 2 : x.b[1], w = larg.includes(x); x.c = dc ? [cortes.filter(c => c <= x.b[1] + 1).length, !w && (x.b[0] + x.b[2]) / 2 >= m ? 1 : 0] : [0, 0]; x.o = [...x.c, w ? -1 : y, x.b[0]]; x.p = pi; x.n = nz(x.s); });
      it.sort((a, b) => { for (let i = 0; i < 4; i++) if (a.o[i] !== b.o[i]) return a.o[i] - b.o[i]; return 0; }); E.push(...it);
    });
    // Divisão da página: cada linha pertence a uma questão, na ordem em que aparecem
    const ord = Q.map((q, i) => i).sort((a, b) => (Q[a].pagina || 0) - (Q[b].pagina || 0) || (Number.isInteger(Q[a].numero) && Number.isInteger(Q[b].numero) ? Q[a].numero - Q[b].numero : 0) || a - b), nums = new Set(Q.map(q => q.numero)); let sc = Array(K + 1).fill(-1e9); sc[0] = 0; const bk = [];
    E.forEach(e => {
      const v = Array(K + 1).fill(0), g = e.n, h = e.t === 't' ? cabeca(e.s) : null, so = e.t === 't' && h === null ? e.s.trim().match(/^(?:[VKQXZT]\W?)?0?(\d{1,3})\W{0,2}$/) : null; if (h !== null && !nums.has(h)) e.corta = true;
      if (e.t === 't' && g.length >= 3) { const pe = Math.min(g.length, 40); ord.forEach((i, j) => { const pg = Q[i].pagina || 0; v[j + 1] = pg - 4 <= e.p + 1 && e.p + 1 <= pg + 2 && (N[i].includes(g) || (g.length > 50 && (N[i].includes(g.slice(0, 30)) || N[i].includes(g.slice(-30))))) ? pe : -Math.min(6, pe * .15); }); }
      if (h !== null && nums.has(h)) ord.forEach((i, j) => v[j + 1] = Q[i].numero === h && Math.abs((Q[i].pagina || 0) - e.p - 1) <= 3 ? 25 : -25);
      else if (so) ord.forEach((i, j) => v[j + 1] = Q[i].numero === +so[1] && Math.abs((Q[i].pagina || 0) - e.p - 1) <= 2 ? 9 : 0);
      const nv = [], b = []; let mx = -1e9, mi = 0;
      for (let j = 0; j <= K; j++) { const c = mx - .8; if (j && c > sc[j] + 1e-9) { nv[j] = c + v[j]; b[j] = mi; } else { nv[j] = sc[j] + v[j]; b[j] = j; } if (sc[j] > mx) { mx = sc[j]; mi = j; } }
      sc = nv; bk.push(b);
    });
    let j = sc.indexOf(Math.max(...sc)); for (let i = E.length - 1; i >= 0; i--) { E[i].q = j; j = bk[i][j]; }
    let fora = false; const nq = j => N[ord[j - 1]]; E.forEach(e => { if (e.corta) fora = true; else if (fora && e.t === 't' && (cabeca(e.s) !== null || (e.n.length > 25 && e.q && nq(e.q).includes(e.n)))) fora = false; if (fora) e.q = 0; });
    E.forEach(e => e.ok = e.t === 't' && e.q > 0 && e.n.length >= 3 && nq(e.q).includes(e.n));
    const meus = Array.from({ length: K + 1 }, () => []); const reagrupa = () => { meus.forEach(l => l.length = 0); E.forEach((e, i) => { e.i = i; meus[e.q].push(e); }); }; reagrupa();
    for (let j = 1; j <= K; j++) { const n = Q[ord[j - 1]].numero, k = meus[j].slice(0, 14).findIndex(e => e.t === 't' && (cabeca(e.s) === n || new RegExp(`^(?:[VKQXZT]\\W?)?0?${n}\\W{0,2}$`).test(e.s.trim()))); if (k < 0) continue; meus[j].slice(0, k).forEach(e => { e.q = j > 1 && meus[j - 1].some(x => x.ok && x.p === e.p) ? j - 1 : 0; e.ok = false; }); meus[j][k].cab = true; }
    reagrupa();
    const fig = Array.from({ length: K + 1 }, () => []);
    E.forEach((e, i) => { if (e.t !== 'f' || !e.q) return; const a = E.slice(Math.max(0, i - 8), i).reverse().find(x => x.ok), d = E.slice(i + 1, i + 9).find(x => x.ok); if (!a && !d) return; const viz = [a, d].filter(x => x && x.q === e.q); for (let j = Math.max(1, e.q - 4); j <= Math.min(K, e.q + 4); j++) if (j === e.q || (viz.length && viz.every(x => x.n.length > 18 && nq(j).includes(x.n)))) fig[j].push(e); });
    // O que recortar de cada questão
    const mk = pags.map(p => marcas(p.linhas, new Map())), pedidos = [];
    for (let j = 1; j <= K; j++) {
      const q = Q[ord[j - 1]], mine = meus[j], bons = mine.filter(e => e.ok); q.recortes = []; if (!mine.length) continue;
      const mm = new Map(); new Set(bons.map(e => e.p)).forEach(p => mk[p].forEach((v, k) => mm.set(k, v))); q.enunciado = aplicarMarcas(q.enunciado, mm); q.alternativas = q.alternativas.map(a => aplicarMarcas(a, mm));
      const dentro = []; fig[j].forEach(f => mine.forEach(e => { if (e.t === 't' && e.p === f.p && inter(e.b, f.b) > .6 * area(e.b) && e.s.trim().length < 60) dentro.push(e.s.trim()); }));
      if (dentro.length) { let en = q.enunciado; [...new Set(dentro)].filter(s => s.length >= 6).sort((a, b) => b.length - a.length).forEach(s => en = en.replace(new RegExp('(?<!\\w)' + s.split(/\s+/).map(escRe).join('\\s*') + '(?!\\w)'), '')); const cu = [...new Set(dentro.filter(s => s.length < 6))].map(escRe).sort((a, b) => b.length - a.length).join('|'); if (dentro.filter(s => s.length < 6).length >= 4) en = en.replace(new RegExp(`(?:(?<=\\s)|^)(?:${cu})(?:\\s+(?:${cu})){3,}(?=\\s|$)`, 'g'), ''); en = en.replace(/ {2,}/g, ' ').trim(); if (en.length >= 12 && !(en.length < .4 * q.enunciado.length && q.enunciado.length - en.length > 200)) q.enunciado = en; }
      const sem = q.alternativas.some(a => a.includes('no PDF)')), ga = sem || q.sep || q.alternativas.some(raiz.Separador.quebrada), ge = raiz.Separador.quebrada(q.enunciado.slice(-2500)); let feito = false;
      if ((ga || ge) && bons.length && !mine.some(e => M[e.p] === null)) {
        let ini = mine.findIndex(e => e.ok); const kc = mine.findIndex(e => e.cab); if (kc >= 0 && kc < ini) ini = kc; let fim = ini; mine.forEach((e, k) => { if (e.ok || e.t === 'f') fim = Math.max(fim, k); });
        while (fim + 1 < mine.length) { const u = mine[fim], v = mine[fim + 1], mc = u.p === v.p && u.c[0] === v.c[0] && u.c[1] === v.c[1], dy = v.b[1] - u.b[3]; if ((!sem && !mc && !(u.p === v.p && u.c[1] === v.c[1] && dy > -30 && dy < 45)) || (mc && dy > 110)) break; fim++; }
        let tr = mine.slice(ini, fim + 1), modo = 'tudo';
        if (!ga) { const a0 = nz(q.alternativas[0] || '').slice(0, 8), k = tr.findIndex((e, z) => z > 0 && e.t === 't' && /^\W*(?:A|a|01|1)\W/.test(e.s.trim() + ' ') && (e.n.includes(a0) || e.n.length < 3)); if (k > 0 && q.tipo !== 'ce') { tr = tr.slice(0, k); modo = 'enun'; } else if (q.tipo === 'ce' || !q.alternativas.length) modo = 'enun'; }
        const G = new Map(); tr.forEach(e => { if (/^\W*RESPOSTA\b/.test(e.s) || /^\W*rascunho/i.test(e.s) || e.b[3] > .965 * pags[e.p].H || e.b[3] < .03 * pags[e.p].H) return; const k = [e.p, ...e.c].join(); G.set(k, G.has(k) ? { ...G.get(k), r: uniao(G.get(k).r, e.b) } : { p: e.p, c: e.c, r: [...e.b] }); });
        const pt = [...G.values()].sort((a, b) => a.p - b.p || a.c[0] - b.c[0] || a.c[1] - b.c[1]); pt.forEach(({ p, c, r }) => { if (!duas[p]) return; const W = pags[p].W; if (!c[1]) { r[0] = Math.min(r[0], W * .05); if (r[2] < W * .55) r[2] = Math.max(r[2], W * .485); } else { r[0] = Math.min(r[0], W * .51); r[2] = Math.max(r[2], W * .95); } });
        const ht = pt.reduce((s, x) => s + x.r[3] - x.r[1], 0); if (ht > 14 && ht < 1450) { pedidos.push({ q, nome: 'q', pt }); q.modo = modo; feito = true; if (modo === 'tudo') q.alternativas = q.alternativas.map(a => a.includes('no PDF)') || raiz.Separador.quebrada(a) ? '(ver na imagem)' : a); }
      }
      if (!feito) fig[j].slice(0, 6).forEach((f, z) => pedidos.push({ q, nome: String(z + 1), pt: [{ p: f.p, r: f.b }] }));
    }
    const telas = new Map(); // guarda só as últimas páginas desenhadas
    const tela = async p => { if (!telas.has(p)) { if (telas.size > 3) { const k = telas.keys().next().value; telas.get(k).width = 0; telas.delete(k); } const g = await pdf.getPage(p + 1); telas.set(p, await pintar(g)); g.cleanup(); } return telas.get(p); };
    pedidos.sort((a, b) => a.pt[0].p - b.pt[0].p);
    for (const { q, nome, pt } of pedidos) {
      const R = pt.map(({ p, r }) => ({ p, x: Math.max(0, r[0] - 4) * ESC, y: Math.max(0, r[1] - 3) * ESC, w: (Math.min(pags[p].W, r[2] + 4) - Math.max(0, r[0] - 4)) * ESC, h: (Math.min(pags[p].H, r[3] + (nome === 'q' ? 6 : 3)) - Math.max(0, r[1] - 3)) * ESC })), c = document.createElement('canvas'); c.width = Math.max(...R.map(x => x.w)); c.height = R.reduce((s, x) => s + x.h, 0); const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); let y = 0;
      for (const z of R) { x.drawImage(await tela(z.p), z.x, z.y, z.w, z.h, 0, y, z.w, z.h); y += z.h; }
      const blob = await new Promise(r => c.toBlob(r, 'image/webp', .7)); if (blob) q.recortes.push({ nome, blob }); c.width = 0;
    }
    telas.forEach(c => c.width = 0); Q.forEach(q => q.recortes?.sort((a, b) => a.nome.localeCompare(b.nome)));
  }
  raiz.Recortes = { lerPagina, aplicar };
})(window);
