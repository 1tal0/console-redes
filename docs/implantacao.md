# Implantação, atualização, backup e reversão (seções 9.4 e 9.5)

Cada bloco indica **máquina** e **usuário**. Versões conferidas em 15/12/2026: Debian 13 com Node.js 20.19.2,
npm 9.2.0, SQLite 3.46.1 e Python 3.13.5 (auxiliares); host Windows 11 com Node.js 22.20.0 (agente) e VirtualBox
7.2.16. Dependências com versão fixada em `backend/`, `frontend/` e `vdi-agent/package-lock.json`.

**Regra do banco (PEND-001 da auditoria de 15/12/2026):** o banco persistente `/var/lib/console-n2/database.sqlite`
(usuários, sessões, operações, versões de configuração, instâncias e auditoria) **nunca** é substituído por uma
atualização nem por uma reversão de código. Só a restauração explícita da seção 8 troca o banco, e ela descarta tudo
o que foi gravado depois do backup.

| Script | Uso | Banco |
|---|---|---|
| `infra/provisionar-conta-tecnica.sh` | primeira implantação: conta técnica, diretórios, sudoers e unidade; `--migrar` só sem banco de produção | recusa (código 3) se o banco já existir |
| `infra/atualizar-console.sh` | atualização, reversão de código e restauração explícita do banco | backup e conferência; nunca copia banco do checkout |
| `infra/console-n2-banco.sh` | funções comuns (backup `.backup`, `integrity_check`, contagens, impressões) | só leitura, exceto o arquivo de backup |

## 1. Pré-requisitos (Debian / administrador humano com sudo)
```bash
sudo apt install -y nodejs npm sqlite3 git python3 curl bind9 kea-dhcp4-server chrony   # serviços da N1 já instalados
node -v   # v20.x (pacote do Debian 13)
```
Serviços e auxiliares de DNS/DHCP/NTP/configuração: [DNS_BIND9.md](DNS_BIND9.md), [DHCP_KEA.md](DHCP_KEA.md),
[NTP_CHRONY.md](NTP_CHRONY.md); auxiliar de configuração: `sudo install -o root -g root -m 0755 infra/console-redes-config /usr/local/sbin/`.
Certificados: [TRANSPORTE_HTTPS.md](TRANSPORTE_HTTPS.md).

## 2. Primeira implantação a partir de clone limpo (Debian / administrador)
Só quando ainda **não existe** `/var/lib/console-n2/database.sqlite`. Com o banco presente, `--migrar` recusa
antes de qualquer alteração e indica a seção 5.
```bash
git clone https://github.com/1tal0/console-redes.git /home/italo/console-redes
cd /home/italo/console-redes && git checkout entrega-final-n2 && git rev-parse HEAD
sudo bash infra/provisionar-conta-tecnica.sh --migrar            # simulação: revisar (recusa se já houver banco)
sudo bash infra/provisionar-conta-tecnica.sh --aplicar --migrar  # conta console-n2, /opt, /var/lib, /etc, sudoers, unidade
# Segredos direto em /etc/console-n2 (nunca num backend/.env do checkout):
sudo install -o root -g console-n2 -m 0640 backend/.env.example /etc/console-n2/backend.env   # só se ainda não existir
sudoedit /etc/console-n2/backend.env   # JWT_SECRET, FTP_*, VDI_AGENT_TOKEN (32 bytes), LAB_CREDENTIAL_KEY, CONSOLE_TLS_KEY=/etc/console-n2/tls/painel.key, CONSOLE_TLS_CERT=/etc/console-n2/tls/painel.crt, SSH_IDENTITY_FILE=/etc/console-n2/ssh/<chave>
sudo systemctl enable --now console-n2
systemctl show console-n2 -p User -p ActiveState               # User=console-n2, ActiveState=active
curl --cacert /etc/console-n2/tls/ca.crt https://console.empresa.test:3443/api/health
```
Primeira conta (banco vazio): `cd /opt/console-n2/backend && sudo -u console-n2 env CONSOLE_DB_PATH=/var/lib/console-n2/database.sqlite bash scripts/account create-admin <nome>`.
O esquema é criado e migrado automaticamente na inicialização (seção 9).
Segredos já existentes em `/etc/console-n2` nunca são sobrescritos pelo `--migrar`.

Substituição excepcional de um banco de produção existente (por exemplo, recuperar um ambiente a partir de um banco
validado): exige as duas opções `--substituir-banco-existente --confirmo-perda-de-dados`; o script valida o banco de
origem (`integrity_check`, tabelas `users`/`audit_events`) e grava antes um backup consistente do banco de produção em
`/root/console-n2-pre-conta-<data>/database-producao-anterior.sqlite`. Não é usado em atualizações.

## 3. Agente no host (Windows / usuário dono das VMs)
```powershell
$rt = "$env:LOCALAPPDATA\ConsoleN2\agent-runtime"
robocopy .\vdi-agent $rt /MIR /XD node_modules logs
Copy-Item .\infra\base-image\catalogo.json "$env:LOCALAPPDATA\ConsoleN2\catalogo.json"
# em %LOCALAPPDATA%\ConsoleN2\pki-private\agent.env: AGENT_CATALOG_PATH=<LOCALAPPDATA>\ConsoleN2\catalogo.json
cd $rt; npm ci --omit=dev
powershell -ExecutionPolicy Bypass -File .\instalar-tarefa.ps1
```
Base: [preparar-base.md](../infra/base-image/preparar-base.md) (uma vez).

## 4. Teste de saúde
| Onde | Verificação | Esperado |
|---|---|---|
| Ubuntu | Firefox `https://console.empresa.test:3443` | sem alerta de certificado; login |
| Painel | Observabilidade | métricas com horário; serviços com estado e saúde |
| Painel | Laboratório | “Agente disponível”, inventário do host |
| Debian | `journalctl -u console-n2 -n 50` | sem erros |
| Debian | `cat /opt/console-n2/VERSAO` | `commit=` igual a `git rev-parse <tag>` |

## 5. Atualização (Debian)
```bash
# usuário italo: levar o checkout ao commit/tag desejado (sem alterações locais)
cd /home/italo/console-redes && git fetch --tags && git checkout <nova-tag> && git status --short   # vazio
# administrador via sudo
sudo bash infra/atualizar-console.sh --simular   # plano + retrato do banco; não altera nada
sudo bash infra/atualizar-console.sh             # atualização
```
O que o script faz, nesta ordem:
1. Confere o checkout (repositório Git, **sem alterações não commitadas**), registra commit e tag e exige que o banco
   e o código implantado existam.
2. Com o serviço ainda ativo, prepara `/opt/console-n2.novo-<data>` com `git archive <commit>`: só arquivos
   versionados, portanto **sem banco, segredos, uploads, chaves ou arquivos locais**. Reaproveita os `node_modules`,
   roda `npm ci` só se um `package-lock.json` mudou (ou com `--instalar-dependencias`), gera o build do frontend e grava
   `VERSAO` (commit, tag, horário, backup).
3. Para `console-n2`, tira o retrato do banco (integridade, usuários, auditoria, `MAX(id)`, instâncias e impressões
   SHA-256 de usuários e eventos), grava o **backup consistente** com `.backup` (API de backup do SQLite; em modo WAL
   inclui o conteúdo confirmado do `-wal`), confere `integrity_check` e as mesmas contagens no backup e guarda um `tar`
   do código anterior, com `SHA256SUMS`, em `/var/backups/console-n2/pre-<commit>-<data>/` (modo 0700). Se o banco
   não estiver íntegro ou o backup falhar, religa o serviço sem alterar nada.
4. Troca o diretório de código; o banco permanece onde está.
5. Inicia o serviço e testa `/api/health` por HTTPS com a CA interna. Se a saúde não for confirmada, volta
   **automaticamente só o código** anterior (o banco nunca é restaurado automaticamente).
6. Confere a preservação: integridade, usuários iguais (contagem e impressão), auditoria e `MAX(id)` sem diminuir,
   eventos antigos (id ≤ `MAX(id)` anterior) com a mesma quantidade e a mesma impressão, instâncias iguais
   (`verificacao.txt` no diretório do backup).
7. NV-06: compara o código implantado com `git archive <commit>` (exceto `node_modules`, `dist` e `VERSAO`).

As migrações do esquema rodam na inicialização e são **aditivas** (`CREATE TABLE IF NOT EXISTS`,
`ALTER TABLE … ADD COLUMN`, `INSERT OR IGNORE` dos históricos antigos): não apagam nem reescrevem dados existentes.

Opção separada (nunca padrão): `--remover-acesso-ssh-temporario` remove o acesso SSH temporário documentado em
[evidencias/seguranca/README.md](evidencias/seguranca/README.md) (arquivo em `sshd_config.d` e a chave marcada no
`authorized_keys` do usuário que chamou o sudo), valida com `sshd -t` e recarrega o SSH.

## 6. Backup
- **Automático:** cada atualização, reversão de código e restauração grava antes um backup consistente do banco
  em `/var/backups/console-n2/` (`pre-*`, `reversao-*`, `pre-restauracao-*`), com `SHA256SUMS`.
- **Manual (Debian / administrador):**
  ```bash
  sudo install -d -m 0700 /var/backups/console-n2
  sudo bash -c '. /home/italo/console-redes/infra/console-n2-banco.sh && \
    banco_backup /var/lib/console-n2/database.sqlite /var/backups/console-n2/manual-$(date +%Y%m%d%H%M%S).sqlite'
  ```
  `banco_backup` usa `.backup` com o serviço ativo, recusa destino existente, confere `integrity_check` e deixa o
  arquivo com modo 0600. Nunca copie `database.sqlite`, `-wal` e `-shm` com `cp` com o serviço ativo.
- **Configurações dos serviços:** `/var/backups/console-redes/` (gerado pelos auxiliares a cada alteração) e `/etc/console-n2`.
- **Host:** `%LOCALAPPDATA%\ConsoleN2\pki-private` (cópia offline) e `backup-base` da imagem.

## 7. Reversão do código (sem tocar no banco)
```bash
sudo ls /var/backups/console-n2/                                   # escolher o pre-<commit>-<data> da versão desejada
sudo bash infra/atualizar-console.sh --reverter-codigo /var/backups/console-n2/pre-<commit>-<data> --simular
sudo bash infra/atualizar-console.sh --reverter-codigo /var/backups/console-n2/pre-<commit>-<data>
```
Confere o `SHA256SUMS` do backup, para o serviço, grava um backup de segurança do banco e do código atuais em
`/var/backups/console-n2/reversao-<data>/` (que permite desfazer a reversão com o mesmo comando), extrai o código
anterior, inicia, testa a saúde e confere a preservação do banco. **O banco não é restaurado.**

**Compatibilidade do esquema ao reverter:** como as migrações são aditivas, a versão anterior continua funcionando
sobre o banco já migrado: ela ignora tabelas e colunas novas. Isso foi verificado em cópia isolada, revertendo de
uma versão nova para o código em produção (`/opt/console-n2`, idêntico ao commit `f7494f6`) sobre o banco migrado
([evidência](evidencias/implantacao/pend-001/README.md)). Se uma versão futura fizer uma migração não aditiva
(remover ou renomear colunas, mudar significado de dados), ela deve declarar isso nas notas da versão; nesse caso a
reversão exige também a seção 8.

## 8. Restauração explícita do banco (perde dados posteriores ao backup)
Só quando o banco atual estiver corrompido ou quando uma migração não aditiva precisar ser desfeita:
```bash
sudo bash infra/atualizar-console.sh --restaurar-banco /var/backups/console-n2/<backup> --confirmo-perda-de-dados-posteriores --simular
sudo bash infra/atualizar-console.sh --restaurar-banco /var/backups/console-n2/<backup> --confirmo-perda-de-dados-posteriores
```
Sem `--confirmo-perda-de-dados-posteriores`, recusa. Mostra os retratos do banco atual e do backup e quantos eventos
de auditoria seriam descartados; valida o backup (`integrity_check`, tabelas centrais, `SHA256SUMS`); guarda o banco
atual em `/var/backups/console-n2/pre-restauracao-<data>/`; para o serviço, instala o backup (`console-n2:console-n2`,
0640), remove `-journal/-wal/-shm` antigos, inicia e testa a saúde. A trilha de auditoria posterior ao backup deixa de
estar no banco em uso, mas continua no backup `pre-restauracao-*`.

### Reverter a conta técnica
`sudo cp /root/console-n2-pre-conta-*/console-n2.service /etc/systemd/system/` e `sudoers.console-n2` para
`/etc/sudoers.d/console-n2` (após `visudo -cf`), `systemctl daemon-reload && systemctl restart console-n2`.

## 9. Conferir que o código implantado é o do repositório (NV-06)
A atualização faz essa conferência (passo 7) e grava `/opt/console-n2/VERSAO`. Manualmente:
```bash
cat /opt/console-n2/VERSAO                          # commit= e tag=
git -C /home/italo/console-redes rev-parse HEAD     # = hash da tag entrega-final-n2
t=$(mktemp -d); git -C /home/italo/console-redes archive HEAD | tar -C "$t" -xf -
diff -rq --exclude=node_modules --exclude=dist --exclude=VERSAO "$t" /opt/console-n2 && echo "código igual"; rm -rf "$t"
```
Registrar a saída em `docs/evidencias/implantacao/nv-06.txt`.

## 10. Verificação isolada do procedimento (sem sudo, sem tocar a produção)
```bash
# Debian / usuário comum, a partir de um checkout com a versão a validar
bash tests/e2e/pend-001-atualizacao-isolada.sh <checkout> <banco-sqlite-de-origem> /opt/console-n2
```
Copia o código implantado e um banco para `$HOME/cn2-pend001-*`, sobe o backend real dessa cópia em
`127.0.0.1:13443` e testa simulação, atualização, repetição, a trava do `--migrar` (com `unshare -r`, sem alterar o
sistema), a restauração explícita e a reversão de código. Resultado de 15/12/2026:
[evidencias/implantacao/pend-001](evidencias/implantacao/pend-001/README.md).

## Evidência de reprodução em diretório limpo
Executado no host Windows em 13/12/2026 (ver [testes.md](testes.md)): `git clone` em diretório temporário,
`npm ci` em backend/frontend/vdi-agent, `npm --prefix backend test` (10/10), `npx vite build` e o teste Python do
auxiliar NTP. **Validado:** dependências, migrações (SQLite em memória), build e regras. **Continua manual:**
instalação dos serviços no Debian, certificados, preparação da base e criação da conta técnica.
