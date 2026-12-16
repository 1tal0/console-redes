# Infraestrutura e máquinas virtuais (seção 9.2, p.11)

Dados coletados no host em 13/12/2026 com `VBoxManage showvminfo/showmediuminfo` e `Get-CimInstance` (somente leitura).

## Host físico
| Item | Valor |
|---|---|
| Sistema | Windows 11 Pro 10.0.26300 |
| CPU | Intel Core i5-1235U — 10 núcleos, 12 threads (vCPU ≠ núcleo físico) |
| Memória | 16 069 MiB (≈ 2,5 GiB livres com Debian e Ubuntu ligados) |
| Disco | C: ≈ 137 GB livres |
| Hipervisor | Oracle VirtualBox 7.2.16r174877 |
| Agente | `vdi-agent` 2.1.0 (Node.js 22) em 192.168.56.1:4443, tarefa agendada `ConsoleN2-vdi-agent`; log operacional `logs\operacoes-AAAAMMDD.jsonl`, saída do processo em `logs\agent-AAAAMMDD-HHmmss.log` (um por início) |

## VMs
| VM | SO | vCPU | RAM | Disco (capacidade / ocupado) | Adaptadores (modo · rede · MAC) |
|---|---|---|---|---|---|
| Debian-Server | Debian 13 trixie | 1 | 2048 MiB | 20 GiB / 15 GiB, VDI dinâmico | 1 NAT · 08:00:27:A4:FD:6C; 2 Rede interna `lab` · **08:00:27:7D:1E:AD** (enp0s8); 3 Host-only · 08:00:27:1F:3A:CB |
| Ubuntu | Ubuntu 25.04 | 2 | 4096 MiB | 25 GiB / 18 GiB | 1 Rede interna `lab` · **08:00:27:22:87:5B** (enp0s3); 2 NAT · 08:00:27:89:03:9C |
| BASE-LINUX-v1 | Debian 13 trixie + XFCE + xrdp | 1 | 2048 MiB | 10,4 GiB / 7,6 GiB | 1 `lab` · 08:00:27:A1:BE:6A; 2 NAT (clones recebem MACs novos) |
| LAB-* (clones) | da base | perfil | perfil | clone completo (`--mode machine`) do snapshot do catálogo, **`v1.3.0`** desde 15/12/2026 | 1 `lab` (MAC gerado; DUID DHCP gerada pelo clone), 2 NAT (MAC gerado) |

## Endereçamento
| Rede | Sub-rede | Endereços | DHCP |
|---|---|---|---|
| Interna `lab` (serviços) | 192.168.100.0/24, **sem gateway** | .10 Debian (estático); .20 Ubuntu (reserva Kea); .100–.150 faixa dinâmica (clones) | Kea só em enp0s8 |
| Host-only (administração) | 192.168.56.0/24 | .1 host (agente); .10 Debian | VirtualBox: **desabilitado** |
| NAT | por VM (10.0.x.0/24) | rota padrão do Ubuntu/clones para atualizações | VirtualBox NAT |

DNS: 192.168.100.10 (BIND), zona `empresa.test` e reversa `100.168.192.in-addr.arpa`; registros `site`, `mail`,
`console`, `ns1` → .10, MX `mail.empresa.test`. Domínio de roteamento `~empresa.test` no perfil do Ubuntu.

## Topologia, fluxos e portas

```mermaid
flowchart LR
  subgraph HOST["Host físico Windows 11 (VirtualBox 7.2.16)"]
    AG["vdi-agent\nHTTPS 192.168.56.1:4443"]
    VB[(VBoxManage)]
    AG --> VB
  end
  subgraph LAB["Rede interna lab 192.168.100.0/24"]
    DEB["Debian 192.168.100.10\nConsole HTTPS :3443 · API · SQLite\nBIND :53 · Kea :67 · Chrony :123\nApache :80 · vsftpd :21 · Postfix :25\nDovecot :143 · OpenSSH :22"]
    UBU["Ubuntu 192.168.100.20\nFirefox · cliente RDP · chrony"]
    VM["LAB-* clones .100–.150\nxrdp :3389"]
  end
  UBU -- "HTTPS 3443" --> DEB
  UBU -- "DNS 53, DHCP 67/68, NTP 123, HTTP 80, FTP 21, SMTP 25, IMAP 143" --> DEB
  UBU -- "RDP 3389" --> VM
  VM -- "DHCP 67/68, DNS 53" --> DEB
  DEB -- "HTTPS 4443 (host-only 192.168.56.0/24, token + CA)" --> AG
  DEB -- "TCP 3389 (sonda de prontidão)" --> VM
  VB -. "clone / start / stop" .-> VM
```

| Origem → destino | Porta | Finalidade |
|---|---|---|
| Ubuntu → Debian | TCP 3443 | Console e API (HTTPS) |
| Debian → host | TCP 4443 | Agente (HTTPS, token, origem restrita a .56.10) |
| Debian → clones | TCP 3389 | Prontidão do desktop |
| Ubuntu → clones | TCP 3389 | Sessão RDP do usuário |
| Clientes → Debian | UDP 67/68, UDP/TCP 53, UDP 123 | DHCP, DNS, NTP |
| Ubuntu → Debian | TCP 80/21/25/143/22 | Serviços da base (sem TLS, isolados na rede `lab`) |
| Host → Debian | TCP 22 (192.168.56.10) | SSH administrativo por chave (único serviço do Debian na host-only) |

## Exposição por interface do Debian (PEND-002, conferida em 15/12/2026)
Fluxos legados sem TLS ficam só na rede interna `lab` (seção 7.1 e observação da p.5). A restrição é feita pelo
endereço de escuta de cada serviço, sem firewall: depois dela, a host-only só expõe o SSH, e nenhuma regra adicional
de nftables é necessária (`/etc/nftables.conf` permanece sem regras).

| Serviço | Protocolo/porta | Escuta | Origem autorizada | Justificativa |
|---|---|---|---|---|
| Painel e API | TCP 3443 (HTTPS) | 192.168.100.10 | rede `lab` (Ubuntu) | administração, com TLS |
| Apache (site) | TCP 80 (HTTP, sem TLS) | **192.168.100.10** (`Listen 192.168.100.10:80`) | rede `lab` | site e arquivos publicados pelo FTP; sonda de saúde/latência do backend |
| vsftpd | TCP 21 (sem TLS) | 192.168.100.10 | rede `lab` | FTP da base (o backend é o cliente) |
| Postfix | TCP 25 (sem TLS) | 192.168.100.10, 127.0.0.1 | rede `lab` | SMTP da base |
| Dovecot | TCP 143 (sem TLS) | 192.168.100.10, 127.0.0.1 | rede `lab` | IMAP da base |
| BIND | UDP/TCP 53 | 192.168.100.10, 127.0.0.1 e endereços IPv6 | `allow-query`/`allow-recursion` = 127.0.0.1 e 192.168.100.0/24 | consultas por IPv6 ou de outras redes recebem REFUSED (conferido) |
| Kea | UDP 67 | 192.168.100.10 (enp0s8) | rede `lab` | DHCP só na rede interna |
| Chrony | UDP 123 | 192.168.100.10 | `allow 192.168.100.0/24` | NTP para o Ubuntu e os clones |
| OpenSSH | TCP 22 | todas | host (192.168.56.1) e rede `lab` | canal administrativo por chave; não restringido para não bloquear o único acesso remoto |
| avahi-daemon | UDP 5353 (mDNS) | todas | — | serviço padrão do sistema, sem dados do projeto; fora do escopo do console |
| cupsd, rndc | TCP 631, 953 | 127.0.0.1/::1 | local | não expostos |
| Samba (smbd/nmbd) | TCP 139/445, UDP 137/138 | **desativado** | — | não usado pelo console (compartilhamento de 17/09, anterior ao projeto); pacotes e `/srv/samba` preservados |

Procedimento reproduzível (Debian / administrador, com o console da VM disponível):
`sudo bash infra/isolar-servicos-legados.sh --simular` e depois `--aplicar --desativar-samba`. O script grava
backup em `/var/backups/console-n2/isolamento-<data>/`, troca `Listen 80` por `Listen 192.168.100.10:80`, cria o drop-in
`/etc/systemd/system/apache2.service.d/console-n2-rede.conf` (After/Wants=`network-online.target`), roda
`apache2ctl configtest`, reinicia, confere a escuta e o HTTP 200 do site, restaura o arquivo anterior em qualquer
falha e, com a opção explícita, desativa `smbd`, `nmbd` e `samba-ad-dc`. As instruções de reversão são impressas ao final.

Redirecionamentos NAT do VirtualBox: nenhum. Os residuais de testes antigos (`aceite-api` 127.0.0.1:40301→3000 e
`aceite-ui` 127.0.0.1:45173→5173 no Debian; `aceite-cliente` 127.0.0.1:40302 no Ubuntu) foram removidos em
15/12/2026 com `VBoxManage controlvm <vm> natpf<n> delete <regra>`. Os adaptadores NAT e host-only foram mantidos.

## Dependências entre serviços
DHCP entrega DNS .10 → resolução `*.empresa.test` → Apache/FTP/correio por nome. Clones dependem de Kea (IP) e do
agente (ciclo de vida). Chrony do Ubuntu e dos clones aponta para .10. O console depende de SQLite local e,
para o laboratório, do agente; não depende do SSH nem do Apache.

## Preservado, alterado e acrescentado desde a N1
- **Preservado:** Apache, vsftpd, Postfix, Dovecot, OpenSSH e o site; Debian estático em .10.
- **Alterado:** Ubuntu passou de IP estático para DHCP com reserva .20 ([migração](evidencias/prioridade-1/README.md));
  `/etc/hosts` do Ubuntu sem entradas ativas de `empresa.test`; console servido por Node em HTTPS 3443.
- **Acrescentado:** BIND 9, Kea, Chrony servidor, adaptador host-only no Debian, base `BASE-LINUX-v1`, agente no host.

## Recriação das VMs
1. Debian: instalar Debian 13, 1 vCPU/2 GiB/20 GiB; adaptadores NAT, Rede interna `lab`, Host-only; IP estático
   192.168.100.10/24 em enp0s8 e 192.168.56.10/24 na host-only; instalar os serviços da N1 e seguir
   [implantação](implantacao.md), [DNS](DNS_BIND9.md), [DHCP](DHCP_KEA.md), [Chrony](NTP_CHRONY.md).
2. Ubuntu: Ubuntu 25.04, 2 vCPU/4 GiB; adaptador 1 `lab` (MAC 08:00:27:22:87:5B para a reserva), adaptador 2 NAT;
   perfil NetworkManager `enp0s3` em DHCP com domínio `~empresa.test`; chrony com `server 192.168.100.10 iburst`.
3. Base: [preparar-base.md](../infra/base-image/preparar-base.md). Discos de VM não são versionados (seção 10).
   Cadeia de snapshots (15/12/2026): `v1.0.0 → v1.1.0 → v1.2.0 → { estado-pos-v1.2.0-preservado, v1.3.0 }`; versão em
   uso: **v1.3.0**, disco `{4d9e4f01-…}.vdi`, SHA-256 `483A9CE110D51D4A9870E518A702A1F47FC0C3F2BD59BD613F0AFFB9FE384166`.
   O checksum de cada versão anterior está em `infra/base-image/catalogo.json` (`chain`).

## Capacidade do laboratório (conferida em 15/12/2026 no `backend.env`)
`LAB_MAX_VMS=2`, `LAB_MAX_VCPU=4`, `LAB_MAX_RAM_MB=3072`, `LAB_HOST_MARGIN_MB=512`; cota padrão por usuário:
`LAB_USER_MAX_VMS=1`, `LAB_USER_MAX_VCPU=2`, `LAB_USER_MAX_RAM_MB=2048`; validade padrão de 120 min (aviso 15 min antes).
Até duas instâncias podem existir ao mesmo tempo, no máximo uma por usuário. Justificativa em
[capacidade](laboratorio/capacidade.md).

## Atualização do console
`sudo bash infra/atualizar-console.sh` no Debian, a partir do checkout limpo (banco preservado, backup em
`/var/backups/console-n2`). Procedimento completo em [implantação](implantacao.md).

## Migração do cliente para DHCP e reversão
Procedimento real executado e evidenciado em [evidencias/prioridade-1/README.md](evidencias/prioridade-1/README.md)
e no diário [finalizacao-n2.md](finalizacao-n2.md) (PEND-003): perfil `enp0s3` (DHCP) com prioridade 100;
reversão pelo console da VM: `nmcli con mod enp0s3 connection.autoconnect-priority 0 && nmcli con up netplan-enp0s3 ifname enp0s3`.
