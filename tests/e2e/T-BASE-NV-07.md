# T-BASE / NV-07 — Regressão dos serviços da base

Seção 5 (p.3). Ubuntu, pelo painel HTTPS, perfil operador com permissões FTP/correio.

| # | Ação | Esperado |
|---|---|---|
| 1 | Arquivos & FTP → enviar `teste-<data>.txt`; anotar `sha256sum` local | Arquivo listado; integridade “SHA-256 igual” |
| 2 | Baixar pelo painel; `sha256sum` do arquivo baixado | Hash igual ao original |
| 3 | `curl http://site.empresa.test/arquivos/teste-<data>.txt` | HTTP 200, mesmo conteúdo |
| 4 | Tentar `../../etc/passwd` como nome (API) | 400; nada fora do diretório autorizado |
| 5 | Correio: enviar de aluno@ para suporte@ com assunto único | Aceitação SMTP registrada |
| 6 | Sair, entrar como usuário com suporte@ atribuída; abrir INBOX | Mensagem recebida (IMAP) |
| 7 | Pasta Enviados de aluno@ após nova sessão | Cópia presente (IMAP APPEND) |
| 8 | Usuário sem a caixa atribuída tenta ler | 403 |
| 9 | Gestão de Serviços → Postfix → Resumo | Fila (Configurações) e saúde SMTP 220 |
| 10 | OpenSSH → Configurações → MaxAuthTries 4 → aplicar | “Nova conexão SSH por chave confirmada” |
| 11 | Restaurar a versão anterior | Valor original; nova conexão confirmada |

Evidência: `docs/evidencias/base/T-BASE.md`.
