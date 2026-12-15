#!/usr/bin/env bash
# Atualização e reversão seguras do Console N2 (seções 9.4 e 9.5, p.11–12; PEND-001 da auditoria de 15/12/2026).
#
# Máquina: Debian-Server. Usuário: administrador humano via sudo (console local da VM ou SSH administrativo).
# O banco persistente ($CN2_DADOS/database.sqlite) NUNCA é substituído pela atualização nem pela reversão de código:
# ele é apenas copiado (backup consistente), conferido e comparado antes/depois. Restaurar o banco é uma operação
# separada, explícita e com confirmação, porque descarta tudo o que foi gravado depois do backup.
#
# Uso (a partir de um checkout Git limpo, já no commit/tag desejado):
#   sudo bash infra/atualizar-console.sh --simular        # plano e retrato do banco; não altera nada
#   sudo bash infra/atualizar-console.sh                  # atualiza o código implantado para o HEAD do checkout
#        [--instalar-dependencias]                        #   força npm ci (por padrão, só quando o lockfile muda)
#        [--sem-build]                                    #   reaproveita o frontend/dist atual
#        [--remover-acesso-ssh-temporario]                #   opcional: remove o acesso SSH temporário documentado
#   sudo bash infra/atualizar-console.sh --reverter-codigo <dir-backup> [--simular]
#   sudo bash infra/atualizar-console.sh --restaurar-banco <dir-backup> --confirmo-perda-de-dados-posteriores [--simular]
#
# Variáveis (os padrões são os da implantação documentada em docs/implantacao.md):
#   CN2_ORIGEM   checkout Git com a versão desejada   (padrão: repositório que contém este script)
#   CN2_OPT      código implantado                    (/opt/console-n2)
#   CN2_DADOS    dados persistentes                   (/var/lib/console-n2)
#   CN2_BACKUPS  raiz dos backups                     (/var/backups/console-n2)
#   CN2_CA, CN2_URL, CN2_RESOLVE   teste de saúde HTTPS (CA interna, /api/health, console.empresa.test → 192.168.100.10)
#   CN2_ISOLADO=1  cópia isolada para testes: dispensa root e systemd e exige CN2_INICIAR, CN2_PARAR e CN2_SAUDE
#                  (comandos do processo isolado); recusa caminhos de produção.
set -euo pipefail
umask 022

AQUI=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
# shellcheck source=infra/console-n2-banco.sh
. "$AQUI/console-n2-banco.sh"

MODO=atualizar; SIMULAR=0; DEPS=auto; BUILD=1; REMOVER_SSH=0; ALVO=""; CONFIRMA=0
while [ $# -gt 0 ]; do
  case "$1" in
    --simular) SIMULAR=1 ;;
    --instalar-dependencias) DEPS=sim ;;
    --sem-build) BUILD=0 ;;
    --remover-acesso-ssh-temporario) REMOVER_SSH=1 ;;
    --reverter-codigo) MODO=reverter; ALVO=${2:-}; shift ;;
    --restaurar-banco) MODO=restaurar; ALVO=${2:-}; shift ;;
    --confirmo-perda-de-dados-posteriores) CONFIRMA=1 ;;
    -h|--help) sed -n '2,27p' "$0"; exit 0 ;;
    *) echo "Argumento desconhecido: $1" >&2; exit 2 ;;
  esac
  shift
done

ISOLADO=${CN2_ISOLADO:-0}
ORIGEM=${CN2_ORIGEM:-$(cd "$AQUI/.." && pwd)}
OPT=${CN2_OPT:-/opt/console-n2}
DADOS=${CN2_DADOS:-/var/lib/console-n2}
BACKUPS=${CN2_BACKUPS:-/var/backups/console-n2}
CA=${CN2_CA:-/etc/console-n2/tls/ca.crt}
URL=${CN2_URL:-https://console.empresa.test:3443/api/health}
RESOLVE=${CN2_RESOLVE:-console.empresa.test:3443:192.168.100.10}
CONTA=console-n2
SERVICO=console-n2
BANCO=$DADOS/database.sqlite
DATA=$(date +%Y%m%d%H%M%S)
OPT=${OPT%/}

falhar() { echo "ERRO: $*" >&2; exit 1; }
passo() { echo; echo "== $*"; }
git_o() { git -c safe.directory="$ORIGEM" -C "$ORIGEM" "$@"; }

if [ "$ISOLADO" = 1 ]; then
  for v in CN2_INICIAR CN2_PARAR CN2_SAUDE CN2_OPT CN2_DADOS CN2_BACKUPS; do
    [ -n "${!v:-}" ] || falhar "o modo isolado exige $v"
  done
  for p in "$OPT" "$DADOS" "$BACKUPS"; do
    case "$p" in /opt/console-n2*|/var/lib/console-n2*|/var/backups/console-n2*|/etc/console-n2*)
      falhar "o modo isolado não pode apontar para caminhos de produção ($p)" ;; esac
  done
  [ $REMOVER_SSH = 0 ] || falhar "--remover-acesso-ssh-temporario não existe no modo isolado"
else
  [ "$(id -u)" = 0 ] || falhar "execute com sudo (root)."
fi

parar()   { if [ "$ISOLADO" = 1 ]; then bash -c "$CN2_PARAR"; else systemctl stop "$SERVICO"; fi; }
iniciar() { if [ "$ISOLADO" = 1 ]; then bash -c "$CN2_INICIAR"; else systemctl start "$SERVICO"; fi; }
saude() {
  local _
  for _ in $(seq 1 30); do
    if [ "$ISOLADO" = 1 ]; then
      bash -c "$CN2_SAUDE" >/dev/null 2>&1 && return 0
    else
      systemctl is-active --quiet "$SERVICO" \
        && curl -fsS --max-time 5 --cacert "$CA" --resolve "$RESOLVE" "$URL" >/dev/null 2>&1 && return 0
    fi
    sleep 2
  done
  return 1
}
# Código somente leitura para a conta técnica (root:root, sem escrita para grupo/outros).
proteger_codigo() { [ "$ISOLADO" = 1 ] || chown -R root:root "$1"; chmod -R go-w "$1"; }
instalar_banco() { # origem destino
  if [ "$ISOLADO" = 1 ]; then cp "$1" "$2"; chmod 0640 "$2"; else install -o "$CONTA" -g "$CONTA" -m 0640 "$1" "$2"; fi
}
valor() { sed -n "s/^$1=//p" "$2"; }

# Compara o retrato do banco depois da operação com o retrato tirado com o serviço parado.
# $1 = diretório com banco-antes.txt e impressões; grava banco-depois.txt e verificacao.txt.
conferir_preservacao() {
  local d=$1 max ok=0
  banco_resumo "$BANCO" > "$d/banco-depois.txt"
  max=$(valor auditoria_max_id "$d/banco-antes.txt")
  {
    echo "verificação de preservação do banco ($(date -u +%FT%TZ))"
    chk() { if eval "$2"; then echo "ok      $1"; else echo "FALHOU  $1"; ok=1; fi; }
    chk "integridade depois = ok" '[ "$(valor integridade "$d/banco-depois.txt")" = ok ]'
    chk "usuários: $(valor usuarios "$d/banco-antes.txt") → $(valor usuarios "$d/banco-depois.txt") (iguais)" \
      '[ "$(valor usuarios "$d/banco-antes.txt")" = "$(valor usuarios "$d/banco-depois.txt")" ]'
    chk "impressão dos usuários inalterada" \
      '[ "$(cat "$d/impressao-usuarios-antes.txt")" = "$(banco_impressao_usuarios "$BANCO")" ]'
    chk "auditoria: $(valor auditoria "$d/banco-antes.txt") → $(valor auditoria "$d/banco-depois.txt") (não diminui)" \
      '[ "$(valor auditoria "$d/banco-depois.txt")" -ge "$(valor auditoria "$d/banco-antes.txt")" ]'
    chk "MAX(id) da auditoria: $max → $(valor auditoria_max_id "$d/banco-depois.txt") (não diminui)" \
      '[ "$(valor auditoria_max_id "$d/banco-depois.txt")" -ge "$max" ]'
    chk "eventos com id <= $max: mesma quantidade" \
      '[ "$(banco_sql "$BANCO" "SELECT COUNT(*) FROM audit_events WHERE id <= $max;")" = "$(valor auditoria "$d/banco-antes.txt")" ]'
    chk "impressão dos eventos com id <= $max inalterada" \
      '[ "$(cat "$d/impressao-auditoria-antes.txt")" = "$(banco_impressao_auditoria "$BANCO" "$max")" ]'
    chk "instâncias do laboratório: $(valor instancias "$d/banco-antes.txt") → $(valor instancias "$d/banco-depois.txt") (iguais)" \
      '[ "$(valor instancias "$d/banco-antes.txt")" = "$(valor instancias "$d/banco-depois.txt")" ]'
  } | tee "$d/verificacao.txt"
  ! grep -q '^FALHOU' "$d/verificacao.txt"
}

retratar_banco() { # $1 = diretório; serviço já parado
  banco_resumo "$BANCO" | tee "$1/banco-antes.txt"
  [ "$(valor integridade "$1/banco-antes.txt")" = ok ] || return 1
  banco_impressao_usuarios "$BANCO" > "$1/impressao-usuarios-antes.txt"
  banco_impressao_auditoria "$BANCO" "$(valor auditoria_max_id "$1/banco-antes.txt")" > "$1/impressao-auditoria-antes.txt"
}

conferir_codigo() { # NV-06: o código implantado é exatamente o do commit
  local t; t=$(mktemp -d)
  git_o archive --format=tar "$1" | tar -C "$t" -xf -
  if diff -rq --exclude=node_modules --exclude=dist --exclude=VERSAO "$t" "$OPT"; then
    echo "NV-06: código implantado igual ao commit $1"; rm -rf "$t"
  else
    rm -rf "$t"; return 1
  fi
}

remover_acesso_ssh() { # opção explícita; nunca faz parte da atualização normal
  local conf=${CN2_SSH_CONF_TEMPORARIA:-/etc/ssh/sshd_config.d/zz-claude-temporario.conf}
  local marca=${CN2_SSH_CHAVE_TEMPORARIA:-claude-temporario-console-n2}
  local usuario=${CN2_SSH_USUARIO:-${SUDO_USER:-}} ak
  [[ "$marca" =~ ^[A-Za-z0-9._-]+$ ]] || falhar "CN2_SSH_CHAVE_TEMPORARIA inválida"
  [ -n "$usuario" ] || falhar "defina CN2_SSH_USUARIO (dono do authorized_keys)"
  ak="$(getent passwd "$usuario" | cut -d: -f6)/.ssh/authorized_keys"
  passo "Remoção do acesso SSH temporário ($marca, $usuario)"
  [ -f "$conf" ] && cp -a "$conf" "$1/" && rm -f "$conf"
  [ -f "$ak" ] && cp -a "$ak" "$1/authorized_keys.antes" && sed -i "/$marca/d" "$ak"
  sshd -t && systemctl reload ssh && echo "sshd validado e recarregado"
  echo "chaves restantes em $ak: $(grep -c . "$ak" || true)"
}

# ------------------------------------------------------------------ atualização
atualizar() {
  passo "1. Conferências"
  git_o rev-parse --git-dir >/dev/null 2>&1 || falhar "CN2_ORIGEM não é um repositório Git: $ORIGEM"
  local sujo; sujo=$(git_o status --porcelain)
  [ -z "$sujo" ] || { echo "$sujo"; falhar "o checkout tem alterações não commitadas: o código implantado deve corresponder a um commit."; }
  COMMIT=$(git_o rev-parse HEAD); TAG=$(git_o describe --tags --exact-match 2>/dev/null || echo "-")
  echo "origem: $ORIGEM  commit: $COMMIT  tag: $TAG"
  [ -d "$OPT" ] || falhar "código implantado ausente em $OPT (instalação inicial: docs/implantacao.md, seção 2)"
  [ -f "$BANCO" ] || falhar "banco persistente ausente em $BANCO (instalação inicial: docs/implantacao.md, seção 2)"
  echo "versão implantada atual: $( (grep '^commit=' "$OPT/VERSAO" 2>/dev/null || echo 'sem arquivo VERSAO') | head -n 1)"
  echo "-- banco (serviço ativo, só leitura):"; banco_resumo "$BANCO"
  if [ $SIMULAR = 1 ]; then
    cat <<EOF

(simulação) Nada foi alterado. A execução real faria:
  - preparar $OPT.novo-<data> com 'git archive $COMMIT' (sem banco, segredos, uploads ou arquivos não versionados),
    reaproveitar node_modules, npm ci se o lockfile mudar e build do frontend — com o serviço ainda ativo;
  - parar $SERVICO, retratar o banco e gravar backup consistente (.backup + integrity_check) e tar de $OPT
    em $BACKUPS/pre-<commit>-<data>;
  - trocar o diretório de código, iniciar, testar a saúde e conferir a preservação do banco (o banco não é copiado);
  - em falha de saúde, voltar automaticamente só o código anterior (o banco nunca é restaurado automaticamente).
EOF
    return 0
  fi

  local b="$BACKUPS/pre-$(git_o rev-parse --short HEAD)-$DATA" novo="$OPT.novo-$DATA" antigo="$OPT.anterior-$DATA"
  install -d -m 0700 "$BACKUPS" "$b"
  exec > >(tee -a "$b/atualizacao.log") 2>&1
  echo "log: $b/atualizacao.log  commit: $COMMIT  tag: $TAG"

  passo "2. Preparação do novo código (serviço ainda ativo)"
  install -d -m 0755 "$novo"
  git_o archive --format=tar HEAD | tar -C "$novo" -xf -
  for d in backend/node_modules frontend/node_modules; do [ -d "$OPT/$d" ] && cp -a "$OPT/$d" "$novo/$d"; done
  if [ "$DEPS" = auto ]; then
    DEPS=nao
    for p in backend frontend; do cmp -s "$OPT/$p/package-lock.json" "$novo/$p/package-lock.json" || DEPS=sim; done
  fi
  if [ "$DEPS" = sim ]; then
    echo "instalando dependências (npm ci)"
    (cd "$novo/backend" && npm ci --omit=dev --no-audit --no-fund)
    (cd "$novo/frontend" && npm ci --no-audit --no-fund)
  fi
  if [ $BUILD = 1 ]; then
    (cd "$novo/frontend" && npm run build --silent >/dev/null)
  elif [ -d "$OPT/frontend/dist" ]; then
    cp -a "$OPT/frontend/dist" "$novo/frontend/dist"
  fi
  [ -f "$novo/frontend/dist/index.html" ] || { rm -rf "$novo"; falhar "frontend/dist/index.html ausente; nada foi alterado"; }
  printf 'commit=%s\ntag=%s\nimplantado_em=%s\nbackup=%s\n' "$COMMIT" "$TAG" "$(date -u +%FT%TZ)" "$b" > "$novo/VERSAO"
  proteger_codigo "$novo"

  passo "3. Parada, retrato e backup do banco e do código"
  parar
  if ! retratar_banco "$b"; then iniciar; rm -rf "$novo"; falhar "banco sem integridade: atualização cancelada, serviço religado, nada alterado"; fi
  if ! banco_backup "$BANCO" "$b/database.sqlite"; then iniciar; rm -rf "$novo"; falhar "backup do banco falhou: nada alterado"; fi
  banco_resumo "$b/database.sqlite" > "$b/banco-backup.txt"
  if ! diff <(grep -v '^journal_mode=' "$b/banco-antes.txt") <(grep -v '^journal_mode=' "$b/banco-backup.txt"); then
    iniciar; rm -rf "$novo"; falhar "o backup não corresponde ao banco: nada alterado"
  fi
  tar -C "$OPT" -cf "$b/opt-console-n2.tar" .
  (cd "$b" && sha256sum database.sqlite opt-console-n2.tar > SHA256SUMS)
  echo "backup: $b (banco íntegro, mesmas contagens; código anterior em opt-console-n2.tar)"

  passo "4. Troca do código (o banco permanece onde está)"
  mv "$OPT" "$antigo"
  mv "$novo" "$OPT"

  passo "5. Início e saúde"
  iniciar
  if ! saude; then
    echo "saúde não confirmada: voltando automaticamente SÓ o código anterior (o banco não é tocado)"
    parar || true
    mv "$OPT" "$OPT.falhou-$DATA"; mv "$antigo" "$OPT"
    iniciar
    saude && echo "código anterior em execução" || echo "ATENÇÃO: o código anterior também não respondeu; ver docs/recuperacao.md"
    conferir_preservacao "$b" || true
    falhar "atualização revertida; nova versão guardada em $OPT.falhou-$DATA para diagnóstico"
  fi
  echo "serviço ativo e /api/health respondeu"

  passo "6. Preservação do banco"
  conferir_preservacao "$b" || falhar "a verificação de preservação falhou; o banco NÃO foi alterado por este script. Backup íntegro: $b/database.sqlite"

  passo "7. Código implantado = commit (NV-06)"
  conferir_codigo "$COMMIT" || falhar "o código implantado difere do commit $COMMIT"
  rm -rf "$antigo"

  [ $REMOVER_SSH = 0 ] || remover_acesso_ssh "$b"
  passo "Concluído"
  echo "versão: $COMMIT (tag $TAG); backup: $b"
  echo "reverter só o código: sudo bash infra/atualizar-console.sh --reverter-codigo $b"
}

# ------------------------------------------------------------------ reversão de código
reverter() {
  [ -n "$ALVO" ] && [ -f "$ALVO/opt-console-n2.tar" ] || falhar "informe o diretório de backup que contém opt-console-n2.tar"
  (cd "$ALVO" && sha256sum -c --quiet SHA256SUMS) || falhar "SHA256SUMS do backup não confere"
  passo "Reversão SOMENTE do código para o backup $ALVO"
  echo "versão atual:   $( (grep '^commit=' "$OPT/VERSAO" 2>/dev/null || echo 'sem VERSAO') | head -n 1)"
  echo "versão destino: $( (tar -xOf "$ALVO/opt-console-n2.tar" ./VERSAO 2>/dev/null | grep '^commit=' || echo 'sem VERSAO (anterior a este script)') | head -n 1)"
  echo "-- banco atual (permanece em uso):"; banco_resumo "$BANCO"
  if [ $SIMULAR = 1 ]; then echo "(simulação) nada alterado"; return 0; fi

  local r="$BACKUPS/reversao-$DATA"
  install -d -m 0700 "$BACKUPS" "$r"
  exec > >(tee -a "$r/reversao.log") 2>&1
  parar
  retratar_banco "$r" || { iniciar; falhar "banco sem integridade; reversão cancelada"; }
  banco_backup "$BANCO" "$r/database.sqlite" || { iniciar; falhar "backup de segurança falhou; reversão cancelada"; }
  tar -C "$OPT" -cf "$r/opt-console-n2.tar" .
  (cd "$r" && sha256sum database.sqlite opt-console-n2.tar > SHA256SUMS)
  mv "$OPT" "$OPT.revertido-$DATA"
  install -d -m 0755 "$OPT"
  tar -C "$OPT" -xf "$ALVO/opt-console-n2.tar"
  proteger_codigo "$OPT"
  iniciar
  saude || falhar "o código revertido não respondeu; código substituído guardado em $OPT.revertido-$DATA"
  conferir_preservacao "$r" || falhar "verificação de preservação falhou (o banco não foi alterado por este script)"
  rm -rf "$OPT.revertido-$DATA"
  echo
  echo "Código revertido. O banco NÃO foi restaurado: as migrações são aditivas (CREATE TABLE/ALTER ADD COLUMN) e a"
  echo "versão anterior ignora tabelas e colunas novas. Restaurar o banco é outra operação: --restaurar-banco."
  echo "Para desfazer esta reversão: --reverter-codigo $r"
}

# ------------------------------------------------------------------ restauração explícita do banco
restaurar() {
  [ -n "$ALVO" ] || falhar "informe o diretório de backup"
  local f="$ALVO/database.sqlite"
  banco_validar_console "$f" || falhar "backup inválido: $f"
  [ ! -f "$ALVO/SHA256SUMS" ] || (cd "$ALVO" && sha256sum -c --quiet --ignore-missing SHA256SUMS) || falhar "SHA256SUMS não confere"
  passo "Restauração do BANCO a partir de $ALVO"
  echo "-- banco atual:";  banco_resumo "$BANCO"
  echo "-- backup:";       banco_resumo "$f"
  local max_b perdidos
  max_b=$(banco_max_auditoria "$f")
  perdidos=$(banco_sql "$BANCO" "SELECT COUNT(*) FROM audit_events WHERE id > $max_b;" 2>/dev/null || echo "?")
  echo "Serão descartados $perdidos eventos de auditoria posteriores ao backup, além de usuários, sessões, versões,"
  echo "operações e instâncias gravados depois dele. Um backup do banco atual é feito antes."
  [ $CONFIRMA = 1 ] || falhar "restauração recusada: repita com --confirmo-perda-de-dados-posteriores"
  if [ $SIMULAR = 1 ]; then echo "(simulação) nada alterado"; return 0; fi

  local r="$BACKUPS/pre-restauracao-$DATA"
  install -d -m 0700 "$BACKUPS" "$r"
  exec > >(tee -a "$r/restauracao.log") 2>&1
  parar
  banco_backup "$BANCO" "$r/database.sqlite" || { iniciar; falhar "backup do banco atual falhou; restauração cancelada"; }
  (cd "$r" && sha256sum database.sqlite > SHA256SUMS)
  instalar_banco "$f" "$BANCO.restaurando"
  rm -f "$BANCO-journal" "$BANCO-wal" "$BANCO-shm"
  mv -f "$BANCO.restaurando" "$BANCO"
  iniciar
  saude || falhar "serviço não respondeu após a restauração; banco anterior guardado em $r/database.sqlite"
  echo "-- banco restaurado:"; banco_resumo "$BANCO"
  echo "Banco restaurado. O banco substituído está em $r/database.sqlite (restaurável pelo mesmo comando)."
}

case "$MODO" in
  atualizar) atualizar ;;
  reverter) reverter ;;
  restaurar) restaurar ;;
esac
