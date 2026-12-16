#!/usr/bin/env bash
# Exporta cada diagrama TikZ de diagramas/fontes/ como PDF isolado em diagramas/exportados/.
# Uso (na pasta docs/documentacao-oficial): bash scripts/exportar-diagramas.sh
set -uo pipefail
cd "$(dirname "$0")/.."
mkdir -p build/diagramas diagramas/exportados
falhas=0
for fonte in diagramas/fontes/*.tex; do
  nome=$(basename "$fonte" .tex)
  cat > "build/diagramas/$nome.tex" <<EOF
\\documentclass[border=6pt]{standalone}
\\usepackage[T1]{fontenc}
\\usepackage[utf8]{inputenc}
\\usepackage{newtxtext,newtxmath}
\\usepackage{tikz}
\\usetikzlibrary{positioning,arrows.meta,shapes.geometric,shapes.misc,shapes.multipart,fit,backgrounds,calc,matrix}
\\providecommand{\\SingleSpacing}{}
\\input{configuracoes/tikz-estilos}
\\begin{document}
\\begin{minipage}{16cm}
\\input{$fonte}
\\end{minipage}
\\end{document}
EOF
  if pdflatex -interaction=nonstopmode -halt-on-error -output-directory=build/diagramas "build/diagramas/$nome.tex" > /dev/null 2>&1; then
    cp "build/diagramas/$nome.pdf" "diagramas/exportados/$nome.pdf"
    echo "ok  $nome"
  else
    echo "ERRO $nome (ver build/diagramas/$nome.log)"; falhas=$((falhas + 1))
  fi
done
exit $falhas
