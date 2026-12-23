/* Separa o texto de uma prova em questões. Cada banca tem um formato; para as outras, testa todos e fica com o melhor.
   Entrada: uma ou mais leituras do mesmo PDF (lista de páginas em texto). Saída: a leitura que separou melhor. */
(function (raiz) {
  const LIXO = /(?:ENEM ?20\d\d ?){2,}|\*[A-Z0-9]{8,}\*/g;
  const seq = n => n.every((x, i) => !i || x - n[i - 1] === 1) || n.every((x, i) => !i || x - n[i - 1] === 5);
  // Numeração lateral de linhas do texto (1 2 3... ou 5 10 15...), que não faz parte da questão
  function semNumeracao(l) {
    const o = []; let i = 0;
    while (i < l.length) {
      let k = i; const n = [];
      while (k < l.length && (/^\d{1,3}$/.test(l[k]) || !l[k])) { if (l[k]) { if (n.length && !seq([n[n.length - 1], +l[k]])) break; n.push(+l[k]); } k++; }
      if (n.length >= 8 || (n.length >= 5 && n[0] === 5 && n[1] === 10)) i = k; else o.push(l[i++]);
    }
    return o;
  }
  const semSequencia = s => s.replace(/(?<![\w,.])\d{1,3}(?: \d{1,3}){4,}(?![\w,.])\s?/g, m => { const n = m.trim().split(/\s+/).map(Number); return (n.length >= 7 && seq(n)) || (n[0] === 5 && n[1] === 10 && seq(n)) ? '' : m; });
  const PARA = /^(?:instru[çc][õo]es(?![\wà-ú])|quest[ãa]o\s*(?:discursiva|n?[º°.]?\s*\d)|quest[õo]es (?:de )?\d|rascunho|resposta\s*$|texto?s?\s*(?:\d|[IVX]+\b)|(?:as|nas) (?:pr[óo]ximas )?quest[õo]es|(?:leia|observe|considere|read) (?:o |a |os |as |the )?(?:text|figura|gr[áa]fico|tirinha|charge|seguinte)|\d{1,2} ?[ªa] QUEST|reda[çc][ãa]o$|prova de |folha de |f[óo]rmulas$|note e adote)/i;
  const limpa = s => s.replace(/-\n(?=[a-zà-ú])/g, '').replace(/([^\n])\n(?!\n)/g, '$1 ').replace(/ {2,}/g, ' ').replace(/\n{2,} ?/g, '\n\n').trim();
  const linhasDe = pg => {
    pg = pg.map(p => p.replace(/[\x00-\x08\x0b\x0e-\x1f]/g, ' ').replace(/\u00a0/g, ' ').replace(/\u2010/g, '-').replace(/\u00ad/g, '').replace(/[ \t]+/g, ' '));
    const ch = l => l.trim().replace(/\d+/g, '#'), rep = new Map(); pg.forEach(p => new Set(p.split('\n').map(ch)).forEach(c => rep.set(c, (rep.get(c) || 0) + 1)));
    const lim = Math.max(4, pg.length * .35), fora = l => { const c = ch(l); return c.length > 3 && c.length < 110 && rep.get(c) >= lim && !/^(?:quest|\(?[a-e][).\s]|#\S?\s?quest)/i.test(c); };
    return pg.map(p => semNumeracao(p.split('\n').filter(l => !fora(l)).map(l => l.replace(LIXO, '').trim())));
  };
  const EST = { ita: /(?:(?<=\s)|^)([A-E]) ?\( ?\)\s*/gm, par: /(?:(?<=\s)|^)\(([A-Ea-e])\)\s*/gm, fecha: /(?:(?<=\s)|^)([a-e])\)\s*/gm, fechaM: /(?:(?<=\s)|^)([A-E])\)\s*/gm, ponto: /^([A-Ea-e])[.\-–] ?(?=\S)/gm, dupla: /^([A-E])\1? (?=\S)/gm, soE: /^([A-E])\1?$\n?/gm };
  function grupos(t, nome) {
    const k = [...t.matchAll(EST[nome])].map(m => [m[1].toUpperCase(), m.index, m.index + m[0].length]), g = []; let i = 0;
    while (i <= k.length - 5) {
      let w = k.slice(i, i + 5); const s = w.map(x => x[0]).join('');
      if ((s === 'ABCDE' || (nome === 'ita' && new Set(s).size === 5 && s[0] === 'A')) && w[4][1] - w[0][1] < 3000) { g.push(w); i += 5; continue; }
      if (/dupla|ponto|soE/.test(nome) && k[i][0] === 'A') {
        w = [k[i]]; for (const x of k.slice(i + 1, i + 14)) { if (x[0] === 'A' && w.length === 1) { w = [x]; continue; } if (x[0] === 'ABCDE'[w.length]) w.push(x); if (w.length === 5) break; }
        if (w.length === 5 && w[4][1] - w[0][1] < 2500) { g.push(w); i = k.indexOf(w[4]) + 1; continue; }
      }
      i++;
    }
    return g;
  }
  const GERAL = /^(?:QUEST[ÃA]O|Quest[ãa]o)\s*(?:n?[º°.]?\s*)?0?(\d{1,3})\b[ .:\-–]*|^0?(\d{1,3})[.\-)–] ?(?=\S)|^0?(\d{1,3})$|^0?(\d{1,3}) (?=[A-ZÀ-Ú"“(])/gm;
  const CAB = {
    ENEM: /^(?:quest[ãa]o|QUEST[ÃA]O|Quest[ãa]o) ?0?(\d{1,3})\b.*$|^0?(\d{1,2})[.]?$|^0?(\d{1,2})[.\-)]? (?=[A-ZÀ-Ú"“(])/gm, ITA: /^Quest.{1,3}o ?0?(\d{1,2}) ?\.?|^0?(\d{1,2})[.\-)] (?=\S)/gm,
    IME: /^0?(\d{1,2}) ?[ªaº°?]? ?\.? ?QUEST.{1,3}O.*$|^0?(\d{1,2})[.\-)] (?=\S)|^0?(\d{1,2})$/gm,
    FUVEST: /^(?:[VKQXZT] ?[.\- ]?)?[Ool]?0?(\d{1,3}) ?[.\-–)]* ?(?=[A-ZÀ-Ú"“(\'‘]|$)|^QUEST[ÃA]O 0?(\d{1,3})/gm
  };
  const num = m => +m.slice(1).find(x => x);
  const cola = pg => { let t = ''; const ini = []; pg.forEach(p => { ini.push(t.length); t += p.join('\n') + '\n'; }); return { t, pag: i => { let k = 0; while (k + 1 < ini.length && ini[k + 1] <= i) k++; return k + 1; } }; };
  const nl = s => (s.trim().match(/\n/g) || []).length;

  function separarABCDE(pg, banca, esperado) {
    const { t, pag } = cola(pg), cab = CAB[banca] || GERAL, nomes = Object.keys(EST), todos = nomes.map(n => grupos(t, n));
    let G = [...todos.reduce((a, b) => b.length > a.length ? b : a)]; if (!G.length) return []; const G0 = [...G];
    todos.forEach(l => l.forEach(g => { if (G.every(h => g[4][2] < h[0][1] || g[0][1] > h[4][2])) G.push(g); }));
    if (esperado && G.length > esperado && esperado >= G0.length) G = G0;
    G.sort((a, b) => a[0][1] - b[0][1]);
    const casa = l => new RegExp(cab.source, 'm').test(l) && l.search(new RegExp(cab.source, 'm')) === 0;
    const fim = G.map((g, i) => {
      const prox = i + 1 < G.length ? G[i + 1][0][1] : t.length, o = [...g].sort((a, b) => a[1] - b[1]), mx = Math.max(...[0, 1, 2, 3].map(j => nl(t.slice(o[j][2], o[j + 1][1])) + 1)), l = t.slice(o[4][2], prox).split('\n');
      let q = PARA.test(l[0].trim()) && l.length > 1 ? 0 : 1; while (q > 0 && q < Math.min(mx, l.length) && !PARA.test(l[q]) && l[q].trim() && !/[.!?;]$/.test(l[q - 1]) && !casa(l[q]) && !/^(?:texto|quest)/i.test(l[q])) q++;
      return o[4][2] + l.slice(0, q).join('\n').length;
    });
    const max = banca === 'ENEM' || !CAB[banca] ? 180 : 100, cabs = [...t.matchAll(cab)].map(m => [num(m), m.index, m.index + m[0].length]).filter(c => c[0] > 0 && c[0] <= max);
    // Âncoras: a maior sequência crescente de números compatível com a posição das alternativas
    const N = []; G.forEach((g, i) => { const a = i ? fim[i - 1] : 0; cabs.forEach(c => { if (c[1] >= a && c[1] < g[0][1]) N.push([i, c]); }); });
    const best = N.map(() => 1), ant = N.map(() => -1);
    for (let y = 0; y < N.length; y++) {
      const [iy, cy] = N[y]; if (banca !== 'ENEM' && cy[0] < iy * .5) continue;
      for (let x = y - 1; x >= Math.max(0, y - 400); x--) { const [ix, cx] = N[x], d = cy[0] - cx[0]; if (ix < iy && d >= iy - ix && d <= iy - ix + 12) { const v = best[x] + 1 + (d === iy - ix ? .3 : 0); if (v > best[y]) { best[y] = v; ant[y] = x; } } }
    }
    const nu = {}, pos = {};
    if (N.length) { let y = best.indexOf(Math.max(...best)); while (y >= 0) { nu[N[y][0]] = N[y][1][0]; pos[N[y][0]] = N[y][1]; y = ant[y]; } }
    const ks = Object.keys(nu).map(Number).sort((a, b) => a - b);
    for (let z = 0; z + 1 < ks.length; z++) { const a = ks[z], b = ks[z + 1]; if (nu[b] - nu[a] === b - a) for (let j = a + 1; j < b; j++) nu[j] = nu[a] + j - a; }
    if (ks.length) { if (nu[ks[0]] === ks[0] + 1) for (let j = 0; j < ks[0]; j++) nu[j] = j + 1; const u = ks[ks.length - 1]; if (esperado && esperado - nu[u] === G.length - 1 - u) for (let j = u + 1; j < G.length; j++) nu[j] = nu[u] + j - u; }
    if (esperado && G.length === esperado && ks.length < G.length * .5) { for (const i in pos) if (pos[i][0] !== +i + 1) delete pos[i]; G.forEach((_, i) => nu[i] = i + 1); }
    if (banca === 'ENEM') G.forEach((g, i) => { if (nu[i]) return; const o = i ? fim[i - 1] : 0, h = [...t.slice(o, g[0][1]).matchAll(/^quest[ãa]o ?0?(\d{1,3})\b.*$/gim)].pop(); if (h) { nu[i] = +h[1]; pos[i] = [+h[1], o + h.index, o + h.index + h[0].length]; } });
    const apoio = {};
    for (const m of t.matchAll(/(?:texto|leia|considere|instru|observe|refer|as|nas|para)[^\n]{0,80}quest[õo]es(?: de(?: n[úu]meros?)?)?\s*0?(\d{1,3})\s*(a|e|até|,)\s*0?(\d{1,3})/gi)) { const a = +m[1], b = +m[3]; if (b > a && b - a < 9 && !/cart[ãa]o|l[íi]ngua estrangeira|voc[êe] dever/i.test(t.slice(m.index, m.index + m[0].length + 250))) apoio[a] = [m.index, b]; }
    return G.map((g, i) => {
      const a = pos[i] ? pos[i][2] : i ? fim[i - 1] : Math.max(0, g[0][1] - 900), o = [...g].sort((x, y) => x[1] - y[1]), al = {}, n = nu[i] ?? null; let en = limpa(t.slice(a, g[0][1]));
      o.forEach((x, j) => al[x[0]] = limpa(t.slice(x[2], j < 4 ? o[j + 1][1] : fim[i])));
      for (const s in apoio) if (n && +s <= n && n <= apoio[s][1]) { const j = Object.keys(pos).find(j => nu[j] === +s), k = j !== undefined && pos[j][1]; if (k && k > apoio[s][0] && k - apoio[s][0] < 4500) en = limpa(t.slice(apoio[s][0], k)) + '\n\n' + en; }
      return { numero: n, pagina: pag(g[0][1]), enunciado: en, alternativas: [...'ABCDE'].map(x => al[x]) };
    });
  }
  // Quatro alternativas, cada questão com seu cabeçalho "QUESTÃO n"
  function separarABCD(pg) {
    const { t, pag } = cola(pg), H = [...t.matchAll(/^quest[ãa]o ?0?(\d{1,3})\b[ .]*$/gim)].map(m => [+m[1], m.index, m.index + m[0].length]), ap = {}, Q = [], vis = new Set();
    for (const m of t.matchAll(/^(?=.*quest[õo]es ?0?(\d{1,2}) ?(?:a|e|,|até|-|–) ?0?(\d{1,2})).*$/gim)) { const a = +m[1], b = +m[2]; if (b > a && b - a < 7) ap[a] = [m.index, b]; }
    H.forEach(([n, , b], i) => {
      if (vis.has(n)) return; const bl = t.slice(b, H[i + 1]?.[1] ?? t.length), k = [...bl.matchAll(/(?:^|(?<=\s))([a-d])\) ?/g)].map(m => [m[1], m.index, m.index + m[0].length]); let w = null;
      for (let j = 0; j + 3 < k.length; j++) if (k.slice(j, j + 4).map(x => x[0]).join('') === 'abcd') w = k.slice(j, j + 4);
      let en = w ? bl.slice(0, w[0][1]) : bl.slice(0, 2500); const c = Object.keys(ap).find(p => +p <= n && n <= ap[p][1]);
      if (c) { const h = H.find(x => x[0] === +c && x[1] > ap[c][0]); if (h && h[1] - ap[c][0] < 5000) en = t.slice(ap[c][0], h[1]) + '\n\n' + en; }
      let al = null; if (w) { al = [0, 1, 2].map(j => bl.slice(w[j][2], w[j + 1][1])); const mx = Math.max(...al.map(nl)) + 2; al = al.map(limpa); al.push(limpa(ate(bl.slice(w[3][2]).split('\n'), mx).join('\n'))); }
      if (limpa(en).length < 12) return; vis.add(n); Q.push({ numero: n, pagina: pag(b + (w ? w[0][1] : 0)), enunciado: limpa(en), alternativas: al });
    });
    return Q;
  }
  // Linhas da última alternativa: para em ponto final, linha vazia ou começo de outra parte da prova
  function ate(l, mx) { const u = []; for (const x of l) { if (u.length && (PARA.test(x) || /^\d+\) |^[A-ZÀ-Ú ]{6,}$/.test(x) || !x.trim() || /[.!?;]$/.test(u[u.length - 1]) || u.length >= mx)) break; u.push(x); } return u; }
  // Somatório: proposições 01, 02, 04, 08...
  function separarSoma(pg) {
    const { t, pag } = cola(pg), k = [...t.matchAll(/^(01|02|04|08|16|32|64)[.)] ?(?=\S)/gm)].map(m => [+m[1], m.index, m.index + m[0].length]), G = []; let i = 0;
    while (i < k.length) { if (k[i][0] === 1) { const w = [k[i]]; let j = i + 1; while (j < k.length && k[j][0] === w[w.length - 1][0] * 2) w.push(k[j++]); if (w.length >= 3) G.push(w); i = j; } else i++; }
    if (!G.length) return [];
    const questao = (n, a, g, prox) => {
      const cru = g.slice(0, -1).map((x, j) => t.slice(x[2], g[j + 1][1])), al = cru.map(x => limpa(x.split(/^RESPOSTA/m)[0])), curtas = Math.max(...al.map(x => x.length)) < 60, u = ate(t.slice(g[g.length - 1][2], prox).split('\n'), curtas ? 1 : Math.max(2, ...cru.map(nl)) + 4);
      al.push(limpa(u.join('\n'))); return { numero: n, pagina: pag(g[0][1]), enunciado: limpa(t.slice(a, g[0][1])), alternativas: al, tipo: 'soma', a, f: g[g.length - 1][2] + u.join('\n').length };
    };
    const Q = [], F = [...t.matchAll(/^(?:Quest[ãa]o|QUEST[ÃA]O) 0?(\d{1,2})\b[ .:]*/gm)].map(m => [+m[1], m.index, m.index + m[0].length]);
    if (F.length >= .7 * G.length) F.forEach(([n, , b], j) => {
      if (Q.some(q => q.numero === n)) return; const f = F[j + 1]?.[1] ?? t.length, g = G.find(g => g[0][1] >= b && g[0][1] < f);
      if (g) Q.push(questao(n, b, g, f)); else { const e = limpa(t.slice(b, f).split(/^(?:RESPOSTA|INSTRU|QUEST[ÃA]O DISC|TEXTO \d|Texto \d)/m)[0]); if (e.length > 40 && e.length < 4000 && F[j + 1]) Q.push({ numero: n, pagina: pag(b), enunciado: e, alternativas: [], a: b }); }
    });
    else { let ult = 0, n = 0; G.forEach((g, j) => { let cb = [...t.slice(ult, g[0][1]).matchAll(/^0?(\d{1,2})\) (?=\S)/gm)].map(m => [+m[1], ult + m.index + m[0].length]).filter(c => c[0] > n && c[0] <= n + 4); const ex = cb.filter(c => c[0] === n + 1); if (ex.length) cb = ex.slice(-1); let a = ult; if (cb.length) [n, a] = cb[cb.length - 1]; else n++; const q = questao(n, a, g, G[j + 1]?.[0][1] ?? t.length); ult = q.f; Q.push(q); }); }
    // "Com base no texto 3": traz o texto 3 para junto da questão
    const B = [...t.matchAll(/^texto? (\d{1,2})\b[^\n]{0,90}$/gim)].map(m => [+m[1], m.index]), C = [...t.matchAll(/^(?:(?:Quest[ãa]o|QUEST[ÃA]O) \d|0?\d{1,2}\) \S)/gm)].map(m => m.index), so = s => s.toLowerCase().replace(/[^\wà-ú]/g, '');
    Q.forEach(q => {
      const ns = new Set(); for (const m of (q.enunciado + ' ' + q.alternativas.join(' ')).matchAll(/\btexto?s? (\d{1,2})(?:(?:,| e| and| ou) (\d{1,2}))?/gi)) [m[1], m[2]].forEach(x => x && ns.add(+x)); const ap = [];
      [...ns].slice(0, 2).forEach(n => { const p = B.filter(x => x[0] === n && x[1] < q.a).pop()?.[1]; if (p === undefined) return; const x = limpa(t.slice(p, Math.min(t.length, ...B.filter(y => y[1] > p).map(y => y[1]), ...C.filter(c => c > p + 30)))); if (x.length > 80 && x.length < 5500 && !so(q.enunciado).includes(so(x.slice(0, 60)))) ap.push(x); });
      if (ap.length) q.enunciado = ap.join('\n\n') + '\n\n' + q.enunciado; delete q.a; delete q.f;
    });
    return Q;
  }
  // Certo ou errado (padrão Cebraspe): cada item vira uma questão, com o texto-base junto
  function separarCE(pg) {
    const it = []; let base = [], q = 0, esp = 1, at = null, fech = false, ultb = [];
    pg.forEach((p, np) => p.forEach(l => {
      let m = l.match(/^quest[ãa]o (\d{1,3})$/i); if (m) { q = +m[1]; esp = 1; base = []; at = null; return; }
      m = l.match(/^(\d{1,3}) (\S.*[a-zà-ú].*)$/);
      if (m && (+m[1] === esp || (!it.length && +m[1] === 121)) && (at || /julgue|assinale|certo|errado|calcule|itens?\b|ítem|items/i.test(base.slice(-12).join(' ')))) { if (base.length) ultb = base; esp = +m[1] + 1; at = { q, n: +m[1], l: [m[2]], base: ultb, pagina: np + 1 }; it.push(at); base = []; fech = /[.!?]$/.test(l); }
      else if (at && !fech && l) { at.l.push(l); fech = /[.!?]$/.test(l) && !/^[A-C] /i.test(l); }
      else if (at && !base.length && /^[B-D] \S/.test(l) && at.l.some(y => y.startsWith(String.fromCharCode(l.charCodeAt(0) - 1) + ' '))) at.l.push(l);
      else if (l) base.push(l);
    }));
    return it.map(i => {
      const tx = i.l.join('\n'), ap = limpa(i.base.join('\n')).slice(-3500), k = [...'ABCD'].map(x => tx.match(new RegExp('^' + x + ' ', 'm'))); let d, item = limpa(tx);
      if (k.every(Boolean) && k.every((x, j) => !j || x.index > k[j - 1].index)) { d = { alternativas: k.map((x, j) => limpa(tx.slice(x.index + 2, j < 3 ? k[j + 1].index : tx.length))) }; item = limpa(tx.slice(0, k[0].index)); }
      else d = /^(?:calcule|redija)/i.test(tx) ? { alternativas: [] } : { alternativas: ['Certo', 'Errado'], tipo: 'ce' };
      return { numero: i.q ? `${i.q}.${i.n}` : i.n, pagina: i.pagina, enunciado: (ap ? ap + '\n\n' : '') + item, item, ...d };
    });
  }
  // Limpeza e conferência finais; devolve false quando o bloco é instrução da prova, e marca "sep" quando algo parece fora do lugar
  function conferir(q, banca) {
    let e = q.enunciado.replace(LIXO, ''), n = q.numero;
    if (Number.isInteger(n)) {
      if (/^(ITA|IME|ENEM)$/.test(banca)) { const h = [...e.matchAll(banca === 'ENEM' ? /(?:^|(?<=\s))(?:Quest[ãa]o|QUEST[ÃA]O) 0?(\d{1,3})(?=\s)\s*/g : /(?:^|(?<=\s))(?:Quest[ãa]o (\d{1,2})\s?\.|(\d{1,2}) ?[ªa] QUEST[ÃA]O)\s*/g)].pop(); if (h && e.length - h.index - h[0].length > 25 && +(h[1] || h[2]) !== n) { n = q.numero = +(h[1] || h[2]); q.ren = true; e = e.slice(h.index + h[0].length); } }
      const k = [...e.matchAll(new RegExp(`(?:^|(?<=[\\s.]))(?:[Qq][Uu][Ee][Ss][Tt][ÃAãa][Oo]\\s*(?:n[º°o.]*\\s*)?0?${n}\\b[.:)]?|${n} ?[ªa] QUEST[ÃA]O(?:\\s*Valor:? ?[\\d,.]+)?)\\s*`, 'g'))].pop(); if (k && e.length - k.index - k[0].length > 25) e = e.slice(k.index + k[0].length);
    }
    e = semSequencia(e).trim().replace(/^\W{0,3}Valor:? ?[\d,.]+\s*/, '').replace(/(?:\s*(?:RASCUNHO|RESPOSTA)\W*)+$/, '');
    q.enunciado = e; q.alternativas = q.alternativas === null ? null : q.alternativas.map(a => semSequencia(a.replace(LIXO, '')).trim() || a);
    const tudo = e + ' ' + (q.alternativas || []).join(' '); if ((tudo.match(/cart[ãa]o-resposta|sala de prova|aplicador|fiscal\b|caderno de quest|folha de reda|identifica[çc][ãa]o pessoal/gi) || []).length >= 3) return false;
    if (!q.tipo && q.alternativas?.length >= 4 && q.alternativas.every((a, k) => a.length > 2 && a.startsWith('ABCDE'[k] + ' '))) q.alternativas = q.alternativas.map(a => a.slice(2));
    const c = (q.alternativas || []).map(a => a.length).sort((a, b) => a - b), m = e.match(/(?:^|\s)(?:Quest[ãa]o|QUEST[ÃA]O)\s*(?:n[º°o.]*\s*)?0?(\d{1,2})\b(?! ?(?:a|e|,) ?\d)/);
    q.sep = (c.length > 1 && q.tipo !== 'ce' && c[c.length - 1] > 3 * c[c.length >> 1] + 110) || !!(m && Number.isInteger(n) && +m[1] !== n) || /quest[ãa]o discursiva|instru[çc][õo]es para/i.test(tudo);
    return true;
  }
  const nota = Q => { const u = new Set(); let n = 0; Q.forEach(q => { if (q.numero === null || u.has(q.numero)) return; u.add(q.numero); const a = q.alternativas, ok = a && a.length && a.every(Boolean) && Math.max(...a.map(x => x.length)) < 900; n += (ok ? 1 : .25) - (q.enunciado.length > 25 ? 0 : .3); }); return n; };
  /* leituras: [[página, ...], ...]; esperado: número de respostas do gabarito, quando conhecido */
  function separar(leituras, banca = '', esperado = 0) {
    const b = banca.toUpperCase().replace('RIO BRANCO', 'CE').replace('UNB', 'CE'); let melhor = { n: -1, Q: [] };
    for (const l of leituras) {
      const pg = linhasDe(l), modos = b === 'CE' ? [separarCE] : b === 'UFSC' ? [separarSoma] : b === 'UNICAMP' ? [separarABCD, p => separarABCDE(p, b, esperado)] : CAB[b] ? [p => separarABCDE(p, b, b === 'ENEM' ? 0 : esperado)] : [p => separarABCDE(p, b, esperado), separarABCD, separarSoma];
      for (const f of modos) { let Q = []; try { Q = f(pg); } catch (e) { console.warn(e); } const n = nota(Q); if (n > melhor.n) melhor = { n, Q }; }
    }
    const vis = new Set(), bons = melhor.Q.filter(q => conferir(q, b)), ren = new Set(bons.filter(q => q.ren).map(q => q.numero));
    return bons.filter(q => q.ren || !ren.has(q.numero)).filter(q => q.numero !== null && !vis.has(q.numero) && q.enunciado.length >= 12 && vis.add(q.numero)).map(({ ren: _, ...q }) => ({ ...q, alternativas: q.alternativas === null ? Array(b === 'UNICAMP' ? 4 : 5).fill('(alternativa no PDF)') : q.alternativas.map(a => a || '(no PDF)') }));
  }
  // Fórmula que se desmontou na leitura: símbolos perdidos, fração, matriz ou sistema fora de ordem
  function quebrada(t) {
    if (!t) return false; if (/[\ue000-\uf8ff\ufffd\u25a1]/.test(t)) return true; t = t.replace(/[\^_]\{[^}]*\}/g, '');
    if (/[=+−×·] ?[=×·] |= ?=|[∑∫√]|[\u239b-\u23b3]/.test(t)) return true;
    for (const m of t.matchAll(/(?:(?<=\s)|^)(?:[^\sa-zà-ú"“”.,;:]{1,3}|[a-z])(?:\s+(?:[^\s"“”.;:]{1,2}|[^\sa-zA-ZÀ-ú"“”]{1,4})){4,}(?=\s|$)/g)) if (/[=+−\-<>≤≥/∆ΔθπωαβγλμρΩ⋅×]/.test(m[0]) && (m[0].match(/\d|\b[a-zA-Z]\b/g) || []).length >= 3 && !/^[\d\s,.%–-]+$/.test(m[0])) return true;
    const s = (t.match(/(?<!\S)[^\w\sÀ-ú“”"()\-–.,;:!?]\S?(?!\S)/g) || []).length; return s > 12 && s > .12 * t.split(/\s+/).length;
  }
  raiz.Separador = { separar, quebrada }; if (typeof module !== 'undefined') module.exports = raiz.Separador;
})(typeof window !== 'undefined' ? window : globalThis);
