"""Prepara a pasta dados para publicar.

O site abre só com dados/indice.json (leve) e baixa dados/partes/<prova>.json quando precisa do texto.
Este programa junta o que está em dados/questoes.json (o arquivo de "Exportar questões") ao banco dividido:
provas novas ganham a sua parte, questões mudadas substituem as antigas e as excluídas saem.

Uso, dentro da pasta do site:  python dividir.py
"""
import hashlib, json, os, re, sys

D = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), 'dados')
P = os.path.join(D, 'partes')
LEVES = ['id', 'materia', 'topico', 'serie', 'dificuldade', 'origem', 'ano', 'prova', 'numero', 'pagina', 'gabarito', 'tipo', 'revisar', 'motivo', 'opcoes', 'apoio']
OPC = ['tipo', 'revisar', 'motivo', 'opcoes', 'apoio']


def le(nome, padrao=None):
    try:
        with open(os.path.join(D, nome), encoding='utf-8') as f:
            return json.load(f)
    except FileNotFoundError:
        return padrao


def grava(nome, texto):
    tmp = os.path.join(D, nome + '.tmp')
    with open(tmp, 'w', encoding='utf-8', newline='\n') as f:
        f.write(texto)
    os.replace(tmp, os.path.join(D, nome))


js = lambda o: json.dumps(o, ensure_ascii=False, separators=(',', ':'))


def inteiro():
    """Remonta o banco completo: (questões por id, apoios)."""
    banco, apoios, ind = {}, le('apoios.json', {}), le('indice.json')
    for prova, _, origem, ano, linhas in (ind or {'partes': []})['partes']:
        d = le('partes/' + prova + '.json')
        apoios.update(d['a'])
        for n, t, numero, pagina, gabarito, alts, pal, *x in linhas:
            i = n[1:] if n[0] == '#' else prova + '-q' + n
            x = {k: v for k, v in (x[0] if x else {}).items() if k not in ('ruim', 'resp')}
            m, top = ind['topicos'][t]
            banco[i] = {'id': i, 'materia': m, 'topico': top, 'serie': None, 'dificuldade': None, 'origem': origem, 'ano': ano,
                        'prova': prova, 'numero': numero, 'pagina': pagina, 'gabarito': gabarito, **x, **d['q'][i]}
    soltas = {}
    for q in le('questoes.json', []):
        if q.get('excluida'):
            banco.pop(q['id'], None)
        elif q['id'] in banco:
            banco[q['id']] = q
        else:
            soltas[q['id']] = q
    return {**soltas, **banco}, apoios


def main():
    banco, apoios = inteiro()
    soltas, grupos = [], {}
    for q in banco.values():
        p = q.get('prova')
        if not p or p.startswith('modelo'):
            soltas.append(q)
        else:
            grupos.setdefault(p, []).append(q)
    topicos, ti, partes = [], {}, []
    os.makedirs(P, exist_ok=True)
    velhas = {n for n in os.listdir(P) if n.endswith('.json')}
    for p, l in grupos.items():
        # Questão com origem ou ano diferentes dos da prova fica avulsa
        o, a = l[0].get('origem'), l[0].get('ano')
        soltas += [q for q in l if (q.get('origem'), q.get('ano')) != (o, a)]
        l = [q for q in l if (q.get('origem'), q.get('ano')) == (o, a)]
        textos, ap, linhas = {}, {}, []
        for q in l:
            alts = q.get('alternativas') or []
            textos[q['id']] = {'enunciado': q['enunciado'], 'alternativas': alts, **{k: v for k, v in q.items() if k not in LEVES}}
            ap.update({k: apoios[k] for k in q.get('apoio') or [] if k in apoios})
            t = (q['materia'], q['topico'])
            if t not in ti:
                ti[t] = len(topicos)
                topicos.append(t)
            x = {k: q[k] for k in ['serie', 'dificuldade'] + OPC if q.get(k) is not None}
            if not q.get('recorte') and any('no PDF)' in z for z in alts):
                x['ruim'] = 1
            if q.get('resolucao') or q.get('respostaImg'):
                x['resp'] = 1
            i = q['id']
            linhas.append([i[len(p) + 2:] if i.startswith(p + '-q') else '#' + i, ti[t], q.get('numero'), q.get('pagina'), q.get('gabarito'),
                           len(alts), len(re.split(r'\s+', q['enunciado'] + ' ' + ' '.join(alts)))] + ([x] if x else []))
        s = js({'q': textos, 'a': ap})
        nome = p + '.json'
        if nome not in velhas or open(os.path.join(P, nome), encoding='utf-8').read() != s:
            grava('partes/' + nome, s)
        velhas.discard(nome)
        partes.append([p, hashlib.sha1(s.encode()).hexdigest()[:8], o, a, linhas])
    usados = {k for q in soltas for k in q.get('apoio') or []}
    grava('indice.json', js({'v': 1, 'topicos': topicos, 'partes': partes}))
    grava('apoios.json', js({k: v for k, v in apoios.items() if k in usados}))
    grava('questoes.json', '[\n' + ',\n'.join(js(q) for q in soltas) + '\n]\n')
    for n in velhas:
        os.remove(os.path.join(P, n))
    print(f'{len(banco)} questões: {len(soltas)} avulsas e {len(partes)} provas divididas.')


if __name__ == '__main__':
    main()
