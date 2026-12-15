# A15-PEND-004: logs operacionais do agente no painel (seções 8.3.1 item 4 e 8.5)

**Versão:** commit `bf9fcfc`.
- **Agente 2.1.0:** atualizado no host em 15/12/2026, 19:40 (UTC−3), com backup em
  `%LOCALAPPDATA%\ConsoleN2\agent-runtime.backup-20261215194009`.
- **Backend:** implantado com `atualizar-console.sh` (backup `pre-bf9fcfc-20261215155729`); usuários 10 → 10,
  instâncias 12 → 12, impressões da auditoria iguais e NV-06 igual ao commit.

## Ciclo real com uma VM descartável (autorizado pelo desenvolvedor)
Conta `admin` pelo painel (API HTTPS a partir do Ubuntu), perfil micro (1 vCPU/1 GiB), validade de 60 min. Capacidade
antes: 0 de 2 instâncias. Nenhuma VM preexistente foi tocada.
```
16:01:18 solicitar 202 LAB-UADMIN-A91EC5 tarefa 5782706a-fac4-4be6-8fd3-0d025019d9b6
16:01:24 CREATING (cloning) → 16:02:02 STARTING → 16:03:48 AVAILABLE   pronta em 138 s; IP 192.168.100.103
16:03:49 stop  202 tarefa 90b24de2-…  → 16:04:10 STOPPED
16:04:10 start 202 tarefa 4187eb6f-…  → 16:05:59 AVAILABLE
16:05:59 delete 202 tarefa 8bfbb602-… → 16:06:05 DELETED
transições: REQUESTED, CREATING, STARTING, AVAILABLE, STOPPED, STARTING, AVAILABLE, DELETING, DELETED
```

## Registros produzidos no agente ([operacoes-20261215.jsonl](operacoes-20261215.jsonl), cópia integral)
| ts (relógio do host, UTC) | Ação | Motivo | Resultado | Duração | operationId | Correlação | Estado / mensagem |
|---|---|---|---|---|---|---|---|
| 22:46:34.917 | clonar | provisionar | sucesso 200 | 35 612 ms | 5782706a | 151a93fa | clonada |
| 22:46:36.792 | configurar | provisionar | sucesso 200 | 1 664 ms | 5782706a | 151a93fa | poweroff |
| 22:46:50.154 | iniciar | provisionar | sucesso 200 | 13 039 ms | 5782706a | 151a93fa | running |
| 22:48:24.115 | desligar | desligar | sucesso 200 | 1 021 ms | 90b24de2 | 0912e54c | running (pedido acpipowerbutton) |
| 22:48:50.043 | iniciar | iniciar | sucesso 200 | 12 467 ms | 4187eb6f | f8c785d6 | running |
| 22:50:13.035 | remover credencial temporária | prontidao | sucesso 200 | 700 ms | 4187eb6f | f8c785d6 | running |
| 22:50:19.145 | excluir | excluir | sucesso 200 | 918 ms | 8bfbb602 | 903f1364 | excluída (UUID 5fe7ec98-…) |
| 22:51:21.658 | requisição recusada | — | recusado 403 | — | — | — | Origem não autorizada (192.168.56.1) |
| 22:51:33.329 | requisição recusada | — | recusado 401 | — | — | — | Token inválido ou ausente (Debian sem token) |
| 22:51:33.460 | requisição recusada | — | recusado 401 | — | — | — | Token inválido ou ausente (token errado em POST …/delete) |

Conferências no arquivo:
- é UTF-8 válido e cada linha é um JSON válido;
- `Bearer`, `authorization`, `password`, `/Lab/Password`, `X-Session` e o token errado de teste aparecem 0 vezes;
- o nome do arquivo segue o padrão de rotação (`operacoes-AAAAMMDD.jsonl`).

## Consulta pelo painel (`GET /api/lab/logs`, Ubuntu, 2026-12-15)
| Verificação | Resultado |
|---|---|
| admin, `operationId` de cada tarefa | provisão: clonar, configurar e iniciar; desligamento: desligar; início: iniciar e remover credencial; exclusão: excluir. Todos da VM e com a correlação da tarefa |
| filtro `vm` por nome / por UUID | 7 / 7 registros |
| `action=excluir` · `outcome=falha` | 1 registro (com o UUID) · 0 |
| paginação `limit=3` | 3 → 3 registros, sem sobreposição (cursor `before`) |
| entradas inválidas (`before=../../agent.env`, `vm=..\..\agent.env`, `limit=1000`, `operationId=x;rm`) | 400 nas quatro |
| campos sensíveis na resposta | ausentes |
| `operador` e `leitor` (sem `lab.read`) | 403, inclusive ao filtrar pela VM do admin |
| sem token | 401 |

**Correlação entre os três mecanismos.** Cada ação do usuário na **auditoria** (banco do console) tem o mesmo
`correlation_id` do registro de execução no **log do agente**:
- Solicitar VM `151a93fa`;
- Desligar VM `0912e54c`;
- Iniciar VM `f8c785d6`;
- Excluir VM `903f1364`.

O **histórico/transições** guarda o ciclo de vida. As consultas aos logs também entram na auditoria ("Consultar logs do
agente": 200, 400, 403 e 401).

## Testes automatizados (`backend/test/lab-logs.test.js`, 17/17 com a suíte)
- ciclo completo com o agente real e VBoxManage simulado;
- `operationId` e correlação por tarefa;
- filtros, paginação e ordem;
- proprietário: o operador vê só as próprias VMs e recebe 403 ao filtrar por VM ou operação de terceiros;
- recusas no agente;
- nenhum segredo nos arquivos;
- **rotação**: troca diária e por tamanho, retenção dos N arquivos mais recentes e mensagens saneadas.

## Limitações e observações
- **Escopo por proprietário só no teste automatizado:** não foi exercido com conta real, porque as contas fictícias
  `operador`/`leitor` não têm `lab.read`.
- **Rotação só no teste automatizado:** é diária e por tamanho, e no ambiente real existe, por ora, um único dia de log.
- **Primeiro reinício do agente falhou:** foi uma corrida entre `Stop-ScheduledTask` e `Start-ScheduledTask` (2 s); um
  novo `Start-ScheduledTask` resolveu. Procedimento: aguardar o estado `Ready` antes de iniciar.
- **Relógios divergentes:** o host está correto; o Debian e o Ubuntu estavam 3 h 44 min atrasados depois de uma
  suspensão do host, com o Chrony do Debian em `local stratum 10` e as fontes externas marcadas `^x`. Por isso os
  horários do agente (host) e da auditoria (Debian) diferem nesse valor. A correlação por `operationId` e
  `correlationId` não depende do relógio. A correção é tratada à parte, com autorização.
- **O log revelou um comportamento do provisionamento:** a credencial temporária só foi removida do convidado na
  prontidão do segundo boot (tarefa de início), não na do provisionamento. O comportamento é anterior a esta pendência
  e fica registrado para análise.
