# T-VDI-03 — Interromper agente e backend durante a clonagem e retomar

Requisito: 8.3 (p.7) e 8.3.1 itens 8–9 (p.8). Coberto também pelo teste automatizado
`backend/test/lab.test.js` (VBoxManage simulado); este roteiro é a verificação real.

| # | Máquina / usuário | Ação | Resultado esperado |
|---|---|---|---|
| 1 | Ubuntu / painel | Solicitar VM perfil Micro | Estado **Em criação** (tarefa `cloning`) |
| 2 | Host | Durante a clonagem: `Stop-ScheduledTask ConsoleN2-vdi-agent` (ou encerrar o processo node do agente) | Painel: “Agente indisponível desde …”; instância não é marcada como desligada |
| 3 | Debian / administrador | `sudo systemctl restart console-n2` | Tarefa passa a **resultado desconhecido** |
| 4 | Host | `Start-ScheduledTask ConsoleN2-vdi-agent` | Agente disponível |
| 5 | Ubuntu / painel | Aguardar | Transição “Reconciliado com o VirtualBox (UUID …)” e retomada até **Disponível**, ou falha com “clone parcial removido” |
| 6 | Host | `VBoxManage list vms` | No máximo uma VM `LAB-*` para a solicitação; nenhuma VM `LAB-*` sem registro |
| 7 | Painel | Cards de capacidade e cota | Reserva coerente (1 instância) |
| 8 | Painel / admin | Auditoria → Laboratório | Eventos “Transição: … → resultado desconhecido” e retomada preservados |

Evidência em `docs/evidencias/laboratorio/T-VDI-03/`.
