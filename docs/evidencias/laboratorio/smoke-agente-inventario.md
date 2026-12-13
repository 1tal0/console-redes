# Teste de fumaça do vdi-agent contra o VirtualBox real (somente leitura)

- **Versão:** `50577af` (agent.js 2.0.0)
- **Ambiente:** host físico Windows 11, VirtualBox 7.2.16r174877, usuário dono das VMs
- **Data/hora (UTC):** 2026-12-13T14:19:15Z
- **Ação:** `createAgent` em loopback HTTP com token temporário e um `runVBox` que **bloqueia** qualquer comando
  que não seja de leitura (`--version`, `list`, `showvminfo`, `guestproperty enumerate`, `metrics query`).
  Chamadas: `GET /api/agent/inventory`, `GET /api/agent/metrics`.

| Item | Esperado | Obtido |
|---|---|---|
| Inventário do host | CPU, RAM, disco, versão do VirtualBox | 12 CPUs lógicas; 16 069 MiB total; 2 591 MiB livres; 137,34 GB livres em C:; 7.2.16r174877 |
| Imagem do catálogo | BASE-LINUX-v1 registrada e desligada | registrada, `poweroff` |
| Snapshot `v1.0.0` | presente após `preparar-base.md` passo 4 | **ausente** (passo manual ainda não executado) |
| VMs do console | nenhuma `LAB-*` | `managed=[]`, `unmanagedLab=[]` |
| Formato de `guestproperty enumerate` (7.2) | `chave = 'valor' @ data FLAGS` reconhecido pelo parser | reconhecido |

**Limite:** não comprova clonagem, primeiro boot nem RDP; esses itens dependem da base preparada (T-VDI-01).
