# Gestão de clientes NTP pelo console — ação no painel → efeito no Ubuntu (15/12/2026, 13:39–13:43 UTC−3)

Atende à categoria 6 (seção 8.4, p.9): “gerenciar fontes **e clientes**”, e à seção 8.5 (p.10): “a demonstração
ligará a ação no painel ao efeito observado no cliente”. Versão implantada: `/opt/console-n2` em `b9661c7`
(auxiliar `/usr/local/sbin/console-redes-ntp` idêntico ao repositório, SHA-256 `acf0e51b…`).
Operador: `admin`, pelo Firefox do Ubuntu (HTTPS). Cliente: Ubuntu 192.168.100.20.

| # | Ação | Esperado | Obtido | Arquivo |
|---|---|---|---|---|
| 0 | Estado inicial do Ubuntu | `^* 192.168.100.10` | `^*` .10, stratum 3, leap Normal | `0-antes.txt` |
| 1 | Painel → Clientes NTP → `deny 192.168.100.20/32` → confirmar | Validação, nova versão, Chrony reiniciado | Confirmação exibida; regra listada; `chrony.conf` linha 13 `deny 192.168.100.20/32`; Chrony reiniciado às 13:40:35 | `1-confirmacao-deny.png`, `2-regra-deny-aplicada.png`, `2-debian-deny.txt` |
| 2 | No Ubuntu: `chronyc burst 4/4` | Debian não responde ao cliente negado | 4 consultas enviadas (TX 32 → 36), **0 respostas** (RX 31 → 31); alcance `377 → 360` | `3-ubuntu-deny.txt` |
| 3 | Painel → Remover `deny 192.168.100.20/32` → confirmar | Regra removida, versão registrada | Histórico **#5 Remoção · admin · 13:41:49 · Aplicada**; `chrony.conf` volta ao SHA-256 original `cbfa7c12…` | `3-regra-removida-historico.png`, `4-debian-restaurado.txt` |
| 4 | No Ubuntu: `chronyc burst 4/4` | Sincronização volta | 4 enviadas (TX 36 → 40), **4 respostas** (RX 31 → 35); `^* 192.168.100.10`, leap Normal | `5-ubuntu-recuperado.txt` |
| 5 | Trilha de Auditoria → NTP | Eventos com usuário, origem e versão | “Remover regra de cliente — Versão #5. deny 192.168.100.20/32”, HTTP 201, 192.168.100.20; a inclusão é a versão #4 (13:40:34) | `4-auditoria-remocao.png` |

Observações:
- Logo após o reinício do Chrony, o Ubuntu mostrou stratum 4 e dispersão maior (±293 ms) por alguns minutos,
  enquanto o Debian reconvergia. É o comportamento normal de um reinício, não um efeito da regra.
- A regra `/32` prevalece sobre `allow 192.168.100.0/24` porque o Chrony aplica a regra mais específica.
- O Chrony ignora em silêncio as consultas de clientes negados. Por isso o efeito aparece no cliente (sem
  resposta), e não em `chronyc clients`.
