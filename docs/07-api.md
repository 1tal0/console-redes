# Contrato da API e da camada remota (seções 6 e 9.3)

Base: `https://console.empresa.test:3443/api`. Autenticação: `Authorization: Bearer <JWT>` (exceto login e health).
Todas as respostas trazem `X-Correlation-Id` (o cliente pode enviar um UUID próprio). Erros: JSON `{ "error": "..." }`
sem detalhes internos; operações incluem `operation` quando houver.

## Códigos comuns
| Código | Significado |
|---|---|
| 200/201/202 | sucesso / criado / tarefa aceita (acompanhar pelo identificador) |
| 400 | validação (nome, tipo, faixa, cursor, sub-rede, etc.) |
| 401 | sem token, token inválido, sessão revogada/expirada (`code: SESSION_INVALID`) |
| 403 | perfil/permissão/proprietário insuficiente (sempre auditado como “negado”) |
| 404 | recurso inexistente ou fora do escopo do usuário |
| 409 | operação em andamento, resultado desconhecido pendente de reconciliação, cota/capacidade esgotada, estado incompatível |
| 422 | `Idempotency-Key` reutilizada em outra operação |
| 429 | limite de login (10 tentativas/15 min por origem; `Retry-After`) |
| 502 | auxiliar/agente/serviço falhou ou estado real contradiz a ação |
| 503 | dependência local indisponível (journal, chave de credencial) |
| 504 | timeout: **resultado desconhecido** |

## Repetição de solicitações
- **Serviços, configurações, DHCP, DNS, NTP:** cabeçalho `Idempotency-Key` (8–80 `[A-Za-z0-9_-]`). Mesma chave →
  mesma operação (200, `replay: true`), sem nova execução. O frontend mantém a chave até receber resposta.
- **Laboratório:** campo `requestId` no corpo; mesma chave do mesmo usuário → mesma instância (200, `replay: true`).

## Rotas
| Método e rota | Permissão | Descrição | Timeout servidor |
|---|---|---|---|
| POST `/auth/login` | — | `{username,password}` → `{token,user}` | — |
| POST `/auth/logout` · GET `/auth/me` | autenticado | revoga sessão · dados do usuário | — |
| GET `/health` | — | `{status, server, timestamp}` | — |
| GET `/metrics` | autenticado | CPU %, memória MiB, disco GB, uptime s, estados, latência HTTP com `source` | 3 s (HTTP) |
| GET `/servers` | autenticado (três perfis) | só leitura: `managed` (Debian selecionado: nome, IP, rede, SO, kernel, uptime) e `labHost` (não selecionável: endpoint e estado do agente `online`/`since`/`checkedAt`/`lastOkAt`, hostname, VirtualBox); sem mensagem de erro, inventário ou segredos; `Cache-Control: no-store` | — (estado do último ciclo de 5 s) |
| GET `/services` · GET `/services/:svc` | autenticado | estado (4 estados), unidade, PID, saúde de protocolo, últimas operações | 5 s |
| POST `/services/:svc/:acao` | `services.<svc>.<acao>` | acao ∈ start/stop/restart; verifica estado antes de concluir | 120 s → 504 desconhecido |
| GET `/operations` · GET `/operations/:id` | admin (todas), operador (próprias) | acompanhamento por identificador | — |
| POST `/operations/:id/reconcile` | admin ou autor | consulta o estado real e fecha `unknown` | — |
| GET `/configs/:svc` · PUT `/configs/:svc` · POST `/configs/:svc/restore/:id` | leitura: todos; escrita: admin | `{value}` inteiro na faixa; versão, validação, restauração; SSH confirma nova conexão | 360 s |
| GET `/configs/postfix/queue` | autenticado | resumo da fila | 10 s |
| GET `/logs/sources` · GET `/logs` | `logs.read` (leitor: apache/ftp) | `type, since, until, priority(0–7), q(≤100), cursor, limit(1–200)` → `{entries, nextCursor}` | 10 s |
| GET/POST/PUT/DELETE `/dns`, POST `/dns/restore`, GET `/dns/query` | leitura: todos; escrita: admin | registros, versões, consulta | 240 s |
| GET `/dhcp`, `/dhcp/leases`; POST/PUT/DELETE `/dhcp/reservations`; POST `/dhcp/restore/:id` | leitura: todos; escrita: admin | reservas por MAC; concessões reais | 240 s |
| GET `/ntp`, `/ntp/telemetry`; POST `/ntp/export` | leitura: todos | estado, fontes, clientes, CSV | 8 s |
| POST/DELETE `/ntp/sources`, `/ntp/clients`; POST `/ntp/restore/:id` | admin | `{source:{kind,host}}` ou `{client:{directive,subnet}}` | 150 s |
| POST `/ntp/action` | `ntp.<acao>` | makestep, burst, simulate_offline, recover_online | 8 s |
| GET `/lab/overview`, `/lab/history`, `/lab/metrics` | `lab.read` (operador vê as próprias) | catálogo, perfis, capacidade, cota, instâncias, atribuído × medido | 6 s (agente) |
| POST `/lab/instances` | `lab.provision` | `{profileId, ttlMinutes(15–480), requestId, ownerId?(admin)}` → 202 | admissão síncrona |
| POST `/lab/instances/:id/start`·`/stop`; DELETE `/lab/instances/:id` | `lab.power`/`lab.delete` + proprietário | tarefa assíncrona (202) | ver agente |
| GET `/lab/tasks/:operationId`, `/lab/instances/:id/transitions` | `lab.read` + proprietário | progresso e histórico | — |
| GET `/lab/logs` | `lab.read`; admin vê tudo, operador só registros das próprias VMs/operações (403 ao filtrar por instância ou operação de outro) | logs operacionais do agente: filtros `operationId`, `vm` (nome ou UUID), `action`, `outcome`; cursor `before`; `limit` 1–100 → `{entries, nextBefore, actions, outcomes, scope}`; 503 se o agente estiver indisponível | 8 s (agente) |
| GET `/lab/instances/:id/connection` | `lab.read` + proprietário; só em “Disponível” | `{host, port 3389, username, password}` (não auditado o segredo) | — |
| GET/PUT `/lab/quotas/:userId` | leitura própria/admin; escrita admin | `{maxVms,maxVcpu,maxRamMb}` | — |
| GET `/audit` | admin (global), operador (próprias) | filtros `module,outcome,username,from,to,correlationId,before` | — |
| CRUD `/users` | admin | usuários, permissões de operador, caixas atribuídas | — |
| `/files`, `/mail`, `/ssh` | `ftp.*`, `mail.*`, `ssh.*` | base N1 | — |

## Camada remota: vdi-agent (`https://192.168.56.1:4443`)
Autenticação: TLS (CA interna; backend pode fixar `VDI_AGENT_CERT_SHA256`), origem 192.168.56.10 e
`Authorization: Bearer <VDI_AGENT_TOKEN>` (comparação em tempo constante). Corpo JSON ≤ 16 kB.

| Rota | Corpo | Efeito | Idempotência / timeout |
|---|---|---|---|
| GET `/health` | — | `{status, version}` (só verificação de origem) | — |
| GET `/api/agent/inventory` | — | host (CPU, RAM, disco, VirtualBox), imagens, VMs do console, `LAB-*` sem marcador | 60 s/comando |
| GET `/api/agent/metrics` | — | CPU do host (amostra 5 s), memória, métricas VBox das VMs | — |
| POST `/api/agent/vms` | `{operationId, instanceName, baseImage, owner}` | `clonevm --snapshot` + marcadores `/Lab/*`; remove o clone se a marcação falhar | repetível pela mesma operação; 600 s |
| POST `/api/agent/vms/:n/configure` | `{operationId, owner, cpus, memoryMb, hostname, username, password}` | CPU/RAM do catálogo, MACs novos, identidade via guest properties | repetível; VM desligada |
| POST `/api/agent/vms/:n/start`·`/stop`·`/status`·`/delete` | `{uuid, owner}` (ou `{operationId, owner}` na limpeza parcial) | headless, ACPI/poweroff, estado + `firstbootDone`, `unregistervm --delete` | 409 em UUID/dono divergente; 403 sem marcador |
| GET `/api/agent/operations/:operationId` | — | localiza a VM da operação (reconciliação) e indica se está em andamento | — |
| GET `/api/agent/logs` | query `operationId`, `vm`, `action`, `outcome`, `before`, `limit` (1–200), validados | log operacional JSONL, mais recentes primeiro, `{entries, nextBefore, actions, outcomes}`; sem caminho de arquivo pelo cliente | — |

Cabeçalhos opcionais do backend para o log (não alteram a autorização): `X-Lab-Operation-Id`, `X-Correlation-Id`, `X-Lab-Purpose`.

Erros do agente: 400 validação, 401 token, 403 origem/VM não gerenciada/base, 404 VM ausente, 409 conflito/lock,
500 falha do VBoxManage (mensagem genérica; detalhe no log do agente).
