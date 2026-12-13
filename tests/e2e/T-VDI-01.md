# T-VDI-01 — Solicitar perfil pelo console e acessar a VM pelo Ubuntu

Requisito: seção 8.3 (p.7), 8.3.1 itens 6–7 e 10 (p.8), 12.4 (p.15). Pré-requisitos: base preparada
(`infra/base-image/preparar-base.md`), agente em execução (`vdi-agent/instalar-tarefa.ps1`), backend com
`LAB_CREDENTIAL_KEY` e `VDI_AGENT_TOKEN`.

| # | Máquina / usuário | Ação | Resultado esperado |
|---|---|---|---|
| 1 | Host / dono das VMs | `VBoxManage list vms > antes.txt` e `Get-FileHash ...\BASE-LINUX-v1.vdi -Algorithm SHA256` | Lista e hash registrados |
| 2 | Ubuntu / Firefox, operador com `lab.*` | Laboratório → perfil Micro → Solicitar VM; anotar horário | Linha nova em **Solicitada**, tarefa `provision` |
| 3 | Ubuntu | Acompanhar sem recarregar | Solicitada → Em criação → Iniciando → **Disponível**; coluna “Pronto em N s” |
| 4 | Ubuntu | **Dados de conexão** | IP 192.168.100.1xx:3389, usuário e senha da instância |
| 5 | Ubuntu / terminal | `xfreerdp /v:IP /u:USUARIO /cert:ignore` (ou Remmina) | Desktop XFCE abre |
| 6 | Dentro do desktop | `hostnamectl; cat /etc/machine-id; nproc; free -h; ip -br address; systemctl is-active xrdp; ss -lnt; ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub` | hostname `lab-...` (≠ Ubuntu), 1 vCPU, ~1 GiB, xrdp `active`, 3389 em escuta |
| 7 | Dentro do desktop | Criar `~/tarefa.txt` com a data (tarefa no desktop) | Arquivo criado |
| 8 | Ubuntu / painel | **Desligar** → confirmar | Desligada; reserva de CPU/RAM liberada nos cards |
| 9 | Ubuntu / painel | **Excluir** → confirmar | Em exclusão → Excluída (histórico) |
| 10 | Host | `VBoxManage list vms > depois.txt`; `Compare-Object (gc antes.txt) (gc depois.txt)`; hash da base | Sem diferença; hash idêntico ao passo 1 |
| 11 | Painel / admin | Trilha de Auditoria → Laboratório; filtrar pelo `correlation_id` da solicitação | Solicitação, transições e conclusão ligadas |

Evidência em `docs/evidencias/laboratorio/T-VDI-01/`: `README.md` com versão (`git rev-parse HEAD`),
horários e saídas dos comandos; capturas dos passos 3, 4, 6, 9 e 11 (sem a senha visível).
