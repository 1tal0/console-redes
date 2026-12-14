# T-BASE / NV-07 — regressão dos serviços da base (13/12/2026, Ubuntu → console HTTPS)

- **Versão:** backend `8e07a58` (FTP/serviços) e `7b12d52` (auxiliar de configuração corrigido).
- **Saídas:** [`tbase.json`](tbase.json) (1ª execução) e [`tbase_cfg.json`](tbase_cfg.json) (configurações após a correção).

| Verificação | Esperado | Obtido |
|---|---|---|
| Upload por `operador1` (backend → vsftpd por FTP) | SHA-256 do servidor = original | igual (`93373e01…795a`) |
| Listagem por `leitor1` | arquivo listado | ok |
| Download pelo console | SHA-256 igual | igual |
| Publicação no site | `http://site.empresa.test/arquivos/<arquivo>` com o mesmo hash | HTTP 200, hash igual |
| Travessia de diretório (`../../etc/passwd`, `/etc/passwd`, `..`) | recusada | 400 (3 de 3) |
| Upload por `leitor1` | 403 | 403 |
| vsftpd `max_clients` 999 | recusado | 400 “entre 5 e 200” |
| vsftpd `max_clients` 5 → 40 → restaurar | aplicado, verificado e restaurado | 40 aplicado; restaurado para 5 |
| SSH `MaxAuthTries` 6 → 4 → restaurar | aplicado com nova conexão SSH confirmada | **1ª tentativa: revertido** — o auxiliar lia o estado logo após o `reload` do `ssh.service` (Type=notify) e via estado transitório; corrigido em `7b12d52`. **2ª: aprovado** (`newConnectionVerified=true` na aplicação e na restauração) |
| Fila do Postfix | resumo | 0 requisições, 0 KiB |
| `operador1` reinicia vsftpd (permissão atribuída) | sucesso só após estado confirmado | `active`, operação `succeeded` em ≈ 0,5 s |
| Saúde de aplicação (5 serviços) | protocolo responde | HTTP 200, 220 vsFTPd, 220 Postfix, `* OK` Dovecot, `SSH-2.0` |

## Passo 8 — restrição por caixa (13/12/2026, 19:07–19:08 UTC, backend `7b12d52`)
Saídas: [`mail_authz.json`](mail_authz.json), [`mail_authz_admin.json`](mail_authz_admin.json) e
[`mail_authz_auditoria.json`](mail_authz_auditoria.json). Senha IMAP propositalmente inválida (`X-Mail-Password`):
a recusa precisa vir antes de qualquer autenticação no Dovecot.

| Usuário (caixas atribuídas) | Ler / enviar em `aluno@` e `suporte@` | Esperado | Obtido |
|---|---|---|---|
| `leitor1` (nenhuma; tem `mail.read`) | ler | 403 “caixa não atribuída” | 403 “Caixa de correio não atribuída a este usuário.” (2 de 2) |
| `leitor1` | enviar | 403 sem `mail.send` | 403 “Permissão insuficiente” (2 de 2) |
| `teste-admin` (papel admin, nenhuma caixa) | ler e enviar | 403 — o papel não dispensa o vínculo | 403 “Caixa de correio não atribuída” (4 de 4) |
| `operador1`, `operador2` (sem `mail.*`) | ler e enviar | 403 | 403 “Permissão insuficiente” (8 de 8) |

Auditoria: os 16 pedidos aparecem como `negado`, com motivo (“Caixa de correio não atribuída.” ou “Permissão
ausente: mail.read/mail.send.”), caixa como recurso, IP 192.168.100.20 e `correlation_id` (eventos 19939–19961).
Atribuições vigentes: `aluno@` e `suporte@` só para `admin` e `operador`, conforme decidido pelo desenvolvedor.

## Passos 5–7 — correio pelo console (14/12/2026, 16:42–16:46 UTC−3) — **aprovados**
Ubuntu, Firefox, console HTTPS como `admin` (com `aluno@` e `suporte@` atribuídas). As senhas PAM das caixas foram
digitadas só no formulário do console e aparecem mascaradas nas capturas.

| Passo | Ação | Obtido | Captura |
|---|---|---|---|
| 5 | Entrar em `aluno@`; Escrever → `suporte@empresa.test`, assunto **“T-BASE NV07 20261214T1643 console”** | Envio aceito (auditoria: *Enviar mensagem*, `aluno@`, HTTP 200, 6346 ms); o Thunderbird do Ubuntu notificou a chegada em `suporte@` | `correio-01-composicao.png`, `correio-02-entrega-smtp.png` |
| 7 | Enviados (Sent) de `aluno@` | Cópia presente, 14/12/2026 16:42:58 (IMAP APPEND) | `correio-03-enviados-aluno.png` |
| 6 | Sair da caixa; entrar em `suporte@`; INBOX | Mensagem no topo, não lida, de `aluno@`, 16:42:58; ao abrir, o corpo completo foi exibido e a mensagem foi marcada como lida (o contador do Thunderbird caiu de 6 para 5) | `correio-04-inbox-suporte.png`, `correio-05-leitura.png` |
| — | Trilha de auditoria, módulo Correio | *Enviar mensagem* (`aluno@`), *Listar mensagens* (`aluno@`, `suporte@`), *Ler mensagem* (`suporte@`), todos com sucesso, origem 192.168.100.20 | `correio-06-auditoria.png` |

O passo 8 (recusa sem a caixa atribuída) foi aprovado acima, em 13/12. A trilha também mostra recusas reais de
13/12 para `n2-recuperacao` (admin sem caixas): “Caixa de correio não atribuída”
(`correio-07-auditoria-recusas.png`). Isso explica por que as caixas não apareciam para essa conta: o seletor
mostra apenas as caixas atribuídas ao usuário logado, e não há defeito.

Observação: a mensagem de teste ficou nas caixas `aluno@` (Enviados) e `suporte@` (INBOX).
Arquivos de teste deixados no diretório FTP: `teste-tbase-20261213132822.txt`.
