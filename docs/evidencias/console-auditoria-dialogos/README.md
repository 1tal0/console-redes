# Diálogos de confirmação e leituras automáticas na auditoria — 15/12/2026 (commit `67cb1b7`)

Implantação: `/home/italo/n2-atualizar.sh`, com backup em `/root/console-n2-pre-67cb1b7-20261215140923`, build do
frontend, saúde online e NV-06 “código igual”. A primeira tentativa parou no backup (`database is locked`) antes de
qualquer alteração. O script passou a usar `.timeout 15000` no `.backup` do SQLite.

## Levantamento
| Situação | Onde | Correção |
|---|---|---|
| `window.confirm` | NTP (15/12, `40fc934`), DNS, DHCP, exclusão de usuário | `ConfirmActionDialog` (servidor, alvo, consequência, risco; Esc cancela; foco inicial em Cancelar) |
| `alert()` para erros | FTP (download, integridade), Correio (pasta, envio) | erro na própria tela, na janela de composição ou no toast do console. No FTP e no envio de correio o `alert` duplicava o toast de `finishOperation` |
| Leituras automáticas auditadas | sessão (15 s), Observabilidade, Serviços, Laboratório, DNS, DHCP (5 s), telemetria NTP | a primeira carga continua auditada; as repetições levam `X-Console-Polling: 1` e só são gravadas se recusadas ou com falha ([auditoria.md](../../auditoria.md)) |

Antes: cerca de 2 000 dos 2 316 eventos de 24 h eram dessas repetições (sessão 475, métricas 365, operações 359,
laboratório 308 + 307, telemetria NTP 190, DHCP 68 + 68).

## Verificação no ambiente (Ubuntu → console HTTPS, admin)
**Percurso de 17:14:31 a 17:17 UTC:** Observabilidade, Serviços, Laboratório, DNS e DHCP, cerca de 25 s em cada
(≈ 5 ciclos). Eventos gravados no período:

| Módulo | Ação | Eventos |
|---|---|---|
| Observabilidade | Coletar métricas | 1 |
| Serviços | Consultar operações / estado e saúde / serviço | 1 / 1 / 1 |
| Laboratório | Consultar laboratório / métricas medidas | 1 / 1 |
| DNS | Consultar zonas | 1 |
| DHCP | Consultar concessões / configuração | 1 / 1 |
| Sessão | Consultar sessão (a cada 15 s) | 0 |
| Usuários | Listar usuários (carga da tela de laboratório) | 1 |

Cada abertura de tela gerou um evento, a consulta do usuário. As repetições automáticas não foram gravadas.

**Diálogo no DNS:** “Excluir” em `console.empresa.test` abriu o diálogo próprio (`1-dialogo-dns.png`), que foi
cancelado com Esc. Depois disso o registro continuou resolvendo para 192.168.100.10, o serial seguiu `2026120407`
e não houve evento de exclusão na auditoria.

Testes automatizados: `backend/test/audit-polling.test.js` (11 rotas; recusas e falhas registradas; cabeçalho sem
efeito fora da lista) e `frontend/test/service-poll.test.mjs` (primeira carga sem marcação). Backend 13/13. Lint
sem avisos novos e com 2 a menos (variáveis `err` não usadas nos antigos `alert`).
