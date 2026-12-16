# Documentação acadêmica e técnica oficial do Console N2

Documento definitivo do projeto final de Redes de Computadores II (Bacharelado em Engenharia de Software, IFCE
*Campus* Acopiara, 2026), escrito em LaTeX com a classe abnTeX2 e compilado em PDF.

- **PDF:** [Console-N2-Documentacao-Oficial.pdf](Console-N2-Documentacao-Oficial.pdf)
- **Fonte principal:** [main.tex](main.tex)
- **Verificação:** [RELATORIO-VERIFICACAO.md](RELATORIO-VERIFICACAO.md)
- **Inventário de evidências:** [evidencias/inventario.csv](evidencias/inventario.csv) ([descrição](evidencias/README.md))

## Versão documentada

| Item | Valor |
|---|---|
| Software avaliado | tag `entrega-final-n2`, commit `0388f7b517f023883f0a6ccb2e3a7bd59dadb1cd` |
| Imagem-base | `BASE-LINUX-v1`, snapshot v1.3.0, SHA-256 `483A9CE110D51D4A9870E518A702A1F47FC0C3F2BD59BD613F0AFFB9FE384166` |
| Esta documentação | produzida em 16/12/2026, em commit posterior à tag; não altera o código avaliado nem a versão implantada |

## Organização

| Caminho | Conteúdo |
|---|---|
| `main.tex` | documento principal: elementos pré-textuais, 24 capítulos em 6 partes, 16 apêndices e 3 anexos |
| `configuracoes/` | pacotes (`preambulo.tex`), metadados, comandos, estilos e estilos dos diagramas |
| `pre-textuais/` | capa, folha de rosto, resumo, *abstract* e listas |
| `capitulos/` | um arquivo por capítulo (`01-introducao.tex` a `24-conclusao.tex`) |
| `apendices/` | apêndices A a P; `apendices/gerados/` é produzido por scripts a partir de `docs/` e do Git |
| `anexos/` | documentos de terceiros (roteiros de avaliação do professor e aprovação do serviço exclusivo) |
| `figuras/historico/` | capturas originais dos relatórios da N1.1 e da N1.2 |
| `figuras/experimentos/` | gráficos gerados a partir dos dados brutos das evidências |
| `figuras/institucionais/` | logo do IFCE (`logo-ifce.png` ou `.pdf`), quando fornecido |
| `diagramas/fontes/` e `diagramas/exportados/` | diagramas TikZ editáveis e os PDFs exportados |
| `tabelas/` | tabelas geradas a partir dos dados |
| `evidencias/` | inventário das evidências e esquema do banco (sem dados) |
| `scripts/` | compilação, geração de apêndices, gráficos, inventário e verificação |

As capturas de tela do console são referenciadas diretamente de `docs/evidencias/` (caminhos relativos
`../evidencias/...`), sem duplicar arquivos.

## Como compilar

Requisitos: MiKTeX ou TeX Live com abnTeX2, `latexmk`, `pdflatex`, `bibtex` e Perl (usado pelo `latexmk`). Pacotes
ausentes são instalados automaticamente pelo MiKTeX se a instalação automática estiver habilitada.

```bash
# Linux, macOS ou Git Bash, na pasta docs/documentacao-oficial
bash scripts/compilar.sh            # gera build/ e copia o PDF final
bash scripts/compilar.sh --limpar   # recompila do zero
```

```powershell
# Windows PowerShell
.\scripts\compilar.ps1
```

O `latexmk` registra um aviso conhecido da combinação `longtable` com a classe abnTeX2/memoir ("ignored error:
Infinite glue shrinkage found in box being split"), que não altera o PDF. Os scripts aceitam somente esse aviso e
falham com qualquer outro erro; por isso executam explicitamente uma passagem do BibTeX e duas do `pdflatex`.

## Regenerar o conteúdo derivado (Python 3)

```bash
python3 scripts/md-para-tex.py --lote      # apêndices a partir dos Markdown de docs/
python3 scripts/gerar-dicionario.py        # dicionário de dados a partir do esquema real
python3 scripts/gerar-inventario.py        # histórico de commits e inventário de evidências
python3 scripts/gerar-graficos.py          # gráficos e tabela do experimento (requer matplotlib)
bash scripts/exportar-diagramas.sh         # PDFs isolados dos diagramas TikZ
python3 scripts/verificar-documentacao.py  # verificação automatizada (requer PyMuPDF); atualiza o relatório
```

`scripts/pcap-estatisticas.py` conta pacotes por protocolo em um PCAP sem ler a carga útil; os PCAP da N1.2 não são
versionados, porque podem conter credenciais em texto claro.

## Manutenção

- Texto dos capítulos: editar `capitulos/*.tex`. Comandos úteis: `\arq{caminho}` e `\comando{comando}` (monoespaçados,
  com quebra de linha), `\hash{...}` para hashes longos, `\fonte{...}` abaixo de figuras e tabelas.
- Conteúdo gerado (`apendices/gerados/`, `tabelas/`, `figuras/experimentos/`, dicionário de dados): não editar à mão;
  alterar a fonte e regenerar.
- Arquivos temporários de compilação ficam em `build/`, ignorado pelo Git.
