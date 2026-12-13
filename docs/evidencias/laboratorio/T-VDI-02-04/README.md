# T-VDI-02 e T-VDI-04 reais — cota, capacidade, idempotência e autorização por proprietário (**aprovados**)

- **Versão:** backend `8e07a58`; **data:** 13/12/2026 ≈ 16:23 UTC; **origem:** Ubuntu (`vdi_authz.py`), contas fictícias.
- **Saída:** [`authz.json`](authz.json).

| Verificação | Esperado | Obtido |
|---|---|---|
| `operador2` lista instâncias | não vê as do `operador1` | lista vazia |
| `operador2` → `connection`, `transitions`, `DELETE`, `start` de instância do `operador1` | 403 | 403 “A instância pertence a outro usuário.” (4 de 4) |
| `leitor1` → `/lab/overview` | 403 | 403 |
| Proprietário pede dados de conexão de instância não pronta | 409 | 409 “O desktop ainda não está disponível.” |
| Mesmo `requestId` duas vezes | uma instância | 202 e depois 200 `replay=true`, mesmo id |
| 2ª instância do mesmo usuário | 409 cota | 409 “Cota do usuário excedida (1/1 VMs…)” |
| Capacidade global (2 VMs, 3072 MiB) | excedente recusado | 409 “Capacidade do laboratório esgotada (2/2 VMs, 3/4 vCPU, 3072/3072 MiB)” |
| Cancelar instância ainda na fila | excluída sem tocar no host | `LAB-TESTEADMIN-6D52E9` → excluída |
| Cancelar instância que já entrou em clonagem | 409 (tarefa em andamento) | 409 — comportamento correto; o script marcou “FALHA” por expectativa errada |

Também no T-VDI-01: repetir o `requestId` devolveu a mesma instância (`replay=true`), sem segunda clonagem.
