# Revisão PMPE

App de revisão espaçada (D+1, D+7, D+30, D+60, D+120) com a Ordem do Dia do plano de estudos
para a prova de 2º Tenente QOPM da PMPE.

- O site publicado é a raiz deste repositório (GitHub Pages).
- `fonte/` guarda os cartões (`fonte/cartoes/`), o plano original e o `build.py`, que gera `index.html` e `data.json`.

Para atualizar: `python3 -I fonte/build.py --planilha Oficial_PMPE.xlsm --cadernos "pasta dos cadernos" --saida .`
