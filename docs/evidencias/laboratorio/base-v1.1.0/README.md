# Preparação da imagem-base v1.1.0 (NV-04) — 13/12/2026, 21:00–21:10 (horário do host, UTC−3)

- **Roteiro:** [`infra/base-image/preparar-base.md`](../../../../infra/base-image/preparar-base.md), passos 2 a 4 e 6.
- **Executor:** o desenvolvedor ligou a base e instalou os pacotes (`apt install xrdp xfce4 … linux-headers`) na
  sessão gráfica da conta de manutenção `base-linux`. Os passos seguintes foram digitados nessa mesma sessão a partir
  do host (`VBoxManage controlvm … keyboardputstring`) e conferidos por captura de tela.
- **Proteção:** o snapshot `v1.0.0` existia antes da preparação, então todas as alterações foram gravadas num disco
  diferencial. O `v1.0.0` foi preservado e a versão nova é o snapshot `v1.1.0` (seção 6 do roteiro).

| Passo | Ação | Resultado | Captura |
|---|---|---|---|
| Guest Additions | ISO `VBoxGuestAdditions.iso` 7.2.16 (SHA-256 `C9349C02…7A3E`) inserido pelo host; `VBoxLinuxAdditions.run` | módulos e serviços 7.2.16 r174877 carregados; o host passou a ler `/VirtualBox/GuestAdd/Version=7.2.16` e o IP `192.168.100.102` | `01-guest-additions-7.2.16.png` |
| firstboot | `lab-firstboot.sh`/`.service` por pasta compartilhada **temporária, somente leitura** (SHA-256 `7a7aa36f…`/`058bfd08…`, iguais aos do repositório); `install` root:root 0755/0644; `enable` | `xrdp`, `lab-firstboot`, `ssh` e `vboxadd-service` `enabled` | `02-firstboot-xrdp-instalados.png` |
| Verificação | `ss -lnt`, `sudo VBoxControl guestproperty enumerate`, `id xrdp` | 3389 e 22 em escuta; propriedades legíveis; `xrdp` no grupo `ssl-cert`; xrdp 0.10.1, xfce4 4.20.1, openssh-server 10.0p1 | `03-verificacao-portas-propriedades.png` |
| Limpeza | passo 3 do roteiro (`HISTFILE` desativado antes) | 0 chaves de host em `/etc/ssh`, `/etc/machine-id` com 0 byte, mídias desmontadas | `04-limpeza.png` |
| Desligamento | `sudo poweroff`; ISO ejetado; pasta compartilhada (transitória) removida | `VMState=poweroff`, `IDE-0-0=emptydrive` | — |
| Snapshot | `snapshot take v1.1.0` | UUID `8a34f2e7-8dd2-4a08-aa13-c12449b3cd55` | — |
| Hash | SHA-256 do disco diferencial congelado pelo v1.1.0 (`{92f64388-…}.vdi`, 2 008 023 040 bytes) | `9101392ACEBAB340348D7BBF75FE0E893F9094A9D618A4E40087DC211B671DC9` | — |

O catálogo (`infra/base-image/catalogo.json`) passou para `version 1.1.0` / `snapshot v1.1.0`. O hash do disco-pai
(v1.0.0) fica em `parentSha256`. A cópia usada pelo agente (`%LOCALAPPDATA%\ConsoleN2\catalogo.json`) foi
atualizada e o agente reiniciado. O console passou a mostrar `version 1.1.0`, `snapshot v1.1.0` e
`snapshotPresent=true`.

## Ocorrências
- **ISO ausente:** o primeiro `mount /dev/sr0` falhou porque a unidade estava vazia. O ISO foi inserido pelo host.
- **`vboxvideo` não compila** no kernel 6.12.118 (`drm_fb_helper_alloc_info` removido). Isso não tem efeito: o
  kernel já traz o driver `vboxvideo`, e o que o laboratório usa (`vboxguest`, `VBoxService` e as guest properties)
  foi instalado e verificado.
- **Teclado:** a sessão usa ABNT2 e o `keyboardputstring` envia códigos do layout americano. Antes de cada comando
  foi aplicado `setxkbmap us`, que vale só para a sessão e não persiste após o desligamento. Duas linhas digitadas com
  o layout errado só produziram “command not found”.
- **Agente parado:** antes do teste, a tarefa `ConsoleN2-vdi-agent` estava `Ready`, sem escuta na 4443
  (último resultado `0xC000013A`, encerramento por Ctrl+C/console). Foi reiniciada com `Start-ScheduledTask`.

## Observação de segurança
A conta de manutenção `base-linux` e sua senha continuam na imagem e, portanto, em todos os clones. O roteiro só
exige remover segredos de terceiros. Para isolamento total entre proprietários, bloquear essa conta no primeiro boot
(`usermod -L base-linux` no `lab-firstboot`) ou removê-la da base, numa versão futura.

## v1.2.0 — firstboot corrigido (13/12/2026, 21:44–21:47 UTC−3)
O desenvolvedor ligou a base a partir do v1.1.0 e abriu um shell de root (`sudo su`) com a própria senha. Os passos
seguintes foram digitados a partir do host, com `HISTFILE` desativado.

| Passo | Resultado | Captura |
|---|---|---|
| Arquivos do commit `81cf149` por pasta compartilhada temporária e somente leitura | SHA-256 `6c3934e7…` (sh) e `cd8d44fc…` (service), iguais aos do host e aos instalados | `05-v1.2.0-firstboot-corrigido.png` |
| `install` root:root 0755/0644, `daemon-reload`, `reenable` | `--no-block` na linha 60, `make-ssl-cert` na linha 37; `Before=xrdp-sesman ssh xrdp …`; 4 serviços `enabled` | idem |
| Limpeza do passo 3 | 0 chaves de host, `machine-id` com 0 byte, sem `lab-firstboot.done`, pasta desmontada | `06-v1.2.0-limpeza.png` |
| `poweroff` e `snapshot take v1.2.0` | UUID `b9eda120-4496-4bff-8de4-49f5af5d89e5` | — |
| SHA-256 do disco diferencial congelado (`{793854d1-…}.vdi`, 96 468 992 bytes) | `DB9CDACE8EBDF08C25E623B9430D670CD4D4B1CDA05CC80278EC1BACC46EE939` | — |

Cadeia de snapshots preservada: `v1.0.0` → `v1.1.0` → `v1.2.0`. O catálogo e a cópia do agente foram atualizados
para `v1.2.0`, e o agente foi reiniciado.
