# Experimento do serviço exclusivo (seção 8.5, p.10)

## Hipótese de desempenho
**H1.** Com carga controlada de **50 consultas NTP/s** de um cliente (≈ 80× a carga esperada de 40 estações
consultando a cada 64 s) e com a fonte externa do Debian indisponível por **60 s**, o servidor Chrony do Debian
mantém o Ubuntu com **|desvio| < 1 ms**, responde a **≥ 99 %** das consultas com **RTT p95 < 5 ms**, e
volta a selecionar uma fonte externa em **< 30 s** após a recuperação.
**H0.** A carga ou a indisponibilidade elevam o desvio acima de 1 ms, causam perda > 1 % ou a recuperação passa de 30 s.

## Carga controlada e métricas
- Gerador: `tests/carga/ntp-carga.py` (NTPv4 modo cliente, taxa fixa, mede RTT, perda, offset por resposta).
- Orquestração no Ubuntu: `tests/carga/ntp-experimento.sh <cenário> <taxa> <duração>`; coleta `chronyc -c tracking`
  a cada 1 s (desvio do sistema, último offset, RMS).
- Servidor: telemetria do painel (5 s) e `chronyc serverstats` (pacotes NTP recebidos/descartados) antes e depois.

## Matriz de cenários (mesmo cliente, mesmo intervalo; 120 s cada)
| Cenário | Carga | Fonte externa | Contingência `local stratum 10` |
|---|---|---|---|
| A | 0 | disponível | ativa |
| B | 50/s | disponível | ativa |
| C | 50/s | **offline 60 s** (painel → Simular indisponibilidade; recuperar aos 60 s) | ativa |
| D | 50/s | offline 60 s | **desativada** (remover a linha, para comparar) |
| E (limite) | 200/s | disponível | ativa |

## Resultados

### Fase já executada (04/12/2026, sem carga) — evidência `evidencias/prioridade-2/`
| Fase | Amostras (Debian/Ubuntu) | Fontes Debian | Stratum (D/U) | Maior |desvio| Debian | Maior |desvio| Ubuntu |
|---|---|---|---|---|---|
| Referência | 14/14 | 4 online | 4/5 | 0,1558 ms | 0,0238 ms |
| Indisponibilidade (~71,6 s) | 14/14 | 0 online | 4/5 | 0,1526 ms | 0,0215 ms |
| Recuperação (nova referência em 5,6 s) | 14/14 | 4 online | 4/5 | 0,1493 ms | 0,1024 ms |

Conclusão parcial: sem carga, a indisponibilidade de ~72 s não alterou o desvio do cliente de forma relevante
(a contingência local manteve o Ubuntu sincronizado com o Debian) e a recuperação levou 5,6 s.

### Cenários A–E com carga — **a executar**
Preencher a tabela abaixo somente com os valores medidos (arquivos `resultados-ntp/*` versionados em
`docs/evidencias/ntp-carga/`, com o hash do commit). Não preencher por estimativa.

| Cenário | Taxa real (req/s) | Perda (%) | RTT p50/p95 (ms) | Maior |desvio| Ubuntu (ms) | Tempo de recuperação (s) | `serverstats` (recebidos/descartados) |
|---|---|---|---|---|---|---|
| A | | | | | | |
| B | | | | | | |
| C | | | | | | |
| D | | | | | | |
| E | | | | | | |

## Comparação e limites esperados de análise
Comparar A×B (efeito da carga), B×C (efeito da indisponibilidade sob carga), C×D (efeito da contingência local)
e B×E (limite de taxa). Limites: um único cliente físico e VMs no mesmo host (o jitter do hipervisor domina
desvios sub-milissegundo); resolução da telemetria do painel limitada a 5 s; `ratelimit` do Chrony pode descartar
consultas de um único IP em taxas altas (observável em `serverstats`), o que deve ser reportado como limite, não como falha.

## Execução (Ubuntu / usuário; ações no servidor pelo painel)
```bash
cd ~/console-redes && git checkout entrega-final-n2
bash tests/carga/ntp-experimento.sh A-sem-carga 0 120
bash tests/carga/ntp-experimento.sh B-carga-50 50 120
# C: iniciar o script e, aos ~30 s, clicar em "Simular indisponibilidade"; aos ~90 s, "Recuperar sincronização".
bash tests/carga/ntp-experimento.sh C-offline-carga-50 50 150
bash tests/carga/ntp-experimento.sh E-carga-200 200 120
```
