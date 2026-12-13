# NV-02 — Configuração real do BIND e do Kea

Seções 8.1, 8.2 (p.6) e 12.1–12.2 (p.14). Debian / italo (sudo):

```bash
sudo named-checkconf -p | grep -E 'recursion|allow-query|allow-recursion|listen-on'   # recursion no; allow-query { localhost; 192.168.100.0/24; }
sudo named-checkzone empresa.test /etc/bind/db.empresa.test
sudo named-checkzone 100.168.192.in-addr.arpa /etc/bind/db.192.168.100
sudo ss -lntup | grep -E ':53 |:67 '                       # named em 127.0.0.1/192.168.100.10; kea só em 192.168.100.10:67
sudo kea-dhcp4 -t /etc/kea/kea-dhcp4.conf
sudo tcpdump -ni enp0s8 -c 12 'udp port 67 or udp port 68'  # durante "nmcli con up enp0s3" no Ubuntu: Discover/Offer/Request/ACK, server-id .10
```

Host físico (dono das VMs): `VBoxManage list dhcpservers` → nenhum servidor na rede interna `lab` (o da host-only está desabilitado).

Ubuntu / usuário: `dig @192.168.100.10 site.empresa.test A +noall +answer`, `dig +tcp @192.168.100.10 site.empresa.test A`,
`dig @192.168.100.10 inexistente.empresa.test A` (status **NXDOMAIN** no cabeçalho), `dig @192.168.100.10 google.com A` (REFUSED/sem recursão),
`getent hosts site.empresa.test`, `resolvectl status enp0s3`, `grep -n empresa /etc/hosts` (nenhuma entrada ativa).

Evidência: `docs/evidencias/dns-dhcp/nv-02.md` com versão e horários.
