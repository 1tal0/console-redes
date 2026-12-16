#!/usr/bin/env python3
"""Converte documentos Markdown do repositório (docs/) em trechos LaTeX para os apêndices.

Mantém o conteúdo das fontes sem retranscrição manual. Suporta: títulos (## e ###), parágrafos, listas,
tabelas (viram longtable), blocos de código (viram lstlisting), código em linha, negrito, itálico e links
(o texto do link é mantido e o destino, se for relativo, é omitido). Blocos mermaid são omitidos (os diagramas
equivalentes estão no corpo do documento).

Uso: python3 scripts/md-para-tex.py <entrada.md> <saida.tex> [--sem-titulo] [--secao "Título da seção"]
     python3 scripts/md-para-tex.py --lote   (gera todos os apêndices listados em LOTE)
"""
import re
import sys
import pathlib

BS = chr(92)
BASE = pathlib.Path(__file__).resolve().parent.parent
DOCS = BASE.parent

UNICODE = {
    '→': '$' + BS + 'rightarrow$', '←': '$' + BS + 'leftarrow$', '↔': '$' + BS + 'leftrightarrow$',
    '≤': '$' + BS + 'leq$', '≥': '$' + BS + 'geq$', '×': '$' + BS + 'times$', '≈': '$' + BS + 'approx$',
    '≠': '$' + BS + 'neq$', '−': '$-$', '·': '$' + BS + 'cdot$', '…': BS + 'ldots{}', '✓': 'ok',
    '“': '``', '”': "''", '‘': '`', '’': "'", ' ': '~', '±': '$' + BS + 'pm$', 'µ': '$' + BS + 'mu$',
    '│': '|', '├': '|', '└': '`', '─': '-', '⚠': '', '️': '', '°': '$^' + BS + 'circ$',
    '–': '--', '—': '---', '∈': '$' + BS + 'in$',
}
ESPECIAIS = {'&': BS + '&', '%': BS + '%', '$': BS + '$', '#': BS + '#', '_': BS + '_', '{': BS + '{',
             '}': BS + '}', '~': BS + 'textasciitilde{}', '^': BS + 'textasciicircum{}', BS: BS + 'textbackslash{}',
             '<': BS + 'textless{}', '>': BS + 'textgreater{}', '|': BS + 'textbar{}'}
desconhecidos = set()


def esc(texto):
    saida = []
    for c in texto:
        if c in ESPECIAIS:
            saida.append(ESPECIAIS[c])
        elif c in UNICODE:
            saida.append(UNICODE[c])
        elif ord(c) > 0x24F and c not in 'ªº':
            desconhecidos.add(c)
            saida.append('?')
        else:
            saida.append(c)
    return ''.join(saida)


def esc_tt(texto):
    # quebra antes de maiúsculas em identificadores camelCase longos (marcador temporário \x01)
    texto = re.sub(r'(?<=[a-z])(?=[A-Z])', '\x01', texto) if len(texto) > 14 else texto
    s = ''.join(esc(c) if c != '\x01' else '\x01' for c in texto)
    # permite quebra de linha em caminhos e identificadores longos
    for sep in ('/', '.', '-', '=', ','):
        s = s.replace(sep, sep + BS + 'allowbreak{}')
    s = s.replace('\x01', BS + 'allowbreak{}')
    return s.replace(BS + '_', BS + '_' + BS + 'allowbreak{}')


def esc_texto(texto):
    """Texto comum: permite quebra após barras (listas como a/b/c)."""
    return esc(texto).replace('/', '/' + BS + 'allowbreak{}')


def inline(texto):
    """Converte marcações em linha, protegendo trechos de código."""
    partes = re.split(r'(`[^`]+`)', texto)
    out = []
    for p in partes:
        if p.startswith('`') and p.endswith('`') and len(p) > 1:
            out.append(BS + 'texttt{' + esc_tt(p[1:-1]) + '}')
            continue
        p = re.sub(r'!\[[^\]]*\]\([^)]*\)', '', p)                   # imagens
        p = re.sub(r'\[([^\]]+)\]\(([^)]+)\)', r'\1', p)              # links: mantém o texto
        segs = re.split(r'(\*\*[^*]+\*\*|\*[^*\s][^*]*\*)', p)
        for s in segs:
            if s.startswith('**') and s.endswith('**') and len(s) > 4:
                out.append(BS + 'textbf{' + esc_texto(s[2:-2]) + '}')
            elif s.startswith('*') and s.endswith('*') and len(s) > 2:
                out.append(BS + 'textit{' + esc_texto(s[1:-1]) + '}')
            else:
                out.append(esc_texto(s))
    return ''.join(out)


def celulas(linha):
    linha = linha.strip()
    if linha.startswith('|'):
        linha = linha[1:]
    if linha.endswith('|'):
        linha = linha[:-1]
    partes, buf, em_codigo = [], '', False
    i = 0
    while i < len(linha):
        c = linha[i]
        if c == '`':
            em_codigo = not em_codigo
        if c == BS and i + 1 < len(linha) and linha[i + 1] == '|':
            buf += '|'
            i += 2
            continue
        if c == '|' and not em_codigo:
            partes.append(buf.strip())
            buf = ''
        else:
            buf += c
        i += 1
    partes.append(buf.strip())
    return partes


def tabela(linhas):
    cab = celulas(linhas[0])
    corpo = [celulas(l) for l in linhas[2:]]
    n = len(cab)
    corpo = [(r + [''] * n)[:n] for r in corpo]
    pesos = []
    for j in range(n):
        comp = [len(cab[j])] + [len(r[j]) for r in corpo]
        pesos.append(max(6, min(60, sum(comp) / len(comp))))
    largura = 14.6 - 0.25 * n
    # largura mínima: a maior palavra do cabeçalho (negrito) ou de uma célula, a ~0,17 cm por caractere (scriptsize)
    minimo = []
    for j in range(n):
        palavras = re.findall(r'[^\s`|/]+', cab[j]) + [w for r in corpo for w in re.findall(r'[^\s`|/,.=-]+', r[j])]
        maior = max((len(w) for w in palavras), default=4)
        minimo.append(min(3.2, 0.17 * maior + 0.1))
    total = sum(pesos)
    larg = [max(minimo[j], largura * pesos[j] / total) for j in range(n)]
    excesso = sum(larg) - largura
    if excesso > 0:
        folga = [larg[j] - minimo[j] for j in range(n)]
        soma = sum(folga) or 1
        larg = [larg[j] - excesso * folga[j] / soma for j in range(n)]
    cols = ' '.join('>{' + BS + 'raggedright' + BS + 'arraybackslash}p{%.2fcm}' % w for w in larg)
    L = ['{' + BS + 'SingleSpacing' + BS + 'scriptsize', BS + 'begin{longtable}{' + cols + '}']
    cabecalho = ' & '.join(BS + 'textbf{' + inline(c) + '}' for c in cab) + ' ' + BS + BS
    L.append(BS + 'toprule ' + cabecalho + ' ' + BS + 'midrule ' + BS + 'endfirsthead')
    L.append(BS + 'toprule ' + cabecalho + ' ' + BS + 'midrule ' + BS + 'endhead')
    L.append(BS + 'bottomrule ' + BS + 'endlastfoot')
    for r in corpo:
        L.append(' & '.join(inline(c) for c in r) + ' ' + BS + BS)
    L.append(BS + 'end{longtable}}')
    return L


def converter(md, sem_titulo=False):
    linhas = md.splitlines()
    L, i = [], 0
    lista = None
    while i < len(linhas):
        l = linhas[i]
        st = l.strip()
        if lista and not re.match(r'^\s*([-*]|\d+\.)\s+', l) and not (st and l.startswith('  ')):
            L.append(BS + 'end{' + lista + '}')
            lista = None
        if st.startswith('```'):
            linguagem = st[3:].strip()
            bloco = []
            i += 1
            while i < len(linhas) and not linhas[i].strip().startswith('```'):
                bloco.append(linhas[i])
                i += 1
            i += 1
            if linguagem == 'mermaid':
                L.append(BS + 'noindent{' + BS + 'small' + BS + 'textit{(Diagrama Mermaid da fonte omitido; '
                         'o diagrama equivalente está no corpo do documento.)}}' + BS + 'par')
                continue
            for c in ''.join(bloco):
                if ord(c) > 0x24F and c not in UNICODE:
                    desconhecidos.add(c)
            texto = '\n'.join(''.join(UNICODE.get(c, c) if c in '│├└─⚠️' else c for c in b) for b in bloco)
            L.append(BS + 'begin{lstlisting}')
            L.append(texto)
            L.append(BS + 'end{lstlisting}')
            continue
        if st.startswith('|') and i + 1 < len(linhas) and re.match(r'^\s*\|?\s*:?-{2,}', linhas[i + 1]):
            bloco = []
            while i < len(linhas) and linhas[i].strip().startswith('|'):
                bloco.append(linhas[i])
                i += 1
            L.extend(tabela(bloco))
            continue
        m = re.match(r'^(#{1,4})\s+(.*)', st)
        if m:
            nivel, titulo = len(m.group(1)), m.group(2)
            if nivel == 1:
                if not sem_titulo:
                    L.append(BS + 'section*{' + inline(titulo) + '}')
            elif nivel == 2:
                L.append(BS + ('subsection*{' if not sem_titulo else 'section*{') + inline(titulo) + '}')
            else:
                L.append(BS + 'subsubsection*{' + inline(titulo) + '}')
            i += 1
            continue
        m = re.match(r'^(\s*)([-*]|\d+\.)\s+(.*)', l)
        if m:
            tipo = 'enumerate' if m.group(2)[0].isdigit() else 'itemize'
            if lista != tipo:
                if lista:
                    L.append(BS + 'end{' + lista + '}')
                L.append(BS + 'begin{' + tipo + '}')
                lista = tipo
            texto = m.group(3)
            while i + 1 < len(linhas) and linhas[i + 1].startswith('  ') and not re.match(r'^\s*([-*]|\d+\.)\s+', linhas[i + 1]) and linhas[i + 1].strip():
                i += 1
                texto += ' ' + linhas[i].strip()
            L.append(BS + 'item ' + inline(texto))
            i += 1
            continue
        if not st:
            L.append('')
            i += 1
            continue
        paragrafo = [st]
        while i + 1 < len(linhas) and linhas[i + 1].strip() and not re.match(r'^\s*(#|\||```|[-*]\s|\d+\.\s)', linhas[i + 1]):
            i += 1
            paragrafo.append(linhas[i].strip())
        L.append(inline(' '.join(paragrafo)) + BS + 'par')
        i += 1
    if lista:
        L.append(BS + 'end{' + lista + '}')
    return '\n'.join(L) + '\n'


LOTE = [
    ('01-requisitos.md', 'apendices/gerados/requisitos.tex'),
    ('03-rastreabilidade.md', 'apendices/gerados/rastreabilidade.tex'),
    ('02-casos-de-uso.md', 'apendices/gerados/casos-de-uso.tex'),
    ('07-api.md', 'apendices/gerados/api.tex'),
    ('08-permissoes.md', 'apendices/gerados/permissoes.tex'),
    ('testes.md', 'apendices/gerados/testes.tex'),
    ('adr/ADR-001-comunicacao-remota.md', 'apendices/gerados/adr-001.tex'),
    ('adr/ADR-002-dns-dhcp.md', 'apendices/gerados/adr-002.tex'),
    ('adr/ADR-003-provisionamento-vms.md', 'apendices/gerados/adr-003.tex'),
    ('adr/ADR-004-servico-exclusivo-chrony.md', 'apendices/gerados/adr-004.tex'),
    ('demonstracao.md', 'apendices/gerados/demonstracao.tex'),
    ('recuperacao.md', 'apendices/gerados/recuperacao.tex'),
    ('implantacao.md', 'apendices/gerados/implantacao.tex'),
    ('ntp/experimento.md', 'apendices/gerados/experimento-ntp.tex'),
    ('evidencias/laboratorio/medicoes.md', 'apendices/gerados/medicoes-lab.tex'),
]


def main():
    if '--lote' in sys.argv:
        for origem, destino in LOTE:
            texto = (DOCS / origem).read_text(encoding='utf-8')
            saida = BASE / destino
            saida.parent.mkdir(parents=True, exist_ok=True)
            cab = '% Gerado por scripts/md-para-tex.py a partir de docs/' + origem + '. Não editar à mão.\n'
            saida.write_text(cab + converter(texto, sem_titulo=True), encoding='utf-8')
            print('ok', destino)
    else:
        entrada, saida = sys.argv[1], sys.argv[2]
        pathlib.Path(saida).write_text(converter(pathlib.Path(entrada).read_text(encoding='utf-8'),
                                                 '--sem-titulo' in sys.argv), encoding='utf-8')
    if desconhecidos:
        print('caracteres substituídos por "?":', ''.join(sorted(desconhecidos)))


if __name__ == '__main__':
    main()
