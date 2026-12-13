# Experimento NTP com carga — cenários A–E (13/12/2026)

- **Versão:** geradores `tests/carga/ntp-carga.py` e `ntp-experimento.sh` idênticos aos do commit `4771c77` (SHA-256
  conferido no Ubuntu; o `contexto.txt` mostra `versao_repo=desconhecida` porque a cópia não era um checkout git).
  Backend implantado no Debian = `7b12d52` (`diff -rq` sem diferenças).
- **Ambiente:** cliente Ubuntu 192.168.100.20 (usuário `italo`, sem privilégios) → Chrony do Debian 192.168.100.10;
  VMs no mesmo host Windows 11/VirtualBox 7.2.16.
- **Ações no servidor:** pelo console (API `POST /api/ntp/action`, conta `teste-admin`): `simulate_offline` aos 30 s
  e `recover_online` aos 90 s nos cenários C e D. Orquestração: `ntp_cenario.py` (telemetria do painel a cada ≈ 2 s).
- **Contadores do servidor:** `chronyc clients` lido pelo painel (`GET /api/ntp`), em `clients-*.json`. O `chronyc
  serverstats` não está exposto ao painel e o socket de comando exige root; `clients` traz os mesmos contadores por
  cliente (recebidos/descartados).

| Arquivo | Conteúdo |
|---|---|
| `resultados-ntp/<data>-<cenário>/cliente.csv` | desvio do Ubuntu a cada ≈ 1 s (`chronyc -c tracking`) |
| `resultados-ntp/<data>-<cenário>/carga.csv` | uma linha por consulta da carga (RTT, offset, resposta) |
| `resultados-ntp/<data>-<cenário>/*-resumo.txt`, `contexto.txt` | resumos e fontes do cliente no início |
| `telemetria-<cenário>.json` | telemetria do Debian pelo painel + horários das ações + tempo de recuperação |
| `clients-apos-ABCE.json`, `clients-D-antes.json`, `clients-D-depois.json` | contadores do servidor |

## Cenário D — alteração temporária no Debian
1. 19:00:36 UTC — backup `~/n2-recovery-cenarioD-20261213T190036Z/chrony.conf.orig` (SHA-256 `cbfa7c12…19f3`,
   0644 root:root).
2. Instalada a cópia sem a linha `local stratum 10` (único diff) e `systemctl restart chrony` às 19:00:46.
   Antes de medir: Debian `^*` 143.107.229.211, Ubuntu `^*` 192.168.100.10, leap Normal.
3. Cenário executado das 19:01:50 às 19:04:20.
4. 19:04:31 — original reinstalado (mesmo SHA-256, 0644 root:root, linha 12 `local stratum 10`), Chrony reiniciado,
   4 fontes externas e leap Normal após 40 s.

O reinício do Chrony zerou os contadores: `clients-D-antes.json` (1 consulta) e `clients-D-depois.json` (7504) medem
só o cenário D.
