# PEND-001 (auditoria de 15/12/2026): atualização e reversão seguras, verificação em cópia isolada

- **Requisito:** seções 9.4 (p.11; procedimento ou script reproduzível) e 9.5 (p.12; atualização, backup e retorno à
  versão anterior com compatibilidade do banco).
- **Defeito corrigido:** `docs/implantacao.md` mandava usar `provisionar-conta-tecnica.sh --aplicar --migrar` na
  atualização e na reversão, e `--migrar` copiava `backend/src/database/database.sqlite` do checkout sobre
  `/var/lib/console-n2/database.sqlite`. No Debian, esse arquivo é o banco antigo de 13/12. O procedimento seguro usado
  de fato (`/home/italo/n2-atualizar.sh`) não estava versionado.
- **Correção:** `infra/atualizar-console.sh` (versão parametrizada e ampliada do `n2-atualizar.sh`),
  `infra/console-n2-banco.sh` (funções comuns), trava no `infra/provisionar-conta-tecnica.sh`, roteiro
  `tests/e2e/pend-001-atualizacao-isolada.sh` e [docs/implantacao.md](../../../implantacao.md) reescrito.

## Execução da verificação isolada (15/12/2026, 18:03–18:09 UTC)
- **Máquina e usuário:** Debian-Server, `italo`, **sem sudo**. Nada em `/opt/console-n2`, `/var/lib/console-n2`,
  `/etc` nem o serviço `console-n2` foi alterado. A produção continuou ativa (PID 8609) durante e depois do teste.
- **Versão nova testada:** a árvore de trabalho com esta correção, num repositório Git temporário
  (`$HOME/cn2-pend001-origem`, commit local `b8e1fe6`, sem publicação).
- **Versão "em produção" simulada:** cópia de `/opt/console-n2`, código idêntico ao commit `f7494f6`.
- **Banco:** cópia `.backup` do banco real anterior à migração para `/var/lib` (`/home/italo/console-redes/backend/src/database/database.sqlite`:
  6 usuários e 19 244 eventos de auditoria). O banco de origem só foi lido.
- **Backend:** o real da cópia, em `127.0.0.1:13443`, com segredos fictícios gerados na hora e o agente apontado para
  um endereço inexistente (o laboratório não altera instâncias sem inventário).
- **Comando:** `bash tests/e2e/pend-001-atualizacao-isolada.sh $HOME/cn2-pend001-origem /home/italo/console-redes/backend/src/database/database.sqlite /opt/console-n2`
- **Resultado: 0 falhas em 32 verificações.** Saída completa em [resultado.txt](resultado.txt); logs em
  [A-simulacao.log](A-simulacao.log), [B-atualizacao.log](B-atualizacao.log), [D2.log](D2.log), [D5.log](D5.log),
  [E2.log](E2.log) e [F.log](F.log).

## Antes e depois da atualização (cenário B)
| Item | Antes (serviço parado) | Depois (nova versão ativa) |
|---|---|---|
| Integridade (`PRAGMA integrity_check`) | ok | ok |
| Modo de journal | delete | delete |
| Usuários | 6 | 6 (impressão SHA-256 idêntica) |
| Eventos de auditoria | 19 245 | 19 246 (+1: o `GET /api/health` da verificação) |
| `MAX(id)` de `audit_events` | 19 245 | 19 246 |
| Eventos com id ≤ 19 245 | 19 245 | 19 245 (impressão SHA-256 idêntica) |
| Instâncias do laboratório | 0 | 0 |
| Versão da aplicação | código de `/opt` (sem `VERSAO`) | `VERSAO: commit=b8e1fe6…`; NV-06 "igual ao commit" |

## O que ficou comprovado
| Cenário | Resultado |
|---|---|
| A. `--simular` | rc 0; código e diretório de backup inalterados |
| B. Atualização | backup `.backup` íntegro e com as mesmas contagens, `SHA256SUMS` válido, preservação ok, NV-06 ok, saúde ok |
| C. Segunda atualização (mesmo commit) | rc 0, preservação ok (procedimento repetível) |
| D. `--migrar` com banco existente | recusado com código 3 em simulação, com `--aplicar`, e com só `--substituir-banco-existente`; origem inválida recusada; com as duas opções, o plano faz o backup da produção antes de copiar; banco intacto (SHA-256 igual) e nenhum backup criado nas recusas |
| E. Restauração do backup em ambiente isolado | sem a confirmação: recusa; confirmada: banco anterior guardado antes, restaurado íntegro, usuários e eventos (id ≤ 19 245) com impressão igual à do backup, serviço saudável |
| F. Reversão só do código | código idêntico ao original de `/opt`; banco preservado; a versão anterior roda sobre o banco já migrado (compatibilidade do esquema) |

## Limitações desta verificação
- **Sem execução na produção:** exige `sudo` e o commit desta correção no checkout do Debian. O procedimento está na
  seção "Aplicação em produção" abaixo.
- **Laboratório não exercitado:** o banco de origem é anterior às tabelas do laboratório, então "instâncias" é 0 antes
  e depois. A tabela foi criada pela migração na primeira inicialização. A conferência das instâncias reais acontece na
  execução em produção, que registra as contagens antes e depois.
- **`npm ci` por artefato do teste:** o `npm ci` do cenário B foi acionado porque os `package-lock.json` da árvore copiada
  do checkout Windows estavam em CRLF. Num checkout Linux idêntico ao `/opt`, os arquivos coincidem e o `npm ci` não roda.
- **Trava do `--migrar` só em `unshare -r`:** foi testada com uid 0 apenas no namespace e caminhos isolados (`CN2_*`).
  Em produção, a simulação `sudo bash infra/provisionar-conta-tecnica.sh --migrar` deve mostrar a mesma recusa (código 3).

## Aplicação em produção (pendente: exige sudo e o commit desta correção)
```bash
# Debian / italo — depois do commit e do push autorizados
cd /home/italo/console-redes && git pull && git status --short          # vazio
sudo bash infra/provisionar-conta-tecnica.sh --migrar; echo "rc=$?"     # esperado: RECUSADO ... rc=3 (nada alterado)
sudo bash infra/atualizar-console.sh --simular
sudo bash infra/atualizar-console.sh                                     # anexar o log e verificacao.txt do backup
sudo cat /var/backups/console-n2/pre-*/verificacao.txt | tail -n 9
cat /opt/console-n2/VERSAO
```
