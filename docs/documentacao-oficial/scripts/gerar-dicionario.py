#!/usr/bin/env python3
"""Gera apendices/E-dicionario-dados.tex a partir de evidencias/esquema-banco-20261216.sql
(saída de `sqlite3 -readonly database.sqlite .schema` no Debian, 16/12/2026).
Uso: python3 scripts/gerar-dicionario.py"""
import re
import pathlib

BS = chr(92)  # barra invertida
base = pathlib.Path(__file__).resolve().parent.parent
sql = (base / 'evidencias' / 'esquema-banco-20261216.sql').read_text(encoding='utf-8')

FINALIDADE = {
    'users': 'contas do console: nome, usuário, hash bcrypt, papel, permissões do operador e caixas de correio atribuídas',
    'auth_sessions': 'sessões ativas por identificador do JWT (jti), com expiração absoluta e última atividade',
    'login_limits': 'tentativas de login por origem na janela de 15 minutos',
    'audit_events': 'trilha de auditoria somente inserção, com correlação e diferenças sanitizadas',
    'audit_retention_window': 'cortes de retenção registrados pelo administrador do sistema; únicos que permitem expurgo',
    'operations': 'contrato de operações da seção 6 do enunciado para serviços, configurações e DHCP',
    'service_config_versions': 'versões das configurações do vsftpd, Postfix, Dovecot e SSH, com valor anterior e cópia',
    'dns_zone_versions': 'histórico das versões das zonas DNS (instantâneos antes e depois e seriais)',
    'dns_operations': 'operações DNS com chave de operação, recibo do auxiliar e reconciliação; uma ativa por vez',
    'dhcp_config_versions': 'versões da configuração do Kea (cópia e configuração aplicada)',
    'ntp_config_versions': 'histórico das versões das fontes e clientes do Chrony',
    'ntp_operations': 'operações NTP com chave de operação, recibo e reconciliação; uma ativa por vez',
    'lab_instances': 'instâncias do laboratório: nome, UUID, proprietário, imagem, perfil, estado, identidade, '
                     'credencial cifrada, endereço, prontidão e validade',
    'lab_tasks': 'tarefas do laboratório por etapa, com identificador de operação e de solicitação; uma ativa por instância',
    'lab_reservations': 'reservas de vCPU e memória (reservada, efetivada, liberada) usadas na admissão transacional',
    'lab_transitions': 'histórico de transições de estado das instâncias, com correlação, ator e motivo',
    'lab_quotas': 'cota por usuário (VMs, vCPU e memória) definida pelo administrador',
}

ESPECIAIS = {'_': BS + '_', '&': BS + '&', '%': BS + '%', '#': BS + '#', '{': BS + '{', '}': BS + '}',
             '$': BS + '$', BS: BS + 'textbackslash{}', '~': BS + 'textasciitilde{}', '^': BS + 'textasciicircum{}'}


def tex(texto):
    return ''.join(ESPECIAIS.get(c, c) for c in texto)


def tt(texto):
    return BS + 'texttt{' + tex(texto) + '}'


def dividir(corpo):
    partes, buf, nivel = [], '', 0
    for c in corpo:
        nivel += (c == '(') - (c == ')')
        if c == ',' and nivel == 0:
            partes.append(buf.strip())
            buf = ''
        else:
            buf += c
    if buf.strip():
        partes.append(buf.strip())
    return [' '.join(p.split()) for p in partes]


tabelas = re.findall(r'CREATE TABLE (\w+)\s*\((.*?)\);', sql, flags=re.S)
indices = re.findall(r'CREATE (UNIQUE )?INDEX (\w+)\s+ON (\w+)\s*\(((?:[^()]|\([^()]*\))*)\)(\s*WHERE[^;]*)?;', sql, flags=re.S)
gatilhos = re.findall(r'CREATE TRIGGER (\w+)\s+((?:BEFORE|AFTER)[^\n]*?ON (\w+))', sql)

L = []
L.append('% Gerado por scripts/gerar-dicionario.py a partir do esquema real (16/12/2026). Não editar à mão.')
L.append(BS + 'chapter{Dicionário de dados}' + BS + 'label{ap:dicionario}')
L.append('Este apêndice foi gerado automaticamente a partir do esquema do banco de produção, extraído em 16 de dezembro '
         'de 2026 com ' + tt('sqlite3 -readonly database.sqlite .schema') + '. O arquivo-fonte, sem dados, está em '
         + tt('evidencias/esquema-banco-20261216.sql') + '. As relações com ' + tt('users') + ' são lógicas: o '
         'identificador e o nome do usuário são gravados nas linhas, sem chave estrangeira declarada. Apenas as tabelas '
         'do laboratório declaram ' + tt('REFERENCES lab_instances(id)') + '.')
L.append('')
total_campos = 0
for nome, corpo in tabelas:
    if nome == 'sqlite_sequence':
        continue
    L.append(BS + 'section*{' + tt(nome) + '}' + BS + 'addcontentsline{toc}{section}{' + tt(nome) + '}')
    L.append(BS + 'noindent' + BS + 'textbf{Finalidade:} ' + tex(FINALIDADE.get(nome, '--')) + '.' + BS + 'par' + BS + 'smallskip')
    L.append('{' + BS + 'SingleSpacing' + BS + 'scriptsize')
    L.append(BS + 'begin{longtable}{>{' + BS + 'raggedright' + BS + 'arraybackslash}p{3.4cm} >{' + BS + 'raggedright'
             + BS + 'arraybackslash}p{2.0cm} >{' + BS + 'raggedright' + BS + 'arraybackslash}p{8.8cm}}')
    cab = BS + 'textbf{Campo} & ' + BS + 'textbf{Tipo} & ' + BS + 'textbf{Restrições} ' + BS + BS
    L.append(BS + 'toprule ' + cab + ' ' + BS + 'midrule ' + BS + 'endfirsthead')
    L.append(BS + 'toprule ' + cab + ' ' + BS + 'midrule ' + BS + 'endhead')
    L.append(BS + 'bottomrule ' + BS + 'endlastfoot')
    extras = []
    for item in dividir(corpo):
        m = re.match(r'(\w+)\s+(\w+)\s*(.*)', item)
        if item.upper().startswith(('UNIQUE', 'PRIMARY', 'CHECK', 'FOREIGN')) or not m:
            extras.append(item)
            continue
        campo, tipo, resto = m.groups()
        total_campos += 1
        L.append(tt(campo) + ' & ' + tex(tipo) + ' & ' + (tex(resto) if resto else '--') + ' ' + BS + BS)
    L.append(BS + 'end{longtable}}')
    rel = []
    for unico, idx, tab, cols, onde in indices:
        if tab == nome:
            desc = ('índice único ' if unico else 'índice ') + tt(idx) + ' (' + tex(' '.join(cols.split())) + ')'
            if onde:
                desc += ' ' + tex(' '.join(onde.split()))
            rel.append(desc)
    rel += ['gatilho ' + tt(g) + ' (' + tex(q) + ')' for g, q, t in gatilhos if t == nome]
    rel += ['restrição de tabela: ' + tex(e) for e in extras]
    if rel:
        L.append(BS + 'noindent{' + BS + 'scriptsize' + BS + 'textbf{Índices, gatilhos e restrições:} '
                 + '; '.join(rel) + '.' + BS + 'par}')
    L.append(BS + 'medskip')
    L.append('')

(base / 'apendices' / 'E-dicionario-dados.tex').write_text('\n'.join(L) + '\n', encoding='utf-8')
n_tab = sum(1 for n, _ in tabelas if n != 'sqlite_sequence')
print(f'tabelas: {n_tab}; campos: {total_campos}; índices: {len(indices)}; gatilhos: {len(gatilhos)}')
