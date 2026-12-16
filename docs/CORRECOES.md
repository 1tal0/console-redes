# Correções da auditoria final — situação por item

Legenda: **Corrigido** = código/documento entregue e verificado por teste automatizado ou por inspeção;
**Corrigido — validar no ambiente** = implementado e testado com simulação, falta a evidência real (ação do usuário);
**Pendente (usuário)** = depende de execução manual nas VMs/host ou de documento externo.

| ID | Situação | Commit | Evidência | Observação |
|---|---|---|---|---|
| PEND-001 | Corrigido | 18adf9c…27effef | `git status` limpo; [reprodução limpa](evidencias/implantacao/reproducao-limpa.md) | Agente, sessões, HTTPS e evidências versionados; main em sincronia com o remoto |
| PEND-002 | Corrigido — validar no ambiente | 50577af, b7f6f70 | [fumaça real do agente](evidencias/laboratorio/smoke-agente-inventario.md) | Tarefa agendada e roteiro T-VDI-01 prontos; ciclo real depende da base preparada |
| PEND-003 | Corrigido e validado no ambiente | 4ce9cdc | [T-VDI-03 real](evidencias/laboratorio/T-VDI-03/README.md) | Queda do agente + reinício do backend durante a clonagem → `unknown`, reconciliado por `operationId`, 1 VM no host (13/12) |
| PEND-004 | Corrigido e validado no ambiente | 1c844b0, 06e49e8, 81cf149 | [base v1.1.0/v1.2.0](evidencias/laboratorio/base-v1.1.0/README.md); [T-VDI-01](evidencias/laboratorio/T-VDI-01/README.md) | Dois clones com hostname, machine-id, chave SSH e certificado xrdp distintos; base inalterada (SHA-256 igual após as instâncias) |
| PEND-005 | Corrigido | 4ce9cdc, 1c844b0 | `lab.test.js` T-VDI-04, T-SEG | `requirePermission('lab.*')`, proprietário = usuário autenticado, agente confere UUID/dono/marcador |
| PEND-006 | Corrigido e validado no ambiente | 4ce9cdc | `lab.test.js` T-VDI-02; [T-VDI-02/04 real](evidencias/laboratorio/T-VDI-02-04/README.md) | Cota 1/1, capacidade 2 VMs/3072 MiB e `requestId` idempotente comprovados no ambiente (13/12) |
| PEND-007 | Corrigido | 4ce9cdc, 8f8f1cd | `lab.test.js` (sequência de transições) | 9 estados, `lab_transitions`, atribuído × medido (`/api/lab/metrics`) |
| PEND-008 | Corrigido | b62b6be, 21e0416, 3568b59, b1edcc7, 562a8ef | `operations.test.js` | Serviços, configurações e DHCP sob o contrato; `/api/operations` e reconciliação |
| PEND-009 | Corrigido | b62b6be, 7d9fc70 | `lab.test.js` (correlação), [auditoria](auditoria.md) | `correlation_id`, `diff_json`, gatilhos somente inserção, retenção 180 dias |
| PEND-010 | Corrigido | 21e0416, 0091e9e | `operations.test.js` | ativo/inativo/falha/em transição/desconhecido + saúde por protocolo |
| PEND-011 | Corrigido e aplicado no ambiente | 1715b0c, 85a544b | [segurança](evidencias/seguranca/README.md) | Conta `console-n2` sem sudo irrestrito; sudoers NOPASSWD antigos neutralizados (13/12) |
| PEND-012 | Corrigido | 8f8f1cd, 0091e9e | inspeção | `ConfirmActionDialog` em serviços, VMs e configurações |
| PEND-013 | Corrigido | 57e8687, 6fc070c | `operations.test.js` | Período, prioridade, texto, cursor; sem shell/sudo; sem detalhes internos |
| PEND-014 | Corrigido | 8f8f1cd, 562a8ef, 0091e9e | `service-poll.test.mjs` + inspeção | Laboratório, Serviços e NTP marcam dados desatualizados após 15 s |
| PEND-015 | Corrigido | 0091e9e | inspeção | Resumo/Operações/Configurações/Logs para os 5 serviços (padrão ARIA de abas) |
| PEND-016 | Corrigido e validado no ambiente | 3568b59, 7b12d52 | [T-BASE](evidencias/base/README.md) | 1ª tentativa revelou leitura transitória após `reload` (corrigido em 7b12d52); 2ª aprovada com nova conexão SSH |
| PEND-017 | Corrigido e validado no ambiente | a48bd30, 6a11312, 4cf22ca, 4771c77 | [experimento](ntp/experimento.md); [carga](evidencias/ntp-carga/README.md); [clientes](evidencias/ntp-clientes/README.md) | Cenários A–E (13/12), H1 rejeitada parcialmente (p95 7–18 ms > 5 ms); allow/deny pelo painel com efeito no Ubuntu (15/12) |
| PEND-018 | Medido no ambiente | 4cf22ca, 8fa1590 | [medições](evidencias/laboratorio/medicoes.md) | micro 103 s, power 89 s; CPU/RAM do host e da VM; sessão RDP real com tarefa no desktop (14/12) |
| PEND-019 | Corrigido | 4ce9cdc, 0e68e4d | [política](laboratorio/politica-dados.md) | Descartável, aviso antes da validade, exclusão controlada, logout não apaga |
| PEND-020 | Corrigido | este commit | [README](../README.md) | Hash da tag a registrar quando criada |
| PEND-021 | Corrigido | c8b9280 | [00](00-visao.md)–[03](03-rastreabilidade.md) | — |
| PEND-022 | Corrigido | 4588721 | [04-infraestrutura](04-infraestrutura.md) | Dados coletados do VirtualBox real |
| PEND-023 | Corrigido | 7d9fc70 | [05](05-arquitetura.md)–[08](08-permissoes.md), [ADRs](adr/) | 4 ADRs |
| PEND-024 | Corrigido | 0e68e4d | [implantação](implantacao.md), [manual](manual-operacional.md), [reprodução](evidencias/implantacao/reproducao-limpa.md) | — |
| PEND-025 | Aprovação declarada pelo desenvolvedor | 4cf22ca | [registro](servico-exclusivo.md) | Original sob guarda do desenvolvedor. Anexo dispensado por ele, sem conferência documental independente. |
| PEND-026 | Corrigido | 15/12 | [demonstração](demonstracao.md) | `n2-validacao` removido pelo painel em 15/12 (operação #27); contingência planejada e ensaiada (ver A15-PEND-009) |
| PEND-027 | Pendente (usuário) | — | — | Criar a tag após as validações reais (comandos abaixo) |
| NV-01 | Corrigido | 57e8687 | `operations.test.js` (regressão) | 1ª falha: bug do script (`actorId`); 2ª: logs via `sudo` sem `-n` → logs sem sudo; reexecutar `verify.sh` |
| NV-02 | Validado no ambiente | 3de43e6 | [DNS/DHCP real](evidencias/dns-dhcp/README.md) | BIND/Kea reais conferidos em 13/12; documentação corrigida (recursão restrita, não `recursion no`) |
| NV-03 | Validado no ambiente | 29be560 | [segurança](evidencias/seguranca/README.md#nv-03--revogação-das-credenciais-expostas-no-histórico-ubuntu-1626-utc) | Console 401 e FTP 530 com as credenciais do histórico (13/12) |
| NV-04 | Validado no ambiente | 06e49e8, 81cf149 | [base](evidencias/laboratorio/base-v1.1.0/README.md); [T-VDI-01](evidencias/laboratorio/T-VDI-01/README.md) | Base v1.2.0 com xrdp, Guest Additions 7.2.16 e firstboot corrigido; clones prontos com RDP ativo |
| NV-05 | Validado no ambiente | 1715b0c | [segurança](evidencias/seguranca/README.md#nv-05--privilégios-efetivos-1627-utc) | `id`/`sudo -l` da conta `console-n2` (13/12) |
| NV-06 | Validado no ambiente | 0e68e4d | [nv-06.txt](evidencias/implantacao/nv-06.txt) | `/opt/console-n2` atualizado para b9661c7 com backup; diff “código igual”; catálogo v1.2.0 ativo (14/12) |
| NV-07 | Validado no ambiente | 3de43e6 | [T-BASE](evidencias/base/README.md) | FTP, site, travessia, configurações, serviços, restrição por caixa (13/12) e correio pelo console: envio SMTP, recebimento IMAP e cópia em Enviados (14/12) |
| NV-08 | Validado no ambiente | d19c7ed, 3de43e6 | [segurança](evidencias/seguranca/README.md#nv-08--agente-autenticado-1552-utc) | 401 sem token/token errado, falha TLS sem CA, 403 de origem não autorizada (13/12) |

## Auditoria técnica final de 15/12/2026

Numeração própria desta auditoria (A15-PEND-xxx), independente da tabela acima.

| ID | Situação | Commit | Evidência | Observação |
|---|---|---|---|---|
| A15-PEND-001 | **Corrigido e validado no ambiente** | 5e8c3d0 | [isolada](evidencias/implantacao/pend-001/README.md); [produção](evidencias/implantacao/pend-001/producao.md) | Produção atualizada para 5e8c3d0 em 15/12 sem perda de dados |
| A15-PEND-002 | **Corrigido e validado no ambiente** | (este commit) | [pend-002](evidencias/seguranca/pend-002/README.md) | Apache só em 192.168.100.10:80; Samba desativado (autorizado); NAT residual removido; host-only só com SSH |
| A15-PEND-003 | **Corrigido e validado no ambiente** | 736504e | [servidores](evidencias/console-servidores/README.md) | Página /servidores para os três perfis; GET /api/servers só leitura; implantado e conferido com login real |
| A15-PEND-004 | **Corrigido e validado no ambiente** | bf9fcfc | [pend-004](evidencias/laboratorio/pend-004/README.md) | Log JSONL do agente com rotação; /api/lab/logs com regra de proprietário; aba Logs; ciclo real com VM descartável correlacionado à auditoria |
| A15-PEND-005 | **Corrigido e validado no ambiente** | 726ad1b | [pend-005](evidencias/laboratorio/pend-005/README.md) | Base v1.3.0 (483A9CE1…4166): DUID gerada por clone antes da rede; dois clones com identidades DHCP distintas, sem o MAC da base, persistentes no reinício |
| A15-PEND-007 | **Corrigido e validado no ambiente** | (este commit) | [segredos](seguranca/segredos.md) | Caminhos, donos e modos reais; estratégia de sessão; risco do localStorage; link NV-03; R2 (cópias no home removidas) e R3 (token do agente trocado por 32 bytes) resolvidos com autorização |
| A15-PEND-008 | **Concluído — tag anotada `entrega-final-n2` publicada e implantada** | 0388f7b517f023883f0a6ccb2e3a7bd59dadb1cd | [pacote de entrega](ENTREGA.md) | Revisão do repositório sem segredos; testes; implantação por `atualizar-console.sh` com NV-06; hash e conferência no remoto registrados no commit seguinte |
| A15-PEND-009 | **Preparação concluída — ações do dia e ensaio com fala pendentes** | (este commit) | [roteiro](demonstracao.md) · [ensaio](evidencias/demonstracao/ensaio-20261215.md) | Resíduo DNS removido; capacidade planejada (contingência 1/2 + ao vivo 1/2); ensaio técnico cronometrado; checklist do dia |
| A15-PEND-006 | **Corrigido — RF-MAIL-02 e RF-SSH-02 validados no ambiente; RF-NTP-03 validado em 16/12 (b08ff15)** | 08715b7 | [requisitos](01-requisitos.md) · [rastreabilidade](03-rastreabilidade.md) · [testes](testes.md) | Situação revista contra as evidências; base v1.3.0; caminhos reais; 339 links internos válidos; `.pyc` removido |

### A15-PEND-001: atualização e reversão seguras (seções 9.4 e 9.5, p.11–12)
- **Problema corrigido:** a atualização e a reversão documentadas usavam `provisionar-conta-tecnica.sh --aplicar --migrar`,
  que copiava o banco do checkout sobre `/var/lib/console-n2/database.sqlite`, com risco de perder usuários, sessões,
  operações, instâncias e auditoria. O procedimento seguro realmente usado (`/home/italo/n2-atualizar.sh`) não estava
  versionado.
- **Arquivos:**
  - novos: `infra/atualizar-console.sh`, `infra/console-n2-banco.sh` e `tests/e2e/pend-001-atualizacao-isolada.sh`;
  - alterados: `infra/provisionar-conta-tecnica.sh` (o `--migrar` recusa com código 3 quando já existe banco de produção,
    e só aceita a substituição excepcional com `--substituir-banco-existente --confirmo-perda-de-dados`, backup prévio e
    validação da origem; segredos existentes nunca são sobrescritos) e `docs/implantacao.md` (instalação, atualização,
    backup, reversão de código, restauração explícita do banco, compatibilidade do esquema, NV-06 e versões reais);
  - evidência: `docs/evidencias/implantacao/pend-001/`.
- **Procedimento atualizado:**
  - atualização: `git archive` do commit, com build feito antes da parada;
  - backup `.backup` com `integrity_check` e contagens conferidas;
  - troca do código sem tocar o banco;
  - saúde HTTPS, com volta automática apenas do código em caso de falha;
  - conferência de preservação (contagens e impressões SHA-256 de usuários e eventos);
  - NV-06 e arquivo `/opt/console-n2/VERSAO`;
  - remoção do acesso SSH temporário só com opção explícita;
  - a reversão restaura somente o código; restaurar o banco é um comando separado, com confirmação de perda de dados.
- **Resultados (cópia isolada no Debian, sem sudo, 15/12/2026):** 32 verificações, 0 falhas.
  - Atualização: usuários 6 → 6 e auditoria 19 245 → 19 246, com as impressões de usuários e eventos antigos iguais.
  - `--migrar`: recusado nos quatro casos de recusa; o banco ficou intacto.
  - Backup: restaurado em ambiente isolado com impressões iguais às do original.
  - Reversão de código: a versão anterior funciona sobre o banco já migrado.
- **Produção (15/12/2026, 15:18–15:19 UTC−3):**
  - `--migrar` recusou com rc=3;
  - a atualização para `5e8c3d0` preservou o banco: usuários 10 → 10 e auditoria 22 934 → 22 935 com impressões
    iguais, instâncias 12 → 12, integridade ok;
  - NV-06 "igual ao commit", `VERSAO` gravado e HTTPS 200 no Ubuntu
    ([evidência](evidencias/implantacao/pend-001/producao.md)).
- **Limitações restantes:**
  - a trava do `--migrar` só foi exercida na recusa (simulação em produção e `unshare -r` na cópia isolada); a
    substituição excepcional foi exercida só em simulação;
  - a restauração do banco e a reversão de código foram exercidas na cópia isolada, não em produção (de propósito:
    não há motivo para restaurar).
- **Situação:** concluída.

### A15-PEND-002: isolamento dos serviços legados sem TLS (seção 7.1 e observação da p.5)
- **Problema corrigido:** o Apache escutava em `*:80` e o Samba em 139/445 (TCP) e 137/138 (UDP) em todas as interfaces, ambos
  acessíveis pela host-only; havia três redirecionamentos NAT residuais; o README afirmava um isolamento que não existia.
- **Arquivos:** novo `infra/isolar-servicos-legados.sh`; alterados `docs/04-infraestrutura.md` (exposição por
  interface, portas, origens, justificativas e procedimento) e `README.md`; evidência em `docs/evidencias/seguranca/pend-002/`.
- **Ambiente:**
  - Debian: `Listen 192.168.100.10:80` e drop-in `network-online.target` (backup em
    `/var/backups/console-n2/isolamento-20261215152526/`); `smbd`, `nmbd` e `samba-ad-dc` desativados, sem desinstalar
    nem apagar dados;
  - host: redirecionamentos `aceite-api`, `aceite-ui` e `aceite-cliente` removidos; adaptadores preservados.
- **Verificações reais:**
  - do host, 192.168.56.10 está inacessível nas portas 80, 139 e 445, com o SSH (22) preservado;
  - do Ubuntu: site 200, arquivo publicado 200, painel 200, DNS (NXDOMAIN e TCP), banners FTP/SMTP/IMAP, DHCP renovado
    pelo .10 e Chrony em `^*`;
  - no Debian: todos os serviços ativos, agente OK (401 sem token), sonda HTTP do backend 200, BIND REFUSED fora da ACL e
    a persistência conferida.
- **Firewall:** não foi necessário; a restrição por endereço de escuta basta, e o SSH não foi restringido.
- **Limitações:** a persistência não foi testada com reinicialização; o avahi (mDNS, UDP 5353) segue ativo, como
  serviço do sistema fora do escopo, e está documentado.
- **Situação:** concluída.

### A15-PEND-003: página Servidores (seção 4, item 2, p.2)
- **Problema corrigido:** o menu não tinha a navegação por servidores; o servidor aparecia só como texto fixo.
- **Arquivos:**
  - novos: `frontend/src/components/ServersView.jsx`, `backend/src/routes/serverRoutes.js`,
    `backend/src/controllers/serverController.js` e `backend/test/servers.test.js`;
  - alterados: `frontend/src/App.jsx`, `backend/src/app.js`, `backend/src/services/labService.js` (`agentSummary`,
    `lastOkAt`), `backend/src/middleware/auditMiddleware.js`, `backend/test/audit-polling.test.js`, `docs/07-api.md` e
    `docs/08-permissoes.md`.
- **Verificações:**
  - 15/15 testes do backend e build ok;
  - implantado com `atualizar-console.sh` sem perda de dados (usuários 10 → 10, instâncias 12 → 12, NV-06 ok);
  - `/api/servers` com login real: 200 para admin, operador e leitor, com o Debian selecionado e o host do laboratório
    não selecionável, agente `online` e dados reais;
  - sem token, ou com o token revogado: 401;
  - nenhum campo sensível;
  - auditoria com `correlation_id`, sem as repetições automáticas.
- **Limitação:** a aparência e o teclado no navegador não foram operados pelo assistente (conferência manual sugerida na
  evidência).
- **Situação:** concluída.

### A15-PEND-004: logs operacionais do laboratório (seções 8.3.1 item 4 e 8.5)
- **Problema corrigido:** o agente só registrava inicializações e erros 5xx; o módulo Laboratório não tinha log de execução.
- **Arquivos:**
  - novos: `vdi-agent/opLog.js`, `frontend/src/components/LabLogsPanel.jsx` e `backend/test/lab-logs.test.js`;
  - alterados: `vdi-agent/agent.js` (2.1.0), `vdi-agent/server.js`, `vdi-agent/.env.example`, `backend/src/services/labService.js`
    (contexto nas chamadas e `agentLogs`), `labController.js`, `labRoutes.js`, `auditMiddleware.js`, `LabView.jsx`,
    `docs/laboratorio/agente.md` e `docs/07-api.md`.
- **Validação real:**
  - VM descartável `LAB-UADMIN-A91EC5`: provisionar, desligar, ligar e excluir, com 7 registros de execução
    correlacionados pelo `operationId` e pela mesma correlação da auditoria;
  - recusas 403/401 registradas sem segredos;
  - filtros, paginação e entradas inválidas (400) conferidos pelo painel;
  - operador e leitor sem `lab.read`: 403; sem token: 401.
- **Limitações:**
  - o escopo por proprietário e a rotação foram comprovados só pelo teste automatizado (as contas fictícias não têm
    `lab.read`, e há um único dia de log real);
  - os relógios do Debian e do Ubuntu estavam atrasados em 3 h 44 min (registrado à parte).
- **Situação:** concluída.

### Ocorrência de ambiente em 15/12/2026: relógio após suspensão do host
- **Ocorrência:** depois de uma suspensão do host, o Debian e o Ubuntu ficaram 3 h 44 min atrasados, e o Chrony não
  saltava (`makestep 1.0 3`).
- **Correção autorizada pelo desenvolvedor:** `makestep 1.0 -1` nos dois, com backup e salto confirmado no journal.
  Detalhes em [NTP_CHRONY.md](NTP_CHRONY.md#relógio-após-suspensão-do-host-makestep-10--1-15122026).
- **Antes da apresentação:** não suspender o host com as VMs ligadas. Se acontecer, conferir `chronyc tracking` no
  Debian e no Ubuntu.

### A15-PEND-005: identidade DHCP dos clones (seções 8.3.1 itens 3 e 6 e 12.4)
- **Causa:** o dhcpcd da base (ifupdown, opção `duid`) guardava em `/var/lib/dhcpcd/duid` uma DUID-LLT com o MAC da base
  (08:00:27:a1:be:6a), herdada por todos os clones. O `lab-firstboot` rodava depois da rede.
- **Correção:**
  - `lab-dhcp-identity.service` (antes de `network-pre`/`networking`/`ifup`/NetworkManager, só no primeiro boot);
  - `lab-firstboot --identidade-rede` remove DUID, `secret` e concessões herdadas;
  - limpeza incluída no `preparar-base.md`;
  - base **v1.3.0** (v1.2.0 preservada), com catálogo e cadeia de checksums;
  - de quebra, corrigido o `iniciar.ps1` (o agente não voltava depois de parar a tarefa).
- **Validação real:**
  - clones A e B com DUIDs distintas, cada uma com o MAC do próprio clone, e nenhuma concessão nova com o MAC da base;
  - o clone A manteve DUID, machine-id, hostname e IP depois do reinício, sem regenerar a identidade;
  - DHCP, personalização, credencial do proprietário e xrdp/3389 funcionando;
  - checksums da base inalterados depois dos clones.
- **Limitação:** a primeira concessão ainda registra o hostname `base-linux-v1` até a renovação seguinte (≈ 5 min); a
  DUID já é própria. A correção (v1.3.1) depende de nova autorização.
- **Situação:** concluída.

### A15-PEND-007: documentação de segredos e sessões (seções 7.1 e 9.3)
- **Problema corrigido:** `segredos.md` citava `backend/.env`, `backend/keys/` e `~/.local/share/console-n2/tls`, não
  descrevia renovação nem revogação da sessão e apontava para `docs/evidencias/seguranca/revogacao.txt`, que não existe.
- **Conferência:**
  - Debian, com sudo e só leitura: `/etc/console-n2` com `backend.env`, `tls/` e `ssh/`, todos root:console-n2,
    arquivos 0640 e diretórios 0750; `/var/lib/console-n2` com console-n2, 0640/0750; nomes das variáveis do
    `backend.env` e `sudo -l -U console-n2`;
  - host: ACL de `pki-private` restrita a SISTEMA e ao dono;
  - código: `sessionService`, `authMiddleware`, `api.js` e os gatilhos `revoke_on_user_change/delete`; nenhum uso de
    `innerHTML`; sem CSP nem `helmet`.
- **Documento:** tabelas de segredos com caminho, dono, modo, configuração e rotação para Debian, host e navegador.
  A seção Estratégia de sessão cobre: Bearer JWT de 8 h com `jti`, `auth_sessions`, inatividade de 30 min renovada só
  por `X-Session-Activity` com interação real, JWT nunca reemitido, revogação no logout, na troca de senha, nome ou
  perfil e na exclusão do usuário, e o limite de login. Também registra o risco R1 (XSS e `localStorage`) com as
  mitigações reais e os riscos residuais (sem CSP, HttpOnly ou vínculo ao cliente; CORS aberto), e o link correto para
  NV-03.
- **Riscos encontrados e resolvidos com autorização (15/12, ≈ 20:52–20:55):**
  - **R2:** cópias idênticas dos segredos de produção no home do `italo` (`backend/.env`, chave SSH, `painel.key`);
  - **R3:** `VDI_AGENT_TOKEN` com 16 caracteres, abaixo dos 32 bytes recomendados.
- **Resultado:**
  - R3: token novo de 64 hex nos dois lados, com backups; novo → 200, antigo → 401;
  - R2: cópias removidas do home, com o checkout limpo; depois, também o banco antigo do checkout (13/12). Também removidos, com
    autorização, sete diretórios `n2-recovery-*` (cópias antigas do banco); mantido só o do cenário D do experimento NTP;
  - de quebra, corrigida a causa real da falha de reinício do agente: log por início no `iniciar.ps1` (o PowerShell
    anterior segurava o log diário). Três ciclos seguidos de parar e iniciar OK; isso corrige o que eu havia dado como
    resolvido na A15-PEND-005.
- **Situação:** concluída.

### A15-PEND-006: consolidação da documentação (seções 9, 9.1 e 9.5)
- **Método:** cada situação foi cruzada com a evidência versionada, o código e o ambiente (uma declaração no
  `CORRECOES.md` não bastou como prova). Testes executados em 15/12: backend 17/17, frontend 1/1, auxiliar NTP ok,
  firstboot 7/7.
- **Inconsistências corrigidas:**
  - `01-requisitos.md`: RF-FTP-01, RF-MAIL-01, RF-DNS-02, RF-VDI-02/03/06/08, RNF-SEG-03 e RNF-OPS-01 passaram a
    "Validado no ambiente", cada um com evidência e data (RF-VDI-03 e RF-VDI-08 com limitações explícitas).
    Acrescentados RF-UI-04, RF-VDI-09, RNF-SEG-06 e RNF-OPS-02 (correções da auditoria) e três itens inconclusivos.
  - `03-rastreabilidade.md`: refeita com componente, verificação, evidência, commit e situação. Não há mais
    "pendente" nem o diretório inexistente `evidencias/laboratorio/identidade/`; todos os 37 commits citados existem.
  - `testes.md`: contagens atuais; testes reais com data; a tabela "pendentes de execução" foi trocada pela lista do
    que realmente falta.
  - **Imagem-base:** `v1.0.0` como versão atual foi corrigida para **v1.3.0** em `02`, `04`, `05`, `09`,
    `demonstracao.md` e `ADR-003`; a cadeia de snapshots e o checksum ficaram em `04-infraestrutura.md`;
    `preparar-base.md` marca as seções 4–5 como históricas e aponta evidências reais.
  - **Infraestrutura:** capacidade conferida no `backend.env` (2 VMs, 4 vCPU, 3072 MiB; 1 VM, 2 vCPU e 2048 MiB por
    usuário); agente 2.1.0 e logs; atualização pelo `atualizar-console.sh`; diretórios de backup.
  - **Caminhos:** `backend/keys/` passou a `/etc/console-n2/ssh/` em `DIAGRAMA_ARQUITETURA.md` e
    `FICHA_DE_VERIFICACAO.md`; `backend/.env` passou a `/etc/console-n2/backend.env` em `TRANSPORTE_HTTPS.md`; a
    instalação inicial em `implantacao.md` deixou de criar `backend/.env` no checkout (origem do R2). As menções
    históricas foram mantidas e identificadas.
  - `README.md`: versão final; 17 testes; incrementos; atualização segura; limitações reais, incluindo os
    inconclusivos.
  - **Repositório:** `tests/carga/__pycache__/*.pyc` removido; `__pycache__/` e `*.pyc` no `.gitignore`.
  - **Defeitos meus de edições anteriores, corrigidos:** caracteres de controle em `preparar-base.md` (`\b`) e
    `laboratorio/agente.md` (`\a`); três âncoras quebradas pela renumeração de `implantacao.md` e no `agente.md`.
- **Requisitos que permanecem inconclusivos:**
  - **RF-MAIL-02:** configuração do Postfix (`message_size_limit`) e do Dovecot (`mail_max_userip_connections`) pelo
    painel; implementada, sem execução real registrada;
  - **RF-SSH-02:** parar e iniciar o SSH pelo painel com recuperação independente; desenho implementado, ciclo não
    executado;
  - **RF-NTP-03:** validação do serviço exclusivo pelo professor; declarada pelo desenvolvedor, não anexada.
- **Outras inconsistências encontradas e não resolvidas (sem evidência para decidir):**
  - tamanho por clone: o ADR-003 e o `capacidade.md` dizem ≈ 8 GB (clone completo `--mode machine`), e o
    `medicoes.md` diz ≈ 100 MB. Não há clone existente para medir;
  - resíduos no host: oito pastas `LAB-*` de clones excluídos, só com `VBoxHardening.log` (sem segredos), e a pasta
    `Debian_Server` com arquivos de instalação automatizada anteriores ao projeto;
  - diretórios `n2-recovery-*` no home do Debian: removidos depois com autorização, exceto o do cenário D (ver A15-PEND-007).
- **Situação:** concluída no escopo documental, com os inconclusivos acima declarados.

### Fechamento dos inconclusivos RF-MAIL-02 e RF-SSH-02 (15/12/2026, autorizado pelo desenvolvedor)
- **RF-MAIL-02:** pelo painel, Postfix 10240000 → 20971520 e Dovecot 10 → 20, com efeito conferido por
  `postconf`/`doveconf`. Recusas 400 para valores fora da faixa e não inteiros. Restauração pelas versões #9 e #10
  de volta aos valores originais, conferida no serviço. Auditoria com diferenças sanitizadas.
- **RF-SSH-02:** com uma recuperação local armada antes (timer do systemd, desarmado sem uso):
  - parar pelo painel → inativo, saúde `ECONNREFUSED`, porta 22 recusada, painel respondendo;
  - iniciar pelo painel → ativo, `SSH-2.0` e nova conexão SSH aceita;
  - operações persistidas e auditadas.
- **Evidência:** [rf-mail-02-rf-ssh-02.md](evidencias/base/rf-mail-02-rf-ssh-02.md).
- **Continua inconclusivo:** RF-NTP-03 (validação do professor não anexada).

### A15-PEND-009: preparação da demonstração (seções 13 e 14)
- **Concluído em 15/12/2026:**
  - **Resíduo DNS:** `n2-validacao` (A .210 e PTR) confirmado como resíduo e removido pelo painel (operação #27,
    seriais 2026121600, `named-checkzone` OK, NXDOMAIN no servidor e no resolvedor do Ubuntu).
  - **Capacidade:** as duas VMs da auditoria já não existiam (expiraram pela validade). Planejamento: contingência
    do `operador1` (criada pelo admin, 480 min) mais a VM ao vivo do admin = 2/2, com a 3ª recusada (409, conferido).
  - **Dados fictícios:** contas, `demo.empresa.test`, a reserva do Ubuntu, a mensagem e o arquivo de teste.
  - **Roteiro:** reescrito para a versão final (v1.3.0, aba Logs, Servidores, recuperação do SSH).
  - **Ensaio técnico** com o ambiente real (21:22–21:30): VM ao vivo pronta em 133 s, contingência em 169 s (clonagem
    simultânea); DNS 3,2 s; Chrony 4 → 0 → 4 fontes com o Ubuntu em `^*`; recusas 403; auditoria pela correlação.
    Limpeza feita, capacidade final 0/2.
- **Pendente, depende do desenvolvedor e do horário:**
  - ensaio com cronômetro e fala (o ensaio técnico não mede a fala; o critério dos 10 minutos ainda não está
    comprovado);
  - no dia: contingência em H − 45 min (validade de 480 min), conferências de serviços, relógio e agente,
    capacidade 1/2 em H − 15 (checklist em `demonstracao.md`).
- **Situação:** preparação concluída; ações do dia pendentes.

### Rotação do `LAB_CREDENTIAL_KEY` (15/12/2026, autorizada pelo desenvolvedor)
- **Motivo:** o valor apareceu na saída de uma ferramenta do assistente durante a preparação da demonstração (não foi
  para o Git nem para documentos).
- **Verificação prévia:** 0 instâncias, 0 credenciais cifradas e 0 tarefas em andamento, então nada ficou ilegível.
- **Troca:** chave nova de 32 bytes no `backend.env` (backup `segredos-20261215213842`, 0700); `console-n2` ativo,
  sem erros; painel 200.
- **Próximo uso:** a primeira solicitação de VM (a contingência do dia) exercita a chave nova.
- Registrado como R4 em [segredos](seguranca/segredos.md).

### Ocorrência: base `aborted` (15/12/2026, 20:54) normalizada em 16/12/2026
- **O que aconteceu:** a `BASE-LINUX-v1` apareceu como "Abortada" sem ter sido ligada. Segundo o `VBoxSVC.log`, o
  VirtualBox marcou a VM quando um cliente com sessão aberta sobre ela foi encerrado à força, provavelmente o
  `VBoxManage` do inventário do agente, durante a parada forçada da tarefa no diagnóstico do `iniciar.ps1`.
- **Impacto:** nenhum. Checksums da v1.3.0 e da v1.2.0 inalterados, e as clonagens posteriores funcionaram.
- **Normalização (autorizada):** `snapshot restore v1.3.0` → `poweroff`; checksums reconferidos.
- **Registro:** [preparar-base](../infra/base-image/preparar-base.md#ocorrência-base-marcada-como-aborted-15122026-205437-utc3);
  contingência e checklist em [demonstração](demonstracao.md).

### Validação final NV-A a NV-E (16/12/2026)
Detalhes e capturas: [validacao-final](evidencias/validacao-final/README.md).
- **NV-A, INCONCLUSIVO:** aprovação declarada pelo desenvolvedor (WhatsApp, 23/11/2026), sem comprovante anexado.
- **NV-B, VALIDADO:** execução de 15/12 na mesma versão: SSH parado pelo painel, retomado pelo controle local
  independente do SSH, nova conexão aceita, auditoria.
- **NV-C, VALIDADO:** `integrity_check` ok; banco coerente com o VirtualBox (0 instâncias ativas, reservas liberadas,
  nenhuma credencial cifrada remanescente); bcrypt em todos os usuários; nenhum segredo na trilha.
- **NV-D, VALIDADO, exceto um item:**
  - validados pelo teclado no Firefox do Ubuntu: foco, menu, diálogo, cancelamento sem operação, carregamento, vazio,
    agente indisponível, dados desatualizados após 15 s, recuperação, logout com sessão removida do banco, erro de
    login genérico, perfil leitor, token revogado 401 e expiração por inatividade na API (401);
  - **inconclusivo:** a reação visual à expiração (a sessão foi renovada às 08:07:38 por interação na VM).
- **NV-E, VALIDADO:** sudoers, auxiliares e unidade iguais ao repositório; a conta técnica não grava auxiliares,
  sudoers nem configuração; só dados.
- **Observações (sem violar requisito):**
  - **O1:** notificação de perda de comunicação com o console quando só o agente está indisponível (timeout de
    `/lab/metrics`);
  - **O2:** aviso de permissão a cada carga para o leitor;
  - **O3:** senhas salvas no Firefox de demonstração.

### NV-A / RF-NTP-03 validado: comprovante da aprovação anexado (16/12/2026)
- **Evidência:** captura da conversa do WhatsApp de 23/11/2026, fornecida pelo desenvolvedor: "Incremento 4: Opção 6 -
  Sincronização de tempo" (11:51) e a resposta "Certo" do professor Matias (11:51).
  [Captura](evidencias/servico-exclusivo/aprovacao-whatsapp-20261123.png), com a foto de perfil coberta e sem número de telefone.
- **Situação:** RF-NTP-03 e NV-A passam de inconclusivos a validados. O comentário no Classroom citado na conversa não
  foi anexado.

### O2 corrigida: recusa repetida na Observabilidade do leitor (16/12/2026)
- **Sintoma:** o leitor via "Permissão insuficiente" sem parar na Observabilidade.
- **Causa:** o bloco "Operações recentes" consultava `GET /api/operations` a cada 5 s. A rota é só de admin e
  operador (matriz em [08-permissoes](08-permissoes.md)), então cada ciclo gerava uma notificação e um evento
  "negado": 497 em 40 min, na trilha de auditoria.
- **Varredura:** nas recusas da trilha desde 08/12, por perfil e rota, este foi o único caso repetido. As demais
  recusas são tentativas isoladas dos testes de permissão. No código, as outras telas já consultam só o que o perfil
  pode ler (FTP, Correio, SSH, Logs, Auditoria, Usuários e Laboratório).
- **Correção:**
  - o bloco não é montado para o leitor;
  - qualquer consulta periódica para no primeiro 403, sem marcar dados desatualizados, porque repetir não muda o
    resultado;
  - leituras automáticas não geram notificação, pois a tela já mostra a recusa.
- **Testes:** `frontend/test/service-poll.test.mjs` (o 403 encerra o ciclo; outras falhas continuam sendo repetidas).

## Criação da tag (A15-PEND-008, 16/12/2026)
Ordem seguida:
1. Verificar as pendências e os NV; revisar o repositório (sem segredos, bancos, discos ou `.env` reais); rodar os
   testes.
2. Fazer o commit final e implantá-lo no Debian com `sudo bash infra/atualizar-console.sh`: backup, preservação do
   banco e NV-06.
3. Validar a implantação: serviços, auxiliares por SHA-256, agente e laboratório.
4. Criar a tag anotada **nesse** commit e publicá-la:
```bash
git tag -a entrega-final-n2 -m "Console N2: versão final para avaliação" <commit implantado>
git push origin main entrega-final-n2
git ls-remote origin "refs/tags/entrega-final-n2^{}"   # deve ser igual ao commit= de /opt/console-n2/VERSAO
```
5. Registrar o hash no [pacote de entrega](ENTREGA.md#registro-da-tag) em um commit posterior, só de documentação.
   Esse commit não é implantado e não muda o código avaliado.
