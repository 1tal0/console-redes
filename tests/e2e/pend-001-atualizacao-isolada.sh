#!/usr/bin/env bash
# PEND-001 (auditoria de 15/12/2026) — verificação em CÓPIA ISOLADA da atualização, da trava do --migrar, da
# restauração do backup e da reversão de código (seções 9.4 e 9.5, p.11–12).
#
# Máquina: Debian-Server. Usuário: comum (sem sudo). Não toca /opt/console-n2, /var/lib/console-n2 nem o serviço:
# copia o código implantado e um banco SQLite de origem para um diretório de trabalho e sobe o backend real dessa
# cópia em 127.0.0.1:13443, com segredos fictícios e agente inexistente.
#
# Uso: bash tests/e2e/pend-001-atualizacao-isolada.sh <checkout-git-da-nova-versão> <banco-sqlite-de-origem> [<código-atual>]
#   <código-atual> padrão: /opt/console-n2 (versão em produção, só lida)
set -uo pipefail

NOVA=$(cd "$1" && pwd); BANCO_FONTE=$2; OPT_FONTE=${3:-/opt/console-n2}
. "$NOVA/infra/console-n2-banco.sh"
W=$(mktemp -d "$HOME/cn2-pend001-XXXXXX")
RES="$W/resultado.txt"
PORTA=13443
FALHAS=0

log() { echo "$*" | tee -a "$RES"; }
ok() { if "$@"; then log "  [ok]     $DESC"; else log "  [FALHOU] $DESC"; FALHAS=$((FALHAS + 1)); fi; }

log "PEND-001 — verificação isolada $(date -u +%FT%TZ) em $(hostname), usuário $(id -un)"
log "nova versão: $(git -C "$NOVA" rev-parse HEAD) ($NOVA); código atual copiado de $OPT_FONTE ($(git -C "$(dirname "$BANCO_FONTE")" rev-parse --short HEAD 2>/dev/null || echo '-'))"

# ---------- preparação da cópia isolada
mkdir -p "$W/dados/uploads" "$W/backups" "$W/tls" "$W/conf"
cp -a "$OPT_FONTE" "$W/opt"
chmod -R u+w "$W/opt"
banco_backup "$BANCO_FONTE" "$W/dados/database.sqlite" || { echo "não foi possível copiar o banco de origem"; exit 1; }
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj "/CN=127.0.0.1" -keyout "$W/tls/k.pem" -out "$W/tls/c.pem" 2>/dev/null
cat > "$W/env" <<EOF
NODE_ENV=production
JWT_SECRET=$(openssl rand -hex 32)
FTP_USER=isolado
FTP_PASS=isolado
CONSOLE_BIND_HOST=127.0.0.1
CONSOLE_TLS_PORT=$PORTA
CONSOLE_TRANSITION_HTTP=0
CONSOLE_TLS_KEY=$W/tls/k.pem
CONSOLE_TLS_CERT=$W/tls/c.pem
CONSOLE_DB_PATH=$W/dados/database.sqlite
CONSOLE_UPLOAD_DIR=$W/dados/uploads
VDI_STATE_PATH=$W/dados/lab-state.json
VDI_AGENT_URL=https://127.0.0.1:9
VDI_AGENT_TOKEN=$(openssl rand -hex 32)
LAB_CREDENTIAL_KEY=$(openssl rand -hex 32)
EOF
export CN2_ISOLADO=1 CN2_OPT="$W/opt" CN2_DADOS="$W/dados" CN2_BACKUPS="$W/backups" CN2_ORIGEM="$NOVA"
# cd separado do & : assim \$! é o PID do próprio node (com 'cd && node &' seria o de um subshell).
export CN2_INICIAR="set -a; . '$W/env'; set +a; cd '$W/opt/backend' || exit 1; nohup node src/index.js >> '$W/servidor.log' 2>&1 & echo \$! > '$W/pid'"
export CN2_PARAR="if [ -f '$W/pid' ]; then p=\$(cat '$W/pid'); kill \$p 2>/dev/null; for i in \$(seq 1 40); do kill -0 \$p 2>/dev/null || break; sleep 0.25; done; rm -f '$W/pid'; fi"
# Saúde só conta se o processo iniciado por último estiver vivo (evita resposta de um processo anterior).
export CN2_SAUDE="[ -f '$W/pid' ] && kill -0 \$(cat '$W/pid') 2>/dev/null && curl -fsSk --max-time 3 https://127.0.0.1:$PORTA/api/health"
ATUALIZAR="$NOVA/infra/atualizar-console.sh"

saude() { for _ in $(seq 1 30); do bash -c "$CN2_SAUDE" >/dev/null 2>&1 && return 0; sleep 1; done; return 1; }
resumo() { banco_resumo "$W/dados/database.sqlite" | tr '\n' ' '; }

log ""
log "== 0. Versão atual (cópia de produção) em execução sobre a cópia do banco"
bash -c "$CN2_INICIAR"; DESC="backend atual responde em 127.0.0.1:$PORTA"; ok saude
log "  banco inicial: $(resumo)"

log ""
log "== A. Simulação não altera nada"
H0=$(find "$W/opt" -path '*/node_modules' -prune -o -type f -print0 | sort -z | xargs -0 sha256sum | sha256sum)
bash "$ATUALIZAR" --simular > "$W/A-simulacao.log" 2>&1; RC=$?
DESC="--simular termina com 0 (rc=$RC)"; ok [ $RC = 0 ]
DESC="--simular não altera o código implantado"; ok [ "$H0" = "$(find "$W/opt" -path '*/node_modules' -prune -o -type f -print0 | sort -z | xargs -0 sha256sum | sha256sum)" ]
DESC="--simular não cria backup"; ok [ -z "$(ls -A "$W/backups")" ]

log ""
log "== B. Atualização real (cópia isolada)"
bash "$ATUALIZAR" > "$W/B-atualizacao.log" 2>&1; RC=$?
B1=$(ls -d "$W"/backups/pre-* | head -n 1)
DESC="atualização termina com 0 (rc=$RC)"; ok [ $RC = 0 ]
DESC="backup criado com SHA256SUMS válido"; ok bash -c "cd '$B1' && sha256sum -c --quiet SHA256SUMS"
DESC="backup do banco íntegro"; ok [ "$(banco_integridade "$B1/database.sqlite")" = ok ]
DESC="verificação de preservação sem falhas"; ok bash -c "! grep -q '^FALHOU' '$B1/verificacao.txt' && grep -q '^ok' '$B1/verificacao.txt'"
DESC="NV-06: código igual ao commit"; ok grep -q "NV-06: código implantado igual ao commit $(git -C "$NOVA" rev-parse HEAD)" "$W/B-atualizacao.log"
DESC="VERSAO registra o commit"; ok grep -qx "commit=$(git -C "$NOVA" rev-parse HEAD)" "$W/opt/VERSAO"
DESC="serviço saudável após a atualização"; ok saude
log "  antes:  $(tr '\n' ' ' < "$B1/banco-antes.txt")"
log "  depois: $(tr '\n' ' ' < "$B1/banco-depois.txt")"
sed 's/^/  | /' "$B1/verificacao.txt" | tee -a "$RES" >/dev/null

log ""
log "== C. Segunda atualização (mesmo commit): idempotente e preserva o banco"
sleep 1
bash "$ATUALIZAR" --sem-build > "$W/C-atualizacao.log" 2>&1; RC=$?
B2=$(ls -d "$W"/backups/pre-* | sort | tail -n 1)
DESC="segunda atualização termina com 0 (rc=$RC)"; ok [ $RC = 0 ]
DESC="preservação sem falhas"; ok bash -c "! grep -q '^FALHOU' '$B2/verificacao.txt'"

log ""
log "== D. Trava do --migrar (uid 0 só no namespace: unshare -r; nada do sistema é alterado)"
bash -c "$CN2_PARAR"
SHA_DB=$(sha256sum < "$W/dados/database.sqlite")
mkdir -p "$W/origem-com-banco/backend/src/database"
git -C "$W/origem-com-banco" init -q
banco_backup "$BANCO_FONTE" "$W/origem-com-banco/backend/src/database/database.sqlite"
PROV="$NOVA/infra/provisionar-conta-tecnica.sh"
envm() { env PATH="/usr/sbin:/sbin:$PATH" CN2_OPT="$W/opt" CN2_DADOS="$W/dados" CN2_CONF="$W/conf" CN2_BACKUP_CONTA="$W/backup-conta" ORIGEM="$1" unshare -r bash "$PROV" "${@:2}"; }
envm "$W/origem-com-banco" --migrar > "$W/D1.log" 2>&1; RC=$?
DESC="--migrar (simulação) recusa com banco existente (rc=$RC, esperado 3)"; ok [ $RC = 3 ]
envm "$W/origem-com-banco" --aplicar --migrar > "$W/D2.log" 2>&1; RC=$?
DESC="--aplicar --migrar recusa antes de qualquer alteração (rc=$RC)"; ok [ $RC = 3 ]
envm "$W/origem-com-banco" --aplicar --migrar --substituir-banco-existente > "$W/D3.log" 2>&1; RC=$?
DESC="só --substituir-banco-existente, sem a confirmação, também recusa (rc=$RC)"; ok [ $RC = 3 ]
mkdir -p "$W/origem-invalida/backend/src/database"; git -C "$W/origem-invalida" init -q
echo "não é sqlite" > "$W/origem-invalida/backend/src/database/database.sqlite"
envm "$W/origem-invalida" --migrar --substituir-banco-existente --confirmo-perda-de-dados > "$W/D4.log" 2>&1; RC=$?
DESC="substituição excepcional recusa banco de origem inválido (rc=$RC)"; ok [ $RC = 3 ]
envm "$W/origem-com-banco" --migrar --substituir-banco-existente --confirmo-perda-de-dados > "$W/D5.log" 2>&1; RC=$?
DESC="substituição excepcional em simulação: planeja backup da produção antes de copiar"; ok grep -q 'banco_backup .*database-producao-anterior.sqlite' "$W/D5.log"
DESC="banco da cópia isolada intacto após os cinco testes do --migrar"; ok [ "$SHA_DB" = "$(sha256sum < "$W/dados/database.sqlite")" ]
DESC="nenhum backup-conta criado pelas recusas"; ok [ ! -e "$W/backup-conta" ]
sed -n '1,3p' "$W/D2.log" | sed 's/^/  | /' | tee -a "$RES" >/dev/null
bash -c "$CN2_INICIAR"; saude >/dev/null

log ""
log "== E. Restauração explícita do backup B1 (ambiente isolado)"
bash "$ATUALIZAR" --restaurar-banco "$B1" > "$W/E1.log" 2>&1; RC=$?
DESC="sem --confirmo-perda-de-dados-posteriores: recusa (rc=$RC)"; ok bash -c "[ $RC != 0 ] && grep -q 'restauração recusada' '$W/E1.log'"
DESC="banco não muda na recusa"; ok [ "$(banco_max_auditoria "$W/dados/database.sqlite")" -ge "$(sed -n 's/^auditoria_max_id=//p' "$B1/banco-depois.txt")" ]
bash "$ATUALIZAR" --restaurar-banco "$B1" --confirmo-perda-de-dados-posteriores > "$W/E2.log" 2>&1; RC=$?
DESC="restauração confirmada termina com 0 (rc=$RC)"; ok [ $RC = 0 ]
R=$(ls -d "$W"/backups/pre-restauracao-* | tail -n 1)
DESC="banco substituído guardado antes (íntegro)"; ok [ "$(banco_integridade "$R/database.sqlite")" = ok ]
DESC="banco restaurado íntegro"; ok [ "$(banco_integridade "$W/dados/database.sqlite")" = ok ]
DESC="usuários restaurados = backup (impressão)"; ok [ "$(banco_impressao_usuarios "$W/dados/database.sqlite")" = "$(banco_impressao_usuarios "$B1/database.sqlite")" ]
MAXB=$(banco_max_auditoria "$B1/database.sqlite")
DESC="eventos id <= $MAXB restaurados = backup (impressão)"; ok [ "$(banco_impressao_auditoria "$W/dados/database.sqlite" "$MAXB")" = "$(banco_impressao_auditoria "$B1/database.sqlite" "$MAXB")" ]
DESC="serviço saudável com o banco restaurado"; ok saude
log "  restaurado: $(resumo)"

log ""
log "== F. Reversão SOMENTE do código para o backup B1 (versão anterior), banco preservado"
bash "$ATUALIZAR" --reverter-codigo "$B1" > "$W/F.log" 2>&1; RC=$?
RV=$(ls -d "$W"/backups/reversao-* | tail -n 1)
DESC="reversão termina com 0 (rc=$RC)"; ok [ $RC = 0 ]
DESC="código voltou ao original de $OPT_FONTE"; ok diff -rq --exclude=node_modules --exclude=dist "$OPT_FONTE" "$W/opt"
DESC="preservação do banco sem falhas na reversão"; ok bash -c "! grep -q '^FALHOU' '$RV/verificacao.txt'"
DESC="versão anterior roda sobre o banco já migrado (compatibilidade)"; ok saude
log "  depois da reversão: $(resumo)"

bash -c "$CN2_PARAR"
log ""
log "RESULTADO: $FALHAS falha(s). Diretório de trabalho: $W"
N_EADDR=$(grep -c EADDRINUSE "$W/servidor.log" || true)
log "  inicializações do backend isolado: $(grep -c 'Console N2 HTTPS ativo' "$W/servidor.log" || true); EADDRINUSE: $N_EADDR"
[ "$N_EADDR" = 0 ] || { log "  [FALHOU] houve processo anterior ainda escutando a porta"; FALHAS=$((FALHAS + 1)); }
exit $FALHAS
