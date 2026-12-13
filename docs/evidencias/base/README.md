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

**Não executado:** envio SMTP, leitura IMAP e cópia em Enviados (passos 5–7). Exigem as senhas PAM das caixas
`aluno@`/`suporte@`, enviadas a cada pedido no cabeçalho `X-Mail-Password`, e essas senhas não estavam disponíveis.
Arquivos de teste deixados no diretório FTP: `teste-tbase-20261213132822.txt`.
