# Modelo de dados (seção 9.3, p.11)

## Dados da aplicação (SQLite, `/var/lib/console-n2/database.sqlite`)

```mermaid
erDiagram
  users ||--o{ auth_sessions : possui
  users ||--o{ audit_events : "ator (actor_id)"
  users ||--o{ operations : "ator"
  users ||--o{ lab_instances : "proprietário (owner_id)"
  users ||--o| lab_quotas : "cota"
  lab_instances ||--o{ lab_tasks : tem
  lab_instances ||--o{ lab_reservations : reserva
  lab_instances ||--o{ lab_transitions : registra
```

| Tabela | Conteúdo | Chaves e restrições |
|---|---|---|
| `users` | nome, usuário, hash bcrypt, papel, `permissions_json`, `mailboxes_json` | `username` único; papel ∈ admin/operador/leitor |
| `auth_sessions` | sessão por JWT (`jti`), expiração absoluta e atividade | gatilhos revogam ao trocar senha/papel ou excluir usuário |
| `login_limits` | tentativas por origem na janela de 15 min | — |
| `audit_events` | instante, ator, papel, módulo, ação, recurso, resultado, motivo, método, HTTP, duração, IP, **`correlation_id`**, **`diff_json`** | gatilhos `audit_no_update`/`audit_no_delete`; ver [auditoria](auditoria.md) |
| `audit_retention_window` | corte de retenção gravado pelo administrador do sistema | só permite apagar eventos anteriores ao corte |
| `operations` | contrato da seção 6 para serviços, configurações e DHCP | índice único `(actor_id, idempotency_key)`; índice único parcial por recurso ativo |
| `service_config_versions` | versões de vsftpd/postfix/dovecot/ssh com valor anterior/aplicado e backup | `(service_name, version_number)` único |
| `dns_operations`, `ntp_operations` | versões de zonas/Chrony com recibo e reconciliação | `operation_key` único; uma ativa por vez |
| `dhcp_config_versions` | versões do Kea (backup e configuração aplicada) | — |
| `lab_instances` | VM: nome, UUID, proprietário, imagem/versão, perfil, estado, hostname, usuário, credencial **cifrada** (AES-256-GCM, chave fora do banco), IP, prontidão, validade | `name` único |
| `lab_tasks` | tarefa por etapa (`reserved→cloning→configuring→starting→probing→done`), estado, tentativas | `operation_id` único; `(owner_id, request_id)` único; uma ativa por instância |
| `lab_reservations` | vCPU/RAM reservadas (`reserved→committed→released`) | soma usada na admissão transacional |
| `lab_transitions` | histórico de estados com correlação e motivo | — |
| `lab_quotas` | cota por usuário (VMs, vCPU, RAM) | faixas validadas |

## Dados que **não** são da aplicação
| Dado | Onde fica | Observação |
|---|---|---|
| Concessões DHCP | memfile CSV do Kea no Debian (`/var/lib/kea/kea-leases4.csv*`) | o console apenas lê; não copia para o SQLite |
| Configurações dos servidores | `/etc/bind`, `/etc/kea`, `/etc/chrony`, `/etc/vsftpd.conf`, `/etc/postfix`, `/etc/dovecot`, `/etc/ssh` | backups em `/var/backups/console-redes/<serviço>` (root, 0700); o banco guarda só referências |
| Discos das VMs | host físico (`VirtualBox VMs/`) | nunca no Git |
| Mensagens de correio | Maildir/mbox do Dovecot | nunca na auditoria |

## Migrações
As migrações são idempotentes e executadas na inicialização (`database/init.js`, `auditSchema.js`,
`sessionSchema.js`, `labSchema.js`, `operationService.ensureSchema`): `CREATE TABLE IF NOT EXISTS` e
`ALTER TABLE ADD COLUMN` com tolerância a coluna existente. A migração do laboratório importa
`lab-state.json` legado (instâncias não encerradas entram como `UNKNOWN` para reconciliação) e o renomeia para
`*.migrado-<epoch>`. Reverter para uma versão anterior: restaurar o backup do banco feito antes da atualização
([implantação](implantacao.md#7-reversão-do-código-sem-tocar-no-banco)); colunas novas são ignoradas pelas versões antigas, mas tabelas novas do
laboratório não são lidas por elas.

## Retenção
| Dado | Retenção |
|---|---|
| `audit_events` | 180 dias; expurgo só pelo administrador do sistema ([auditoria](auditoria.md)) |
| `auth_sessions`, `login_limits` | removidos ao expirar (limpeza a cada login) |
| `operations`, `lab_*` | mantidos como histórico (sem expurgo automático); credenciais das VMs apagadas ao excluir a instância |
| Backups de configuração | mantidos em `/var/backups/console-redes`; limpeza manual documentada no [manual](manual-operacional.md) |
