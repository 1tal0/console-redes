# Roteiro da demonstração: 10 minutos (seções 13 e 14)

**Versão da demonstração:**
- **Aplicação:** a tag `entrega-final-n2` (hash no [pacote de entrega](ENTREGA.md)), conferida em `/opt/console-n2/VERSAO`.
- **Imagem-base:** `BASE-LINUX-v1` snapshot **v1.3.0** (SHA-256 `483A9CE1…4166`).
- **Capacidade:** 2 instâncias no total, no máximo 1 por usuário; validade de 15 a 480 min.

**Ensaio técnico de 15/12/2026:** os tempos de sistema citados abaixo foram medidos no ambiente real
([ensaio](evidencias/demonstracao/ensaio-20261215.md)). A duração da fala do apresentador não foi medida e precisa de
um ensaio com cronômetro (ver checklist).

## Contas e dados fictícios (preparados; nenhuma credencial aparece em capturas)
| Item | Uso na demonstração |
|---|---|
| `admin` (administrador) | operações, DNS, DHCP, laboratório, NTP, auditoria |
| `operador1` (operador com `lab.*`, FTP, NTP e vsftpd) | proprietário da **instância de contingência** (criada pelo admin) |
| `leitor` (leitor) e `operador` (operador sem laboratório) | demonstrar recusas: menus ausentes e 403 registrados como "negado" |
| DNS | `demo.empresa.test A 192.168.100.30` (TTL 60), criado e restaurado ao vivo; o resíduo `n2-validacao` foi removido em 15/12 (operação #27) |
| DHCP | reserva do Ubuntu `08:00:27:22:87:5b` → 192.168.100.20 (existente); faixa .100–.150 para os clones |
| Correio | mensagem fictícia "T-BASE NV07 20261214T1643 console" em `aluno@` (Enviados) e `suporte@` (Caixa de entrada) |
| FTP/site | `teste-tbase-20261213132822.txt` publicado em `http://site.empresa.test/arquivos/` |
| Laboratório | perfil **micro** (1 vCPU/1024 MiB) para a VM ao vivo e para a contingência |

## Roteiro
| Tempo | Conteúdo | Ações no painel (Ubuntu, Firefox, `https://console.empresa.test:3443`) | Efeito mostrado e tempo medido |
|---|---|---|---|
| 0:00–1:00 | Problema, arquitetura, aplicação no Campus Acopiara | diagrama do README; **Servidores** (Debian selecionado; host do laboratório com agente disponível) | — |
| 1:00–1:20 | **Iniciar o provisionamento** (admin, micro, validade 60 min) | Laboratório → Solicitar VM | "Solicitada → Em criação" (resposta em 0,2 s); a VM fica pronta em **≈ 133 s** sozinha, ou ≈ 169 s se outra clonagem estiver em andamento |
| 1:20–2:20 | DNS | DNS → criar `demo` A 192.168.100.30 → confirmação → novo serial; depois, Histórico → Restaurar a versão | terminal do Ubuntu: `dig +short demo.empresa.test @192.168.100.10` → .30; `getent hosts demo.empresa.test`; `dig inexistente.empresa.test` → NXDOMAIN; depois da restauração, `dig demo.empresa.test @192.168.100.10` → NXDOMAIN (criar, consultar e restaurar: 3,2 s) |
| 2:20–3:00 | DHCP | DHCP → Concessões (Ubuntu .20, reserva, validade) e Reservas | `nmcli -t -f DHCP4.OPTION device show enp0s3 \| grep -E 'server_identifier\|domain_name_servers'` → servidor e DNS 192.168.100.10 |
| 3:00–6:00 | Laboratório | voltar à instância: transições até **Disponível**, "Pronto em N s", atribuído × medido; **Logs** (botão da instância, filtrado pela tarefa); **Dados de conexão** | `xfreerdp3 /v:IP /u:USUÁRIO /cert:ignore` → no desktop: `hostnamectl; nproc; free -h`. **Se às 4:30 a VM ainda não estiver Disponível:** usar a contingência `LAB-OPERADOR1-…` e mostrar o estado real da nova |
| 6:00–8:00 | Serviço exclusivo (Chrony) | NTP → fontes e clientes; **Simular indisponibilidade** → **Recuperar**; tabela do experimento (A–E) | painel: fontes 4 online → 0 online/4 offline → 4 online em ≈ 8 s; Ubuntu `chronyc -n sources` mantém `^* 192.168.100.10` (ciclo completo em 11 s) |
| 8:00–9:00 | Autorização, auditoria e recuperação | sair → entrar como `leitor`: sem Laboratório, Auditoria e edição de DNS; voltar como `admin` → Auditoria filtrada pelo `correlationId` da VM e pelo resultado "negado"; Serviços → OpenSSH → Resumo | eventos "Solicitar VM", "Reservar recursos", "Transição"; recusas 403 registradas; SSH parado e iniciado pelo painel ([evidência](evidencias/base/rf-mail-02-rf-ssh-02.md)); atualização sem perda de dados ([PEND-001](evidencias/implantacao/pend-001/README.md)) |
| 9:00–10:00 | Repositório, documentação, versão, limitações | GitHub: tag e hash; `cat /opt/console-n2/VERSAO`; README → Limitações; `docs/CORRECOES.md` | — |

**Operações demoradas ou arriscadas ficam como evidência, não ao vivo:**
- experimento NTP com carga (A–E): [ntp-carga](evidencias/ntp-carga/README.md);
- queda do agente e reconciliação (T-VDI-03): [T-VDI-03](evidencias/laboratorio/T-VDI-03/README.md);
- parar o SSH: [RF-SSH-02](evidencias/base/rf-mail-02-rf-ssh-02.md);
- isolamento de rede: [PEND-002](evidencias/seguranca/pend-002/README.md).

## Contingências
| Falha | Ação |
|---|---|
| A VM ao vivo não fica pronta até 4:30 | contingência `LAB-OPERADOR1-…` (já Disponível): Dados de conexão como admin; continuar mostrando o estado real da nova |
| 409 "Capacidade esgotada" ao solicitar | sobrou instância de ensaio: excluir pelo painel (ou usar a contingência). Planejado: contingência 1/2 + VM ao vivo 1/2 |
| Agente indisponível | o painel mostra "Agente indisponível desde…"; no host: `Start-ScheduledTask ConsoleN2-vdi-agent` (sobe em ≈ 1 s); mostrar a contingência já criada |
| Registro DNS "não some" no resolvedor do Ubuntu | é cache (TTL 60 s): consultar com `@192.168.100.10` |
| Base aparece como "Abortada" no VirtualBox sem ter sido ligada | sessão de cliente encerrada à força (ex.: parada forçada do agente); não afeta os clones. Normalizar antes: `VBoxManage snapshot BASE-LINUX-v1 restore v1.3.0` ([registro](../infra/base-image/preparar-base.md#ocorrência-base-marcada-como-aborted-15122026-205437-utc3)) |
| Relógio divergente (host suspenso) | `chronyc tracking` no Debian e no Ubuntu; o `makestep 1.0 -1` corrige no próximo ciclo ([NTP_CHRONY](NTP_CHRONY.md)) |

## Checklist operacional do dia
**Na véspera ou antes**
- [ ] Ensaio **com cronômetro e fala**, seguindo a tabela acima; anotar o tempo de cada bloco. O ensaio técnico de
      15/12 mediu só as operações do sistema.
- [ ] Tag `entrega-final-n2` criada e implantada (`sudo bash infra/atualizar-console.sh`), com `VERSAO` igual ao hash.

**H − 60 min**
- [ ] Ligar o host e as VMs **sem suspender** o host depois disso.
- [ ] Debian: `systemctl is-active console-n2 named kea-dhcp4-server chrony apache2 vsftpd postfix dovecot ssh` (todos `active`).
- [ ] Debian e Ubuntu: `chronyc tracking` (Ubuntu com `^* 192.168.100.10`; diferença do host em milissegundos).
- [ ] Host: `(Get-ScheduledTask ConsoleN2-vdi-agent).State` = `Running`; painel → Servidores: agente disponível.
- [ ] Laboratório: capacidade **0/2**; excluir pelo painel qualquer instância remanescente de ensaio.
- [ ] Host: `VBoxManage showvminfo BASE-LINUX-v1 --machinereadable | Select-String VMState` = `poweroff` (se `aborted`, ver Contingências).

**H − 45 min: instância de contingência**
- [ ] Admin → Laboratório → Solicitar desktop: proprietário **operador1**, perfil **micro**, validade **480 min**
      (o máximo implementado; criada em H − 45, cobre até cerca de 7 h depois da apresentação).
- [ ] Aguardar **Disponível** (≈ 2–3 min) e anotar o nome `LAB-OPERADOR1-…`.
- [ ] Testar uma vez: Dados de conexão → `xfreerdp3` no Ubuntu → login → sair do RDP.

**H − 15 min**
- [ ] Ubuntu: Firefox no painel (admin), terminal aberto, `xfreerdp3` disponível.
- [ ] `dig demo.empresa.test @192.168.100.10` → NXDOMAIN (sem resíduo de ensaio).
- [ ] Laboratório: capacidade **1/2** (só a contingência); a vaga para a VM ao vivo está livre.
- [ ] Anotar a URL do repositório, a tag e `git rev-parse entrega-final-n2`.

**Depois da apresentação**
- [ ] Excluir pelo painel a VM criada ao vivo e a contingência (ou deixar a validade removê-las, com aviso prévio).
