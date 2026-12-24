# Banco de questões

Site estático com questões de vestibulares por matéria e tópico, simulados, montagem de provas e comparação entre provas.

Para publicar no GitHub Pages: Settings > Pages > Deploy from a branch > main > / (root).

As questões são de autoria das respectivas bancas, com links para as provas oficiais. Vetores de palavras derivados do spaCy pt_core_news_lg (CC BY-SA 4.0). Mammoth (BSD-2-Clause), PDF.js (Apache-2.0) e Sofia Sans (OFL).

O site abre com `dados/indice.json` e baixa `dados/partes/<prova>.json` quando precisa do texto de uma prova. Para juntar ao banco um `questoes.json` exportado pelo site, coloque-o em `dados/` e rode `python dividir.py`. Publique sempre a pasta `dados` inteira.
