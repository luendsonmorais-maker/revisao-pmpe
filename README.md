# Revisão PMPE

App de revisão espaçada para a prova de 2º Tenente QOPM da PMPE (banca AOCP).

- Cada cartão segue o calendário D+1, D+7, D+30, D+60, D+120 e D+240, contado da data do estudo. Errou, ele recomeça no dia seguinte.
- A revisão do dia é agrupada por disciplina e assunto, com limite de cerca de 30 cartões; os atrasados são distribuídos nos dias seguintes.
- Treino rápido: 10 cartões aleatórios, com filtro por disciplina ou só os errados.
- O progresso fica no aparelho; o backup gera um texto para guardar e restaurar.

O site publicado é a raiz da branch `site` (GitHub Pages). `fonte/` guarda os cartões (`fonte/cartoes/`), o modelo da página (`app.html`, `app.js`) e o `build.py`, que gera `index.html` e `data.json` a partir da planilha e dos cadernos de erros:

    python3 -I fonte/build.py --planilha "Oficial PMPE.xlsm" --cadernos "pasta dos cadernos" --saida .
