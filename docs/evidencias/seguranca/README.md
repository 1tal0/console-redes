# Evidências de segurança e implantação — 13/12/2026

## Implantação da conta técnica (PEND-011) — Debian, executado por `italo` via sudo temporário
- Backup prévio: `~/n2-recovery-20261213123417/` (SQLite com `PRAGMA integrity_check` = ok, `.env`, chaves, unidade).
- `infra/provisionar-conta-tecnica.sh --aplicar --migrar` (commit `85a544b`). Primeira execução parou em
  `visudo -c` por um problema **pré-existente** (`/etc/sudoers.d/console-redes` com modo 0640); corrigido para 0440 e
  reexecutado. Código em `/opt/console-n2`, banco em `/var/lib/console-n2`, segredos em `/etc/console-n2`.
- Sudoers antigos que davam NOPASSWD ao `italo` (`console-n2-dhcp`, `console-n2-dns`, `console-n2-ntp`,
  `console-redes`) neutralizados, com cópia no diretório de backup. Mantido `n2-hostnamectl` (conta `administrador`,
  usada pelo módulo SSH).
- Limitação: eventos de auditoria do processo antigo entre 12:34 e 12:41 (horário local) não foram gravados
  (`SQLITE_READONLY` após o diretório antigo ser renomeado); eram consultas de polling.

## NV-05 — privilégios efetivos (16:27 UTC)
```
uid=997(console-n2) gid=984(console-n2) groups=984(console-n2),4(adm),999(systemd-journal)
console-n2:x:997:984::/var/lib/console-n2:/usr/sbin/nologin
console-n2 sem sudo irrestrito (apenas CN2_HELPERS, CN2_LIFECYCLE, CN2_CHRONY)
User=console-n2  Group=console-n2  SupplementaryGroups=systemd-journal adm  UMask=0027  ActiveState=active
processo: console+  /usr/bin/node src/index.js
italo: (ALL : ALL) ALL com senha; nenhuma regra NOPASSWD permanente
```

## NV-06 — código implantado = repositório
`git status` limpo em `~/console-redes`; `HEAD = origin/main = 8e07a58`; `diff -rq` entre o checkout e
`/opt/console-n2` (excluindo node_modules, dist, .env, keys, banco): **idêntico**. Ao final dos testes a sincronização
é repetida para a versão final (ver CORRECOES.md).

## NV-03 — revogação das credenciais expostas no histórico (Ubuntu, 16:26 UTC)
```
CONSOLE_LOGIN_ANTIGO: 401 (revogada) — OK      (admin / senha do commit 7a8e33b)
FTP_LOGIN_ANTIGO: 530 (revogada) — OK          (ftpuser / senha do commit 94fb661)
FTP senha anterior a 94fb661: 530
```

## NV-08 — agente autenticado (15:52 UTC)
| Origem | Chamada | Esperado | Obtido |
|---|---|---|---|
| Debian (192.168.56.10) | `GET /health` com a CA | 200 | 200 `{"status":"ok","version":"2.0.0"}` |
| Debian | `GET /api/agent/inventory` sem token | 401 | 401 |
| Debian | token errado | 401 | 401 |
| Debian | sem a CA interna | falha TLS | `curl` exit 60 |
| Debian | `openssl s_client -CAfile ca.crt` | verificado | TLSv1.3, Verify return code 0 |
| Host (192.168.56.1) | `GET /health` | 403 origem | 403 “Origem não autorizada.” |
Backend com `VDI_AGENT_CERT_SHA256` = impressão do `agent.crt` (81:50:25:…:11:9D): painel mostra o agente disponível.

## T-SEG / NV-01 / regressões pela API (Ubuntu, `api-checks.json`)
27 de 28 verificações aprovadas na primeira execução: leitor recebe 403 em laboratório, auditoria, logs do sistema,
configuração, serviços, DNS e operações; leitor lê logs FTP/Apache (regressão do 500 da NV-01); operador vê só a
própria auditoria (`atores=[173]`); X-Correlation-Id presente e filtrável na auditoria; logout invalida o token; métricas
com origem; NTP com regras de clientes; laboratório com agente disponível. A falha restante (busca de log com
`$(id)` → 502) revelou que uma busca sem correspondência percorria o journal inteiro e estourava o tempo; corrigido em
`e740b46` (24 h por padrão, 20 s, 504 orientando restringir o período).

## Mudança temporária no sshd (acesso para os testes)
`/etc/ssh/sshd_config.d/zz-claude-temporario.conf` com `AllowUsers italo@192.168.56.1` (o `AllowUsers` do servidor não
incluía o `italo`) e a chave `claude-temporario-console-n2` (restrita por `from=` e `expiry-time=202612201800`)
no `authorized_keys` do `italo` no Debian e no Ubuntu.

Remoção:
- **sudo temporário:** removido pelo desenvolvedor em 13/12, 20:39 (UTC−3).
- **Ubuntu:** chave removida em 14/12 (≈ 13:55, UTC−3; `authorized_keys` ficou com 0 chaves), com a lista de senhas
  das contas de teste (`~/.n2-testes/contas-teste.txt`). Nova tentativa com a chave: `Permission denied (publickey,password)`.
- **Debian:** em 14/12, 16:31 (UTC−3), o passo 6 de `/home/italo/n2-atualizar.sh` (root, com a senha de sudo
  fornecida pelo desenvolvedor) removeu `zz-claude-temporario.conf` (só restou `00-n1.conf`) e a chave
  (`authorized_keys` com 0 chaves), e recarregou o sshd. A chave passou a ser recusada
  (`Permission denied`), e as cópias locais da chave e da lista de senhas de teste foram apagadas.
  Ver [nv-06.txt](../implantacao/nv-06.txt).

## Novo acesso SSH temporário (14/12/2026, 16:52–16:56 UTC−3) — **expira em 21/12/2026 23:59**
Pedido pelo desenvolvedor para continuar com ajustes até a apresentação.

| Item | Debian (192.168.56.10) | Ubuntu (192.168.100.20) |
|---|---|---|
| Chave | `claude-temporario-console-n2`, ED25519, `SHA256:CTWrr8F4h6GiGlkMCzgPJ5zbvQ/NNBHOuCY7BmcKCUY` | mesma chave |
| Restrições no `authorized_keys` | `from="192.168.56.1"`, `expiry-time="202612212359"` | `from="192.168.100.10"` (só via Debian), `expiry-time="202612212359"` |
| sshd | `/etc/ssh/sshd_config.d/zz-claude-temporario.conf` = `AllowUsers italo@192.168.56.1` (sshd -t ok, reload) | sem alteração |
| Instalação | digitada no console gráfico do Debian (sessão aberta pelo desenvolvedor) | via Debian, com a senha do usuário e a chave de host do Ubuntu fixada (`SHA256:np0bqHj2…lwDY`) |

- **Sem sudo permanente.** Nenhuma regra `NOPASSWD` foi criada; o `sudo` pede a senha do `italo`.
- **Chave privada** só no host, em `%LOCALAPPDATA%\ConsoleN2\claude-ssh\`, com ACL restrita ao usuário.
- **Remoção** (antes da expiração, se desejado):
  - Debian: `sudo rm /etc/ssh/sshd_config.d/zz-claude-temporario.conf && sudo systemctl reload ssh`, mais
    `sed -i '/claude-temporario-console-n2/d' ~/.ssh/authorized_keys`;
  - Ubuntu: o mesmo `sed`;
  - host: apagar a pasta `claude-ssh`.
