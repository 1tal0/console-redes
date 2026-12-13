# ADR-002 — DNS e DHCP internos

**Status:** aceito.

## Contexto
Substituir entradas manuais em `/etc/hosts` e o IP estático do cliente por DNS e DHCP gerenciados pelo console,
sem expor resolvedor aberto e sem DHCP concorrente (seções 8.1 e 8.2).

## Alternativas
1. dnsmasq (DNS + DHCP num só processo).
2. BIND 9 (zonas autoritativas) + Kea DHCPv4 (reservas, memfile, validação `-t`).
3. DHCP do VirtualBox + hosts sincronizados.

## Escolha
BIND 9 + Kea DHCPv4.

## Justificativa
- BIND: zonas direta e reversa com SOA/NS/MX, `named-checkzone`/`named-checkconf` antes da recarga,
  recursão e consultas restritas à ACL `redes_lab` (127.0.0.1 e 192.168.100.0/24), escuta só em 127.0.0.1/192.168.100.10.
- Kea: escuta apenas em `enp0s8/192.168.100.10`, reservas por MAC, concessões legíveis (memfile), validação `-t`
  antes do reinício e configuração JSON fácil de versionar.
- O DHCP do VirtualBox não seria gerenciável pelo console e conflitaria no segmento.

## Consequências
- Dois serviços para operar; cada um com auxiliar root próprio e histórico de versões.
- O Debian mantém IP estático; não se anuncia gateway (a rede interna não roteia).
- A exclusão de uma reserva não revoga a concessão ativa (documentado na interface).
