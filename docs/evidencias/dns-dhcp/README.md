# NV-02 — configuração real do BIND e do Kea (13/12/2026, 16:07 UTC; saída bruta em `nv-02-saida.txt`)

| Verificação | Esperado | Obtido |
|---|---|---|
| `named-checkconf -p` (Debian) | consultas e recursão restritas | `acl redes_lab {127.0.0.1/32; 192.168.100.0/24}`; `allow-query {redes_lab}`; `recursion yes` com `allow-recursion {redes_lab}`; `listen-on {127.0.0.1; 192.168.100.10}` |
| `named-checkzone` direta e reversa | OK | OK / OK |
| TCP 53 | só .10 e loopback (IPv4) | 192.168.100.10:53 e 127.0.0.1:53 (IPv6 link-local também em escuta) |
| Resolvedor aberto? | não | consulta do host (192.168.56.1) a 192.168.56.10: **sem resposta** (timeout) |
| `kea-dhcp4 -t` | válido | aceito (aviso informativo de socket raw) |
| DHCP concorrente no VirtualBox | nenhum na rede `lab` | único servidor do VirtualBox é o da host-only, **desabilitado** |
| Ubuntu: A, MX, PTR, TCP | respostas do .10 | `site` → .10; MX 10 `mail`; PTR de .10; consulta TCP respondida |
| Ubuntu: nome inexistente | NXDOMAIN | `status: NXDOMAIN` |
| Ubuntu: resolvedor normal | `getent` resolve sem /etc/hosts | `getent` → .10; linha antiga em `/etc/hosts` **comentada**; `resolvectl`: DNS .10, domínio `~empresa.test` |
| Ubuntu: site por nome | HTTP 200 | HTTP 200 |
| Ubuntu: concessão DHCP | servidor .10, IP .20 (reserva), DNS .10 | `dhcp_server_identifier=192.168.100.10`, `ip_address=192.168.100.20`, `domain_name_servers=192.168.100.10`, `lease_time=600` |
| Clone do laboratório | concessão dinâmica na faixa | 192.168.100.100 para `08:00:27:e6:ac:09` (log do Kea: DHCPREQUEST/ACK) |

Divergência encontrada e corrigida na documentação: os documentos diziam `recursion no`; a configuração real usa
recursão restrita à rede do laboratório, o que atende à seção 8.1 (não é resolvedor aberto).
