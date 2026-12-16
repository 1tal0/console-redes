# Preparação e proteção da imagem-base `BASE-LINUX-v1`

> **Versão em uso: v1.3.0** (15/12/2026; SHA-256 `483A9CE1…4166`). As seções 4 e 5 descrevem a criação da primeira
> versão (`v1.0.0`) e ficam como histórico; o registro de cada versão posterior está no fim deste arquivo.

Atende à seção 8.3.1, itens 3 e 6 (p.8), e à seção 12.4 (p.15). A preparação é **manual e única**; a criação
das instâncias pelo console é automática. Cada passo indica **máquina** e **usuário**.

## 0. Backup antes de qualquer alteração (host físico, usuário dono das VMs, PowerShell)

```powershell
$vb = "C:\Program Files\Oracle\VirtualBox\VBoxManage.exe"
& $vb showvminfo BASE-LINUX-v1 --machinereadable | Select-String 'VMState='   # deve ser "poweroff"
$dir = "$env:USERPROFILE\VirtualBox VMs\BASE-LINUX-v1"
New-Item -ItemType Directory -Force "$env:LOCALAPPDATA\ConsoleN2\backup-base" | Out-Null
Copy-Item "$dir\BASE-LINUX-v1.vdi","$dir\BASE-LINUX-v1.vbox" "$env:LOCALAPPDATA\ConsoleN2\backup-base\"
Get-FileHash "$dir\BASE-LINUX-v1.vdi" -Algorithm SHA256 | Format-List   # registrar como "hash antes"
```

## 1. Ligar a base para preparação (host físico)

```powershell
& $vb startvm BASE-LINUX-v1 --type gui
```

## 2. Dentro da base (console da VM, usuário administrador da base, com sudo)

```bash
sudo apt update
# A base é Debian 13 (trixie). Desktop leve + servidor RDP + SSH:
sudo apt install -y xrdp xfce4 xfce4-goodies dbus-x11 openssh-server build-essential dkms linux-headers-$(uname -r)
# Guest Additions (VBoxControl/guest properties). No Debian, use o ISO oficial do VirtualBox 7.2.16:
#   host: Dispositivos → Inserir imagem de CD dos Adicionais para Convidado
#   (equivalente pelo host: VBoxManage storageattach BASE-LINUX-v1 --storagectl IDE --port 0 --device 0
#    --type dvddrive --medium "C:\Program Files\Oracle\VirtualBox\VBoxGuestAdditions.iso")
sudo mount -o ro /dev/sr0 /mnt && sudo sh /mnt/VBoxLinuxAdditions.run; sudo umount /mnt
# No kernel 6.12 a compilação do módulo vboxvideo falha (o kernel já traz o seu); o restante deve terminar com
# "kernel modules and services 7.2.16 ... reloaded".
sudo VBoxControl --nologo guestproperty enumerate | head -3   # deve listar propriedades (exige root)
echo xfce4-session | sudo tee /etc/skel/.xsession
sudo systemctl enable --now xrdp
sudo adduser xrdp ssl-cert 2>/dev/null || true
```

Copie `lab-firstboot.sh`, `lab-firstboot.service` e `lab-dhcp-identity.service` deste diretório para a base
(pasta compartilhada temporária, mídia ISO ou `VBoxManage guestcontrol <vm> copyto`) e instale:

```bash
sudo install -o root -g root -m 0755 lab-firstboot.sh /usr/local/sbin/lab-firstboot
sudo install -o root -g root -m 0644 lab-firstboot.service /etc/systemd/system/lab-firstboot.service
sudo install -o root -g root -m 0644 lab-dhcp-identity.service /etc/systemd/system/lab-dhcp-identity.service
sudo systemctl daemon-reload && sudo systemctl enable lab-firstboot.service lab-dhcp-identity.service
sudo systemd-analyze verify /etc/systemd/system/lab-dhcp-identity.service /etc/systemd/system/lab-firstboot.service
```

Verifique: `systemctl is-enabled xrdp lab-firstboot lab-dhcp-identity` → `enabled`; `ss -lnt | grep 3389` → escuta.

> **Identidade DHCP (v1.2.0 → v1.3.0, A15-PEND-005).** O cliente DHCP da base é o **dhcpcd** 10.1.0
> (`dhcpcd-base`), iniciado pelo ifupdown (`iface enp0s3 inet dhcp` em `/etc/network/interfaces.d/lab`). Com a
> opção `duid` do `/etc/dhcpcd.conf`, o client-id é IAID + DUID, e a DUID-LLT fica em `/var/lib/dhcpcd/duid`.
> A v1.2.0 guardava a DUID da base (`00:01:00:01:32:a8:68:1a:08:00:27:a1:be:6a`, com o MAC da base), e todos os
> clones a reutilizavam; o `lab-firstboot` rodava depois da rede, e o primeiro pedido saía com o hostname
> `BASE-LINUX-v1`. A unidade `lab-dhcp-identity.service` (`DefaultDependencies=no`, antes de `network-pre.target`,
> `networking`, `ifup@enp0s3` e NetworkManager, só no primeiro boot) roda `lab-firstboot --identidade-rede`, que
> remove a DUID, o `secret` e as concessões herdadas e tenta antecipar o hostname da instância. O dhcpcd gera
> então uma DUID com o MAC do próprio clone e a reutiliza nos boots seguintes.

> **Atenção (v1.1.0 → v1.2.0).** A versão do `lab-firstboot` gravada no snapshot `v1.1.0` executava
> `systemctl restart xrdp` dentro de uma unidade oneshot ordenada `Before=xrdp.service`. O comando espera o fim
> da própria unidade (impasse até `TimeoutStartSec=300`), e `/Lab/FirstbootDone` nunca é gravado, então o console
> desiste após 600 s. Corrigido no repositório (restart `--no-block`, `Before=` também para `ssh`, certificado
> TLS do xrdp regenerado por clone; teste `tests/unit/test_lab_firstboot.py`). Para aplicar numa base existente,
> reinstale só os dois arquivos (comandos acima), execute a limpeza do passo 3 e crie um novo snapshot (seção 6).

## 3. Limpeza de dados pessoais e segredos (dentro da base)

```bash
sudo systemctl stop NetworkManager networking; sudo pkill -x dhcpcd   # a rede não regrava a identidade durante a limpeza
sudo rm -f /var/lib/lab-firstboot.done /var/lib/lab-dhcp-identity.done /var/log/lab-firstboot.log
sudo rm -f /var/lib/dhcpcd/duid /var/lib/dhcpcd/secret /var/lib/dhcpcd/*.lease /var/lib/dhcpcd/*.lease6   /var/lib/NetworkManager/*.lease /var/lib/NetworkManager/secret_key   # identidade DHCP gerada por clone
sudo rm -f /etc/ssh/ssh_host_*                 # regeneradas no primeiro boot de cada clone
sudo truncate -s 0 /etc/machine-id && sudo rm -f /var/lib/dbus/machine-id
sudo rm -rf /root/.bash_history /home/*/.bash_history /home/*/.cache /home/*/.ssh /tmp/* /var/tmp/*
sudo journalctl --rotate && sudo journalctl --vacuum-time=1s
sudo apt clean
history -c
sudo poweroff
```

Não deixe senhas, chaves privadas nem arquivos pessoais na base. A conta administrativa da base é
apenas para manutenção; cada clone recebe a conta e a senha do proprietário no primeiro boot.

## 4. Proteção: snapshot versionado (host físico)

Decisão (ADR-003): clonar **sempre** a partir do snapshot `v1.0.0`. Ao criar o snapshot, o VDI da base
passa a ser somente leitura (alterações futuras iriam para um disco diferencial), e `clonevm --snapshot`
garante que todas as instâncias partem do mesmo estado.

```powershell
& $vb snapshot BASE-LINUX-v1 take v1.0.0 --description "Imagem-base v1.0.0 do Console N2"
& $vb snapshot BASE-LINUX-v1 list
```

ACL: retire a escrita de outros usuários do Windows no diretório da base (o usuário dono das VMs mantém controle):

```powershell
icacls "$dir" /inheritance:r /grant:r "$($env:USERNAME):(OI)(CI)F" "SYSTEM:(OI)(CI)F" "Administradores:(OI)(CI)RX"
```

## 5. Hash e catálogo (host físico)

```powershell
Get-FileHash "$dir\BASE-LINUX-v1.vdi" -Algorithm SHA256
```

Grave o valor em `infra/base-image/catalogo.json` (`images[0].sha256`), com a versão `1.0.0` e o snapshot
`v1.0.0`, e faça commit. Depois de criar e excluir instâncias de teste, recalcule o hash: ele deve ser
**idêntico** (evidências: [base v1.1.0/v1.2.0](../../docs/evidencias/laboratorio/base-v1.1.0/README.md) e [v1.3.0](../../docs/evidencias/laboratorio/pend-005/README.md)).

## 6. Nova versão da base

Novas versões aplicam-se apenas a instâncias futuras: crie o snapshot `v1.1.0`, atualize o catálogo
(`version`, `snapshot`, `sha256`) e reinicie o agente. Instâncias existentes não são alteradas;
para atualizá-las, exclua e solicite novamente (desktop descartável).

### Registro da v1.3.0 (15/12/2026, autorizada pelo desenvolvedor)
Ordem executada (host = PowerShell da conta dona das VMs; comandos no convidado por `VBoxManage guestcontrol ... run`
com a conta administrativa da base):
1. Backup do `.vbox` em `%LOCALAPPDATA%\ConsoleN2\backup-base\pre-v1.3.0-20261215200949`; checksum da v1.2.0
   conferido (`DB9CDACE…E939`, inalterado).
2. O estado atual da base, alterado depois da v1.2.0 (boot de 14/12, e a base estava ligada pela interface gráfica),
   foi guardado no snapshot `estado-pos-v1.2.0-preservado`, que **não** é versão do catálogo. Em seguida: desligamento
   ACPI, `snapshot restore v1.2.0` e boot headless.
3. Instalação dos três arquivos (SHA-256 iguais aos do repositório) e `systemctl enable`; `systemd-analyze verify`
   sem apontamentos.
4. Limpeza do passo 3, confirmada (sem DUID, `secret`, concessões, marcas, chaves de host; `machine-id` vazio),
   desligamento ACPI e `snapshot take v1.3.0`, filho de `v1.2.0`.
5. Checksum do disco congelado pela v1.3.0 (`{4d9e4f01-e7f4-4594-9e37-9b5d75ed3110}.vdi`, pai `793854d1`):
   `483A9CE110D51D4A9870E518A702A1F47FC0C3F2BD59BD613F0AFFB9FE384166`. A cadeia completa está em
   `catalogo.json` (`chain`), e nenhum checksum anterior foi alterado.
6. Catálogo do agente (`%LOCALAPPDATA%\ConsoleN2\catalogo.json`) e do backend atualizados; agente reiniciado.

Árvore de snapshots: `v1.0.0 → v1.1.0 → v1.2.0 → { estado-pos-v1.2.0-preservado, v1.3.0 }`. Clones existentes da
v1.2.0 não são alterados (desktop descartável): novas instâncias usam a v1.3.0.

### Ocorrência: base marcada como `aborted` (15/12/2026, 20:54:37 UTC−3)
- **Sintoma:** a `BASE-LINUX-v1`, desligada desde o snapshot v1.3.0 (20:14), apareceu como "Abortada" no
  VirtualBox. Nenhum boot ocorreu (o último `VBox.log` é de 20:14).
- **Causa:** no `VBoxSVC.log`, a thread `Watcher` regravou o `.vbox` da base às 20:54:37, comportamento do VirtualBox
  quando um processo cliente com sessão aberta sobre a VM termina de forma abrupta. O horário coincide com a parada
  forçada da tarefa do agente durante o diagnóstico do `iniciar.ps1`: `Stop-ScheduledTask` encerra a árvore de
  processos, inclusive um `VBoxManage` do inventário (o agente consulta a imagem do catálogo a cada 5 s).
- **Impacto:** nenhum.
  - Checksums da v1.3.0 (`483A9CE1…4166`) e da v1.2.0 (`DB9CDACE…E939`) inalterados.
  - O diferencial do estado atual não foi gravado depois de 20:14:25.
  - As clonagens posteriores (ensaio das 21:22) funcionaram, porque o agente clona do snapshot, e não do estado
    atual.
- **Normalização (16/12/2026, autorizada):** `VBoxManage snapshot BASE-LINUX-v1 restore v1.3.0` → `VMState=poweroff`,
  snapshot atual v1.3.0, diferencial novo e vazio; checksums reconferidos e inalterados.
- **Prevenção:** evitar reiniciar o agente sem necessidade. Se a base voltar a aparecer como "Abortada" sem ter sido
  ligada, repetir o `snapshot restore v1.3.0` (não altera o snapshot, o checksum nem o catálogo).

