# Auditoria persistente (seção 7.3, p.5)

## O que é registrado
Toda requisição à API passa por `correlation` → `auditRequest` (`backend/src/middleware/auditMiddleware.js`):
login, logout, consultas (inclusive polling), recusas (401/403 → “negado”), exportações (CSV do NTP), alterações
e operações de serviços, DNS, DHCP, NTP, laboratório, usuários e auditoria.

**Leituras automáticas (seção 7.3: auditar ações *iniciadas por usuários*).** Abrir uma tela ou pedir atualização é
consulta do usuário e é sempre registrada. As repetições automáticas das telas só entram na trilha quando são
recusadas (401/403) ou falham:

| Leitura automática | Rotas | Marcação |
|---|---|---|
| Ciclo de 5 s das telas (`startPolling`/`useServicePoll`), métricas do Observabilidade | `GET /metrics`, `/operations`, `/services`, `/services/:nome`, `/lab/overview`, `/lab/metrics`, `/lab/history`, `/dhcp`, `/dhcp/leases`, `/dns` | a primeira carga vai sem marcação; as repetições levam `X-Console-Polling: 1` |
| Verificação da sessão (montagem, a cada 15 s e ao focar a janela) | `GET /auth/me` | sempre `X-Console-Polling: 1` (login e logout são auditados à parte) |
| Telemetria da tela NTP | `GET /ntp/telemetry` | rota exclusiva do ciclo: o sucesso nunca é gravado |

O cabeçalho só tem efeito nessas rotas GET. Alterações, exportações, auditoria, logs, usuários, acompanhamento de
operação e dados de conexão das VMs são sempre registrados, com ou sem o cabeçalho. Teste:
`backend/test/audit-polling.test.js`. Antes da mudança, cerca de 2 000 dos 2 316 eventos de 24 h (14–15/12) eram
dessas leituras repetidas.

| Campo | Coluna |
|---|---|
| Usuário e perfil | `actor_id`, `actor_username`, `actor_role` (ou `attempted_username` em login recusado) |
| Recurso | `module`, `resource` (serviço, zona, instância `LAB-*`, usuário…) |
| Ação | `action` |
| Instante | `occurred_at` (UTC, ISO 8601) |
| Resultado | `outcome` ∈ sucesso, parcial, falha, negado, interrompido; `http_status`; `reason` |
| Correlação | `correlation_id` (UUID por requisição, propagado à operação/tarefa e às transições) |
| Diferenças sanitizadas | `diff_json` `{antes, depois}` — configurações, reservas, regras NTP, cotas, solicitações de VM |
| Duração e origem | `duration_ms`, `source_ip`, `method` |

**Nunca registrados:** senhas, tokens, chaves privadas, credenciais das VMs, corpos de mensagens. `utils/sanitize.js`
remove chaves sensíveis (senha, token, secret, private, credential, body/text/html…) e valores com aparência de JWT ou
chave privada; o endpoint de dados de conexão do laboratório registra apenas o fato da entrega.

## Consulta
Trilha de Auditoria (frontend) e `GET /api/audit` com filtros por módulo, resultado, usuário, período e
`correlationId`. Administrador: global; operador: apenas eventos em que é o ator; leitor: 403.

## Proteção e limites
- Não há rota de edição ou exclusão. No banco, o gatilho `audit_no_update` impede `UPDATE` e `audit_no_delete`
  impede `DELETE` fora da janela de retenção.
- A conta do serviço é a única com escrita no arquivo do banco (`/var/lib/console-n2`, 0750).
- **Limite explícito:** essa proteção **não torna o registro inviolável** para quem administra o sistema
  operacional ou o banco (root pode copiar, editar o arquivo, remover gatilhos). Para não repúdio forte seria
  necessário exportação para armazenamento externo com assinatura, fora do escopo.

## Retenção (180 dias)
Executado pelo administrador do sistema, mensalmente, no Debian:

```bash
sudo -u console-n2 sqlite3 /var/lib/console-n2/database.sqlite <<'SQL'
.backup /var/lib/console-n2/auditoria-antes-expurgo.sqlite
INSERT INTO audit_retention_window(cutoff) VALUES (strftime('%Y-%m-%dT%H:%M:%fZ','now','-180 days'));
DELETE FROM audit_events WHERE occurred_at < (SELECT MAX(cutoff) FROM audit_retention_window);
SQL
```

O gatilho só aceita a exclusão de eventos anteriores ao corte registrado; o próprio corte fica registrado.
