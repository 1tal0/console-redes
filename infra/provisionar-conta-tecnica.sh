#!/usr/bin/env bash
# PEND-011 — Conta técnica de privilégio mínimo para o Console N2 (seções 6 item 3, p.4, e 7.1, p.5).
#
# Máquina: Debian-Server. Usuário: administrador humano (ex.: italo), via sudo, no console local da VM.
# Idempotente. Sem --aplicar apenas mostra o que faria (simulação).
#
#   sudo bash infra/provisionar-conta-tecnica.sh                       # simulação
#   sudo bash infra/provisionar-conta-tecnica.sh --aplicar             # cria conta, diretórios, sudoers e unidade
#   sudo bash infra/provisionar-conta-tecnica.sh --aplicar --migrar    # + migração INICIAL de código, banco e segredos
#
# --migrar serve só para a primeira implantação (ainda sem banco em /var/lib/console-n2). Se o banco de produção já
# existir, o script RECUSA antes de qualquer alteração (PEND-001 da auditoria de 15/12/2026): atualizações usam
# infra/atualizar-console.sh, que nunca substitui o banco. Substituição excepcional, só com as duas opções explícitas:
#   sudo bash infra/provisionar-conta-tecnica.sh --aplicar --migrar --substituir-banco-existente --confirmo-perda-de-dados
# (faz backup consistente do banco de produção e valida o banco de origem antes de copiá-lo).
# Segredos já existentes em /etc/console-n2 nunca são sobrescritos.
#
# Reversão: ver docs/implantacao.md, seção "Reverter a conta técnica".
set -euo pipefail

APLICAR=0; MIGRAR=0; SUBSTITUIR=0; CONFIRMA=0
for arg in "$@"; do
  case "$arg" in
    --aplicar) APLICAR=1 ;;
    --migrar) MIGRAR=1 ;;
    --substituir-banco-existente) SUBSTITUIR=1 ;;
    --confirmo-perda-de-dados) CONFIRMA=1 ;;
    *) echo "Argumento desconhecido: $arg" >&2; exit 2 ;;
  esac
done
[ "$(id -u)" -eq 0 ] || { echo "Execute com sudo." >&2; exit 1; }

CONTA=console-n2
ORIGEM=${ORIGEM:-/home/italo/console-redes}
# CN2_*: só para verificação em cópia isolada (tests/e2e/pend-001-atualizacao-isolada.sh); padrão = produção.
OPT=${CN2_OPT:-/opt/console-n2}
DADOS=${CN2_DADOS:-/var/lib/console-n2}
CONF=${CN2_CONF:-/etc/console-n2}
REPO_DIR=$(cd "$(dirname "$0")/.." && pwd)
CARIMBO=$(date +%Y%m%d%H%M%S)
BACKUP=${CN2_BACKUP_CONTA:-/root/console-n2-pre-conta-$CARIMBO}
BANCO_PROD="$DADOS/database.sqlite"
BANCO_ORIGEM="$ORIGEM/backend/src/database/database.sqlite"
# shellcheck source=infra/console-n2-banco.sh
. "$REPO_DIR/infra/console-n2-banco.sh"

passo() { echo "==> $*"; }
fazer() { if [ $APLICAR -eq 1 ]; then echo "    + $*"; "$@"; else echo "    (simulação) $*"; fi; }
# Instala um segredo só se o destino ainda não existir (nunca sobrescreve /etc/console-n2).
segredo() { if [ -e "$2" ]; then echo "    (mantido) $2 já existe; não sobrescrito"; else fazer install -o root -g "$CONTA" -m 0640 "$1" "$2"; fi; }

# Trava do banco de produção: decidida antes de qualquer alteração, também na simulação.
if [ $MIGRAR -eq 1 ] && [ -e "$BANCO_PROD" ]; then
  if [ $SUBSTITUIR -eq 0 ] || [ $CONFIRMA -eq 0 ]; then
    echo "RECUSADO: já existe um banco de produção em $BANCO_PROD." >&2
    echo "  --migrar não substitui banco existente (usuários, sessões, operações, instâncias e auditoria seriam perdidos)." >&2
    echo "  Atualização: sudo bash infra/atualizar-console.sh   (docs/implantacao.md, seção 5)." >&2
    echo "  Substituição excepcional: --substituir-banco-existente --confirmo-perda-de-dados." >&2
    exit 3
  fi
  [ -f "$BANCO_ORIGEM" ] || { echo "RECUSADO: substituição pedida, mas não há banco de origem em $BANCO_ORIGEM." >&2; exit 3; }
  banco_validar_console "$BANCO_ORIGEM" || { echo "RECUSADO: banco de origem inválido." >&2; exit 3; }
  echo "ATENÇÃO: substituição excepcional do banco de produção autorizada pelas opções explícitas."
  echo "-- produção:"; banco_resumo "$BANCO_PROD"
  echo "-- origem:";   banco_resumo "$BANCO_ORIGEM"
fi

passo "Conta técnica $CONTA (sistema, sem shell, fora do grupo sudo)"
if ! id "$CONTA" >/dev/null 2>&1; then
  fazer useradd --system --home-dir "$DADOS" --no-create-home --shell /usr/sbin/nologin --user-group "$CONTA"
fi
fazer usermod -aG systemd-journal,adm "$CONTA"
if id -nG "$CONTA" 2>/dev/null | tr ' ' '\n' | grep -qx sudo; then fazer gpasswd -d "$CONTA" sudo; fi

passo "Diretórios: código somente leitura, dados e configuração privados"
fazer install -d -o root -g root -m 0755 "$OPT"
fazer install -d -o "$CONTA" -g "$CONTA" -m 0750 "$DADOS" "$DADOS/uploads"
fazer install -d -o root -g "$CONTA" -m 0750 "$CONF" "$CONF/tls" "$CONF/ssh"

passo "Sudoers mínimo (validado antes de instalar)"
TMP=$(mktemp)
cp "$REPO_DIR/infra/console-n2.sudoers" "$TMP"
visudo -cf "$TMP"
if [ -f /etc/sudoers.d/console-n2 ]; then fazer install -d -m 0700 "$BACKUP"; fazer cp -a /etc/sudoers.d/console-n2 "$BACKUP/sudoers.console-n2"; fi
fazer install -o root -g root -m 0440 "$TMP" /etc/sudoers.d/console-n2
rm -f "$TMP"
if [ $APLICAR -eq 1 ]; then visudo -c >/dev/null; fi

if [ $MIGRAR -eq 1 ]; then
  passo "Migração a partir de $ORIGEM (o serviço é parado durante a cópia)"
  [ -d "$ORIGEM/.git" ] || { echo "ORIGEM sem repositório Git: $ORIGEM" >&2; exit 1; }
  fazer systemctl stop console-n2
  fazer install -d -m 0700 "$BACKUP"
  if [ -e "$BANCO_PROD" ]; then
    # Só chega aqui com --substituir-banco-existente --confirmo-perda-de-dados: guarda o banco atual primeiro.
    fazer banco_backup "$BANCO_PROD" "$BACKUP/database-producao-anterior.sqlite"
  fi
  if [ -f "$BANCO_ORIGEM" ]; then
    banco_validar_console "$BANCO_ORIGEM" || { echo "Banco de origem inválido; migração interrompida." >&2; exit 3; }
    fazer banco_backup "$BANCO_ORIGEM" "$BACKUP/database.sqlite"
    fazer install -o "$CONTA" -g "$CONTA" -m 0640 "$BACKUP/database.sqlite" "$BANCO_PROD"
    fazer rm -f "$BANCO_PROD-journal" "$BANCO_PROD-wal" "$BANCO_PROD-shm"
  fi
  fazer cp -a /etc/systemd/system/console-n2.service "$BACKUP/" 2>/dev/null || true
  # Cópia do código sem segredos, banco, uploads nem dependências (tar: não exige rsync instalado).
  fazer find "$OPT" -mindepth 1 -maxdepth 1 -exec rm -rf {} +
  fazer bash -c "tar -C '$ORIGEM' --exclude=node_modules --exclude=./backend/.env --exclude=./backend/keys \
    --exclude='./backend/src/database/database.sqlite*' --exclude=./backend/uploads --exclude=./frontend/dist -cf - . | tar -C '$OPT' -xf -"
  fazer chown -R root:root "$OPT"
  fazer chmod -R go-w "$OPT"
  fazer bash -c "cd '$OPT/backend' && npm ci --omit=dev --no-audit --no-fund"
  fazer bash -c "cd '$OPT/frontend' && npm ci --no-audit --no-fund && npm run build"
  # Segredos: legíveis só por root e pelo grupo da conta técnica.
  [ -f "$ORIGEM/backend/.env" ] && segredo "$ORIGEM/backend/.env" "$CONF/backend.env"
  TLS_ORIGEM=${TLS_ORIGEM:-/home/italo/.local/share/console-n2/tls}
  for f in painel.key painel.crt ca.crt; do
    if [ -f "$TLS_ORIGEM/$f" ]; then segredo "$TLS_ORIGEM/$f" "$CONF/tls/$f"; fi
  done
  if [ -d "$ORIGEM/backend/keys" ]; then
    for k in "$ORIGEM"/backend/keys/*; do segredo "$k" "$CONF/ssh/$(basename "$k")"; done
  fi
  passo "Ajuste os caminhos em $CONF/backend.env (CONSOLE_TLS_KEY/CERT em $CONF/tls, SSH_IDENTITY_FILE em $CONF/ssh)"
fi

passo "Unidade systemd"
fazer install -o root -g root -m 0644 "$REPO_DIR/infra/console-n2.service" /etc/systemd/system/console-n2.service
fazer systemctl daemon-reload

passo "Verificação (NV-05 / PEND-011)"
echo "    id $CONTA:            $(id "$CONTA" 2>/dev/null || echo 'ainda não existe')"
echo "    id italo:             $(id italo 2>/dev/null || echo '-')"
echo "    /etc/sudoers.d:       $(ls /etc/sudoers.d | tr '\n' ' ')"
if [ $APLICAR -eq 1 ]; then
  sudo -l -U "$CONTA" || true
  echo "Próximo passo: revisar $CONF/backend.env e executar 'systemctl restart console-n2 && systemctl show console-n2 -p User'."
fi
echo "Backup (se houver): $BACKUP"
