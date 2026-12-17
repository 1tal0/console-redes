# Rastreabilidade: requisito → componente → verificação → evidência → versão

**Versão de referência:** tag `entrega-final-n2`; o hash está no [pacote de entrega](ENTREGA.md). A
coluna "Commit" indica onde o requisito foi implementado ou corrigido por último.

**Testes automatizados (15/12/2026):**
- `npm --prefix backend test`: 17/17;
- `node --test frontend/test/*.mjs`: 1/1;
- `python3 -I tests/unit/test_ntp_helper.py`: ok;
- `python3 -I tests/unit/test_lab_firstboot.py`: 7/7.

Roteiros reais em `tests/e2e/`. A situação de cada requisito está em [01-requisitos.md](01-requisitos.md).

| Requisito | Componente | Verificação | Evidência | Commit | Situação |
|---|---|---|---|---|---|
| RF-SES-01 | `sessionService.js`, `authMiddleware.js`, `api.js` | sessões isoladas; logout → 401 | [sessões](evidencias/finalizacao/etapa-2/sessoes-isoladas.md), [servidores](evidencias/console-servidores/README.md) | 50c2782 | Validado |
| RF-UI-01 | `polling.js`, `useServicePoll.js`, telas ao vivo | `frontend/test/service-poll.test.mjs` | teste automatizado | 8f8f1cd, 562a8ef | Implementado |
| RF-UI-02 | `ConfirmActionDialog.jsx` | uso real em DNS, DHCP, NTP, usuários | [diálogos](evidencias/console-auditoria-dialogos/README.md) | 67cb1b7 | Validado |
| RF-UI-03 | `ServicesView.jsx`, `ServiceConfigPanel.jsx`, `LogViewer.jsx` | inspeção | — | 0091e9e | Implementado |
| RF-UI-04 | `ServersView.jsx`, `serverController.js`, `labService.agentSummary` | `servers.test.js`; API real nos três perfis | [servidores](evidencias/console-servidores/README.md) | 736504e | Validado |
| RF-LOG-01 | `logController.js`, `LogViewer.jsx` | `operations.test.js` (NV-01); `tests/e2e/rf_validacao_usr_log_ops.py` | teste automatizado + real (17/12, [requisitos-finais](evidencias/requisitos-finais/README.md)) | 57e8687, 6fc070c | Validado no ambiente |
| RF-SVC-01/02 | `serviceControlService.js`, `operationService.js` | `operations.test.js`; T-BASE | [T-BASE](evidencias/base/README.md) | 21e0416 | Validado |
| RF-FTP-01 | `ftpService.js`, `fileController.js`, `configService.js` | T-BASE passos 1–4 | [T-BASE](evidencias/base/README.md) | 8e07a58, 7b12d52 | Validado |
| RF-MAIL-01 | `mailService.js`, `mailboxAccess.js`, `MailView.jsx` | T-BASE passos 5–8 | [T-BASE](evidencias/base/README.md) | 3de43e6 | Validado |
| RF-MAIL-02 | `configService.js`, `infra/console-redes-config` (postfix/dovecot) | API real + `postconf`/`doveconf` | [RF-MAIL-02/RF-SSH-02](evidencias/base/rf-mail-02-rf-ssh-02.md) | 3568b59 | Validado |
| RF-SSH-01 | `configService.js` (`confirmSshConnection`), `sshService.js` | T-BASE (`tbase_cfg.json`) | [T-BASE](evidencias/base/README.md), [captura](evidencias/finalizacao/etapa-2/ubuntu-ssh-operacao.png) | 7b12d52 | Validado |
| RF-SSH-02 | `serviceControlService.js` (ssh), controle local sem SSH | ciclo real pelo painel; nova conexão | [RF-MAIL-02/RF-SSH-02](evidencias/base/rf-mail-02-rf-ssh-02.md) | 21e0416 | Validado |
| RF-OPS-01 | `operationService.js`, `operationController.js` | `operations.test.js`, `config-recovery.test.js`; `tests/e2e/rf_validacao_usr_log_ops.py` | testes automatizados + real (17/12, [requisitos-finais](evidencias/requisitos-finais/README.md)) | b62b6be | Validado no ambiente |
| RF-USR-01 | `userController.js`, `permissions.js`, `UsersView.jsx` | `tests/e2e/rf_validacao_usr_log_ops.py` | real (17/12, [requisitos-finais](evidencias/requisitos-finais/README.md)) | 3685186 | Validado no ambiente |
| RF-AUD-01 | `correlation.js`, `auditMiddleware.js`, `auditService.js`, `auditSchema.js` | `audit-polling.test.js`; correlação real | [PEND-004](evidencias/laboratorio/pend-004/README.md) | 67cb1b7, bf9fcfc | Validado |
| RF-DNS-01/02 | `dnsService.js`, `infra/console-redes-dns` | T-DNS-01/02, NV-02 | [prioridade-2](evidencias/prioridade-2/README.md), [NV-02](evidencias/dns-dhcp/README.md) | 6a05b3c, 08de8c1 | Validado |
| RF-DHCP-01 | `dhcpService.js`, `infra/console-redes-dhcp`, `kea-dhcp4.lab.json` | T-DHCP-01/02, NV-02 | [prioridade-1](evidencias/prioridade-1/README.md), [prioridade-2](evidencias/prioridade-2/README.md) | 945b97a, c422282 | Validado |
| RF-VDI-01 | `infra/base-image/catalogo.json`, `labService.js` | checksum da v1.3.0 conferido antes e depois dos clones | [PEND-005](evidencias/laboratorio/pend-005/README.md) | 726ad1b | Validado |
| RF-VDI-02/05/06 | `labService.js`, `labStateMachine.js`, `vdi-agent/agent.js` | `lab.test.js`; T-VDI-01 e T-VDI-03 reais; ciclo descartável | [T-VDI-01](evidencias/laboratorio/T-VDI-01/README.md), [T-VDI-03](evidencias/laboratorio/T-VDI-03/README.md), [PEND-004](evidencias/laboratorio/pend-004/README.md) | 4ce9cdc, 1c844b0 | Validado |
| RF-VDI-03 | `lab-firstboot.sh`, `lab-dhcp-identity.service`, `agent.js` (configure) | `test_lab_firstboot.py`; dois clones comparados | [base v1.1.0/v1.2.0](evidencias/laboratorio/base-v1.1.0/README.md), [PEND-005](evidencias/laboratorio/pend-005/README.md) | 06e49e8, 726ad1b | Validado, com limitação |
| RF-VDI-04 | `labService.requestInstance` | `lab.test.js` (T-VDI-02); real | [T-VDI-02/04](evidencias/laboratorio/T-VDI-02-04/README.md) | 4ce9cdc | Validado |
| RF-VDI-07 | `labRoutes.js`, `labService.assertAccess`, `agent.ownedVm` | `lab.test.js` (T-VDI-04, T-SEG); real | [T-VDI-02/04](evidencias/laboratorio/T-VDI-02-04/README.md) | 4ce9cdc | Validado |
| RF-VDI-08 | `agent.js` (`/api/agent/metrics`), `labService.metrics` | medições reais | [medições](evidencias/laboratorio/medicoes.md) | 4cf22ca, 8fa1590 | Validado, com limitação |
| RF-VDI-09 | `vdi-agent/opLog.js`, `agent.js`, `labService.agentLogs`, `LabLogsPanel.jsx` | `lab-logs.test.js`; ciclo real | [PEND-004](evidencias/laboratorio/pend-004/README.md) | bf9fcfc | Validado |
| RF-NTP-01 | `ntpService.js`, `infra/console-redes-ntp` | `test_ntp_helper.py`; T-EXT-01; clientes | [prioridade-2](evidencias/prioridade-2/README.md), [ntp-clientes](evidencias/ntp-clientes/README.md) | ce55088, a48bd30 | Validado |
| RF-NTP-02 | `tests/carga/ntp-carga.py`, `ntp-experimento.sh` | cenários A–E | [experimento](ntp/experimento.md), [ntp-carga](evidencias/ntp-carga/README.md) | 6a11312, 4771c77 | Validado |
| RF-NTP-03 | [servico-exclusivo.md](servico-exclusivo.md) | — | [captura da aprovação](evidencias/servico-exclusivo/aprovacao-whatsapp-20261123.png) | 4cf22ca | Validado |
| RNF-SEG-01 | `agent.js`, `labService.createAgentClient`, `index.js` | NV-08 | [NV-08](evidencias/seguranca/README.md#nv-08--agente-autenticado-1552-utc) | d19c7ed | Validado |
| RNF-SEG-03 | `infra/provisionar-conta-tecnica.sh`, `console-n2.sudoers`, `console-n2.service` | NV-05 | [NV-05](evidencias/seguranca/README.md#nv-05--privilégios-efetivos-1627-utc) | 1715b0c | Validado |
| RNF-SEG-05 | [segredos.md](seguranca/segredos.md), `.gitignore` | conferência com sudo; R2/R3 | [segredos](seguranca/segredos.md) | c5bf788, be625b9 | Validado |
| RNF-SEG-06 | `infra/isolar-servicos-legados.sh` | portas a partir do host e do Ubuntu | [PEND-002](evidencias/seguranca/pend-002/README.md) | 4ff652a | Validado |
| RNF-OPS-01 | `package-lock.json`, migrações em `init.js`/`*Schema.js` | clone limpo | [reprodução](evidencias/implantacao/reproducao-limpa.md) | 4cf22ca | Validado |
| RNF-OPS-02 | `infra/atualizar-console.sh`, `infra/console-n2-banco.sh` | cópia isolada (32/32) e produção | [PEND-001](evidencias/implantacao/pend-001/README.md) | 5e8c3d0 | Validado |

Cada commit cita o identificador correspondente (`[PEND-xxx]` ou `[A15-PEND-xxx]`): `git log --oneline --grep PEND`.
Pendências, inconclusivos e limitações: [CORRECOES.md](CORRECOES.md).
