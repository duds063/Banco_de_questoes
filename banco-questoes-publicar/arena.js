/* Arena: transforma provas em fichas de personagem e compara duas delas.
   Só cálculo e HTML; não grava nada. Os critérios aparecem para o usuário em "Como os números são calculados". */
(function (raiz) {
  const AREAS = [['Matemática', 'Matemática'], ['Ciências da Natureza', 'Natureza'], ['Linguagens', 'Linguagens'], ['Ciências Humanas', 'Humanas']];
  const CLASSES = { 'Matemática': 'Estrategista', 'Ciências da Natureza': 'Alquimista', 'Linguagens': 'Bardo', 'Ciências Humanas': 'Cronista' };
  // Metade esquerda de cada chapéu e do corpo; a direita é espelhada
  const CHAPEU = {
    Estrategista: ['......kl', '...kkkmm', '..kmmmml', '..kmmmmm', '..kkkkkk'],
    Alquimista: ['.......k', '......km', '.....kma', '...kkmmm', '.kkkkkkk'],
    Bardo: ['........', '..kkkk..', '..kmmmkk', '.kmmmmal', '.kkkkkkk'],
    Cronista: ['........', '...kkkkk', '..kmlmaa', '..kmaaaa', '..kkkkkk'],
    Aventureiro: ['........', '....kkkk', '...khhhh', '..khhhhh', '..khhhhh'],
    Você: ['........', '..k..k.k', '..kakaka', '..kaaaaa', '..kkkkkk']
  };
  const CORPO = ['..ksssss', '..ksskss', '..ksssss', '...kssss', '..kmmmmm', '.kmmmall', '.kskmmal', '..kkmmmm', '...kddkk', '...kkk..'];
  const PALETA = { k: '#17323b', s: '#f3d3bd', d: '#6d5a5e' };
  const LADO = [{ m: '#7fb9c8', l: '#d3edf3', a: '#f6dc9a' }, { m: '#efaa98', l: '#fbe0d7', a: '#f6dc9a' }];
  // Opções de personalização; o que não for escolhido segue a classe da prova e o lado da arena
  const OPCOES = {
    roupa: { azul: ['Azul', '#7fb9c8', '#d3edf3'], coral: ['Coral', '#efaa98', '#fbe0d7'], verde: ['Verde', '#9ccbA4', '#def1e0'], lilas: ['Lilás', '#b9aedb', '#e8e3f6'], areia: ['Areia', '#d9c39a', '#f4ead3'], rosa: ['Rosa', '#e3a6be', '#f8dfe8'] },
    detalhe: { ouro: ['Ouro', '#f6dc9a'], prata: ['Prata', '#dfe9ec'], menta: ['Menta', '#b5e3cf'], vinho: ['Vinho', '#a85d6c'] },
    pele: { clara: ['Clara', '#f3d3bd'], dourada: ['Dourada', '#dfae86'], morena: ['Morena', '#b98058'], escura: ['Escura', '#7d5138'] },
    chapeu: { Estrategista: ['Estrategista'], Alquimista: ['Alquimista'], Bardo: ['Bardo'], Cronista: ['Cronista'], Aventureiro: ['Sem chapéu'], Você: ['Coroa'] },
    genero: { feminino: ['Feminino'], masculino: ['Masculino'] },
    cabelo: { curto: ['Curto'], social: ['Social'], topete: ['Topete'], degrade: ['Degradê'], espetado: ['Espetado'], moicano: ['Moicano'], raspado: ['Raspado'], dreads: ['Dreads'], chanel: ['Chanel'], longo: ['Longo'], cacheado: ['Cachos soltos'], cachoslongos: ['Cachos longos'], crespo: ['Black power'], trancas: ['Tranças'], rabo: ['Rabo de cavalo'], coque: ['Coque'], careca: ['Careca'] },
    corcabelo: { preto: ['Preto', '#2a2230'], castanho: ['Castanho', '#6b4636'], loiro: ['Loiro', '#e8c877'], ruivo: ['Ruivo', '#c4683f'], grisalho: ['Grisalho', '#c3ccd0'], azul: ['Azul', '#6f9fd8'], rosa: ['Rosa', '#e58fb1'], verde: ['Verde', '#7fbf9a'] },
    barba: { nenhuma: ['Sem barba'], bigode: ['Bigode'], cheia: ['Barba cheia'] },
    item: { nenhum: ['Nada'], espada: ['Espada'], cajado: ['Cajado'], livro: ['Livro'], escudo: ['Escudo'] }
  };
  // Cada peça do item: x, y, largura, altura, cor
  const ITENS = {
    espada: [[14, 5, 1, 6, '#e6f1f4'], [13, 11, 3, 1, 'a'], [14, 12, 1, 2, 'd']],
    cajado: [[14, 5, 1, 10, 'd'], [13, 3, 3, 2, 'l'], [14, 2, 1, 1, 'a']],
    livro: [[12, 10, 4, 4, 'k'], [13, 10, 3, 3, 'a'], [14, 11, 1, 1, 'k']],
    escudo: [[12, 9, 4, 4, 'k'], [13, 13, 2, 1, 'k'], [13, 10, 2, 3, 'l'], [13, 11, 2, 1, 'a']]
  };
  // Mechas sobre a cabeça: x, y, largura, altura, cor. "topo" só aparece sem chapéu
  const dos2 = l => l.flatMap(([x, y, w, h, c]) => [[x, y, w, h, c], [16 - x - w, y, w, h, c]]);
  const mistura = (a, b, p) => '#' + [1, 3, 5].map(i => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - p) + parseInt(b.slice(i, i + 2), 16) * p).toString(16).padStart(2, '0')).join('');
  // Cabelo com o dobro da definição: 32 pontos de largura (metade espelhada). Tons de 1 (sombra) a 5 (brilho)
  const mapaHD = (y0, l) => { const p = l.flatMap((h, y) => { const t = h + [...h].reverse().join(''), o = []; for (let x = 0; x < 32;) { let n = 1; while (t[x + n] === t[x]) n++; if (t[x] !== '.') o.push([x / 2, (y0 + y) / 2, n / 2, .5, t[x]]); x += n; } return o; }); return { base: p.filter(c => c[1] >= 5), topo: p.filter(c => c[1] < 5) }; };
  const CACHOS = ['........22222222', '........22223333', '......2223344332', '......2233554332', '....222345333331', '....223454333331', '...1223343332222', '...223433322....', '...2234422......', '..34234423......', '.354234233......', '..3332243.......', '..333223........', '...12233........', '..2234312.......', '..34531123......', '.354332233......'];
  const CABELOS = {
    curto: { base: dos2([[3, 5, 2, 1]]) },
    chanel: { base: [...dos2([[1, 5, 2, 4], [3, 5, 1, 1]]), [4, 5, 4, 1]] },
    longo: { base: dos2([[1, 5, 2, 7], [3, 5, 2, 1], [3, 8, 1, 3]]) },
    cacheado: mapaHD(2, [...CACHOS, '..333124........', '....1123........', '....223.........', '....34..........']),
    cachoslongos: mapaHD(2, [...CACHOS, '..3331243.......', '...31123........', '...12233........', '..2234312.......', '..3453112.......', '..5433.23.......', '...331..........', '.....12.........']),
    // r é o tom de cabelo raspado, e é o de brilho
    social: { base: [...dos2([[3, 5, 1, 2]]), [7, 5, 5, 1]], topo: [[6, 1, 6, 1], [5, 2, 1, 3, 'r'], [7, 2, 4, 1, 'e'], [10, 3, 2, 1, 'e']] },
    topete: { base: dos2([[3, 5, 1, 1, 'r']]), topo: [[5, 0, 7, 1], [4, 1, 9, 1], [4, 2, 9, 1], [6, 1, 4, 1, 'e'], [8, 2, 3, 1, 'e'], ...dos2([[3, 3, 1, 2, 'r'], [4, 4, 1, 1, 'r']])] },
    degrade: { base: dos2([[3, 5, 1, 2, 'r']]), topo: [[4, 1, 8, 1], [5, 2, 2, 1, 'e'], [9, 2, 2, 1, 'e'], ...dos2([[3, 3, 2, 2, 'r']])] },
    espetado: { base: dos2([[4, 5, 1, 1], [6, 5, 1, 1], [3, 5, 1, 1]]), topo: [[3, 1, 10, 1], ...dos2([[3, 0, 1, 1], [5, 0, 1, 1], [7, 0, 1, 1], [3, 2, 1, 1], [5, 2, 1, 2, 'e'], [7, 2, 1, 1, 'e']])] },
    moicano: { base: [[7, 5, 2, 1], ...dos2([[3, 5, 1, 1, 'r']])], topo: [...dos2([[4, 2, 2, 1, 'r'], [3, 3, 3, 2, 'r']]), [6, 0, 4, 5], [7, 0, 2, 4, 'e']] },
    raspado: { base: dos2([[3, 5, 1, 1, 'r']]), topo: [[4, 2, 8, 1, 'r'], [3, 3, 10, 2, 'r']] },
    dreads: { base: dos2([[1, 5, 1, 5], [2, 5, 1, 4, 'e'], [3, 5, 1, 3], [5, 5, 1, 1, 'e'], [4, 5, 1, 1], [1, 10, 1, 1, 'a']]), topo: [[4, 1, 8, 1], [6, 0, 4, 1], ...dos2([[1, 4, 2, 1], [2, 3, 1, 1], [5, 1, 1, 4, 'e'], [7, 0, 1, 5, 'e']])] },
    crespo: { base: dos2([[0, 4, 3, 4], [1, 8, 2, 1], [3, 5, 1, 1]]), topo: [[3, 0, 10, 2], [1, 1, 14, 2], [0, 2, 16, 3]] },
    trancas: { base: dos2([[1, 5, 2, 2], [1, 7, 1, 1], [1, 8, 2, 2], [1, 10, 1, 1], [1, 11, 2, 1, 'a'], [3, 5, 3, 1]]) },
    rabo: { base: [...dos2([[3, 5, 1, 1]]), [1, 4, 2, 2, 'a'], [0, 5, 2, 5], [1, 10, 1, 1], [4, 5, 3, 1]] },
    coque: { base: [...dos2([[3, 5, 1, 1]]), [1, 7, 2, 2]], topo: [[6, 0, 4, 2], [6, 2, 4, 1, 'a']] },
    careca: { base: [] }
  };
  // O gênero muda o título da classe e o corte da roupa; cabelo, cores e chapéu são livres
  const TITULOS = { feminino: { Bardo: 'Barda', Aventureiro: 'Aventureira' } };
  const titulo = (classe, v) => TITULOS[v?.genero]?.[classe] || classe;
  const TRACOS = {
    feminino: [[4, 5, 1, 1, 'k'], [11, 5, 1, 1, 'k'], [3, 13, 10, 1, 'm'], [2, 13, 1, 1, 'k'], [13, 13, 1, 1, 'k'], [3, 12, 10, 1, 'a']],
    masculino: [[4, 5, 2, 1, 'h'], [10, 5, 2, 1, 'h']]
  };
  const BARBAS = { bigode: [[6, 7, 4, 1]], cheia: [[3, 7, 2, 1], [11, 7, 2, 1], [4, 8, 8, 1], [5, 9, 6, 1], [6, 7, 4, 1], [7, 8, 2, 1, 's']] };
  const tem = (k, v) => Object.hasOwn(OPCOES[k], v || '') ? OPCOES[k][v] : null;
  function sprite(classe, lado, visual = {}) {
    const cor = { ...PALETA, ...LADO[lado] }, roupa = tem('roupa', visual.roupa), det = tem('detalhe', visual.detalhe), pele = tem('pele', visual.pele);
    if (roupa) { cor.m = roupa[1]; cor.l = roupa[2]; } if (det) cor.a = det[1]; if (pele) cor.s = pele[1];
    const estilo = tem('cabelo', visual.cabelo) ? visual.cabelo : 'curto'; cor.h = (tem('corcabelo', visual.corcabelo) || OPCOES.corcabelo.castanho)[1]; cor.e = mistura(cor.h, '#ffe9cc', .24); cor.u = mistura(cor.h, '#17202b', .32); cor.r = mistura(cor.h, cor.s, .55);
    cor[1] = mistura(cor.h, '#17202b', .5); cor[2] = mistura(cor.h, '#17202b', .24); cor[3] = cor.h; cor[4] = mistura(cor.h, '#ffdfb8', .22); cor[5] = mistura(cor.h, '#fff0d8', .44);
    const chapeu = tem('chapeu', visual.chapeu) ? visual.chapeu : classe;
    const desenha = l => l.map(([x, y, w, h, c = 'h']) => `<rect x="${x}" y="${y}" width="${w + .03}" height="${h + .03}" fill="${cor[c] || c}"/>`).join('');
    const item = tem('item', visual.item) ? desenha(ITENS[visual.item] || []) : '', nu = chapeu === 'Aventureiro', cab = CABELOS[estilo];
    const cabelo = desenha(cab.base) + (nu && cab.topo ? desenha(cab.topo) : ''), tracos = desenha(tem('genero', visual.genero) ? TRACOS[visual.genero] : []);
    let r = '';
    const corpo = [...CHAPEU[chapeu], ...CORPO].map(h => nu && estilo === 'careca' ? h.replaceAll('h', 's') : h);
    corpo.forEach((h, y) => { const linha = h + [...h].reverse().join(''); for (let x = 0; x < 16;) { const c = linha[x]; let n = 1; while (linha[x + n] === c) n++; if (cor[c]) r += `<rect x="${x}" y="${y}" width="${n + .03}" height="1.03" fill="${cor[c]}"/>`; x += n; } });
    return `<svg class="sprite" viewBox="0 0 16 16" role="img" aria-label="Personagem da classe ${titulo(classe, visual)}" shape-rendering="crispEdges"><ellipse cx="8" cy="14.9" rx="6.4" ry="1" fill="#0b222966"/>${r}${desenha(Object.hasOwn(BARBAS, visual.barba || '') ? BARBAS[visual.barba] : [])}${cabelo}${tracos}${item}</svg>`;
  }

  const palavras = q => q._?.pal ?? (q.enunciado + ' ' + q.alternativas.join(' ')).split(/\s+/).length;
  const contar = (l, k) => { const m = new Map(); l.forEach(x => { const c = k(x); if (c) m.set(c, (m.get(c) || 0) + 1); }); return m; };

  function ficha({ nome, qs, provas, materias, chave = q => q.prova }) {
    const clas = qs.filter(q => q.materia), n = clas.length || 1;
    const area = Object.fromEntries(materias.map(m => [m.id, m.area]));
    const pm = contar(clas, q => q.materia), pa = contar(clas, q => area[q.materia]);
    const totalTop = materias.reduce((s, m) => s + m.topicos.length, 0), pt = contar(clas, q => q.topico && q.materia + '|' + q.topico);
    const med = qs.length ? qs.reduce((s, q) => s + palavras(q), 0) / qs.length : 0;
    const comDif = qs.filter(q => q.dificuldade);
    const folego = Math.min(100, med / 1.5), variedade = pt.size / totalTop * 100;
    const dif = comDif.length >= qs.length / 2 && qs.length ? (comDif.reduce((s, q) => s + q.dificuldade, 0) / comDif.length - 1) * 50 : null;
    const nivel = Math.max(1, Math.min(99, Math.round(dif === null ? folego * .55 + variedade * .45 : folego * .4 + variedade * .3 + dif * .3)));
    const fa = AREAS.map(([a]) => (pa.get(a) || 0) / n * 100), maior = Math.max(...fa);
    const classe = maior >= 34 ? CLASSES[AREAS[fa.indexOf(maior)][0]] : 'Aventureiro';
    const porTopico = [...pt].sort((x, y) => y[1] - x[1]).map(([k, v]) => { const [m, t] = k.split('|'); return { m, t, n: v, provas: new Set(clas.filter(q => q.materia === m && q.topico === t).map(chave)).size }; });
    // Tendência: metade mais recente das provas contra a metade mais antiga
    let alta = [];
    const datadas = provas.filter(p => p.ano).sort((x, y) => x.ano - y.ano), anos = [...new Set(datadas.map(p => p.ano))];
    if (anos.length >= 4) {
      const corte = anos[Math.floor(anos.length / 2)], ano = Object.fromEntries(datadas.map(p => [p.id, p.ano]));
      const v = clas.filter(q => ano[chave(q)] < corte), r = clas.filter(q => ano[chave(q)] >= corte);
      const cv = contar(v, q => q.topico && q.materia + '|' + q.topico), cr = contar(r, q => q.topico && q.materia + '|' + q.topico);
      alta = [...cr].map(([k, x]) => ({ m: k.split('|')[0], t: k.split('|')[1], de: (cv.get(k) || 0) / (v.length || 1) * 100, para: x / r.length * 100 })).filter(x => x.para - x.de >= 1).sort((x, y) => (y.para - y.de) - (x.para - x.de)).slice(0, 4);
      alta.corte = corte;
    }
    return { nome, qs, provas, n: qs.length, classe, nivel, med, folego, variedade, dif, topicos: pt.size, totalTop, area: fa, peso: Object.fromEntries(materias.map(m => [m.id, (pm.get(m.id) || 0) / n * 100])), quantas: pm, porTopico, alta, incertas: qs.filter(q => q.revisar || (!q.materia && !q.topico)).length };
  }

  function voce({ banco, resp, materias }) {
    const r = banco.filter(q => resp[q.id]), ac = {}, pt = l => l.reduce((n, q) => n + (resp[q.id].ok ? 1 : resp[q.id].parcial ? .5 : 0), 0);
    materias.forEach(m => { const l = r.filter(q => q.materia === m.id); if (l.length) ac[m.id] = { n: l.length, p: pt(l) / l.length * 100, t: Object.fromEntries(m.topicos.map(t => { const x = l.filter(q => q.topico === t.nome); return [t.nome, x.length ? pt(x) / x.length * 100 : null]; })) }; });
    const ok = pt(r);
    return { nome: 'Você', voce: true, n: r.length, ok, ac, classe: 'Você', nivel: 1 + Math.floor(Math.sqrt(ok)) };
  }

  const pc = v => (v < 10 && v % 1 ? v.toFixed(1).replace('.', ',') : Math.round(v)) + '%';
  // Teia com um eixo por matéria; va e vb vão de 0 a 100
  function radar(materias, va, vb, na, nb, esc) {
    const N = materias.length, R = 122, C = [210, 160], pt = (i, v) => { const t = -Math.PI / 2 + i * 2 * Math.PI / N; return [C[0] + Math.cos(t) * R * v / 100, C[1] + Math.sin(t) * R * v / 100]; };
    const f = p => p.map(x => x.toFixed(1)).join(), poli = v => materias.map((m, i) => f(pt(i, Math.max(2, v(m))))).join(' ');
    return `<svg class="radar" viewBox="0 0 420 320" role="img" aria-label="Atributos por matéria: ${esc(na)} e ${esc(nb)}">${[25, 50, 75, 100].map(v => `<polygon points="${materias.map((_, i) => f(pt(i, v))).join(' ')}" class="grade"/>`).join('')}
${materias.map((_, i) => { const [x, y] = pt(i, 100); return `<line x1="${C[0]}" y1="${C[1]}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" class="grade"/>`; }).join('')}
<polygon points="${poli(va)}" class="pa"/><polygon points="${poli(vb)}" class="pb"/>
${materias.map((m, i) => { const [x, y] = pt(i, 109), d = x - C[0]; return `<text x="${x.toFixed(1)}" y="${(y + (y < C[1] - 100 ? 0 : y > C[1] + 100 ? 9 : 5)).toFixed(1)}" text-anchor="${Math.abs(d) < 8 ? 'middle' : d > 0 ? 'start' : 'end'}">${esc(m.nome)}</text>`; }).join('')}</svg>
<p class="chave"><span class="ka">${esc(na)}</span><span class="kb">${esc(nb)}</span></p>`;
  }

  function lutador(f, lado, esc) {
    const linhas = f.voce ? [['Respondidas', f.n], ['Acertos', f.ok.toLocaleString('pt-BR')], ['Matérias treinadas', Object.keys(f.ac).length]]
      : [[f.provas.length > 1 ? 'Edições' : 'Questões', f.provas.length > 1 ? `${f.provas.length} (${f.n} questões)` : f.n], ['Fôlego', `${Math.round(f.med)} palavras por questão`], ['Variedade', `${f.topicos} de ${f.totalTop} tópicos`]];
    return `<div class="lut l${lado}">${sprite(f.classe, lado, f.visual)}<div><h2>${esc(f.nome)}</h2><p class="classe">${f.voce ? 'Desafiante' : titulo(f.classe, f.visual)}, nível ${f.nivel}</p><dl>${linhas.map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join('')}</dl><button class="b vestir" id="vestir-${lado}" data-a="personalizar" data-l="${lado ? 'b' : 'a'}" aria-label="Personalizar ${esc(f.nome)}">Personalizar</button></div></div>`;
  }

  const golpes = (f, lado, esc, nomeMat) => `<section class="golpes l${lado}"><h3>Golpes mais usados: ${esc(f.nome)}</h3>${f.porTopico.slice(0, 6).map(t => `<button data-a="treinar" data-m="${esc(t.m)}" data-t="${esc(t.t)}"><span><b>${esc(t.t)}</b>${esc(nomeMat(t.m))}</span><span>${t.n} ${t.n === 1 ? 'questão' : 'questões'}${f.provas.length > 1 ? `<br>em ${t.provas} de ${f.provas.length} edições` : ''}</span></button>`).join('') || '<p>Nenhuma questão classificada.</p>'}
${f.alta.length ? `<h3>Em alta desde ${f.alta.corte}</h3><ul>${f.alta.map(t => `<li><b>${esc(t.t)}</b>: de ${pc(t.de)} para ${pc(t.para)} das questões</li>`).join('')}</ul>` : ''}</section>`;

  function oficina(f, lado, esc) {
    const v = f.visual || {};
    const grupo = (k, titulo, miolo) => `<div class="grupo" role="group" aria-label="${titulo}"><h3>${titulo}</h3><div class="ops">${Object.entries(OPCOES[k]).map(([id, o]) => miolo(id, o, `id="v-${k}-${id}" data-a="visual" data-k="${k}" data-v="${id}" aria-pressed="${(v[k] || { chapeu: f.classe, item: 'nenhum', cabelo: 'curto', corcabelo: 'castanho', barba: 'nenhuma' }[k]) === id}"`)).join('')}</div></div>`;
    const cores = (k, t) => grupo(k, t, (id, o, at) => `<button class="cor" ${at} aria-label="${o[0]}" title="${o[0]}"><i style="background:${o[1]}"></i></button>`);
    const pecas = (k, t) => grupo(k, t, (id, o, at) => `<button class="peca" ${at}>${sprite(f.classe, lado, { ...v, [k]: id })}<span>${o[0]}</span></button>`);
    return `<section class="painel oficina" aria-label="Personalizar personagem"><h2>Personalizar ${esc(f.original)}</h2><label>Nome do personagem<input id="v-nome" maxlength="28" value="${esc(v.nome)}" placeholder="${esc(f.original)}"></label>
${pecas('genero', 'Gênero')}${pecas('cabelo', 'Cabelo')}${cores('corcabelo', 'Cor do cabelo e da barba')}${pecas('barba', 'Barba')}${pecas('chapeu', 'Chapéu')}${pecas('item', 'Na mão')}<div class="cores">${cores('roupa', 'Roupa')}${cores('detalhe', 'Detalhes')}${cores('pele', 'Pele')}</div>
<div class="acoes"><button class="b p" data-a="fechar-oficina">Pronto</button><button class="lk" data-a="visual-original">Voltar ao original</button></div><p class="nota">Tudo fica salvo neste navegador, sem login.</p></section>`;
  }

  function comparar(a, b, { esc, materias, nomeMat, editar }) {
    const linha = (nome, va, vb, ra, rb) => `<span class="n">${ra}</span><span class="t ta"><i style="width:${va}%"></i></span><b>${esc(nome)}</b><span class="t tb"><i style="width:${vb}%"></i></span><span class="n">${rb}</span>`;
    // Árvore: cada matéria abre nos seus tópicos. v(m) e w(m) dão o valor da matéria; com o segundo argumento, o do tópico
    const arvore = (v, w, ev, ew, rw) => materias.map(m => { const mt = Math.max(...m.topicos.flatMap(t => [v(m, t.nome) || 0, ew === 100 ? 0 : w(m, t.nome) || 0]), .01);
      return `<details class="ramo"><summary class="vs">${linha(m.nome, v(m) / ev * 100, (w(m) || 0) / ew * 100, pc(v(m)), rw(w(m)))}</summary><div class="folhas">${m.topicos.map(t => `<div class="vs">${linha(t.nome, v(m, t.nome) / mt * 100, (w(m, t.nome) || 0) / (ew === 100 ? 100 : mt) * 100, pc(v(m, t.nome)), rw(w(m, t.nome)))}</div>`).join('')}</div></details>`; }).join('');
    const pesoDe = f => { const tot = f.porTopico.reduce((x, t) => x + t.n, 0) || 1, k = new Map(f.porTopico.map(t => [t.m + '|' + t.t, t.n / tot * 100])); return (m, t) => t === undefined ? f.peso[m.id] : k.get(m.id + '|' + t) || 0; };
    let veredito, meio;
    if (b.voce) {
      const cob = materias.filter(m => b.ac[m.id]).reduce((s, m) => s + a.peso[m.id], 0);
      const prev = cob ? materias.reduce((s, m) => s + (b.ac[m.id] ? a.peso[m.id] * b.ac[m.id].p / 100 : 0), 0) / cob * 100 : null;
      const missoes = materias.filter(m => a.peso[m.id]).map(m => ({ m, d: a.peso[m.id] * (1 - (b.ac[m.id]?.p ?? 0) / 100) })).sort((x, y) => y.d - x.d).slice(0, 3);
      const max = Math.max(...materias.map(m => a.peso[m.id]), 1);
      veredito = prev === null ? 'Responda algumas questões para medir sua força contra esta prova.' : `Mantendo seu aproveitamento, você acertaria cerca de ${Math.round(prev)}% desta prova.${b.n < 30 ? ' Ainda é uma amostra pequena: responda mais questões para confiar no número.' : ''}`;
      meio = `${prev === null ? '' : `<div class="vida" role="img" aria-label="Dano previsto: ${Math.round(prev)}%"><i style="width:${prev}%"></i></div><p class="nota">Estimativa simples: seu acerto em cada matéria vezes o peso dela na prova. Cobre ${Math.round(cob)}% da prova; o resto são matérias que você ainda não treinou.</p>`}
<h2>Próximas missões</h2><div class="missoes">${missoes.map(x => `<button class="b" data-a="treinar" data-m="${x.m.id}" data-t="">Treinar ${esc(x.m.nome)}</button>`).join('')}</div>
<div class="duelo"><div><h2>Atributos</h2>${radar(materias, m => a.peso[m.id] / max * 100, m => b.ac[m.id]?.p || 0, a.nome + ': peso na prova', b.nome + ': acerto', esc)}</div><div class="meu"><h2>Árvore de atributos</h2><p class="nota">Peso na prova à esquerda, seu acerto à direita. Toque em uma matéria para ver os tópicos.</p>${arvore(pesoDe(a), (m, t) => t === undefined ? b.ac[m.id]?.p ?? null : b.ac[m.id]?.t[t] ?? null, max, 100, x => x === null ? 'sem dados' : pc(x))}</div></div>${golpes(a, 0, esc, nomeMat)}`;
    } else {
      const difs = materias.map(m => ({ m, d: a.peso[m.id] - b.peso[m.id] })), pa = difs.reduce((x, y) => y.d > x.d ? y : x), pb = difs.reduce((x, y) => y.d < x.d ? y : x), max = Math.max(...materias.flatMap(m => [a.peso[m.id], b.peso[m.id]]), 1);
      const frases = [];
      if (pa.d >= 2) frases.push(`${a.nome} bate mais forte em ${pa.m.nome} (${pc(a.peso[pa.m.id])} contra ${pc(b.peso[pa.m.id])}).`);
      if (pb.d <= -2) frases.push(`${b.nome} pesa mais em ${pb.m.nome} (${pc(b.peso[pb.m.id])} contra ${pc(a.peso[pb.m.id])}).`);
      const fr = a.med / (b.med || 1); if (fr > 1.15 || fr < .87) frases.push(`${fr > 1 ? a.nome : b.nome} exige mais leitura por questão.`);
      veredito = frases.join(' ') || 'Confronto equilibrado: as duas distribuem as matérias de forma parecida.';
      const comum = a.porTopico.filter(t => b.porTopico.some(u => u.m === t.m && u.t === t.t)).slice(0, 5);
      meio = `<div class="duelo"><div><h2>Atributos</h2>${radar(materias, m => a.peso[m.id] / max * 100, m => b.peso[m.id] / max * 100, a.nome, b.nome, esc)}</div><div><h2>Árvore de atributos</h2><p class="nota">Peso de cada matéria. Toque em uma para ver os tópicos.</p>${arvore(pesoDe(a), pesoDe(b), max, max, pc)}</div></div>
<div class="duelo">${golpes(a, 0, esc, nomeMat)}${golpes(b, 1, esc, nomeMat)}</div>${comum.length ? `<p class="comum"><b>Cai nas duas:</b> ${comum.map(t => esc(t.t)).join(', ')}.</p>` : ''}`;
    }
    const inc = [a, b].filter(f => !f.voce && f.incertas).map(f => `${esc(f.nome)}: ${f.incertas} de ${f.n}`);
    return `<div class="palco">${lutador(a, 0, esc)}<span class="x" aria-hidden="true">×</span>${lutador(b, 1, esc)}<p class="veredito">${esc(veredito)}</p></div>${editar ? oficina(editar === 'a' ? a : b, editar === 'a' ? 0 : 1, esc) : ''}
${inc.length ? `<p class="nota" style="margin-top:14px">Questões com classificação a revisar, que podem distorcer a análise. ${inc.join('; ')}.</p>` : ''}${meio}
<details><summary>Como os números são calculados</summary><p><b>Peso:</b> parte das questões classificadas em cada matéria. No gráfico de atributos, a borda corresponde à matéria de maior peso na comparação. Contra você, o seu lado mostra o acerto, e a borda é 100%.</p><p><b>Fôlego:</b> média de palavras por questão; 150 ou mais valem 100 pontos.</p><p><b>Variedade:</b> parte dos tópicos do banco que aparece na prova.</p><p><b>Nível da prova:</b> 55% fôlego e 45% variedade. Quando ao menos metade das questões tem dificuldade cadastrada, passa a 40% fôlego, 30% variedade e 30% dificuldade. É uma medida deste site, não uma nota oficial da banca.</p><p><b>Classe:</b> área com mais questões. Abaixo de 34%, a prova é Aventureira.</p><p><b>Seu nível:</b> 1 mais a raiz quadrada dos seus acertos.</p></details>`;
  }
  raiz.Arena = { sprite, ficha, voce, comparar };
})(window);
