# Rastreabilidade — requisito → componente → teste → evidência → versão

Versão de referência: tag `entrega-final-n2` (ver README). Testes automatizados: `npm --prefix backend test`
(10 testes) e `python3 -I tests/unit/test_ntp_helper.py`. Roteiros reais em `tests/e2e/`.

| Requisito | Componente | Teste | Evidência | Commit |
|---|---|---|---|---|
| RF-SES-01 | `sessionService.js`, `authMiddleware.js` | `evidencias/finalizacao/etapa-2/sessoes-isoladas.md` | idem | 50c2782 |
| RF-UI-01 | `polling.js`, `LabView`, `ServicesView`, `NtpView`, `DnsView`, `DhcpView` | `frontend/test/service-poll.test.mjs` | captura de “dados desatualizados” (pendente) | 8f8f1cd, 562a8ef |
| RF-UI-02 | `ConfirmActionDialog.jsx` | manual | — | 8f8f1cd |
| RF-UI-03 | `ServicesView.jsx`, `LogViewer.jsx` | manual | — | 0091e9e |
| RF-LOG-01 | `logController.js`, `LogViewer.jsx` | `operations.test.js` (PEND-013/NV-01) | — | 57e8687, 6fc070c |
| RF-SVC-01/02 | `serviceControlService.js`, `operationService.js` | `operations.test.js` | — | 21e0416 |
| RF-SSH-01 | `configService.js` (`confirmSshConnection`), `sshService.js` | T-BASE passos 10–11 | `evidencias/finalizacao/etapa-2/ubuntu-ssh-operacao.png` | 3568b59 |
| RF-OPS-01 | `operationService.js`, `operationController.js` | `operations.test.js` | — | b62b6be |
| RF-AUD-01 | `correlation.js`, `auditService.js`, `auditSchema.js` | `lab.test.js` (correlação) | — | b62b6be |
| RF-DNS-01/02 | `dnsService.js`, `infra/console-redes-dns` | T-DNS-01/02, NV-02 | `evidencias/prioridade-2/dns-*` | 6a05b3c, 08de8c1 |
| RF-DHCP-01 | `dhcpService.js`, `infra/console-redes-dhcp`, `kea-dhcp4.lab.json` | T-DHCP-01/02 | `evidencias/prioridade-1/*`, `prioridade-2/dhcp-*` | 945b97a, c422282 |
| RF-VDI-01 | `infra/base-image/catalogo.json`, `labService.js` | `lab.test.js` | [capacidade](laboratorio/capacidade.md) | 06e49e8 |
| RF-VDI-02/05/06 | `labService.js`, `labStateMachine.js`, `vdi-agent/agent.js` | `lab.test.js`, T-VDI-01, T-VDI-03 | `evidencias/laboratorio/` | 4ce9cdc, 1c844b0 |
| RF-VDI-03 | `lab-firstboot.sh`, `agent.js` (configure) | T-VDI-01 passo 6 | `evidencias/laboratorio/identidade/` (pendente) | 06e49e8 |
| RF-VDI-04 | `labService.requestInstance` | `lab.test.js` T-VDI-02 | — | 4ce9cdc |
| RF-VDI-07 | `labRoutes.js`, `labService.assertAccess`, `agent.ownedVm` | `lab.test.js` T-VDI-04, T-SEG | — | 4ce9cdc |
| RF-VDI-08 | `agent.js` (`/api/agent/metrics`) | [medições](evidencias/laboratorio/medicoes.md) | pendente | — |
| RF-NTP-01 | `ntpService.js`, `infra/console-redes-ntp` | `test_ntp_helper.py`, T-EXT-01 | `evidencias/prioridade-2/ntp-*`, `finalizacao/etapa-1/chrony-painel.json` | ce55088, a48bd30 |
| RF-NTP-02 | `tests/carga/ntp-carga.py`, `ntp-experimento.sh` | [experimento](ntp/experimento.md) | `prioridade-2/experimento-ntp.csv` + fase com carga (pendente) | 6a11312, 4cf22ca |
| RNF-SEG-03 | `infra/provisionar-conta-tecnica.sh`, `console-n2.sudoers`, `console-n2.service` | NV-05 | pendente | 1715b0c |
| RNF-SEG-01 | `agent.js`, `labService.createAgentClient`, `index.js` | NV-08 | `evidencias/finalizacao/etapa-2/boot-ubuntu-health.png` | d19c7ed |

Cada commit cita o identificador `[PEND-xxx]` correspondente (`git log --oneline --grep PEND-0xx`).
Pendências e limitações explícitas: [CORRECOES.md](CORRECOES.md).
