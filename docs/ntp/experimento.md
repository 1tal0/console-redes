# Experimento do serviço exclusivo (seção 8.5, p.10)

## Hipótese de desempenho
**H1.** Com carga controlada de **50 consultas NTP/s** de um cliente (≈ 80× a carga esperada de 40 estações
consultando a cada 64 s) e com a fonte externa do Debian indisponível por **60 s**, o servidor Chrony do Debian
mantém o Ubuntu com **|desvio| < 1 ms**, responde a **≥ 99 %** das consultas com **RTT p95 < 5 ms**, e
volta a selecionar uma fonte externa em **< 30 s** após a recuperação.
H1 só é satisfeita se os quatro critérios forem atingidos, inclusive o limite de RTT.

## Carga controlada e métricas
- Gerador: `tests/carga/ntp-carga.py` (NTPv4 modo cliente, taxa fixa, mede RTT, perda, offset por resposta).
- Orquestração no Ubuntu: `tests/carga/ntp-experimento.sh <cenário> <taxa> <duração>`; coleta `chronyc -c tracking`
  a cada 1 s (desvio do sistema, último offset, RMS).
- No Debian, a coleta externa consultou a telemetria do painel aproximadamente a cada 2 s. Os contadores por cliente vieram de `chronyc clients`, exposto pela API.

## Matriz de cenários no mesmo cliente (A, B e E por 120 s; C e D por 150 s)
| Cenário | Carga | Fonte externa | Contingência `local stratum 10` |
|---|---|---|---|
| A | 0 | disponível | ativa |
| B | 50/s | disponível | ativa |
| C | 50/s | **offline 60 s** (painel → Simular indisponibilidade; recuperar aos 60 s) | ativa |
| D | 50/s | offline 60 s | **desativada** (remover a linha, para comparar) |
| E (limite) | 200/s | disponível | ativa |

## Resultados

### Fase já executada (04/12/2026, sem carga) — evidência `evidencias/prioridade-2/`
| Fase | Amostras (Debian/Ubuntu) | Fontes Debian | Stratum (D/U) | Maior desvio absoluto Debian | Maior desvio absoluto Ubuntu |
|---|---|---|---|---|---|
| Referência | 14/14 | 4 online | 4/5 | 0,1558 ms | 0,0238 ms |
| Indisponibilidade (~71,6 s) | 14/14 | 0 online | 4/5 | 0,1526 ms | 0,0215 ms |
| Recuperação (nova referência em 5,6 s) | 14/14 | 4 online | 4/5 | 0,1493 ms | 0,1024 ms |

Sem carga, o maior desvio absoluto do cliente durante os ~72 s de indisponibilidade foi de 0,0215 ms.
O Ubuntu manteve o Debian como referência e a recuperação levou 5,6 s.

### Cenários A–E com carga — executados em 13/12/2026
Evidência: [`evidencias/ntp-carga/`](../evidencias/ntp-carga/README.md) (geradores do commit `4771c77`, backend
`7b12d52`). A–C e E entre 16:36 e 16:45 UTC; D às 19:01–19:04 UTC.

| Cenário | Taxa real (req/s) | Perda (%) | RTT p50/p95 (ms) | Maior desvio absoluto Ubuntu (ms) | Tempo de recuperação (s) | Consultas recebidas/descartadas no servidor (`chronyc clients`) |
|---|---|---|---|---|---|---|
| A | — (sem carga) | — | — | 0,2062 | — | 37 659 / 0 acumulado de A, B, C e E |
| B | 50,0 | 0,00 (6000/6000) | 5,464 / 17,887 | 0,1403 | — | (no acumulado) |
| C | 50,0 | 0,00 (7500/7500) | 3,282 / 7,774 | 0,5465 | 0,9 | (no acumulado) |
| D | 50,0 | 0,00 (7500/7500) | 4,324 / 13,706 | 0,1387 | 0,8 | 7 503 / 0 (só D) |
| E | 200,0 | 0,00 (24000/24000) | 3,676 / 7,446 | 0,4136 | — | (no acumulado) |

O contador do Ubuntu após A, B, C e E registrou 37 659 consultas e zero descartes. Destas, 37 500 foram geradas pela carga. A falta de um contador inicial impede atribuir com certeza as 159 restantes. Para D há duas leituras, cuja diferença foi de 7 503 consultas e zero descartes.
O tempo de recuperação vai do registro de `recover_online` à primeira telemetria com fonte externa selecionada e nova hora de referência. As quatro fontes aparecem `online` após 7,3 s em C e 7,6 s em D.
O Ubuntu permaneceu em `192.168.100.10`, leap Normal, durante todos os cenários.

### Análise
- **A×B (efeito da carga):** o máximo observado foi de 0,21 ms em A e 0,14 ms em B.
- **B×C (indisponibilidade sob carga):** o maior desvio subiu para 0,55 ms, ainda abaixo de 1 ms. Durante os 57 s
  sem fontes o Debian manteve stratum 2 (`online=0`, sem fonte selecionada) e continuou respondendo a todas as
  consultas.
- **C×D (contingência `local stratum 10`):** nas janelas entre as ações de indisponibilidade e recuperação (57,2 s em C e 60,6 s em D), o Ubuntu manteve o Debian como referência. Em C o Debian permaneceu no stratum 2 durante a interrupção, sem evidência de acionamento da referência local de stratum 10. Em D a primeira amostra do Ubuntu já registrava RMS de 8,0 ms antes da interrupção. O maior desvio absoluto do sistema em D foi de 0,14 ms.
- **B×E (limite de taxa):** 200 req/s, 4× a carga de B, sem perda nem descarte; maior desvio 0,41 ms.

### Conclusão sobre H1
| Critério de H1 | Obtido | Atende |
|---|---|---|
| desvio absoluto < 1 ms | ≤ 0,55 ms em todos os cenários | sim |
| ≥ 99 % de respostas | 100 % em B–E | sim |
| RTT p95 < 5 ms | 7,4–17,9 ms | **não** |
| nova fonte externa < 30 s após recuperar | 0,8–0,9 s (4 fontes em ≈ 8 s) | sim |

**H1 não foi satisfeita.** Três dos quatro critérios foram atingidos. O RTT p95 superou 5 ms em todos os cenários com carga. O p50 ficou entre 3,3 e 5,5 ms, com máximos por cenário entre 30,653 e 428,591 ms. O p95 em E foi menor que em B.

## Limites da medição
Cada cenário teve uma execução, com um cliente Ubuntu virtual e o servidor Debian virtual no mesmo host. O gerador mediu o RTT de ponta a ponta. Identificar a contribuição do cliente, do hipervisor e do servidor exigiria instrumentação separada. A maior taxa ensaiada foi de 200 consultas/s. Os tempos de recuperação correspondem à primeira amostra observada após a ação.

## Execução (Ubuntu / usuário; ações no servidor pelo painel)
```bash
cd ~/console-redes && git checkout entrega-final-n2
bash tests/carga/ntp-experimento.sh A-sem-carga 0 120
bash tests/carga/ntp-experimento.sh B-carga-50 50 120
# C: iniciar o script e, aos ~30 s, clicar em "Simular indisponibilidade"; aos ~90 s, "Recuperar sincronização".
bash tests/carga/ntp-experimento.sh C-offline-carga-50 50 150
bash tests/carga/ntp-experimento.sh E-carga-200 200 120
# D: no Debian, backup do chrony.conf, remover "local stratum 10", reiniciar o Chrony e repetir o roteiro de C;
#    reinstalar o original (conferir o SHA-256) e reiniciar ao final. Ver evidencias/ntp-carga/README.md.
bash tests/carga/ntp-experimento.sh D-offline-sem-local-carga-50 50 150
```
