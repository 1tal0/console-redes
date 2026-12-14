# T-VDI-01 — tentativas reais de 13–14/12/2026 (resultado: **aprovado na base v1.2.0** — micro em 103 s e power em 89 s)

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

## Tentativas 4 e 5 — base v1.2.0 (14/12/2026, 00:47–00:53 UTC) — **aprovadas**
Executadas a partir do Debian, porque o Ubuntu estava sem resposta (load average ≈ 40). Foi usado o mesmo
`vdi_run.py`, com HTTPS validado pela CA interna (`SSL_CERT_FILE`) e pelo nome `console.empresa.test`, mapeado para
192.168.100.10. As credenciais de teste ficaram num diretório 0700 no Debian, removido ao final.

| | micro (`vdi-micro-4.json`, `micro-4.out`) | power (`vdi-power-1.json`, `power-1.out`) |
|---|---|---|
| Etapas (s) | reservada 0,2 → clonagem 5,7 → iniciando 28,7 → verificando 39,2 → **disponível 108,6** | 0,2 → 5,7 → 28,0 → 38,5 → **92,1** |
| `readySeconds` (console) | **103** | **89** |
| Mesmo `requestId` repetido | 200 `replay=true`, sem nova clonagem | idem |
| Login do proprietário com a credencial do console | `operador1` OK (uid 1001, sem sudo) | OK |
| Hostname / machine-id | `lab-operador1-7d84bd` / `ee7e0469…` | `lab-operador1-178857` / `b65d1e2d…` |
| Chave de host SSH (ED25519) | `SHA256:+VpfMx09…` | `SHA256:7uF7x+PS…` |
| Certificado xrdp (SHA-256) | `AF:2D:D0:CA…`, gerado no boot do clone | `4C:B3:F7:BA…`, gerado no boot do clone |
| `lab-firstboot` | `Result=success`; xrdp e ssh `active` | `Result=success`; `nproc`=2, 1973 MiB |
| Medido na VM (`/api/lab/metrics`) | 14–19 % CPU, 185–236 MiB usados; processo 683–766 MiB no host | 3–15 % CPU, 205–247 MiB; processo 744–801 MiB |
| Exclusão pelo console | 202; VM e disco removidos | 202; removidos |

Resultados da exclusão: `fim-micro-4.json` e `fim-power-1.json`, com métricas, transições e resposta.
Depois das duas instâncias, o SHA-256 do disco do snapshot v1.2.0 continuou `DB9CDACE…E939`: a base não foi alterada.

**Limitações:**
- ~~Nenhuma sessão gráfica RDP foi aberta por um cliente~~: superada pela tentativa 6, abaixo.
- O console gravou `imageVersion: 1.0.0` porque o backend no Debian ainda usa o catálogo antigo. O clone vem do
  snapshot lido pelo agente (`v1.2.0`). Implantar o catálogo novo no Debian corrige o registro.
- O certificado do xrdp é gerado antes da troca de hostname e por isso mantém `CN=BASE-LINUX-v1…`. A chave é única
  por clone; o CN é cosmético e fica para a próxima versão da base.

## Tentativa 6 — sessão RDP real a partir do Ubuntu (14/12/2026, 16:35–16:52 UTC) — **aprovada**
Instância `LAB-OPERADOR1-28B4C7` (micro, base v1.2.0), pedida pelo Ubuntu (`vdi_run.py`).

| Verificação | Obtido |
|---|---|
| Disponibilidade | `AVAILABLE`, IP .101; `readySeconds=933`, dos quais ≈ 11,5 min o pedido esperou o agente, que estava fora (ver abaixo). Clonagem → disponível: ≈ 3,5 min, com o host a ≈ 90 % de CPU |
| Certificado RDP | impressão SHA-256 lida no clone (`/etc/xrdp/cert.pem`, `43311748…742d`) e fixada no cliente (`/cert:fingerprint`) |
| Cliente | `xfreerdp3` 3.33.1 no Ubuntu, `/u:operador1`, senha do console lida por stdin (`/from-stdin:force`), `-gfx /bpp:24` |
| Sessão | xrdp criou `Xorg :10`, `xrdp-chansrv` e a sessão XFCE do `operador1` ([`rdp-01-desktop-xfce.png`](rdp-01-desktop-xfce.png)) |
| Tarefa no desktop | terminal aberto **dentro da sessão gráfica**: `hostname`, `id`, `nproc`=1, 967 MiB, arquivo `~/Desktop/tarefa-rdp.txt` criado e exibido no desktop; saída com status 0 ([`rdp-02-tarefa-no-desktop.png`](rdp-02-tarefa-no-desktop.png)) |
| Encerramento | cliente fechado; exclusão pelo console (202); nenhuma VM `LAB-*` no host |

Observações:
- `+auth-only` do FreeRDP não serve contra o xrdp: devolve o mesmo status para a senha certa e uma errada, porque o
  xrdp autentica dentro da sessão, sem NLA.
- Com o pipeline gráfico GFX padrão, a janela ficou preta, embora a sessão estivesse ativa no clone. Com `-gfx`, o
  desktop apareceu.
- **Agente fora:** o host foi religado às 13:00 (UTC−3) e a tarefa `ConsoleN2-vdi-agent` terminou com `0xC000013A`
  logo após o logon, como em 13/12. Causa provável: o `powershell.exe` da tarefa ganhava uma janela do terminal
  padrão do Windows 11, e fechá-la mata o agente. A tarefa passou a usar `conhost.exe --headless`
  (`vdi-agent/instalar-tarefa.ps1`). O pedido ficou em `reservada` sem falhar e seguiu sozinho quando o agente
  voltou.
