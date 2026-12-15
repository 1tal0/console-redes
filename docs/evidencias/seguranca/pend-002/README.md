# A15-PEND-002: isolamento dos serviços legados sem TLS (15/12/2026)

- **Requisito:** seção 7.1 (p.5; "restringir a rede de administração") e observação da p.5 ("fluxos legados sem TLS
  deverão permanecer isolados e documentados").
- **Antes** (auditoria das 17:3x UTC):
  - o Apache escutava em `*:80`, IPv4 e IPv6;
  - o Samba escutava em `0.0.0.0:139/445` e `[::]:139/445`, e o `nmbd` nas portas UDP 137/138 de todas as interfaces;
  - do host, as portas 80, 139 e 445 de 192.168.56.10 estavam abertas e `GET http://192.168.56.10/` respondia 200;
  - havia três redirecionamentos NAT residuais;
  - o nftables não tinha regras.
- **Versão:** `infra/isolar-servicos-legados.sh` (SHA-256 `c0a6437f…0a53`), executado de `/home/italo` antes do commit.

## Alterações
| Onde | Quem/como | Alteração | Backup / reversão |
|---|---|---|---|
| Host Windows | assistente, conta dona das VMs, 18:2x UTC | `VBoxManage controlvm Debian-Server natpf1 delete aceite-api` e `aceite-ui`; `controlvm Ubuntu natpf2 delete aceite-cliente`. Antes da remoção, nada escutava nos destinos (3000 e 5173 no Debian, 40302 no Ubuntu) | regras anteriores registradas aqui: `aceite-api,tcp,127.0.0.1,40301,,3000`; `aceite-ui,tcp,127.0.0.1,45173,192.168.100.10,5173`; `aceite-cliente,tcp,127.0.0.1,40302,,40302` |
| Debian | `sudo bash isolar-servicos-legados.sh --aplicar --desativar-samba` (Samba desativado com autorização do desenvolvedor) | `Listen 80` → `Listen 192.168.100.10:80`; drop-in `apache2.service.d/console-n2-rede.conf` (After/Wants=network-online.target); `configtest` "Syntax OK"; `disable --now smbd nmbd`; `disable samba-ad-dc` | `/var/backups/console-n2/isolamento-20261215152526/` (`ports.conf`, escuta e estado do Samba antes e depois) |

Pacotes, `smb.conf`, `/srv/samba` e os adaptadores NAT e host-only foram preservados.

## Verificações reais depois da alteração
**Host físico → 192.168.56.10 (2026-12-15T15:26:02, UTC−3):**
```
TCP 80    -> inacessivel
TCP 139   -> inacessivel
TCP 445   -> inacessivel
TCP 22    -> ABERTA          (SSH administrativo preservado)
TCP 3443  -> inacessivel     (o painel escuta só na rede lab)
HTTP http://192.168.56.10/ -> falha (Impossível conectar-se ao servidor remoto)
agente 192.168.56.1:4443 escutando: True
```
Também no host, `VBoxManage showvminfo` não mostra mais nenhuma linha `Forwarding` e os `.vbox` não contêm
`aceite-`. As portas 40301, 45173 e 40302 do host deixaram de escutar.

**Ubuntu (2026-12-15T18:26:48Z):**
```
site HTTP: 200
arquivo publicado (FTP→Apache): 200      http://site.empresa.test/arquivos/teste-tbase-20261213132822.txt
painel HTTPS: 200
DNS getent: 192.168.100.10  site.empresa.test
DNS NXDOMAIN: status: NXDOMAIN
DNS TCP: 192.168.100.10
banner 21: 220 (vsFTPd 3.0.5)
banner 25: 220 mail.empresa.test ESMTP Postfix (Debian)
banner 143: * OK [CAPABILITY IMAP4rev1 ...
DHCP: dhcp_server_identifier = 192.168.100.10; concessão renovada (expira 597 s depois da leitura)
Chrony: ^* 192.168.100.10  2  8  377
```

**Debian (2026-12-15T18:27:07Z):**
```
serviços: apache2 named kea-dhcp4-server chrony vsftpd postfix dovecot ssh console-n2 = active
persistência: apache2=enabled smbd=disabled nmbd=disabled samba-ad-dc=disabled
ports.conf: Listen 192.168.100.10:80
drop-in: network-online.target (systemctl show apache2 -p After)
agente (TLS com CA interna, host-only): {"status":"ok","version":"2.0.0",...}
agente sem token: 401
sonda do backend (http://192.168.100.10/): 200
BIND por IPv6 da NAT (fora da ACL): status: REFUSED
journal console-n2 desde 15:25, prioridade warning: sem entradas
```
A escuta completa depois da alteração (`ss -lntup`) está em `escuta-depois.txt` no diretório de backup. Na
rede administrativa, só o SSH continua escutando. O BIND ainda tem escutas IPv6 (incluindo a NAT e a host-only), mas
recusa as consultas, e o avahi (mDNS, UDP 5353) é um serviço do sistema fora do escopo, documentado em
[04-infraestrutura](../../../04-infraestrutura.md#exposição-por-interface-do-debian-pend-002-conferida-em-15122026).

## Firewall
Nenhuma regra de nftables foi adicionada. Com as restrições por endereço de escuta, nenhum fluxo legado sem TLS
alcança a rede administrativa nem a NAT, e um firewall seria apenas uma camada opcional. O SSH não foi restringido,
para não bloquear o único canal administrativo.

## Limitações
- **Sem reinicialização:** a persistência foi conferida pelos arquivos e pelo `systemctl is-enabled`, sem reiniciar o
  Debian (isso interromperia o ambiente). O drop-in garante que o Apache só inicie depois do `network-online.target`;
  o `enp0s8` é configurado pelo `networking.service` (ifupdown), que roda antes desse alvo.
- **Senha no SSH:** a senha de sudo foi passada pelo stdin do `sudo -S` na sessão SSH do assistente, a pedido do
  desenvolvedor, e não foi gravada.
