# T-VDI-01 — tentativas reais de 13/12/2026 (resultado: **não concluído** — base v1.1.0 preparada, defeito no `lab-firstboot` corrigido no repositório; falta gravar a base v1.2.0)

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

## Tentativa 3 — base v1.1.0 preparada (14/12/2026, 00:11–00:24 UTC)
Base preparada conforme [base-v1.1.0](../base-v1.1.0/README.md). `operador1`, perfil micro, instância
`LAB-OPERADOR1-754F37`. Registros: [`tentativa-3.log`](tentativa-3.log).

| Etapa | Obtido |
|---|---|
| Reserva → clonagem do snapshot v1.1.0 → configuração | ≈ 0,6 s → ≈ 35 s → início em ≈ 43 s |
| Guest Additions no clone | `/VirtualBox/GuestAdd/Version=7.2.16` ≈ 75 s após o início; IP `192.168.100.103` (Kea) |
| `/Lab/Hostname` | `lab-operador1-754f37`, gravado pelo agente antes do boot |
| `/Lab/FirstbootDone` | **nunca gravado**; o console encerrou por prontidão (600 s) e removeu o clone, liberando a reserva |

O script de acompanhamento perdeu a sessão SSH aos ≈ 60 s (`Connection reset by peer`, com o Ubuntu sobrecarregado,
load average ≈ 40). Isso não afetou a instância, que o servidor continuou acompanhando.

### Diagnóstico (comprovado com um clone fora do console)
`lab-firstboot.service` é `Type=oneshot` com `Before=xrdp.service`, e o script terminava com `systemctl restart xrdp`
(bloqueante). O job de restart do xrdp espera o fim da própria unidade de firstboot, e esta espera o restart: impasse
até `TimeoutStartSec=300`, quando o systemd mata o script, que nunca grava `/Lab/FirstbootDone`. No clone
`DIAG-FIRSTBOOT-1` ([`diagnostico-firstboot.log`](diagnostico-firstboot.log)), as amostras mostram:

- `/Lab/Password` apagada ≈ 50 s após o início, ou seja, o script chegou ao passo 5 e a identidade foi aplicada;
- 3389 **fechada** por ≈ 5 min e **aberta** só ≈ 300 s depois (o timeout mata o firstboot e libera o xrdp);
- `/Lab/FirstbootDone` ausente até o fim.

O clone de diagnóstico foi excluído (`unregistervm --delete`).

**Correção no repositório:** `systemctl --no-block restart`, `Before=` também para `ssh`/`xrdp-sesman` e
certificado TLS do xrdp regenerado por clone. O teste `tests/unit/test_lab_firstboot.py` falha na versão
anterior e passa na nova. **Pendente:** instalar os dois arquivos corrigidos na base, que exige o `sudo` da conta de
manutenção dentro da VM; executar a limpeza; criar o snapshot `v1.2.0`; atualizar o catálogo e repetir a tentativa.
