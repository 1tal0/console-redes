#!/usr/bin/env python3
"""Gera os gráficos dos experimentos a partir das evidências reais do repositório.

Entradas (somente leitura):
  docs/evidencias/ntp-carga/resultados-ntp/*/carga.csv e cliente.csv  (13/12/2026)
  docs/evidencias/ntp-carga/telemetria-*.json                         (ações e telemetria do Debian)
Saídas:
  figuras/experimentos/ntp-rtt-cdf.pdf, ntp-desvio-cliente.pdf, ntp-servidor-fontes.pdf, lab-prontidao.pdf
  tabelas/ntp-estatisticas.tex (estatísticas recalculadas dos CSV)
Uso: python3 scripts/gerar-graficos.py   (requer matplotlib)
"""
import csv
import datetime as dt
import json
import pathlib
import statistics

import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt

BASE = pathlib.Path(__file__).resolve().parent.parent
EVID = BASE.parent / 'evidencias' / 'ntp-carga'
OUT = BASE / 'figuras' / 'experimentos'
OUT.mkdir(parents=True, exist_ok=True)
BS = chr(92)

plt.rcParams.update({'font.family': 'serif', 'font.size': 9, 'axes.grid': True, 'grid.alpha': 0.3,
                     'figure.dpi': 150, 'savefig.bbox': 'tight'})

CENARIOS = {}
for pasta in sorted((EVID / 'resultados-ntp').iterdir()):
    letra = pasta.name.split('-')[1]
    CENARIOS[letra] = pasta
NOMES = {'A': 'A: sem carga', 'B': 'B: 50/s', 'C': 'C: 50/s, fonte offline', 'D': 'D: 50/s, offline, sem local',
         'E': 'E: 200/s'}


def ler_csv(caminho):
    with open(caminho, newline='', encoding='utf-8') as f:
        return list(csv.DictReader(f))


def iso(t):
    return dt.datetime.fromisoformat(t.replace('Z', '+00:00')[:26] + '+00:00' if t.endswith('Z') else t)


def percentil(valores, p):
    v = sorted(valores)
    k = (len(v) - 1) * p / 100
    i, j = int(k), min(int(k) + 1, len(v) - 1)
    return v[i] + (v[j] - v[i]) * (k - i)


# ---------- RTT: estatísticas e CDF ----------
estat = {}
fig, ax = plt.subplots(figsize=(6.2, 3.2))
for letra in 'BCDE':
    linhas = ler_csv(CENARIOS[letra] / 'carga.csv')
    rtt = [float(l['rtt_ms']) for l in linhas if l['answered'] == '1' and l['rtt_ms']]
    enviadas, respondidas = len(linhas), sum(1 for l in linhas if l['answered'] == '1')
    estat[letra] = dict(enviadas=enviadas, respondidas=respondidas, p50=percentil(rtt, 50), p95=percentil(rtt, 95),
                        p99=percentil(rtt, 99), maximo=max(rtt), media=statistics.mean(rtt))
    v = sorted(rtt)
    ax.plot(v, [(i + 1) / len(v) for i in range(len(v))], label=NOMES[letra], linewidth=1.2)
ax.axvline(5, color='k', linestyle='--', linewidth=0.8)
ax.text(5.2, 0.05, 'limite de H1\n(p95 < 5 ms)', fontsize=7)
ax.set_xscale('log')
ax.set_xlabel('RTT da consulta NTP medido no cliente (ms, escala logarítmica)')
ax.set_ylabel('Proporção acumulada das consultas')
ax.legend(fontsize=7, loc='lower right')
fig.savefig(OUT / 'ntp-rtt-cdf.pdf')
plt.close(fig)

# ---------- Desvio do cliente ao longo do tempo ----------
acoes = {}
for letra in 'CD':
    tel = json.loads(next(EVID.glob(f'telemetria-{letra}-*.json')).read_text(encoding='utf-8'))
    acoes[letra] = [(e['acao'], dt.datetime.fromisoformat(e['t'])) for e in tel['eventos']]

fig, axs = plt.subplots(5, 1, figsize=(6.2, 7.2), sharex=True)
desvio_max = {}
for ax, letra in zip(axs, 'ABCDE'):
    linhas = ler_csv(CENARIOS[letra] / 'cliente.csv')
    t0 = dt.datetime.fromisoformat(linhas[0]['utc'][:26] + '+00:00')
    xs = [(dt.datetime.fromisoformat(l['utc'][:26] + '+00:00') - t0).total_seconds() for l in linhas]
    ys = [float(l['system_offset_ms']) for l in linhas]
    desvio_max[letra] = max(abs(y) for y in ys)
    ax.plot(xs, ys, linewidth=1.0, color='tab:blue')
    ax.axhline(1, color='k', linestyle='--', linewidth=0.6)
    ax.axhline(-1, color='k', linestyle='--', linewidth=0.6)
    if letra in acoes:
        ini = (acoes[letra][0][1] - t0).total_seconds()
        fim = (acoes[letra][1][1] - t0).total_seconds()
        ax.axvspan(ini, fim, color='tab:red', alpha=0.15)
        ax.text(ini + 1, 0.75, 'fonte externa offline', fontsize=6, color='tab:red')
    ax.set_ylim(-1.2, 1.2)
    ax.set_ylabel(f'{letra} (ms)')
    ax.set_title(NOMES[letra], fontsize=8, loc='left')
axs[-1].set_xlabel('Tempo desde o início do cenário (s)')
fig.text(0.0, 0.5, 'Desvio do relógio do Ubuntu (chronyc tracking, ms)', rotation=90, va='center', fontsize=8)
fig.tight_layout()
fig.savefig(OUT / 'ntp-desvio-cliente.pdf')
plt.close(fig)

# ---------- Fontes do servidor durante C e D ----------
fig, axs = plt.subplots(1, 2, figsize=(6.2, 2.4), sharey=True)
for ax, letra in zip(axs, 'CD'):
    tel = json.loads(next(EVID.glob(f'telemetria-{letra}-*.json')).read_text(encoding='utf-8'))
    am = tel['telemetria_debian']
    t0 = dt.datetime.fromisoformat(am[0]['t'])
    xs = [(dt.datetime.fromisoformat(a['t']) - t0).total_seconds() for a in am]
    ax.step(xs, [a['online'] for a in am], where='post', label='fontes online')
    ini = (acoes[letra][0][1] - t0).total_seconds()
    fim = (acoes[letra][1][1] - t0).total_seconds()
    ax.axvspan(ini, fim, color='tab:red', alpha=0.15)
    ax.set_title(NOMES[letra], fontsize=8)
    ax.set_xlabel('Tempo (s)')
    ax.set_ylim(-0.3, 4.5)
axs[0].set_ylabel('Fontes externas online')
fig.tight_layout()
fig.savefig(OUT / 'ntp-servidor-fontes.pdf')
plt.close(fig)

# ---------- Prontidão do laboratório (docs/evidencias/laboratorio/medicoes.md) ----------
# Valores medidos em 14/12/2026 (base v1.2.0). Na linha power, a duração da inicialização não foi registrada
# separadamente: o trecho cinza é a diferença entre o total medido e as fases registradas.
fig, ax = plt.subplots(figsize=(6.2, 1.9))
fases = {'micro (1 vCPU/1024 MiB)': [('clonagem', 23), ('inicialização', 10), ('primeiro boot até RDP', 69)],
         'power (2 vCPU/2048 MiB)': [('clonagem', 22), ('não registrado separadamente', 13), ('primeiro boot até RDP', 54)]}
cores = {'clonagem': 'tab:blue', 'inicialização': 'tab:orange', 'primeiro boot até RDP': 'tab:green',
         'não registrado separadamente': 'lightgray'}
usadas = set()
for y, (perfil, partes) in enumerate(fases.items()):
    x = 0
    for nome, s in partes:
        ax.barh(y, s, left=x, color=cores[nome], label=None if nome in usadas else nome, edgecolor='white')
        usadas.add(nome)
        x += s
    total = {'micro': 103, 'power': 89}[perfil.split()[0]]
    ax.text(x + 1, y, f'{total} s (medido)', va='center', fontsize=7)
ax.set_yticks(range(len(fases)))
ax.set_yticklabels(list(fases))
ax.set_xlabel('Segundos desde a solicitação')
ax.set_xlim(0, 125)
ax.legend(fontsize=6, ncol=4, loc='upper center', bbox_to_anchor=(0.5, -0.45))
fig.savefig(OUT / 'lab-prontidao.pdf')
plt.close(fig)

# ---------- Tabela LaTeX com estatísticas recalculadas ----------
def num(v):
    return f'{v:.3f}'.replace('.', '{,}')


L = ['% Gerado por scripts/gerar-graficos.py a partir de docs/evidencias/ntp-carga (13/12/2026). Não editar à mão.',
     BS + 'begin{tabular}{lrrrrrrr}', BS + 'toprule',
     'Cenário & Enviadas & Respondidas & RTT p50 & RTT p95 & RTT p99 & RTT máx. & ' + BS + '$|' + BS + 'text{desvio}|$ máx. '
     + BS + BS,
     ' & & & (ms) & (ms) & (ms) & (ms) & Ubuntu (ms) ' + BS + BS, BS + 'midrule']
L[3] = 'Cenário & Enviadas & Respondidas & RTT p50 & RTT p95 & RTT p99 & RTT máx. & Desvio máx. ' + BS + BS
L.append('A (sem carga) & -- & -- & -- & -- & -- & -- & ' + num(desvio_max['A']) + ' ' + BS + BS)
for letra in 'BCDE':
    e = estat[letra]
    L.append(f"{NOMES[letra].split(':')[0]} & {e['enviadas']} & {e['respondidas']} & {num(e['p50'])} & {num(e['p95'])} & "
             f"{num(e['p99'])} & {num(e['maximo'])} & {num(desvio_max[letra])} " + BS + BS)
L += [BS + 'bottomrule', BS + 'end{tabular}']
(BASE / 'tabelas').mkdir(exist_ok=True)
(BASE / 'tabelas' / 'ntp-estatisticas.tex').write_text('\n'.join(L) + '\n', encoding='utf-8')
for letra in 'BCDE':
    e = estat[letra]
    print(letra, e['enviadas'], e['respondidas'], round(e['p50'], 3), round(e['p95'], 3), round(e['maximo'], 3),
          'desvio_max', round(desvio_max[letra], 4))
print('A desvio_max', round(desvio_max['A'], 4))
