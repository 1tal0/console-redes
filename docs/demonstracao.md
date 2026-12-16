# Roteiro da demonstração — 10 minutos (seções 13 e 14)

## Preparação (antes da apresentação, sem instalar nada ao vivo)
- [ ] Host: VirtualBox aberto; `ConsoleN2-vdi-agent` ativo; Debian e Ubuntu ligados; base desligada com snapshot `v1.3.0` (catálogo).
- [ ] Debian: `systemctl is-active console-n2 named kea-dhcp4-server chrony apache2 vsftpd postfix dovecot ssh`.
- [ ] Contas fictícias: `admin` (administrador), `operador1` com `lab.*`, `services.vsftpd.*`, `ntp.*`, `ftp.*`, `mail.*`; `leitor1`.
- [ ] Dados fictícios: remover pelo painel (DNS → Excluir, com auditoria) o registro residual `n2-validacao.empresa.test A 192.168.100.210`;
      criar antes `demo.empresa.test` apenas se quiser mostrar restauração.
- [ ] Uma instância `LAB-*` de **contingência** já criada e **Disponível** (do `operador1`), para o caso de o
      provisionamento ao vivo passar do tempo.
- [ ] Ubuntu: Firefox em `https://console.empresa.test:3443`, terminal aberto, Remmina/xfreerdp instalados.
- [ ] Anotar: URL do repositório, tag `entrega-final-n2` e `git rev-parse entrega-final-n2`.

## Roteiro
| Tempo | Conteúdo | Ações no painel | Efeito mostrado no cliente |
|---|---|---|---|
| 0:00–1:00 | Problema, arquitetura, aplicação no Campus Acopiara | README (diagrama) | — |
| 1:00 | **Iniciar o provisionamento** (operador1, perfil micro) | Laboratório → Solicitar VM | estado “Solicitada → Em criação” |
| 1:15–3:00 | DNS e DHCP | DNS: criar `demo` A .150 → confirmação → nova versão; DHCP: concessão do Ubuntu (reserva .20) | Ubuntu: `dig demo.empresa.test +short`; `dig inexistente.empresa.test` (NXDOMAIN); `resolvectl status enp0s3` (DNS .10 via DHCP); restaurar o registro e repetir `dig` |
| 3:00–6:00 | Laboratório | voltar à instância: transições até **Disponível**, “Pronto em N s”, atribuído × medido; **Dados de conexão** | `xfreerdp /v:IP /u:...` → no desktop `hostnamectl; nproc; free -h`; outro usuário (leitor1) não vê a VM; se exceder o tempo, usar a instância de contingência e mostrar o estado real da nova |
| 6:00–8:00 | Serviço exclusivo (Chrony) | NTP: fontes e clientes; Simular indisponibilidade → Recuperar; tabela do experimento (A–E) | Ubuntu: `chronyc -n sources` (`^* 192.168.100.10`), `chronyc tracking` |
| 8:00–9:00 | Autorização, auditoria e recuperação | leitor1 tenta “Solicitar VM” → 403; Auditoria filtrada pelo `correlationId` da VM; Gestão de Serviços → OpenSSH → Resumo (controle local independente do SSH) | evento “negado” na trilha |
| 9:00–10:00 | Repositório, documentação, versão, limites | GitHub: tag e hash; `docs/CORRECOES.md` e limitações do README | — |

## Encerramento
Excluir a VM criada ao vivo (confirmação → “Em exclusão” → “Excluída”) se houver tempo; caso contrário, deixar
para depois — a validade (TTL) a removerá com aviso prévio.
