#!/usr/bin/env python3
"""Verificação automatizada da documentação oficial (executar depois de scripts/compilar.sh).

Confere: arquivos incluídos existentes; referências e citações resolvidas; entradas do BibTeX não citadas;
caracteres de controle nas fontes; padrões de segredos; texto fora da área útil das páginas; e conta, a partir
dos arquivos efetivamente produzidos, páginas, capítulos, apêndices, anexos, figuras, tabelas, quadros, códigos
e referências. Grava o resultado em RELATORIO-VERIFICACAO.md (seção gerada).

Uso: python3 scripts/verificar-documentacao.py   (requer PyMuPDF para a análise do PDF)
"""
import pathlib
import re
import sys

BS = chr(92)
BASE = pathlib.Path(__file__).resolve().parent.parent
BUILD = BASE / 'build'
problemas, avisos, contagens = [], [], {}

fontes = sorted(p for p in BASE.rglob('*.tex') if 'build' not in p.parts)
texto_fontes = {p: p.read_text(encoding='utf-8') for p in fontes}

# 1. Arquivos incluídos
for p, t in texto_fontes.items():
    for cmd, alvo in re.findall(r'\\(input|include|includegraphics(?:\[[^\]]*\])?|lstinputlisting(?:\[[^\]]*\])?|includepdf(?:\[[^\]]*\])?)\{([^}]+)\}', t):
        if '#' in alvo:
            continue
        candidatos = [BASE / alvo, BASE / (alvo + '.tex')]
        if not any(c.exists() for c in candidatos):
            problemas.append(f'arquivo inexistente em {p.relative_to(BASE)}: {alvo}')

# 2. Caracteres de controle
for p, t in texto_fontes.items():
    if re.search(r'[\x00-\x08\x0b\x0c\x0e-\x1f]', t):
        problemas.append(f'caractere de controle em {p.relative_to(BASE)}')

# 3. Padrões de segredos nas fontes e nos dados da documentação
padroes = [r'BEGIN [A-Z ]*PRIVATE KEY', r'eyJ[A-Za-z0-9_-]{15,}\.eyJ', r'ghp_[A-Za-z0-9]{20,}', r'github_pat_',
           r'(JWT_SECRET|VDI_AGENT_TOKEN|LAB_CREDENTIAL_KEY|FTP_PASS)\s*=\s*[A-Za-z0-9]{6,}']
for p in [*fontes, *BASE.rglob('*.csv'), *BASE.rglob('*.sql'), *BASE.rglob('*.py')]:
    if 'build' in p.parts:
        continue
    t = p.read_text(encoding='utf-8', errors='ignore')
    for pad in padroes:
        if re.search(pad, t) and p.name != 'verificar-documentacao.py':
            problemas.append(f'possível segredo ({pad}) em {p.relative_to(BASE)}')

# 4. Log da compilação
log = (BUILD / 'main.log').read_text(encoding='utf-8', errors='ignore') if (BUILD / 'main.log').exists() else ''
if not log:
    problemas.append('build/main.log ausente: compile antes de verificar')
indef = sorted(set(re.findall(r"LaTeX Warning: (?:Reference|Citation) `([^']+)' on page", log)))
for i in indef:
    problemas.append(f'referência ou citação indefinida: {i}')
erros = [l for l in log.splitlines() if re.match(r'^\S+\.tex:\d+: ', l) and 'ignored error: Infinite glue' not in l]
for e in erros:
    problemas.append('erro de compilação: ' + e)
contagens['avisos conhecidos da longtable (ignorados)'] = sum(1 for l in log.splitlines() if 'ignored error: Infinite glue' in l)
overfull = re.findall(r'Overfull \\hbox \(([\d.]+)pt too wide\)', log)
grandes = [float(x) for x in overfull if float(x) > 10]
contagens['linhas excedendo a margem em mais de 10 pt (Overfull hbox)'] = len(grandes)
if grandes:
    avisos.append(f'{len(grandes)} linhas excedem a margem em mais de 10 pt (maior: {max(grandes):.1f} pt)')

# 5. Bibliografia
bib = (BASE / 'referencias.bib').read_text(encoding='utf-8')
chaves = re.findall(r'@\w+\{([^,]+),', bib)
citadas = set()
for t in texto_fontes.values():
    for grupo in re.findall(r'\\cite\w*(?:\[[^\]]*\])?\{([^}]+)\}', t):
        citadas.update(c.strip() for c in grupo.split(','))
nao_citadas = sorted(set(chaves) - citadas)
inexistentes = sorted(citadas - set(chaves))
for c in inexistentes:
    problemas.append(f'citação sem entrada no .bib: {c}')
if nao_citadas:
    avisos.append('entradas do .bib não citadas (não aparecem nas referências): ' + ', '.join(nao_citadas))
contagens['referências bibliográficas listadas'] = len(set(chaves) & citadas)


# 6. Contagens a partir dos arquivos auxiliares
def conta(arquivo, padrao):
    caminho = BUILD / arquivo
    return len(re.findall(padrao, caminho.read_text(encoding='utf-8', errors='ignore'))) if caminho.exists() else 0


toc = (BUILD / 'main.toc').read_text(encoding='utf-8', errors='ignore') if (BUILD / 'main.toc').exists() else ''
capitulos = re.findall(r'\\contentsline \{chapter\}\{\\chapternumberline \{(\d+|[A-Z])\}', toc)
contagens['capítulos (numerados)'] = sum(1 for c in capitulos if c.isdigit())
apendices_anexos = [c for c in capitulos if not c.isdigit()]
contagens['partes'] = len(re.findall(r'\\contentsline \{part\}', toc))
texto_main = (BASE / 'main.tex').read_text(encoding='utf-8')
contagens['apêndices'] = len(re.findall(r'\\include\{apendices/', texto_main))
contagens['anexos'] = len(re.findall(r'\\include\{anexos/', texto_main))
contagens['figuras'] = conta('main.lof', r'\\contentsline \{figure\}')
contagens['tabelas'] = conta('main.lot', r'\\contentsline \{table\}')
contagens['quadros'] = conta('main.loq', r'\\contentsline \{quadro\}')
contagens['códigos (listagens)'] = conta('main.lol', r'\\contentsline \{lstlisting\}')
contagens['diagramas TikZ (fontes)'] = len(list((BASE / 'diagramas' / 'fontes').glob('*.tex')))
contagens['figuras históricas copiadas (N1.1 e N1.2)'] = len(list((BASE / 'figuras' / 'historico').rglob('*.png')))
contagens['gráficos gerados dos dados'] = len(list((BASE / 'figuras' / 'experimentos').glob('*.pdf')))
inv = BASE / 'evidencias' / 'inventario.csv'
contagens['evidências inventariadas'] = max(0, len(inv.read_text(encoding='utf-8').splitlines()) - 1) if inv.exists() else 0

# 7. PDF: páginas e texto fora da área útil
pdf = BASE / 'Console-N2-Documentacao-Oficial.pdf'
try:
    import pymupdf
    doc = pymupdf.open(pdf)
    contagens['páginas do PDF'] = doc.page_count
    fora = []
    for i, pg in enumerate(doc):
        larg = pg.rect.width
        for b in pg.get_text('blocks'):
            x0, y0, x1, y1 = b[:4]
            if x1 > larg - 28 or x0 < 28:   # 28 pt ≈ 1 cm da borda: fora da margem de 2 cm
                fora.append(i + 1)
                break
    contagens['páginas com texto a menos de 1 cm da borda'] = len(fora)
    if fora:
        avisos.append('texto a menos de 1 cm da borda nas páginas: ' + ', '.join(map(str, fora[:40])))
    vazias = [i + 1 for i, pg in enumerate(doc) if not pg.get_text().strip() and not pg.get_images()]
    contagens['páginas em branco'] = len(vazias)
    if vazias:
        avisos.append('páginas sem conteúdo: ' + ', '.join(map(str, vazias)))
except Exception as e:  # noqa: BLE001
    avisos.append(f'análise do PDF não executada: {e}')

# Relatório
linhas = ['## Resultado da verificação automatizada', '',
          'Gerado por `scripts/verificar-documentacao.py` a partir dos arquivos efetivamente produzidos.', '',
          '| Item | Valor |', '|---|---|']
linhas += [f'| {k} | {v} |' for k, v in contagens.items()]
linhas += ['', f'**Problemas:** {len(problemas)}', ''] + [f'- {p}' for p in problemas]
linhas += ['', f'**Avisos:** {len(avisos)}', ''] + [f'- {a}' for a in avisos]
relatorio = BASE / 'RELATORIO-VERIFICACAO.md'
atual = relatorio.read_text(encoding='utf-8') if relatorio.exists() else ''
marca = '<!-- verificacao-automatica -->'
cabeca = atual.split(marca)[0] if marca in atual else atual
relatorio.write_text(cabeca.rstrip() + '\n\n' + marca + '\n' + '\n'.join(linhas) + '\n', encoding='utf-8')
print('\n'.join(linhas))
sys.exit(1 if problemas else 0)
