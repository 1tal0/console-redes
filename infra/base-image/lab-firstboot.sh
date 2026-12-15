#!/bin/bash
# Personalização de primeira inicialização dos clones do laboratório (seção 8.3.1, itens 3 e 6, p.8).
# Instalado na imagem-base em /usr/local/sbin/lab-firstboot e executado por lab-firstboot.service (root).
# Parâmetros chegam do host como guest properties (VirtualBox Guest Additions: VBoxControl).
set -euo pipefail
MARK=/var/lib/lab-firstboot.done
NET_MARK=/var/lib/lab-dhcp-identity.done
LOG=/var/log/lab-firstboot.log
exec >>"$LOG" 2>&1
echo "== $(date -Is) lab-firstboot ${1:-}"

vbox() { VBoxControl --nologo "$@"; }
get() { vbox guestproperty get "$1" 2>/dev/null | sed -n 's/^Value: //p'; }

# Etapa de rede (lab-dhcp-identity.service, antes de network-pre.target; A15-PEND-005, seções 8.3.1 itens 3 e 6
# e 12.4). O cliente DHCP da base é o dhcpcd (dhcpcd-base, iniciado pelo ifupdown em enp0s3) com a opção "duid":
# o client-id é IAID + DUID, e a DUID-LLT fica em /var/lib/dhcpcd/duid. Sem esta etapa, todos os clones enviavam a
# DUID da base (com o MAC 08:00:27:a1:be:6a). Apagando os identificadores persistidos antes da rede, o dhcpcd gera
# uma DUID nova com o MAC do próprio clone já no primeiro pedido e a reutiliza nos boots seguintes.
# Roda uma única vez por instância (marca NET_MARK; a unidade também tem ConditionPathExists=!NET_MARK).
if [ "${1:-}" = "--identidade-rede" ]; then
  [ -f "$NET_MARK" ] && { echo "identidade DHCP já aplicada"; exit 0; }
  rm -f /var/lib/dhcpcd/duid /var/lib/dhcpcd/secret /var/lib/dhcpcd/*.lease /var/lib/dhcpcd/*.lease6     /var/lib/NetworkManager/*.lease /var/lib/NetworkManager/secret_key
  # Hostname da instância já no primeiro DHCP (opção "hostname" do dhcpcd), se o canal do host estiver pronto.
  # Uma tentativa limitada, sem laço de espera: a identidade DHCP não depende disto; o hostname definitivo é
  # aplicado de novo na etapa principal (hostnamectl).
  HOSTNAME_EARLY=$(timeout 5 VBoxControl --nologo guestproperty get /Lab/Hostname 2>/dev/null | sed -n 's/^Value: //p' || true)
  if [[ "$HOSTNAME_EARLY" =~ ^lab-[a-z0-9-]{3,40}$ ]]; then
    hostname "$HOSTNAME_EARLY"
    echo "$HOSTNAME_EARLY" > /etc/hostname
    echo "hostname antecipado: $HOSTNAME_EARLY"
  else
    echo "hostname antecipado indisponível: será aplicado na etapa principal"
  fi
  touch "$NET_MARK"
  echo "identificadores DHCP herdados removidos: o dhcpcd gera a DUID deste clone"
  exit 0
fi

for _ in $(seq 1 60); do vbox guestproperty enumerate >/dev/null 2>&1 && break; sleep 2; done

if [ -f "$MARK" ]; then
  # Boots seguintes: identidade já aplicada; apenas sinaliza prontidão do convidado.
  vbox guestproperty set /Lab/FirstbootDone 1
  exit 0
fi

HOSTNAME_NEW=$(get /Lab/Hostname)
USER_NEW=$(get /Lab/User)
PASS_NEW=$(get /Lab/Password)
[[ "$HOSTNAME_NEW" =~ ^lab-[a-z0-9-]{3,40}$ ]] || { echo "hostname inválido ou ausente"; exit 1; }
[[ "$USER_NEW" =~ ^[a-z_][a-z0-9_-]{2,31}$ ]] || { echo "usuário inválido ou ausente"; exit 1; }
[[ "$PASS_NEW" =~ ^[A-Za-z0-9]{16,64}$ ]] || { echo "credencial inválida ou ausente"; exit 1; }

# 1. Identidade de máquina própria.
rm -f /etc/machine-id /var/lib/dbus/machine-id
systemd-machine-id-setup
mkdir -p /var/lib/dbus && ln -sf /etc/machine-id /var/lib/dbus/machine-id

# 2. Chaves de host SSH e certificado TLS do xrdp próprios (nenhuma chave da base é preservada).
rm -f /etc/ssh/ssh_host_*
ssh-keygen -A
if command -v make-ssl-cert >/dev/null; then make-ssl-cert generate-default-snakeoil --force-overwrite; fi

# 3. Hostname da instância.
hostnamectl set-hostname "$HOSTNAME_NEW"
if grep -q '^127\.0\.1\.1' /etc/hosts; then
  sed -i "s/^127\.0\.1\.1.*/127.0.1.1\t$HOSTNAME_NEW/" /etc/hosts
else
  printf '127.0.1.1\t%s\n' "$HOSTNAME_NEW" >> /etc/hosts
fi

# 4. Conta e credencial próprias do proprietário.
if ! id "$USER_NEW" >/dev/null 2>&1; then
  useradd --create-home --shell /bin/bash "$USER_NEW"
fi
printf '%s:%s\n' "$USER_NEW" "$PASS_NEW" | chpasswd
unset PASS_NEW

# 5. Remove a credencial do canal host→convidado e sinaliza a conclusão.
vbox guestproperty delete /Lab/Password || true
touch "$MARK"
# ssh e xrdp são ordenados depois desta unidade (Before= em lab-firstboot.service) e já sobem com a identidade
# nova. Um "systemctl restart" bloqueante aqui esperaria o fim desta própria unidade oneshot (impasse até o
# TimeoutStartSec); por isso apenas enfileira, sem esperar.
systemctl --no-block restart ssh.service xrdp.service || true
vbox guestproperty set /Lab/FirstbootDone 1
echo "identidade aplicada: $HOSTNAME_NEW / $USER_NEW"
DUID_NOW=$(cat /var/lib/dhcpcd/duid 2>/dev/null) || DUID_NOW=ausente
echo "DUID DHCP deste clone: $DUID_NOW"
