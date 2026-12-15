# A15-PEND-001: aplicação em produção (15/12/2026)

- **Máquina e usuário:** Debian-Server, `italo` via `sudo`, no checkout `/home/italo/console-redes` (fast-forward
  `67cb1b7..5e8c3d0`; `git status --short` vazio).
- **Versão aplicada:** `5e8c3d0e4fdcdb722d1d2cbb4e1a6e40587a812c` (sem tag).
- **Backup:** `/var/backups/console-n2/pre-5e8c3d0-20261215151824/` (banco `.backup` íntegro, tar do código anterior e `SHA256SUMS`).

## 1. Trava do `--migrar` (simulação, sem alterações)
```
$ sudo bash infra/provisionar-conta-tecnica.sh --migrar; echo "rc=$?"
RECUSADO: já existe um banco de produção em /var/lib/console-n2/database.sqlite.
  --migrar não substitui banco existente (usuários, sessões, operações, instâncias e auditoria seriam perdidos).
  Atualização: sudo bash infra/atualizar-console.sh   (docs/implantacao.md, seção 5).
  Substituição excepcional: --substituir-banco-existente --confirmo-perda-de-dados.
rc=3
```

## 2. Simulação e atualização
`sudo bash infra/atualizar-console.sh --simular`: não alterou nada. Em seguida, `sudo bash infra/atualizar-console.sh`:
nenhum `npm ci` foi necessário (lockfiles iguais), o build foi feito com o serviço ativo, a parada durou de 15:18:48 a
15:19:13 (UTC−3), a saúde foi confirmada e o NV-06 deu "igual ao commit".

| Item | Antes (serviço parado) | Depois (nova versão ativa) |
|---|---|---|
| Integridade | ok | ok |
| Modo de journal | delete | delete |
| Usuários | 10 | 10 (impressão SHA-256 idêntica) |
| Eventos de auditoria | 22 934 | 22 935 (+1: `GET /api/health` da verificação) |
| `MAX(id)` de `audit_events` | 22 934 | 22 935 |
| Eventos com id ≤ 22 934 | 22 934 | 22 934 (impressão SHA-256 idêntica) |
| Instâncias do laboratório | 12 | 12 |
| Versão | sem `VERSAO` (código de `67cb1b7`/`f7494f6`) | `commit=5e8c3d0…`, `implantado_em=2026-12-15T18:18:48Z` |

`verificacao.txt` do backup:
```
ok      integridade depois = ok
ok      usuários: 10 → 10 (iguais)
ok      impressão dos usuários inalterada
ok      auditoria: 22934 → 22935 (não diminui)
ok      MAX(id) da auditoria: 22934 → 22935 (não diminui)
ok      eventos com id <= 22934: mesma quantidade
ok      impressão dos eventos com id <= 22934 inalterada
ok      instâncias do laboratório: 12 → 12 (iguais)
```

## 3. Conferência independente (assistente, via SSH, sem sudo, logo após)
- Ubuntu: `https://console.empresa.test:3443/api/health` respondeu HTTP 200 com a CA do sistema.
- Debian:
  - `/opt/console-n2/VERSAO` registra `commit=5e8c3d0…` e o backup acima;
  - `console-n2` está `active`, executado por `User=console-n2`, iniciado às 15:19:13;
  - `git archive HEAD` do checkout é igual a `/opt/console-n2`, exceto `node_modules`, `dist` e `VERSAO` ("código igual");
  - não sobrou nenhum diretório `/opt/console-n2.novo-*` ou `/opt/console-n2.anterior-*`.

Os commits que depois alteram só a documentação fazem o NV-06 divergir em `docs/` até a próxima atualização. O código
(backend, frontend, infra, agente) permanece o de `5e8c3d0`.
