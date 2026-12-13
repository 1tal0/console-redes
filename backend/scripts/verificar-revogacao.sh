#!/usr/bin/env bash
# NV-03 — Verifica que as credenciais que vazaram no histórico Git foram revogadas.
# Executar no Ubuntu (cliente) ou no Debian, por um usuário comum.
# As credenciais antigas NÃO estão neste arquivo: informe-as por variáveis de ambiente,
# consultando os commits citados em docs/seguranca/segredos.md.
#
#   CONSOLE_URL=https://console.empresa.test:3443 \
#   OLD_CONSOLE_USER=... OLD_CONSOLE_PASS=... \
#   FTP_HOST=192.168.100.10 OLD_FTP_USER=... OLD_FTP_PASS=... \
#   bash backend/scripts/verificar-revogacao.sh
set -u
: "${CONSOLE_URL:?defina CONSOLE_URL}" "${OLD_CONSOLE_USER:?}" "${OLD_CONSOLE_PASS:?}"
: "${FTP_HOST:?}" "${OLD_FTP_USER:?}" "${OLD_FTP_PASS:?}"
fail=0
echo "# Versão: $(git rev-parse --short HEAD 2>/dev/null || echo desconhecida) · Máquina: $(hostname) · $(date -u +%FT%TZ)"

body=$(python3 -c 'import json,os;print(json.dumps({"username":os.environ["OLD_CONSOLE_USER"],"password":os.environ["OLD_CONSOLE_PASS"]}))')
code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 -H 'Content-Type: application/json' \
  --data-binary "$body" "$CONSOLE_URL/api/auth/login")
if [ "$code" = "401" ]; then echo "CONSOLE_LOGIN_ANTIGO: 401 (revogada) — OK"; else echo "CONSOLE_LOGIN_ANTIGO: $code — FALHA (esperado 401)"; fail=1; fi

ftp_out=$(curl -s --max-time 10 --user "$OLD_FTP_USER:$OLD_FTP_PASS" "ftp://$FTP_HOST/" -o /dev/null -w '%{response_code}' 2>&1)
if [ "$ftp_out" = "530" ]; then echo "FTP_LOGIN_ANTIGO: 530 (revogada) — OK"; else echo "FTP_LOGIN_ANTIGO: $ftp_out — FALHA (esperado 530)"; fail=1; fi
exit $fail
