# Segredos e credenciais

## Onde ficam os segredos

| Segredo | Local | Proprietário / modo | Observação |
|---|---|---|---|
| `JWT_SECRET`, `FTP_USER/FTP_PASS`, `VDI_AGENT_TOKEN` (lado do backend) | `backend/.env` no Debian | conta do serviço, `0600` | Modelo sem valores em `backend/.env.example` |
| Chave TLS do painel | `~/.local/share/console-n2/tls/painel.key` (Debian) | conta do serviço, `0600` | Certificado assinado pela CA interna |
| Chave da CA interna e do agente | `%LOCALAPPDATA%\ConsoleN2\pki-private\` (host Windows) | usuário dono das VMs | Fora do Git; só o certificado público da CA é distribuído |
| Token e TLS do agente | `%LOCALAPPDATA%\ConsoleN2\pki-private\agent.env` | usuário dono das VMs | Lido por `vdi-agent/iniciar.ps1` |
| Chave SSH do console | `backend/keys/` (Debian) | conta do serviço, `0600` | Ignorada pelo Git |
| Senhas de usuários do painel | SQLite, coluna `users.password` | — | Apenas hash bcrypt |
| Credencial de cada desktop do laboratório | Gerada por instância, entregue só ao proprietário após a prontidão | — | Ver `docs/laboratorio/` |

Regras: segredos não entram no frontend, no Git nem nos logs. A auditoria grava apenas
diferenças sanitizadas (senhas, tokens, chaves e corpos de mensagem são removidos).

## Exposição no histórico e revogação (seção 10, p.12)

O histórico público contém credenciais de fases anteriores:

| Credencial | Commits | Situação |
|---|---|---|
| Conta inicial do painel `admin` com senha padrão | `cf4c55c`, `7a8e33b`, `963c388` | Revogada: o esquema não cria mais usuário padrão; contas são criadas por `backend/scripts/account create-admin` |
| Senha FTP da N1 | `94fb661` | Rotacionada no vsftpd/PAM e lida apenas de `FTP_PASS` |

O histórico **não foi reescrito**. Ignorar o arquivo depois não resolve a exposição; a medida
correta é revogar a credencial, o que foi feito. A comprovação é feita por
`backend/scripts/verificar-revogacao.sh`, que precisa retornar `401` no login antigo do
painel e `530` no FTP antigo. O resultado da execução é anexado em
`docs/evidencias/seguranca/revogacao.txt` com versão, máquina e horário.
