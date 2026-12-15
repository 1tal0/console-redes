# A15-PEND-005: identidade DHCP própria dos clones (seções 8.3.1 itens 3 e 6 e 12.4)

**Versão:** commit `726ad1b`. **Imagem-base v1.3.0**, autorizada pelo desenvolvedor em 15/12/2026.
- **Checksum:** `483A9CE110D51D4A9870E518A702A1F47FC0C3F2BD59BD613F0AFFB9FE384166`.
- **Disco:** `{4d9e4f01-…}.vdi`, filho do disco da v1.2.0, cujo checksum `DB9CDACE…E939` continua inalterado.

## Causa (diagnóstico num clone descartável da v1.2.0, `LAB-UADMIN-33CF98`, só leitura)
- **Cliente DHCP:** `dhcpcd` 10.1.0 (`dhcpcd-base`), iniciado pelo **ifupdown** (`networking.service`,
  `/etc/network/interfaces.d/lab`: `iface enp0s3 inet dhcp`). O NetworkManager só gerencia a NAT (`enp0s8`); não
  há dhclient nem systemd-networkd.
- **Como o identificador é montado:** com a opção `duid` do `/etc/dhcpcd.conf`, o client-id é
  `ff` + IAID (4 últimos bytes do MAC) + DUID.
- **Onde a DUID fica:** em `/var/lib/dhcpcd/duid` = `00:01:00:01:32:a8:68:1a:08:00:27:a1:be:6a`, uma DUID-LLT gerada
  na base em 06/12, às 15:38, com o MAC da base, e reutilizada por todos os clones. Também eram herdados o
  `/var/lib/dhcpcd/secret` (endereços IPv6 privados estáveis) e as concessões da base.
- **Por que permanecia:** o `lab-firstboot.service` era `After=network-online.target`. No clone, o DHCP saía às
  20:04:58 (hostname ainda `BASE-LINUX-v1`) e a personalização rodava só às 20:05:25.
- **Concessão no Kea (antes):** `192.168.100.105, 08:00:27:e8:f6:1d,
  ff:27:e8:f6:1d:00:01:00:01:32:a8:68:1a:08:00:27:a1:be:6a, …, base-linux-v1`.

## Correção
| Arquivo | Alteração |
|---|---|
| `infra/base-image/lab-dhcp-identity.service` (novo) | `DefaultDependencies=no`, `After=local-fs.target`, `Before=network-pre.target networking.service ifup@enp0s3.service NetworkManager.service sysinit.target`, `ConditionPathExists=!/var/lib/lab-dhcp-identity.done`, `WantedBy=sysinit.target` |
| `infra/base-image/lab-firstboot.sh` | modo `--identidade-rede`: remove `/var/lib/dhcpcd/{duid,secret,*.lease*}` e as concessões e o `secret_key` do NetworkManager; tenta uma vez (sem laço) antecipar o hostname; grava a marca (uma vez por instância). Na etapa principal, registra a DUID do clone no log |
| `infra/base-image/preparar-base.md` | instalação da nova unidade, limpeza da identidade DHCP antes do snapshot, registro da v1.3.0 |
| `infra/base-image/catalogo.json` | versão 1.3.0, snapshot `v1.3.0`, checksum real e cadeia `chain` (1.0.0 → 1.1.0 → 1.2.0 → 1.3.0), sem alterar checksums anteriores |
| `tests/unit/test_lab_firstboot.py` | ordem antes da rede, marca de uma vez, remoção da DUID, nenhum `sleep` na etapa de rede (7/7) |
| `vdi-agent/iniciar.ps1` | defeito encontrado nesta validação: depois de parar a tarefa, o agente não voltava (o log seguia preso ao `node` antigo, e o script saía com código 0 sem nova tentativa). Agora espera o processo antigo terminar e sai com erro se o `node` não iniciar. Parar e iniciar em seguida: agente no ar em ≈ 1 s |

## Geração da v1.3.0 (host; comandos no convidado por `VBoxManage guestcontrol`)
1. Backup do `.vbox` e conferência do checksum da v1.2.0.
2. A base estava ligada pela interface gráfica (desde 19:58:59, não pelo assistente). Com autorização, o estado foi
   preservado no snapshot `estado-pos-v1.2.0-preservado` (fora do catálogo), seguido de desligamento ACPI e
   `snapshot restore v1.2.0`.
3. Boot headless; instalação dos três arquivos (SHA-256 iguais aos do repositório: `39445613…`, `cd8d44fc…`,
   `fa7df39e…`); `systemctl enable`; `systemd-analyze verify` sem apontamentos.
4. Rede parada, limpeza conferida (sem DUID, `secret`, concessões, marcas e chaves de host; `machine-id` vazio),
   desligamento ACPI e `snapshot take v1.3.0`.
5. Árvore: `v1.0.0 → v1.1.0 → v1.2.0 → { estado-pos-v1.2.0-preservado, v1.3.0 }`.
6. Catálogo do agente e do backend atualizados; backend implantado (usuários 10 → 10, instâncias 14 → 14, NV-06 ok).

## Validação com dois clones da v1.3.0 (em sequência, pela cota de 1 VM por usuário)
| | Clone A `LAB-UADMIN-7BFF96` | Clone B `LAB-UADMIN-F6AE49` |
|---|---|---|
| MAC (enp0s3) | 08:00:27:f8:aa:5b | 08:00:27:7b:dc:21 |
| Hostname | lab-uadmin-7bff96 | lab-uadmin-f6ae49 |
| machine-id | 01eb03e8f5674376b4c602cad76a1def | f668ee66cab74592be730db26297d135 |
| DUID (`/var/lib/dhcpcd/duid`) | 00:01:00:01:32:b4:88:5b:**08:00:27:f8:aa:5b** | 00:01:00:01:32:b4:8a:4b:**08:00:27:7b:dc:21** |
| Client-id no Kea | ff:27:f8:aa:5b:00:01:00:01:32:b4:88:5b:08:00:27:f8:aa:5b | ff:27:7b:dc:21:00:01:00:01:32:b4:8a:4b:08:00:27:7b:dc:21 |
| IP | 192.168.100.106 | 192.168.100.107 |
| Ordem no 1º boot (monotônico) | identidade 30,9 s → rede 41,4 s → DUID gerada 20:23:07 | identidade 30,9 s → rede 41,0 s → DUID gerada 20:31:23 |
| Pronto (RDP) | 157 s | 151 s |

- **Distintos e sem o MAC herdado:** as DUIDs dos dois clones são diferentes e usam o MAC do próprio clone.
  Nenhuma concessão emitida no Kea desde 20:20 contém `08:00:27:a1:be:6a` (contagem: 0).
- **Persistência no reinício:** o clone A foi desligado e ligado pelo console e manteve DUID, machine-id, hostname e
  IP. A etapa de rede não rodou de novo (`inactive`, marca de 20:22:56 preservada), e o novo pedido saiu com o
  hostname `lab-uadmin-7bff96`, registrado no Kea.
- **DHCP e personalização:** a concessão e a renovação funcionam (servidor .10). Hostname, machine-id, chaves de host
  SSH regeneradas e conta do proprietário funcionam como antes; o `lab-firstboot` registrou "identidade aplicada".
- **Acesso remoto:** a credencial entregue pelo console autenticou `uadmin` no clone (PAM via `guestcontrol`), e uma
  senha errada foi recusada. `xrdp` e `xrdp-sesman` estão ativos, e a porta 3389 responde a partir da rede `lab` nos
  dois clones. O teste `xfreerdp3 +auth-only` foi **descartado como evidência**: com o xrdp, o resultado é igual com
  senha certa e errada (o xrdp autentica na tela de login, sem NLA).
- **Base intacta:** depois dos três clones (todos excluídos pelo console), os checksums da v1.3.0 e da v1.2.0
  continuam iguais. Nenhuma VM preexistente foi tocada.

## Limitação restante
- **Hostname herdado só na primeira concessão:** a primeira concessão de cada clone ainda registra o hostname
  `base-linux-v1` (opção 12), porque a leitura antecipada de `/Lab/Hostname` roda antes de o módulo `vboxguest` terminar
  de carregar (≈ 36 s, contra ≈ 30 s da etapa de rede). Na renovação seguinte, cerca de 5 min depois e sem reinício,
  o Kea passa ao hostname da instância (clone B: `lab-uadmin-f6ae49`).
- **A identidade DHCP não é afetada:** a DUID e o client-id já são próprios desde o primeiro pedido.
- **Correção possível, se desejada:** `modprobe vboxguest` antes da leitura na etapa de rede. Exige uma nova versão da
  base (v1.3.1) e nova autorização; não foi feita.
- **Journal da preparação no clone:** o `journal` do clone contém o boot de preparação da base (a limpeza de
  `journalctl --vacuum` preserva o arquivo ativo). São registros do sistema, sem segredos; o comportamento já existia
  nas versões anteriores.

## Correção posterior (15/12/2026, A15-PEND-007)
- **O que eu tinha registrado:** que o `iniciar.ps1` estava corrigido ("parar e iniciar em seguida: agente no ar em
  ≈ 1 s").
- **O que mostrou ser insuficiente:** na rotação do token, o primeiro início após parar falhou de novo. A causa
  real, capturada na saída do script, é que o **PowerShell** da execução anterior (que faz o `Out-File` do `*>>`), e
  não o `node`, ainda segurava `agent-AAAAMMDD.log`.
- **Correção definitiva:** um log por início (`agent-AAAAMMDD-HHmmss.log`). Validada com três ciclos seguidos de
  parar e iniciar (0,5 s de intervalo): agente no ar em ≈ 1 s nos três.

