# Validação no ambiente de RF-USR-01, RF-LOG-01 e RF-OPS-01 — 17/12/2026, 12:52–12:55 UTC

Estes três requisitos constavam como “Implementado” (testes automatizados e inspeção) na documentação oficial
(`tab:rf-resumo`: 30 de 33 validados). Aqui foram exercitados no ambiente real.

- **Versão em execução:** `/opt/console-n2`, implantado em 16/12 a partir da tag `entrega-final-n2` (`0388f7b`).
  Comparado ao checkout do Debian, só `backend/package.json` e `package-lock.json` diferem.
- **Origem:** Debian, pela API HTTPS (`console.empresa.test:3443`, CA interna), com o script
  `rf_validacao.py` (senhas lidas da entrada padrão, nunca em argumentos nem na saída). A senha de `teste-admin` foi
  redefinida antes pelo painel (Firefox do Ubuntu, sessão do `admin`); as de `operador1` e `leitor1`, pela API, com
  valores aleatórios que não foram guardados.
- **Saída completa:** [`rf-usr-log-ops.json`](rf-usr-log-ops.json).

## RF-USR-01 — criar usuários e atribuir permissões, só pelo administrador: 17/17
| Verificação | Resultado |
|---|---|
| Admin cria operador com `ftp.read` → o usuário entra e recebe exatamente essa permissão | 201; `/auth/me` = `['ftp.read']` |
| A permissão atribuída vale (listar FTP) e a não atribuída é recusada (reiniciar vsftpd) | 200 / **403** |
| Admin acrescenta `ftp.upload` → vale na sessão já aberta | 200; `['ftp.read','ftp.upload']` |
| Validações: dependência (`ftp.upload` sem `ftp.read`), perfil inexistente, senha curta, username duplicado, rebaixar o próprio perfil | 400 / 400 / 400 / **409** / 400 |
| `operador1`, `leitor1` e o próprio usuário criado tentam listar, criar, alterar e excluir usuários | **403** nas 12 tentativas |
| Admin exclui o usuário → login recusado e a sessão aberta deixa de valer | 200; login negado; **401** |

## RF-LOG-01 — logs com filtros e paginação: 8/8
| Verificação | Resultado |
|---|---|
| Paginação por cursor (journal do console): 2 páginas de 20 | sem linhas repetidas, ordem decrescente, cursor seguinte presente |
| Filtro de período (Chrony, últimas 2 h) | nenhuma linha fora do período |
| Filtro de prioridade (≤ 4, warning) | nenhuma linha acima de 4 |
| Texto (“HTTPS ativo”) combinado com período de 7 dias | todas as linhas contêm o texto |
| `leitor1` pagina o `access.log` do Apache (fonte permitida ao leitor) | páginas distintas |
| `leitor1` em logs do sistema, de autenticação e do console | **403** |
| Cursor inválido, prioridade 9, período invertido, fonte `../../etc/shadow` | **400** nos quatro |

## RF-OPS-01 — registro, idempotência, concorrência, resultado desconhecido e reconciliação: 8/8 (+1 verificação descartada)
| Verificação | Resultado |
|---|---|
| Mesma `Idempotency-Key` duas vezes (reiniciar vsftpd) | a segunda devolve a **mesma operação** com `replay=true`, sem nova execução |
| Operação consultada por id | estado `succeeded`, ator, `requestedAt`, `startedAt`, `finishedAt`, duração |
| Mesma chave em outra ação | **422** |
| Duas alterações simultâneas no Apache, com chaves diferentes | uma executa (200) e a outra recebe **409** “Já existe uma operação em andamento neste recurso” |
| Backend morto (`SIGKILL`) 0,25 s depois de pedir o reinício do Postfix; o systemd o reinicia | operação **`unknown`**: “Backend reiniciado durante a execução.” |
| Nova alteração no Postfix com o resultado ainda desconhecido | **409** “Há uma operação com resultado desconhecido neste recurso. Reconcilie antes de repetir.” |
| `POST /operations/:id/reconcile` | consulta o estado real e conclui como `succeeded` (`postfix.service` active/running) |
| Postfix depois do teste | ativo; SMTP 220 |

**Verificação descartada:** o script esperava 403 quando `operador1` reiniciasse o vsftpd, mas `operador1` tem a
permissão `services.vsftpd.restart` desde 13/12, e o 200 está correto. A expectativa estava errada, não o console. A
recusa sem permissão foi comprovada no RF-USR-01 (usuário criado sem a permissão → 403).

**Efeitos colaterais, todos esperados:** reinícios do vsftpd (3), Apache (1) e Postfix (1); o console ficou cerca de
6 s fora do ar durante o teste de resultado desconhecido; o usuário `rf-usr-…` foi criado e excluído.
