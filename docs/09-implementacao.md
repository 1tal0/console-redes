# Implementação e configuração (seção 9.4, p.11)

## Organização do código
| Caminho | Responsabilidade |
|---|---|
| `frontend/` | React 19 + Vite + Tailwind. `App.jsx` (menu, sessão, rotas), `components/*View.jsx` (módulos), `ConfirmActionDialog`, `LogViewer`, `services/api.js` (axios, sessão expirada), `polling.js` (5 s, desatualizado após 3 ciclos), `configRequest.js` (Idempotency-Key) |
| `backend/src/app.js`, `index.js` | Express; HTTPS 3443; serve `frontend/dist`; inicia o ciclo do laboratório |
| `backend/src/middleware/` | `correlation` (X-Correlation-Id), `authMiddleware` (JWT + sessão + permissão), `auditMiddleware` |
| `backend/src/services/` | `operationService` (contrato da seção 6), `serviceControlService`, `configService`, `dnsService`, `dhcpService`, `ntpService`, `labService` + `labStateMachine`, `sessionService`, `auditService`, `permissions`, `mailService`, `ftpService`, `sshService`, `metricsService` |
| `backend/src/database/` | conexão SQLite, esquemas e migrações (`init.js`, `*Schema.js`, `dbAsync.js`) |
| `backend/scripts/` | `account` (criar/rotacionar administrador no console local), `verificar-revogacao.sh` |
| `vdi-agent/` | `agent.js` (rotas e regras), `opLog.js` (log operacional JSONL com rotação), `server.js` (TLS, catálogo, execFile do VBoxManage), `iniciar.ps1` (um log por início), `instalar-tarefa.ps1` |
| `infra/` | auxiliares root (`console-redes-config/dns/dhcp/ntp`, `console_redes_receipt.py`), modelo Kea, unidade systemd, sudoers, provisionamento (`provisionar-conta-tecnica.sh`), atualização e reversão (`atualizar-console.sh`, `console-n2-banco.sh`), isolamento de rede (`isolar-servicos-legados.sh`), PKI, `base-image/` (`lab-firstboot.sh`, `lab-firstboot.service`, `lab-dhcp-identity.service`, `catalogo.json`) |
| `tests/` | `unit/` (Python), `carga/` (NTP), `e2e/` (roteiros reais); testes Node em `backend/test` e `frontend/test` |

Bibliotecas: express 5, jsonwebtoken, bcryptjs, sqlite3, basic-ftp, imapflow, nodemailer, ssh2, multer,
systeminformation, axios, dotenv (backend); react, react-chartjs-2, lucide-react (frontend); express, dotenv (agente).
Versões exatas em `package-lock.json` de cada pacote.

## Configuração, diretórios e usuários técnicos
| Máquina | Item | Caminho / valor | Dono e modo |
|---|---|---|---|
| Debian | Conta do serviço | `console-n2` (sistema, `/usr/sbin/nologin`, grupos `systemd-journal`, `adm`) | — |
| Debian | Código | `/opt/console-n2` | root:root 0755, somente leitura |
| Debian | Dados | `/var/lib/console-n2/{database.sqlite,uploads/}` | console-n2 0750/0640 |
| Debian | Segredos | `/etc/console-n2/{backend.env,tls/,ssh/}` | root:console-n2 0640 |
| Debian | Unidade | `/etc/systemd/system/console-n2.service` (`infra/console-n2.service`) | root 0644 |
| Debian | sudoers | `/etc/sudoers.d/console-n2` (`infra/console-n2.sudoers`) | root 0440 |
| Debian | Auxiliares | `/usr/local/sbin/console-redes-{config,dns,dhcp,ntp}`, `console_redes_receipt.py` | root 0755/0644 |
| Debian | Backups de configuração | `/var/backups/console-redes/<serviço>` | root 0700 |
| Debian | Conta SSH do módulo SSH | `administrador` (chave em `/etc/console-n2/ssh/`) | sudo apenas para `hostnamectl` |
| Host | Agente | `vdi-agent/` + `%LOCALAPPDATA%\ConsoleN2\pki-private\agent.env` | usuário dono das VMs |
| Host | Base | `BASE-LINUX-v1` + snapshot `v1.3.0` (cadeia v1.0.0 → v1.3.0 no catálogo `infra/base-image/catalogo.json`) | ACL de [preparar-base](../infra/base-image/preparar-base.md) |
| Debian | Backups do banco e do código | `/var/backups/console-n2/{pre-*,reversao-*,pre-restauracao-*,isolamento-*,segredos-*}` (`infra/atualizar-console.sh`) | root 0700 |
| Host | Logs do agente | `%LOCALAPPDATA%\ConsoleN2\agent-runtime\logs\{operacoes-AAAAMMDD.jsonl, agent-AAAAMMDD-HHmmss.log}` | usuário dono das VMs |

Parâmetros: `backend/.env.example` e `vdi-agent/.env.example` (valores fictícios, comentados). Preencher por ambiente:
`JWT_SECRET` (≥ 32 bytes aleatórios), `FTP_USER/FTP_PASS`, `CONSOLE_TLS_KEY/CERT`, `VDI_AGENT_URL`,
`VDI_AGENT_TOKEN` (igual nos dois lados), `VDI_AGENT_CERT_SHA256`, `LAB_CREDENTIAL_KEY` (64 hex), limites `LAB_*`.

## Laboratório
- **Catálogo e perfis:** `infra/base-image/catalogo.json` (imagem, versão, snapshot, SHA-256; perfis micro 1/1024,
  standard 1/1536, power 2/2048). Justificativa em [capacidade](laboratorio/capacidade.md).
- **Cotas:** padrão por usuário `LAB_USER_MAX_*` (1 VM, 2 vCPU, 2048 MiB); por usuário em `lab_quotas` (admin).
- **Estados:** solicitada → em criação → iniciando → disponível → desligada → em exclusão → excluída; falha;
  resultado desconhecido (`labStateMachine.js`).
- **Identidade dos clones:** nome `LAB-<USUÁRIO>-<hex>`, hostname `lab-…`, MACs novos, machine-id e chaves SSH
  regenerados, conta e senha próprias (`lab-firstboot.sh`); identidade DHCP gerada pelo clone antes da rede
  (`lab-dhcp-identity.service`, v1.3.0). Detalhes do agente em [laboratorio/agente.md](laboratorio/agente.md).
- **Política de dados:** [politica-dados.md](laboratorio/politica-dados.md).
- **Recuperação de tarefas:** etapas persistidas, `operationId` na VM, reconciliação a cada 5 s ([recuperação](recuperacao.md)).
