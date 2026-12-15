# shellcheck shell=bash
# Funções de banco do Console N2 usadas por atualizar-console.sh e provisionar-conta-tecnica.sh
# (PEND-001 da auditoria de 15/12/2026; seções 9.4 e 9.5, p.11–12).
#
# Todas abrem o banco informado SOMENTE PARA LEITURA (sqlite3 -readonly). A única escrita é o arquivo de destino de
# banco_backup, que nunca pode existir antes. Nomes de tabela são constantes deste arquivo, nunca entrada externa.

banco_sql() { sqlite3 -readonly -batch -noheader -cmd '.timeout 15000' "$1" "$2"; }

banco_tem_tabela() {
  [ "$(banco_sql "$1" "SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name='$2';" 2>/dev/null)" = 1 ]
}

banco_contar() {
  if banco_tem_tabela "$1" "$2"; then banco_sql "$1" "SELECT COUNT(*) FROM $2;"; else echo 0; fi
}

banco_integridade() { banco_sql "$1" 'PRAGMA integrity_check;' 2>&1 | head -n 1; }

banco_max_auditoria() {
  if banco_tem_tabela "$1" audit_events; then banco_sql "$1" 'SELECT COALESCE(MAX(id), 0) FROM audit_events;'; else echo 0; fi
}

# Retrato comparável antes/depois, em linhas chave=valor.
banco_resumo() {
  local db=$1
  echo "integridade=$(banco_integridade "$db")"
  echo "journal_mode=$(banco_sql "$db" 'PRAGMA journal_mode;')"
  echo "usuarios=$(banco_contar "$db" users)"
  echo "auditoria=$(banco_contar "$db" audit_events)"
  echo "auditoria_max_id=$(banco_max_auditoria "$db")"
  echo "instancias=$(banco_contar "$db" lab_instances)"
}

# Impressão SHA-256 dos eventos de auditoria com id <= $2. Colunas explícitas: uma migração que acrescente colunas
# não altera a impressão; qualquer alteração ou exclusão de evento antigo altera.
banco_impressao_auditoria() {
  banco_tem_tabela "$1" audit_events || { echo "sem-tabela"; return 0; }
  banco_sql "$1" "SELECT quote(id)||'|'||quote(occurred_at)||'|'||quote(actor_id)||'|'||quote(actor_username)||'|'||
    quote(actor_role)||'|'||quote(module)||'|'||quote(action)||'|'||quote(resource)||'|'||quote(outcome)||'|'||
    quote(http_status)||'|'||quote(correlation_id)||'|'||quote(diff_json)
    FROM audit_events WHERE id <= $(( ${2:-0} + 0 )) ORDER BY id;" | sha256sum | cut -d' ' -f1
}

# Impressão SHA-256 dos usuários (inclui o hash da senha; o valor nunca é exibido, só a impressão).
banco_impressao_usuarios() {
  banco_tem_tabela "$1" users || { echo "sem-tabela"; return 0; }
  banco_sql "$1" "SELECT quote(id)||'|'||quote(username)||'|'||quote(role)||'|'||quote(password)||'|'||
    quote(permissions_json)||'|'||quote(mailboxes_json) FROM users ORDER BY id;" | sha256sum | cut -d' ' -f1
}

# Cópia consistente pela API de backup do SQLite (.backup): funciona com o serviço ativo e, em modo WAL, inclui as
# transações confirmadas que ainda estão no -wal. Nunca copie database.sqlite, -wal e -shm separadamente.
banco_backup() {
  local origem=$1 destino=$2
  case "$origem$destino" in *"'"*|*'"'*|*$'\n'*) echo "caminho inválido para backup" >&2; return 1 ;; esac
  [ -f "$origem" ] || { echo "banco inexistente: $origem" >&2; return 1; }
  [ ! -e "$destino" ] || { echo "destino de backup já existe: $destino" >&2; return 1; }
  ( umask 077; sqlite3 -readonly -cmd '.timeout 15000' "$origem" ".backup '$destino'" ) || return 1
  if [ "$(banco_integridade "$destino")" != ok ]; then
    echo "backup sem integridade: $destino" >&2; rm -f "$destino"; return 1
  fi
  chmod 0600 "$destino"
}

# Um banco do Console N2 válido: íntegro e com as tabelas centrais.
banco_validar_console() {
  local db=$1
  [ -f "$db" ] || { echo "arquivo inexistente: $db" >&2; return 1; }
  [ "$(banco_integridade "$db")" = ok ] || { echo "integrity_check falhou: $db" >&2; return 1; }
  banco_tem_tabela "$db" users && banco_tem_tabela "$db" audit_events \
    || { echo "não é um banco do Console N2 (faltam users/audit_events): $db" >&2; return 1; }
}
