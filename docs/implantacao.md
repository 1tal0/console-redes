# Implantação, atualização, backup e reversão (seções 9.4 e 9.5)

Cada bloco indica **máquina** e **usuário**. Versões: Debian 13, Node.js 22, npm 10, SQLite 3, VirtualBox 7.2.16,
Python 3 (auxiliares). Dependências com versão fixada em `backend/`, `frontend/` e `vdi-agent/package-lock.json`.

## 1. Pré-requisitos (Debian / administrador humano com sudo)
```bash
sudo apt install -y nodejs npm sqlite3 rsync git python3 bind9 kea-dhcp4-server chrony   # serviços da N1 já instalados
node -v   # v22.x
```
Serviços e auxiliares de DNS/DHCP/NTP/configuração: [DNS_BIND9.md](DNS_BIND9.md), [DHCP_KEA.md](DHCP_KEA.md),
[NTP_CHRONY.md](NTP_CHRONY.md); auxiliar de configuração: `sudo install -o root -g root -m 0755 infra/console-redes-config /usr/local/sbin/`.
Certificados: [TRANSPORTE_HTTPS.md](TRANSPORTE_HTTPS.md).

## 2. Implantação a partir de clone limpo (Debian / administrador)
```bash
git clone https://github.com/1tal0/console-redes.git /home/italo/console-redes
cd /home/italo/console-redes && git checkout entrega-final-n2 && git rev-parse HEAD
cp backend/.env.example backend/.env && chmod 600 backend/.env   # preencher segredos (ver docs/09-implementacao.md)
sudo bash infra/provisionar-conta-tecnica.sh                     # simulação: revisar
sudo bash infra/provisionar-conta-tecnica.sh --aplicar --migrar  # conta console-n2, /opt, /var/lib, /etc, sudoers, unidade
sudoedit /etc/console-n2/backend.env   # CONSOLE_TLS_KEY=/etc/console-n2/tls/painel.key, CONSOLE_TLS_CERT=/etc/console-n2/tls/painel.crt, SSH_IDENTITY_FILE=/etc/console-n2/ssh/<chave>
sudo systemctl enable --now console-n2
systemctl show console-n2 -p User -p ActiveState               # User=console-n2, ActiveState=active
curl --cacert /etc/console-n2/tls/ca.crt https://console.empresa.test:3443/api/health
```
Primeira conta (banco vazio): `cd /opt/console-n2/backend && sudo -u console-n2 env CONSOLE_DB_PATH=/var/lib/console-n2/database.sqlite bash scripts/account create-admin <nome>`.
O esquema é criado/migrado automaticamente na inicialização.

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

## 5. Atualização (Debian / administrador)
```bash
cd /home/italo/console-redes && git fetch --tags && git checkout <nova-tag>
sudo -u console-n2 sqlite3 /var/lib/console-n2/database.sqlite ".backup '/var/lib/console-n2/pre-<nova-tag>.sqlite'"
sudo ORIGEM=/home/italo/console-redes bash infra/provisionar-conta-tecnica.sh --aplicar --migrar
sudo systemctl restart console-n2
```

## Backup
- Banco: `.backup` do SQLite (consistente com o serviço ativo) + `PRAGMA integrity_check;`.
- Configurações dos serviços: `/var/backups/console-redes/` (gerado pelos auxiliares a cada alteração) e `/etc/console-n2`.
- Host: `%LOCALAPPDATA%\ConsoleN2\pki-private` (cópia offline) e `backup-base` da imagem.

## Reversão
1. `sudo systemctl stop console-n2`.
2. `git checkout <tag-anterior>` e `sudo bash infra/provisionar-conta-tecnica.sh --aplicar --migrar`.
3. Restaurar o banco do backup feito **antes** da atualização (`install -o console-n2 -g console-n2 -m 0640 pre-<tag>.sqlite /var/lib/console-n2/database.sqlite`).
   Compatibilidade: versões anteriores ignoram colunas novas, mas não conhecem as tabelas `operations`/`lab_*`;
   por isso o banco restaurado deve ser o da mesma versão.
4. `sudo systemctl start console-n2` e repetir o teste de saúde.

### Reverter a conta técnica
`sudo cp /root/console-n2-pre-conta-*/console-n2.service /etc/systemd/system/` e `sudoers.console-n2` para
`/etc/sudoers.d/console-n2` (após `visudo -cf`), `systemctl daemon-reload && systemctl restart console-n2`.

## Conferir que o código implantado é o do repositório (NV-06)
```bash
git -C /home/italo/console-redes status --short   # vazio
git -C /home/italo/console-redes rev-parse HEAD   # = hash da tag entrega-final-n2
diff -rq --exclude=node_modules --exclude=dist /home/italo/console-redes /opt/console-n2 | grep -v '^Only in /opt' || echo "código igual"
```
Registrar a saída em `docs/evidencias/implantacao/nv-06.txt`.

## Evidência de reprodução em diretório limpo
Executado no host Windows em 13/12/2026 (ver [testes.md](testes.md)): `git clone` em diretório temporário,
`npm ci` em backend/frontend/vdi-agent, `npm --prefix backend test` (10/10), `npx vite build` e o teste Python do
auxiliar NTP. **Validado:** dependências, migrações (SQLite em memória), build e regras. **Continua manual:**
instalação dos serviços no Debian, certificados, preparação da base e criação da conta técnica.
