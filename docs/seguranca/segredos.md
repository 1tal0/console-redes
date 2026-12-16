# Segredos, credenciais e estratégia de sessão (seções 7.1 e 9.3)

Conferido em 15/12/2026:
- **Debian:** `stat` com sudo, somente leitura.
- **Host:** ACL do Windows.
- **Código:** commit da implantação em vigor.

Nenhum valor de segredo aparece neste documento nem no Git. Os modelos sem valores são `backend/.env.example` e
`vdi-agent/.env.example`.

## 1. Onde ficam os segredos

### Debian (backend, conta técnica `console-n2`)
A unidade `console-n2.service` carrega `EnvironmentFile=/etc/console-n2/backend.env`. O processo roda como
`console-n2`, que só lê os arquivos (grupo), sem escrita.

| Finalidade | Componente | Caminho real | Dono:grupo | Modo | Configuração | Rotação / revogação |
|---|---|---|---|---|---|---|
| `JWT_SECRET`: assinatura HS256 dos tokens de sessão (64 caracteres) | backend | `/etc/console-n2/backend.env` | root:console-n2 | 0640 (diretório 0750) | `sudoedit /etc/console-n2/backend.env` ([implantação](../implantacao.md)) | trocar o valor e `systemctl restart console-n2`: todos os tokens emitidos deixam de validar (logout global) |
| `FTP_USER`/`FTP_PASS`: conta técnica do backend no vsftpd | backend → vsftpd | idem | idem | idem | idem | trocar a senha da conta no Debian (`passwd`), atualizar `FTP_PASS` e reiniciar o serviço |
| `VDI_AGENT_TOKEN`: token de serviço backend → agente | backend | idem | idem | idem | igual nos dois lados (host abaixo) | gerar um valor novo, gravar no `backend.env` e no `agent.env`, reiniciar os dois. **Ver risco R3** |
| `VDI_AGENT_CERT_SHA256`: impressão do certificado do agente (fixação) | backend | idem | idem | idem | `(Get-PfxCertificate agent.crt).GetCertHashString('SHA256')` no host | atualizar ao reemitir o certificado do agente |
| `LAB_CREDENTIAL_KEY`: chave AES-256-GCM das credenciais dos desktops (64 hex = 32 bytes), separada do banco | backend | idem | idem | idem | `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` | trocar torna ilegíveis as credenciais cifradas das instâncias ativas: fazer só sem instâncias ativas |
| Chave privada TLS do painel | backend (HTTPS 3443) | `/etc/console-n2/tls/painel.key` (`CONSOLE_TLS_KEY`) | root:console-n2 | 0640 | [TRANSPORTE_HTTPS.md](../TRANSPORTE_HTTPS.md) e `infra/emitir-certificados.ps1` | reemitir pela CA interna, substituir `painel.key`/`painel.crt` e reiniciar |
| Certificado do painel e CA interna (públicos) | backend; `NODE_EXTRA_CA_CERTS` para validar o agente | `/etc/console-n2/tls/painel.crt`, `/etc/console-n2/tls/ca.crt` | root:console-n2 | 0640 | idem | idem |
| Chave SSH do módulo de operação remota | backend (`ssh2`) | `/etc/console-n2/ssh/id_ed25519_redes_n1` (`SSH_IDENTITY_FILE`) | root:console-n2 | 0640 (diretório 0750) | par gerado na N1; a chave pública está no `authorized_keys` da conta alvo | gerar novo par, trocar a pública no alvo e remover a antiga |
| Identidade do servidor SSH (verificação do host) | backend | `/etc/ssh/ssh_host_ed25519_key.pub` (`SSH_HOST_PUBLIC_KEY`, pública) | root | 0644 | — | muda se as chaves de host do Debian forem regeneradas |
| Senhas dos usuários do painel | backend | `/var/lib/console-n2/database.sqlite`, tabela `users.password` (somente hash bcrypt) | console-n2:console-n2 | 0640 (diretório 0750) | Gerenciamento de Usuários (bcrypt custo 10) ou `backend/scripts/account create-admin` (custo 12) | `scripts/account rotate <usuário>` ou edição pelo administrador; a troca de senha revoga as sessões do usuário (seção 2) |
| Credencial de cada desktop do laboratório | backend → agente → convidado | `lab_instances.credential_enc` (cifrada com `LAB_CREDENTIAL_KEY`) e guest property `/Lab/Password` só até o primeiro boot | — | — | gerada por instância | apagada do convidado após o primeiro boot e do banco na exclusão |
| Backups do banco | atualização/reversão | `/var/backups/console-n2/*/database.sqlite` (contém os hashes) | root | 0600 (diretório 0700) | `infra/atualizar-console.sh` | retenção manual |

A conta `console-n2` não tem sudo irrestrito: só `/usr/local/sbin/console-redes-{config,dns,dhcp,ntp} ""`, o
ciclo de vida de serviços e comandos `chronyc` listados em `/etc/sudoers.d/console-n2` (root:root 0440), conforme
`sudo -l -U console-n2`.

### Host Windows (agente e PKI)
| Finalidade | Caminho real | Acesso (ACL) | Configuração | Rotação / revogação |
|---|---|---|---|---|
| `VDI_AGENT_TOKEN` (lado do agente), caminhos TLS e de catálogo | `%LOCALAPPDATA%\ConsoleN2\pki-private\agent.env` | só `SISTEMA` e o usuário dono das VMs (FullControl, sem herança no diretório) | `vdi-agent/.env.example` | junto com o `backend.env`; reiniciar a tarefa `ConsoleN2-vdi-agent` |
| Chave e certificado TLS do agente | `pki-private\agent.key`, `agent.crt` | idem | `infra/emitir-certificados.ps1` | reemitir e atualizar `VDI_AGENT_CERT_SHA256` no backend |
| Chave privada da CA interna | `pki-private\ca.key` | idem | idem | reemitir a CA invalida os certificados do painel e do agente: redistribuir `ca.crt` (Debian e Ubuntu) |
| Certificados públicos distribuídos | `%LOCALAPPDATA%\ConsoleN2\pki-public\{ca.crt, painel.crt}` | usuário | idem | — |

### Cliente (navegador)
| Item | Onde | Observação |
|---|---|---|
| Token de sessão (JWT) | `localStorage['console_n2_token']` | ver seção 2 e risco R1 |
| Dados públicos do usuário (nome, perfil, permissões) | `localStorage['console_n2_user']` | não é segredo; reconsultado em `/api/auth/me` a cada 15 s |
| Senha da caixa IMAP | apenas no estado em memória da tela Correio; enviada por requisição no cabeçalho `X-Mail-Password` | não vai para `localStorage`, banco ou logs; some ao sair da caixa ou recarregar a página |

## 2. Estratégia de sessão
Comportamentos conferidos em `authController.js`, `authMiddleware.js`, `sessionService.js`, `sessionSchema.js` e
`frontend/src/services/api.js`.

| Aspecto | Implementação |
|---|---|
| Transporte | `Authorization: Bearer <JWT>` em HTTPS (TLS ≥ 1.2). Sem cookie, portanto sem superfície de CSRF por cookie |
| Token | JWT HS256 assinado com `JWT_SECRET`; contém só `id` do usuário e `jti` (identificador da sessão) e `exp` = emissão + **8 h** |
| Sessão no servidor | cada login cria uma linha em `auth_sessions (id = jti, user_id, expires_at, last_activity)`. Toda requisição exige JWT válido **e** linha ativa: `expires_at > agora` e `last_activity > agora − 30 min`. Assinatura válida sem sessão no banco = 401 `SESSION_INVALID` |
| Perfil e permissões | relidos do banco a cada requisição (junção com `users`); alterações de permissões e caixas valem na requisição seguinte |
| Expiração absoluta | **8 horas** a partir do login (`expires_at` e `exp` do JWT), sem extensão |
| Expiração por inatividade | **30 minutos** sem atividade do usuário |
| `X-Session-Activity: 1` | o frontend envia o cabeçalho só quando houve interação real (clique, tecla ou rolagem) no último minuto e ela ainda não foi confirmada. Só então o backend atualiza `last_activity`. O polling automático (5 s, `/auth/me` a cada 15 s) **não** renova a inatividade |
| Renovação | **renova-se só a atividade da sessão** (`last_activity`). O **JWT não é renovado nem reemitido**: não há refresh token, e após 8 h é preciso entrar de novo |
| Logout | `POST /api/auth/logout` apaga a linha da sessão; o mesmo token passa a receber 401 (comprovado na [evidência da página Servidores](../evidencias/console-servidores/README.md)). O frontend remove o token do `localStorage` |
| Revogação automática | gatilho `revoke_on_user_change` apaga as sessões do usuário ao mudar **senha**, **nome de usuário** ou **perfil**; `revoke_on_user_delete`, ao **excluir** o usuário. Trocar `JWT_SECRET` invalida todos os tokens |
| Sessão inválida no cliente | resposta `SESSION_INVALID` → o frontend limpa o `localStorage` e volta ao login sem repetir a ação pendente (aviso em `sessionStorage`) |
| Login | senha comparada com bcrypt; limite de **10 tentativas por IP em 15 min** (`login_limits`, reservado antes do bcrypt); mensagens sem detalhes internos; respostas com `Cache-Control: no-store` |
| Auditoria | entrar, sair, recusas (token ausente, inválido, expirado ou revogado) e consultas ficam na trilha, sem token nem senha |

## 3. Segurança do armazenamento no navegador
**Risco R1 (XSS e `localStorage`).** O `localStorage` é legível por qualquer script executado na origem do painel. Se
houver uma falha de XSS, o atacante pode ler o token e usá-lo de outra máquina até a sessão expirar (até 30 min sem
atividade, no máximo 8 h) ou ser revogada.

Mitigações efetivamente implementadas:
- o React escapa toda a saída renderizada; o frontend não usa `dangerouslySetInnerHTML` nem `innerHTML`
  (verificado no código);
- mensagens de correio são exibidas como texto (o campo `html` vindo do IMAP não é renderizado);
- logs e auditoria são tratados como texto;
- sessão no servidor com expiração por inatividade e absoluta e revogação no logout e em mudanças de senha ou perfil,
  o que limita a janela de uso de um token roubado;
- o token não contém permissões; elas são relidas do banco a cada requisição;
- o painel e a API só escutam em 192.168.100.10:3443, na rede interna `lab` (ver
  [exposição por interface](../04-infraestrutura.md#exposição-por-interface-do-debian-pend-002-conferida-em-15122026));
- dependências do frontend com versões fixadas no `package-lock.json`.

**Não implementado** (riscos residuais declarados): não há Content-Security-Policy nem outros cabeçalhos de
segurança (`helmet`, `X-Frame-Options`, HSTS); o token não fica em cookie `HttpOnly`; não há vínculo do token ao
cliente (IP ou dispositivo). A API usa `cors()` sem restrição de origem; como a autenticação é por cabeçalho
`Authorization`, e não por cookie, outra origem só consegue chamar a API se já tiver o token.

## 4. Riscos encontrados na conferência de 15/12/2026 e tratados com autorização
| ID | Situação encontrada | Tratamento (15/12/2026, ≈ 20:52–20:55 UTC−3) |
|---|---|---|
| R2 | Cópias idênticas às de produção no home do administrador do Debian: `/home/italo/console-redes/backend/.env` (JWT_SECRET, FTP_PASS, VDI_AGENT_TOKEN e LAB_CREDENTIAL_KEY), `backend/keys/id_ed25519_redes_n1` e `~/.local/share/console-n2/tls/painel.key`, todos 0600 `italo:italo`, sobras da migração para `/etc/console-n2` (13/12) | **Removidas** depois de confirmar que a unidade de produção não as referencia. O checkout continua limpo; ficaram só os certificados públicos (`ca.crt`, `painel.crt`) e o CSR em `~/.local/share/console-n2/tls`. A cópia antiga do `.env` serviu antes para comprovar a revogação do token (R3). Em seguida, também **removido** o banco antigo do checkout (`backend/src/database/database.sqlite`, de 13/12, com hashes de senha), sem referência da produção (`CONSOLE_DB_PATH=/var/lib/console-n2/database.sqlite`) |
| R3 | `VDI_AGENT_TOKEN` com 16 caracteres nos dois lados, abaixo dos 32 bytes aleatórios recomendados | **Trocado** por um token de 32 bytes aleatórios (64 hex), gerado no host sem exibição. Gravado em `/etc/console-n2/backend.env` (backup em `/var/backups/console-n2/segredos-20261215205240/`, 0700) e no `agent.env` (backup `agent.env.antes-20261215205253`, mesma ACL), seguido do reinício do agente e do console. Conferência: token novo → 200; token antigo → 401; sem token → 401; nenhuma recusa no agente depois do reinício do console |

Também removidos com autorização (15/12/2026): sete diretórios `n2-recovery-*` (09 a 13/12) de recuperações e testes
anteriores, com cópias do banco do console (5 a 6 usuários com hashes bcrypt e 17–19 mil eventos). Por decisão do
desenvolvedor, foi mantido só `n2-recovery-cenarioD-20261213T190036Z` (backup do cenário D do experimento NTP, sem
banco do console). Não resta nenhuma cópia do banco do console no home do administrador.

| R4 | O valor de `LAB_CREDENTIAL_KEY` apareceu na saída de uma ferramenta durante a preparação da demonstração (15/12, um `grep "^LAB_"` sem filtrar o valor). Não foi para o Git nem para documentos | **Trocada** às 21:38 (UTC−3) por 32 bytes aleatórios gerados no host sem exibição, depois de confirmar que não havia instância, credencial cifrada nem tarefa em andamento (nada ficou ilegível). Backup em `/var/backups/console-n2/segredos-20261215213842/` (0700); `console-n2` reiniciado sem erros. O primeiro uso da chave nova será a próxima solicitação de VM (a contingência do dia da apresentação) |

Observação: a rotação expôs uma falha no reinício da tarefa do agente: o log diário ficava preso ao PowerShell
anterior. Ela foi corrigida no `vdi-agent/iniciar.ps1`, que agora grava um log por início (ver
[agente](../laboratorio/agente.md)).

## 5. Exposição no histórico e revogação (seção 10, p.12)
O histórico público contém credenciais de fases anteriores, já revogadas:

| Credencial | Commits | Situação |
|---|---|---|
| Conta inicial do painel `admin` com senha padrão | `cf4c55c`, `7a8e33b`, `963c388` | revogada: o esquema não cria mais usuário padrão; contas são criadas por `backend/scripts/account create-admin` |
| Senha FTP da N1 | `94fb661` | rotacionada no vsftpd/PAM; o backend lê apenas `FTP_PASS` |

O histórico **não foi reescrito**. Ignorar o arquivo depois não resolve a exposição; a medida correta é revogar a
credencial, e isso foi feito. Comprovação: `backend/scripts/verificar-revogacao.sh` executado em 13/12/2026, com
login antigo do painel → **401** e FTP antigo → **530** ([NV-03 em evidências de
segurança](../evidencias/seguranca/README.md#nv-03--revogação-das-credenciais-expostas-no-histórico-ubuntu-1626-utc)).
