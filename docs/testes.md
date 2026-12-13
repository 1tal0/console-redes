# Plano e resultados de testes (seção 9.5, p.12)

A suíte formal da seção 11 é optativa para a turma; os testes abaixo comprovam os requisitos obrigatórios.
Simulações (VBoxManage/execFile falsos) só existem nos testes automatizados e **não** contam como evidência real.

## Automatizados — executados em 13/12/2026, commit `4cf22ca` (clone limpo, [evidência](evidencias/implantacao/reproducao-limpa.md))
| ID | Requisito | Preparação | Passos | Esperado | Obtido |
|---|---|---|---|---|---|
| T-SEG | 7 (p.4) | SQLite em memória, agente real com VBox simulado | leitor/operador sem `lab.*` chamam rotas | 401/403, eventos “negado” com correlação | ok |
| T-VDI-01/02/04 (auto) | 8.3/8.3.1 | idem | solicitar, repetir `requestId`, exceder cota, outro operador, desligar, excluir | 1 clone; 409 cota; 403; transições completas; base intacta | ok |
| T-VDI-02 (concorrência) | 8.3.1 item 5 | 5 usuários | 5 solicitações simultâneas, limite 2 | 2×202, 3×409, 2 reservas | ok |
| T-VDI-03 (auto) | 8.3.1 itens 8–9 | clonagem mais lenta que o timeout | timeout → “reinício” do backend | desconhecido → reconciliado, 1 clone; falha no start remove o clone e libera | ok |
| T-VDI-04 (agente) | 8.3.1 item 9 | — | apagar base/Debian, VM sem marcador, dono/UUID errado, sem token | 400/403/409/401 | ok |
| T-OPS | 6 (p.4) | — | Idempotency-Key, concorrência, unknown, reconciliação, falha confirmada | conforme contrato | ok |
| T-LOG / NV-01 | 4 (p.2) | execFile simulado | filtros inválidos, leitor FTP, cursor, sem acesso ao journal, erro interno | 400; 200; `--after-cursor`; 503; 502 sem detalhes | ok |
| T-NTP-H | 8.4 | Python | regras allow/deny válidas/ inválidas/ duplicadas | conforme validação | ok |
| T-UI-POLL | 4 (p.2) | Node | polling e mescla de histórico | ok | ok |

Comando: `npm --prefix backend test && node --test frontend/test/*.mjs && python3 -I tests/unit/test_ntp_helper.py`.

## Reais no ambiente — já executados (evidências versionadas)
| ID | Evidência | Situação |
|---|---|---|
| T-DNS-01/02 | `evidencias/prioridade-2/dns-*` (criação, alteração, duplicado, inválido, exclusão, restauração; dig/getent no Ubuntu) | executado em 04/12 |
| T-DHCP-01/02 | `evidencias/prioridade-1/*`, `prioridade-2/dhcp-*` (concessão dinâmica, reserva, conflito, exclusão, restauração, renovação) | executado em 04–09/12 |
| T-EXT-01/02 (sem carga) | `evidencias/prioridade-2/ntp-*`, `experimento-ntp.csv`, `finalizacao/etapa-1/chrony-painel.json` | executado em 04 e 09/12 |
| Sessões/HTTPS | `evidencias/finalizacao/etapa-2/*` | executado em 12–13/12 |
| Agente (fumaça, só leitura) | `evidencias/laboratorio/smoke-agente-inventario.md` | executado em 13/12 |

## Reais no ambiente — **pendentes de execução** nesta versão
| ID | Roteiro | Depende de |
|---|---|---|
| T-VDI-01 | `tests/e2e/T-VDI-01.md` | base preparada (snapshot v1.0.0), nova versão implantada no Debian, agente como tarefa |
| T-VDI-03 (real) | `tests/e2e/T-VDI-03.md` | idem |
| T-VDI-04 (real) | `tests/e2e/T-VDI-04.md` | idem |
| Medições | `evidencias/laboratorio/medicoes.md` | T-VDI-01 |
| Experimento com carga | `ntp/experimento.md` (cenários A–E) | nova versão no Debian |
| NV-02 / NV-05 / NV-06 / NV-07 / NV-08 / NV-03 | `tests/e2e/*`, `implantacao.md`, `backend/scripts/verificar-revogacao.sh` | acesso ao Debian/Ubuntu |

Cada evidência deve registrar versão (hash), máquina/usuário, ação, resultado esperado/obtido e horário (seção 11).
