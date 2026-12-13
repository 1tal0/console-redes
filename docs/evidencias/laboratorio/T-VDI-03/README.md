# T-VDI-03 real — queda do agente e reinício do backend durante o provisionamento (**aprovado**)

- **Versão:** backend `8e07a58` (Debian, conta `console-n2`); agente 2.0.0 (tarefa agendada no host).
- **Data/hora (UTC):** 13/12/2026 16:24:17–16:26:19. **Executor:** host (PowerShell/VBoxManage) + Debian (systemctl).
- **Instância:** `LAB-OPERADOR2-6D451A` (proprietário `operador2`, perfil micro), em `em criação / cloning`.

| Passo | Ação | Esperado | Obtido |
|---|---|---|---|
| 1 | Encerrar o processo do agente (`Stop-ScheduledTask` + `Stop-Process`) durante a clonagem | o console não conclui nada sem o host | — |
| 2 | `systemctl restart console-n2` | tarefa vira **resultado desconhecido**; VM não é dada como parada | `UNKNOWN / cloning / unknown — vdi-agent inacessível` |
| 3 | Aguardar 30 s com o agente fora | sem repetição da clonagem | estado mantido; `LAB-OPERADOR2-6D451A` registrada uma vez no VirtualBox |
| 4 | Religar o agente | reconciliar pelo `operationId` antes de repetir | transição “Reconciliado com o VirtualBox (UUID 342ce3f2-…); retomando em configuring” |
| 5 | Conferir o host | nenhuma VM duplicada | **1** VM `LAB-*` |

Saída completa: [`execucao.log`](execucao.log). A instância depois expirou na prontidão (base não preparada, ver
T-VDI-01) e foi removida automaticamente às 16:36, com a reserva liberada.
