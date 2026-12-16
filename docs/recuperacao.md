# Recuperação

| Situação | Como o sistema se recupera | Ação humana |
|---|---|---|
| SSH parado | Painel → Gestão de Serviços → OpenSSH → Iniciar (controle local, não usa SSH). Saúde mostra `SSH-2.0` quando volta. | Nenhuma |
| Configuração inválida (vsftpd/Postfix/Dovecot/SSH/DNS/DHCP/NTP) | Validação antes de aplicar; falha de recarga restaura o arquivo anterior; SSH testa nova conexão e reverte | Ver mensagem e histórico de versões |
| Configuração aplicada, mas indesejada | Histórico → Restaurar versão (backup em `/var/backups/console-redes`) | Confirmar |
| Timeout em operação | Estado “resultado desconhecido”; repetição bloqueada; botão **Reconciliar** consulta o estado real | Reconciliar antes de repetir |
| Backend reinicia durante operação | `operations`/`lab_tasks` em execução viram `unknown`; laboratório reconcilia sozinho pelo `operationId` | Nenhuma (serviços: reconciliar) |
| Agente cai | Painel: “Agente indisponível desde…”; tarefas aguardam; instâncias não são dadas como paradas | Tarefa agendada reinicia o agente (1 min); senão `Start-ScheduledTask ConsoleN2-vdi-agent` |
| Provisionamento falha | Remove só o clone da própria operação, libera reserva, estado “falha” com motivo | Excluir o registro (opcional) |
| VM `LAB-*` sem registro | Auditoria “VM do laboratório sem registro detectada”; mantida | Conferir proprietário/UUID e excluir manualmente com `VBoxManage unregistervm <nome> --delete` |
| Console inacessível | — | Console da VM Debian (VirtualBox): `systemctl status console-n2`, `journalctl -u console-n2 -n 100` |
| Perda de acesso ao painel (senha) | — | Console da VM: `sudo -u console-n2 bash /opt/console-n2/backend/scripts/account rotate <usuario>` |
| Banco corrompido | — | `systemctl stop console-n2`; restaurar o backup (ver [implantação](implantacao.md#6-backup)) |

Contingência final: o console de cada VM no VirtualBox (teclado/tela local) permite operar os serviços
manualmente; não é usado como mecanismo normal do painel.
