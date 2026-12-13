# Manual operacional (seção 9.5, p.12)

## Iniciar e parar
| Componente | Máquina / usuário | Comando |
|---|---|---|
| Console | Debian / admin | `sudo systemctl start|stop|restart console-n2`; estado: `systemctl status console-n2` |
| Agente | Host / dono das VMs | `Start-ScheduledTask ConsoleN2-vdi-agent` / `Stop-ScheduledTask ConsoleN2-vdi-agent` |
| Serviços gerenciados | Painel | Gestão de Serviços → serviço → Operações (confirmação obrigatória) |
| VMs Debian/Ubuntu | Host | VirtualBox (ordem: Debian, depois Ubuntu) |

## Consultar logs
- Painel → Logs do Servidor (filtros e paginação) ou aba **Logs** de cada serviço.
- Debian: `journalctl -u console-n2 -n 200 --no-pager` (API), `journalctl -u named|kea-dhcp4-server|chrony`.
- Host: `vdi-agent\logs\agent-AAAAMMDD.log` (em `%LOCALAPPDATA%\ConsoleN2\agent-runtime`).
- Toda resposta de erro traz `correlationId`; procure-o na Trilha de Auditoria e no journal.

## Diagnosticar falhas
| Sintoma | Verificação |
|---|---|
| Painel “Dados desatualizados” | `systemctl is-active console-n2`; rede `lab`; certificado |
| Serviço “desconhecido” | `systemctl show <unidade> -p ActiveState` no Debian; o console pode estar sem acesso ao systemd |
| “Agente indisponível” | tarefa agendada; `Get-NetTCPConnection -LocalPort 4443`; token/CA iguais nos dois lados |
| VM “resultado desconhecido” | aguardar reconciliação (≤ 10 s após o agente voltar); ver Transições |
| VM presa em “iniciando” | `VBoxManage guestproperty get <LAB-…> /Lab/FirstbootDone`; dentro da VM `/var/log/lab-firstboot.log` |
| 503 em logs | conta `console-n2` sem grupos `systemd-journal`/`adm` (`id console-n2`) |

## Restaurar configurações
Serviço → Configurações → Histórico → **Restaurar** (vsftpd, Postfix, Dovecot, SSH); DNS/DHCP/NTP → Histórico →
Restaurar. Backups: `/var/backups/console-redes/<serviço>`. Limpeza de backups antigos (mensal, admin):
`sudo find /var/backups/console-redes -type f -mtime +90 -print -delete`.

## Recuperar acesso
- Senha do painel: console da VM Debian → `sudo -u console-n2 env CONSOLE_DB_PATH=/var/lib/console-n2/database.sqlite bash /opt/console-n2/backend/scripts/account rotate <usuario>`.
- SSH parado: Painel → OpenSSH → Iniciar (não depende do SSH) — ver [recuperação](recuperacao.md).
- Console fora do ar: console da VM no VirtualBox.

## Repetir testes
- Automatizados (qualquer máquina com Node 22): `npm --prefix backend ci && npm --prefix backend test`;
  `python3 -I tests/unit/test_ntp_helper.py`.
- Reais: roteiros em `tests/e2e/` (T-VDI-01/03/04, NV-02, NV-08, T-BASE) e experimento em [ntp/experimento.md](ntp/experimento.md).
