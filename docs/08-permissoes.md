# Matriz de permissões (seção 7, p.4)

Verificada **a cada requisição** no backend (`authMiddleware.requirePermission`/`checkRole`) e, no laboratório,
também por proprietário (`labService.assertAccess`) e no executor remoto (`agent.ownedVm`). Ocultar menus no
frontend é apenas conveniência. O ambiente controla **um** servidor (Debian-Server); toda permissão de operador
refere-se a ele.

| Ação | Administrador | Operador | Leitor |
|---|---|---|---|
| Consultar métricas, estados e saúde | Sim | Sim | Sim |
| Consultar servidores (página Servidores, só leitura) | Sim | Sim | Sim |
| Consultar logs | Todos | Com `logs.read` | Apache e FTP |
| Operar serviços (start/stop/restart) | Sim | Só `services.<svc>.<acao>` atribuídas | Não |
| Enviar arquivos FTP / mensagens de teste | Sim | `ftp.upload` / `mail.send` + caixas atribuídas | Não |
| Ler caixas de correio | Só caixas atribuídas | Só caixas atribuídas | Só caixas atribuídas |
| Alterar configurações (vsftpd, Postfix, Dovecot, SSH, DNS, DHCP, fontes/clientes NTP) e restaurar | Sim | Não | Não |
| Ações operacionais do Chrony | Sim | `ntp.makestep/burst/simulate_offline/recover_online` atribuídas | Não |
| Laboratório: consultar | Todas as instâncias | Próprias (`lab.read`) | Não |
| Laboratório: solicitar / energia / excluir | Sim (inclusive para outro dono) | Próprias (`lab.provision`/`lab.power`/`lab.delete`) | Não |
| Alterar cotas do laboratório | Sim | Não | Não |
| Operações (acompanhar/reconciliar) | Todas | Próprias | Não |
| Consultar auditoria | Global | Próprias ações | Não |
| Criar usuários e atribuir permissões | Sim | Não | Não |

Permissões de operador são explícitas (lista em `permissions.js`, editadas em Gerenciamento de Usuários) e
dependências são validadas (ex.: `lab.provision` exige `lab.read`). Toda recusa gera evento “negado”.
