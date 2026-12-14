# Preparação e proteção da imagem-base `BASE-LINUX-v1`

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

Copie `lab-firstboot.sh` e `lab-firstboot.service` deste diretório para a base (pasta compartilhada temporária
ou mídia ISO) e instale:

```bash
sudo install -o root -g root -m 0755 lab-firstboot.sh /usr/local/sbin/lab-firstboot
sudo install -o root -g root -m 0644 lab-firstboot.service /etc/systemd/system/lab-firstboot.service
sudo systemctl daemon-reload && sudo systemctl enable lab-firstboot.service
```

Verifique: `systemctl is-enabled xrdp lab-firstboot` → `enabled`; `ss -lnt | grep 3389` → escuta.

> **Atenção (v1.1.0 → v1.2.0).** A versão do `lab-firstboot` gravada no snapshot `v1.1.0` executava
> `systemctl restart xrdp` dentro de uma unidade oneshot ordenada `Before=xrdp.service`. O comando espera o fim
> da própria unidade (impasse até `TimeoutStartSec=300`), e `/Lab/FirstbootDone` nunca é gravado, então o console
> desiste após 600 s. Corrigido no repositório (restart `--no-block`, `Before=` também para `ssh`, certificado
> TLS do xrdp regenerado por clone; teste `tests/unit/test_lab_firstboot.py`). Para aplicar numa base existente,
> reinstale só os dois arquivos (comandos acima), execute a limpeza do passo 3 e crie um novo snapshot (seção 6).

## 3. Limpeza de dados pessoais e segredos (dentro da base)

```bash
sudo rm -f /var/lib/lab-firstboot.done /var/log/lab-firstboot.log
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
**idêntico** (evidência em `docs/evidencias/laboratorio/identidade/`).

## 6. Nova versão da base

Novas versões aplicam-se apenas a instâncias futuras: crie o snapshot `v1.1.0`, atualize o catálogo
(`version`, `snapshot`, `sha256`) e reinicie o agente. Instâncias existentes não são alteradas;
para atualizá-las, exclua e solicite novamente (desktop descartável).
