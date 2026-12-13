# T-VDI-01 — tentativas reais de 13/12/2026 (resultado: **não concluído — imagem-base não preparada**)

- **Versão implantada:** Debian `85a544b`→`8e07a58` (backend em `/opt/console-n2`, conta `console-n2`); agente 2.0.0 no host.
- **Ambiente:** Ubuntu 25.04 (cliente, usuário `italo`) → console HTTPS 192.168.100.10:3443; host Windows 11 + VirtualBox 7.2.16.
- **Ação:** `operador1` (permissões `lab.*`) solicitou perfil **micro** (1 vCPU/1024 MiB) pelo console (`vdi_run.py`).

| Tentativa | Horário (UTC) | Etapas observadas | Resultado |
|---|---|---|---|
| 1 (`vdi-micro-1.json`) | 16:05:52–16:07:23 | solicitada → em criação (clonagem 65 s) → iniciando → falha | “VM não pertence ao Console N2”: leitura de guest properties logo após o `startvm` falhou e o agente a tratou como VM sem marcador. **Defeito corrigido** em `8e07a58` (503 transitório + espera até o limite de prontidão; teste de regressão). Limpeza correta: clone removido, reserva liberada. |
| 2 (`vdi-micro-2.json`) | 16:10:57–16:22:26 | solicitada → em criação (clonagem ≈ 37 s, configuração ≈ 6 s) → iniciando (boot ≈ 20 s) → aguardando prontidão 600 s → falha | “Desktop não ficou pronto em 600 s (IP 192.168.100.100, primeiro boot pendente)”. Limpeza correta: clone removido, reserva `released`. |

## Diagnóstico (comprovado)
`guestproperties-boot.log` (observador no host, a cada 3 s, senha mascarada) mostra que, com a VM em execução por
mais de 10 min, as propriedades `/Lab/*` permaneceram intactas, mas **nunca** surgiram `/VirtualBox/GuestAdd/*`,
`/VirtualBox/GuestInfo/Net/0/V4/IP` nem `/Lab/FirstbootDone`. O Kea concedeu 192.168.100.100 ao MAC novo
`08:00:27:E6:AC:09`, mas o cliente se identificou como **`base-linux-v1`** (DUID derivado do MAC da base). As
portas 3389 (RDP) e 22 do clone permaneceram fechadas.

**Conclusão:** a imagem `BASE-LINUX-v1` não possui Guest Additions, `lab-firstboot.service` nem xrdp ativo. O
console, o agente, a reserva, a clonagem a partir do snapshot, a configuração de CPU/RAM/MAC, o boot headless, o
DHCP e a detecção de não prontidão funcionaram; falta preparar a base conforme
[`infra/base-image/preparar-base.md`](../../../../infra/base-image/preparar-base.md) (passos 2–3), recriar o snapshot e repetir.

## Medições disponíveis (tentativa 2, fonte: agente, amostras a cada ≈ 5 s)
| Fase | Duração | CPU do host (média / pico) | Memória livre do host (mín.–máx.) |
|---|---|---|---|
| Clonagem completa do snapshot v1.0.0 | ≈ 37 s | 68,7 % / 74,2 % | 1829–1882 MiB |
| Configuração (CPU/RAM/MAC/identidade) | ≈ 6 s | 80 % | 2196 MiB |
| Boot headless | ≈ 20 s | 63,7 % / 74,8 % | 2267–2310 MiB |
| VM micro em execução (aguardando prontidão) | 600 s | 60,0 % / 88,6 % | **1205**–2360 MiB |

As métricas “medidas” da VM vieram vazias nesta versão (a coleta do VirtualBox era configurada cedo demais);
corrigido em `8fa1590`. Tempo até RDP pronto: **não medido** (depende da base preparada).
