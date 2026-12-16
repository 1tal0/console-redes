#!/usr/bin/env bash
# Compila a documentação oficial e copia o PDF final.
# Uso (na pasta docs/documentacao-oficial): bash scripts/compilar.sh [--limpar]
# Requisitos: TeX Live ou MiKTeX com abnTeX2, latexmk, pdflatex e bibtex.
set -uo pipefail
cd "$(dirname "$0")/.."
[ "${1:-}" = "--limpar" ] && rm -rf build

latexmk > build-saida.txt 2>&1
rc=$?
# Passagem final: o latexmk interrompe as repetições por causa do aviso conhecido; uma nova passagem resolve citações.
pdflatex -interaction=nonstopmode -file-line-error -output-directory=build main.tex >> build-saida.txt 2>&1
cp referencias.bib build/ && (cd build && bibtex main) >> build-saida.txt 2>&1
pdflatex -interaction=nonstopmode -file-line-error -output-directory=build main.tex >> build-saida.txt 2>&1
pdflatex -interaction=nonstopmode -file-line-error -output-directory=build main.tex >> build-saida.txt 2>&1

log=build/main.log
[ -f build/main.pdf ] || { echo "ERRO: build/main.pdf não foi gerado (latexmk rc=$rc). Ver build-saida.txt e $log."; exit 1; }

# Erros reais: linhas file:linha:erro, exceto o aviso conhecido da longtable com a classe abntex2/memoir
# ("ignored error: Infinite glue shrinkage found in box being split"), que não altera o PDF.
erros=$(grep -E '^[^ ]+\.tex:[0-9]+: ' "$log" | grep -v 'ignored error: Infinite glue' || true)
if [ -n "$erros" ]; then echo "ERROS DE COMPILAÇÃO:"; echo "$erros"; exit 1; fi

indefinidas=$(grep -cE 'LaTeX Warning: (Reference|Citation) .* undefined' "$log" || true)
if [ "$indefinidas" != "0" ]; then
  echo "AVISO: $indefinidas referência(s) ou citação(ões) indefinida(s):"
  grep -E 'LaTeX Warning: (Reference|Citation) .* undefined' "$log" | sort -u | head -20
fi

cp build/main.pdf Console-N2-Documentacao-Oficial.pdf
paginas=$(tr -d '\r\n' < "$log" | grep -oE '\(([0-9]+) pages' | tail -1 | grep -oE '[0-9]+')
echo "OK: Console-N2-Documentacao-Oficial.pdf ($paginas páginas)."
rm -f build-saida.txt
