#!/usr/bin/env bash
# Isolamento dos serviços legados sem TLS na rede interna lab (PEND-002 da auditoria de 15/12/2026;
# seção 7.1 e observação da p.5: "fluxos legados sem TLS deverão permanecer isolados e documentados").
#
# Máquina: Debian-Server. Usuário: administrador humano via sudo, com o console da VM disponível para recuperação.
# Não mexe no SSH, no painel HTTPS (192.168.100.10:3443) nem nas interfaces de rede.
#
#   sudo bash infra/isolar-servicos-legados.sh --simular                     # estado atual e plano; não altera nada
#   sudo bash infra/isolar-servicos-legados.sh --aplicar [--desativar-samba] # aplica (Samba só com a opção explícita)
#
# Apache: "Listen 80" (todas as interfaces, IPv4 e IPv6) → "Listen 192.168.100.10:80", com drop-in systemd
#   After/Wants=network-online.target (o endereço precisa existir quando o Apache sobe). Valida com
#   apache2ctl configtest e confere HTTP 200 do site; em qualquer falha restaura o ports.conf anterior.
# Samba (--desativar-samba): systemctl disable --now smbd nmbd e disable samba-ad-dc. Não desinstala pacotes nem
#   apaga /srv/samba ou o smb.conf. Reverter: systemctl enable --now smbd nmbd.
set -euo pipefail

IP_LAB=${CN2_IP_LAB:-192.168.100.10}
APLICAR=0; SIMULAR=0; SAMBA=0
for a in "$@"; do
  case "$a" in
    --aplicar) APLICAR=1 ;;
    --simular) SIMULAR=1 ;;
    --desativar-samba) SAMBA=1 ;;
    *) echo "Argumento desconhecido: $a" >&2; exit 2 ;;
  esac
done
[ $((APLICAR + SIMULAR)) = 1 ] || { echo "Use --simular ou --aplicar." >&2; exit 2; }
[ "$(id -u)" = 0 ] || { echo "Execute com sudo." >&2; exit 1; }
ip -4 -o addr show | grep -q " $IP_LAB/" || { echo "O endereço $IP_LAB não está configurado nesta máquina." >&2; exit 1; }

PORTS=/etc/apache2/ports.conf
DROPIN_DIR=/etc/systemd/system/apache2.service.d
DROPIN=$DROPIN_DIR/console-n2-rede.conf
B=/var/backups/console-n2/isolamento-$(date +%Y%m%d%H%M%S)
passo() { echo; echo "== $*"; }
site() { curl -s -o /dev/null -w '%{http_code}' --max-time 5 --resolve "site.empresa.test:80:$IP_LAB" http://site.empresa.test/ || true; }

passo "Estado atual"
ss -lntup | grep -E ':(80|139|445|137|138)\b' || true
echo "smbd=$(systemctl is-enabled smbd 2>&1)/$(systemctl is-active smbd 2>&1) nmbd=$(systemctl is-enabled nmbd 2>&1)/$(systemctl is-active nmbd 2>&1) samba-ad-dc=$(systemctl is-enabled samba-ad-dc 2>&1)/$(systemctl is-active samba-ad-dc 2>&1)"
grep -nE '^\s*Listen' "$PORTS"
echo "site.empresa.test via $IP_LAB: HTTP $(site)"

if [ $SIMULAR = 1 ]; then
  cat <<EOF

(simulação) Nada foi alterado. Com --aplicar:
  - backup de $PORTS e do drop-in em /var/backups/console-n2/isolamento-<data>/;
  - "Listen 80" → "Listen $IP_LAB:80"; drop-in $DROPIN (After/Wants=network-online.target);
  - apache2ctl configtest, restart do apache2, conferência de escuta só em $IP_LAB:80 e HTTP 200 do site;
    em falha, restaura o ports.conf anterior e reinicia o Apache;
$( [ $SAMBA = 1 ] && echo "  - systemctl disable --now smbd nmbd; systemctl disable samba-ad-dc (sem desinstalar nem apagar dados)." || echo "  - Samba inalterado (use --desativar-samba)." )
EOF
  exit 0
fi

passo "Backup em $B"
install -d -m 0700 "$B"
cp -a "$PORTS" "$B/ports.conf"
[ -d "$DROPIN_DIR" ] && cp -a "$DROPIN_DIR" "$B/apache2.service.d"
ss -lntup > "$B/escuta-antes.txt"
for u in smbd nmbd samba-ad-dc; do echo "$u $(systemctl is-enabled $u 2>&1) $(systemctl is-active $u 2>&1)"; done > "$B/samba-antes.txt"

restaurar_apache() {
  echo "Restaurando o ports.conf anterior."
  cp -a "$B/ports.conf" "$PORTS"
  rm -f "$DROPIN"; [ -d "$B/apache2.service.d" ] && cp -a "$B/apache2.service.d/." "$DROPIN_DIR/"
  systemctl daemon-reload; systemctl restart apache2 || true
  exit 1
}

passo "Apache: escuta só em $IP_LAB:80"
if grep -qE "^\s*Listen\s+$IP_LAB:80\s*$" "$PORTS"; then
  echo "ports.conf já restrito."
else
  grep -qE '^\s*Listen\s+80\s*$' "$PORTS" || { echo "Linha 'Listen 80' não encontrada; nada alterado." >&2; exit 1; }
  sed -i -E "s/^(\s*)Listen\s+80\s*$/\1Listen $IP_LAB:80/" "$PORTS"
fi
install -d -m 0755 "$DROPIN_DIR"
cat > "$DROPIN" <<EOF
# Console N2 (PEND-002): o Apache escuta só em $IP_LAB:80; o endereço precisa existir antes do início.
[Unit]
Wants=network-online.target
After=network-online.target
EOF
systemctl daemon-reload
apache2ctl configtest || restaurar_apache
systemctl restart apache2 || restaurar_apache
sleep 1
ESC=$(ss -lnt | awk '$4 ~ /:80$/ {print $4}' | sort -u | tr '\n' ' ')
echo "escuta TCP 80: $ESC"
[ "$ESC" = "$IP_LAB:80 " ] || { echo "Escuta inesperada na porta 80."; restaurar_apache; }
CODIGO=$(site); echo "site.empresa.test via $IP_LAB: HTTP $CODIGO"
[ "$CODIGO" = 200 ] || restaurar_apache

if [ $SAMBA = 1 ]; then
  passo "Samba: desativação (pacotes, smb.conf e /srv/samba preservados)"
  systemctl disable --now smbd nmbd
  systemctl disable samba-ad-dc 2>/dev/null || true
  for u in smbd nmbd samba-ad-dc; do echo "$u $(systemctl is-enabled $u 2>&1) $(systemctl is-active $u 2>&1)"; done | tee "$B/samba-depois.txt"
fi

passo "Escuta depois (todas as interfaces)"
ss -lntup | tee "$B/escuta-depois.txt"
if ss -lnt | awk '{print $4}' | grep -qE ':(139|445)$'; then echo "ATENÇÃO: ainda há escuta em 139/445."; fi
cat <<EOF

Concluído. Backup: $B
Reverter o Apache: sudo cp $B/ports.conf $PORTS && sudo rm -f $DROPIN && sudo systemctl daemon-reload && sudo systemctl restart apache2
Reverter o Samba:  sudo systemctl enable --now smbd nmbd
EOF
