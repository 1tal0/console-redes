#!/usr/bin/env python3
"""Gera o histórico de commits (apêndice L) e o inventário de evidências (apêndice O e evidencias/inventario.csv).

Fontes: `git log` do repositório e a árvore docs/evidencias/ (somente leitura).
Uso: python3 scripts/gerar-inventario.py [--ate <commit>]   (padrão: entrega-final-n2)
"""
import csv
import pathlib
import subprocess
import sys

BS = chr(92)
BASE = pathlib.Path(__file__).resolve().parent.parent
REPO = BASE.parent.parent
EVID = REPO / 'docs' / 'evidencias'
ESPECIAIS = {'&': BS + '&', '%': BS + '%', '$': BS + '$', '#': BS + '#', '_': BS + '_', '{': BS + '{', '}': BS + '}',
             '~': BS + 'textasciitilde{}', '^': BS + 'textasciicircum{}', BS: BS + 'textbackslash{}',
             '—': '---', '–': '--', '→': '$' + BS + 'rightarrow$', '×': '$' + BS + 'times$', '≥': '$' + BS + 'geq$',
             '≤': '$' + BS + 'leq$', '…': BS + 'ldots{}'}


def esc(t):
    return ''.join(ESPECIAIS.get(c, c if ord(c) <= 0x24F else '?') for c in t)


ate = sys.argv[sys.argv.index('--ate') + 1] if '--ate' in sys.argv else 'entrega-final-n2'
log = subprocess.run(['git', '-C', str(REPO), 'log', '--reverse', '--date=short', '--format=%ad%x09%h%x09%s', ate],
                     capture_output=True, text=True, encoding='utf-8', check=True).stdout.strip().splitlines()
L = ['% Gerado por scripts/gerar-inventario.py a partir de git log ' + ate + '. Não editar à mão.',
     '{' + BS + 'SingleSpacing' + BS + 'scriptsize',
     BS + 'begin{longtable}{r l l >{' + BS + 'raggedright' + BS + 'arraybackslash}p{10.6cm}}',
     BS + 'toprule ' + BS + 'textbf{N.} & ' + BS + 'textbf{Data} & ' + BS + 'textbf{Commit} & ' + BS + 'textbf{Mensagem} '
     + BS + BS + ' ' + BS + 'midrule ' + BS + 'endfirsthead',
     BS + 'toprule ' + BS + 'textbf{N.} & ' + BS + 'textbf{Data} & ' + BS + 'textbf{Commit} & ' + BS + 'textbf{Mensagem} '
     + BS + BS + ' ' + BS + 'midrule ' + BS + 'endhead', BS + 'bottomrule ' + BS + 'endlastfoot']
for n, linha in enumerate(log, 1):
    data, h, msg = linha.split('\t', 2)
    L.append(f'{n} & {data} & ' + BS + 'texttt{' + h + '} & ' + esc(msg) + ' ' + BS + BS)
L.append(BS + 'end{longtable}}')
(BASE / 'apendices' / 'gerados').mkdir(parents=True, exist_ok=True)
(BASE / 'apendices' / 'gerados' / 'historico.tex').write_text('\n'.join(L) + '\n', encoding='utf-8')

# ---------------- Inventário de evidências ----------------
TIPOS = {'.png': 'captura de tela', '.jpg': 'captura de tela', '.jpeg': 'captura de tela', '.md': 'relatório',
         '.json': 'saída estruturada', '.csv': 'dados brutos', '.txt': 'saída de comando', '.log': 'registro (log)',
         '.jsonl': 'registro do agente (JSONL)', '.sql': 'esquema de banco'}
rastreados = set(subprocess.run(['git', '-C', str(REPO), 'ls-files', 'docs/evidencias'], capture_output=True, text=True,
                                encoding='utf-8').stdout.split('\n'))
linhas = []
for arq in sorted(EVID.rglob('*')):
    if not arq.is_file():
        continue
    rel = arq.relative_to(REPO).as_posix()
    tema = arq.relative_to(EVID).parts[0]
    linhas.append({'id': f'EV-{len(linhas) + 1:03d}', 'tema': tema, 'caminho': rel,
                   'tipo': TIPOS.get(arq.suffix.lower(), arq.suffix.lower() or 'arquivo'),
                   'bytes': arq.stat().st_size, 'versionado': 'sim' if rel in rastreados else 'não'})
with open(BASE / 'evidencias' / 'inventario.csv', 'w', newline='', encoding='utf-8') as f:
    w = csv.DictWriter(f, fieldnames=['id', 'tema', 'caminho', 'tipo', 'bytes', 'versionado'])
    w.writeheader()
    w.writerows(linhas)

por_tema = {}
for l in linhas:
    por_tema.setdefault(l['tema'], []).append(l)
T = ['% Gerado por scripts/gerar-inventario.py a partir de docs/evidencias. Não editar à mão.',
     '{' + BS + 'SingleSpacing' + BS + 'scriptsize',
     BS + 'begin{longtable}{l >{' + BS + 'raggedright' + BS + 'arraybackslash}p{9.4cm} >{' + BS + 'raggedright'
     + BS + 'arraybackslash}p{2.6cm} r}',
     BS + 'toprule ' + BS + 'textbf{ID} & ' + BS + 'textbf{Arquivo} & ' + BS + 'textbf{Tipo} & ' + BS + 'textbf{Bytes} '
     + BS + BS + ' ' + BS + 'midrule ' + BS + 'endfirsthead',
     BS + 'toprule ' + BS + 'textbf{ID} & ' + BS + 'textbf{Arquivo} & ' + BS + 'textbf{Tipo} & ' + BS + 'textbf{Bytes} '
     + BS + BS + ' ' + BS + 'midrule ' + BS + 'endhead', BS + 'bottomrule ' + BS + 'endlastfoot']
for tema, itens in por_tema.items():
    T.append(BS + 'multicolumn{4}{l}{' + BS + 'textit{' + esc(tema) + ' (' + str(len(itens)) + ')}} ' + BS + BS)
    for l in itens:
        nome = l['caminho'][len('docs/evidencias/') + len(tema) + 1:] or l['caminho']
        T.append(l['id'] + ' & ' + BS + 'texttt{' + esc(nome).replace('/', '/' + BS + 'allowbreak{}') + '} & '
                 + l['tipo'] + ' & ' + str(l['bytes']) + ' ' + BS + BS)
T.append(BS + 'end{longtable}}')
(BASE / 'apendices' / 'gerados' / 'inventario.tex').write_text('\n'.join(T) + '\n', encoding='utf-8')
resumo = {}
for l in linhas:
    resumo[l['tipo']] = resumo.get(l['tipo'], 0) + 1
print('commits:', len(log), '| evidências:', len(linhas), '| temas:', len(por_tema), '| por tipo:', resumo)
