# Requisitos

Prioridade: **M** (obrigatório do enunciado), **D** (desejável).

Situação (revisada em 15/12/2026, cruzando código, ambiente e evidências; [CORRECOES.md](CORRECOES.md) traz o histórico):
- **Validado no ambiente:** há evidência real no Debian, no Ubuntu ou no host, com data.
- **Implementado:** código com teste automatizado ou inspeção; o requisito não exige demonstração real específica.
- **Parcial:** parte do critério tem evidência real e parte não.
- **Inconclusivo:** implementado, mas sem evidência suficiente para afirmar conformidade.

## Funcionais

| ID | Requisito (seção/página) | Prior. | Critério de aceitação | Situação | Evidência |
|---|---|---|---|---|---|
| RF-SES-01 | Login, perfil visível, logout e sessão expirada voltando ao login (4, p.2) | M | Logout invalida o token (401 depois); inatividade de 30 min e absoluta de 8 h | Validado no ambiente (12–15/12) | [sessões isoladas](evidencias/finalizacao/etapa-2/sessoes-isoladas.md); logout → 401 em [servidores](evidencias/console-servidores/README.md); [estratégia de sessão](seguranca/segredos.md#2-estratégia-de-sessão) |
| RF-UI-01 | Atualização ≤ 5 s e “desatualizado” após 3 ciclos (4, p.2) | M | Aviso textual após 15 s sem resposta nas telas ao vivo | Implementado | `frontend/test/service-poll.test.mjs`; inspeção de `polling.js` |
| RF-UI-02 | Confirmação com servidor, serviço e consequência (4, p.2) | M | Diálogo antes de iniciar/parar/reiniciar/configurar/ligar/desligar/excluir | Validado no ambiente (15/12) | [diálogos](evidencias/console-auditoria-dialogos/README.md), [clientes NTP](evidencias/ntp-clientes/README.md) |
| RF-UI-03 | Abas resumo, operações, configurações e logs por serviço (4, p.2) | M | Cinco serviços com as quatro abas | Implementado | inspeção de `ServicesView.jsx` |
| RF-UI-04 | Menu com visão geral, **servidores**, serviços, auditoria e usuários; servidor selecionado visível (4, p.2) | M | Página `/servidores` para os três perfis, com dados reais | Validado no ambiente (15/12) | [servidores](evidencias/console-servidores/README.md) |
| RF-LOG-01 | Logs com filtros e paginação (4, p.2) | M | Período, prioridade, texto e cursor | Implementado | `operations.test.js` (NV-01) |
| RF-SVC-01 | Estados ativo, inativo, falha e desconhecido, mais saúde (5, p.3) | M | `failed` → falha; sem resposta → desconhecido; teste de protocolo | Validado no ambiente (13/12) | [T-BASE](evidencias/base/README.md) (saúde dos 5 serviços) |
| RF-SVC-02 | Iniciar/parar/reiniciar com verificação posterior (5, p.3) | M | Sucesso só depois de o `systemctl show` confirmar | Validado no ambiente (13/12) | [T-BASE](evidencias/base/README.md) (`operador1` reinicia o vsftpd) |
| RF-FTP-01 | Upload/listagem/download por FTP, hash, publicação, limite de conexões, travessia (5.1, p.3) | M | T-BASE, passos 1–4 | Validado no ambiente (13/12) | [T-BASE](evidencias/base/README.md), `tbase.json`, `tbase_cfg.json` |
| RF-MAIL-01 | Postfix/Dovecot separados, fila, SMTP, IMAP, Enviados, nova sessão, caixas atribuídas (5.2, p.3) | M | T-BASE, passos 5–8 | Validado no ambiente (13–14/12) | [T-BASE](evidencias/base/README.md) (passos 5–8 e restrição por caixa) |
| RF-MAIL-02 | Configuração básica validada de cada componente: `message_size_limit` (Postfix) e `mail_max_userip_connections` (Dovecot) (5.2, p.3) | M | Alteração na faixa aplicada e verificada; fora da faixa recusada; restauração | **Inconclusivo** | implementado (`configService.js`, `infra/console-redes-config` com `postfix check`/`doveconf -n`), sem execução real registrada |
| RF-SSH-01 | Chave, host verificado, MaxAuthTries validado, nova conexão (5.3, p.3) | M | A alteração confirma nova conexão; a falha reverte | Validado no ambiente (13/12) | [T-BASE](evidencias/base/README.md), `tbase_cfg.json` (6 → 4 → 6, `newConnectionVerified=True`) |
| RF-SSH-02 | Parar e iniciar o SSH pelo painel, com recuperação independente do SSH (5.3, p.3; 6, p.4) | M | Parar → indisponível; iniciar pelo painel → `SSH-2.0` | **Inconclusivo** | desenho em [arquitetura](05-arquitetura.md#recuperação-do-canal-ssh-seção-6-p4) e [UC-REC-01](02-casos-de-uso.md); ciclo não executado no ambiente (o enunciado não exige interromper o SSH na apresentação) |
| RF-OPS-01 | Registro antes da execução, idempotência, concorrência, desconhecido, reconciliação (6, p.4) | M | Testes de `operations.test.js` | Implementado | `operations.test.js`, `config-recovery.test.js` |
| RF-AUD-01 | Auditoria de todas as ações com correlação e diferenças (7.3, p.5) | M | `correlation_id` e `diff_json` em `audit_events` | Validado no ambiente (13–15/12) | [auditoria × log do agente](evidencias/laboratorio/pend-004/README.md), [diálogos](evidencias/console-auditoria-dialogos/README.md) |
| RF-DNS-01 | Zona direta/reversa, CRUD de registros, versões, restauração (8.1, p.6) | M | Evidências `prioridade-2/dns-*` | Validado no ambiente (04/12; reconferido em 13/12) | [prioridade-2](evidencias/prioridade-2/README.md), [NV-02](evidencias/dns-dhcp/README.md) |
| RF-DNS-02 | Cliente resolve pelo resolvedor normal; NXDOMAIN; sem resolvedor aberto (8.1, p.6) | M | NV-02 | Validado no ambiente (13/12; reconferido em 15/12) | [NV-02](evidencias/dns-dhcp/README.md); [PEND-002](evidencias/seguranca/pend-002/README.md) (getent, NXDOMAIN, REFUSED fora da ACL) |
| RF-DHCP-01 | Sub-rede, faixa, concessões, reservas, restauração, renovação (8.2, p.6) | M | Evidências `prioridade-1`, `prioridade-2/dhcp-*` | Validado no ambiente (04–09/12; reconferido em 13/12) | [prioridade-1](evidencias/prioridade-1/README.md), [prioridade-2](evidencias/prioridade-2/README.md), [NV-02](evidencias/dns-dhcp/README.md) |
| RF-VDI-01 | Catálogo versionado e ≥ 2 perfis compatíveis com o host (8.3, p.7) | M | `infra/base-image/catalogo.json` (v1.3.0, cadeia de checksums), [capacidade](laboratorio/capacidade.md) | Validado no ambiente (15/12) | [preparar-base](../infra/base-image/preparar-base.md#registro-da-v130-15122026-autorizada-pelo-desenvolvedor), [PEND-005](evidencias/laboratorio/pend-005/README.md) |
| RF-VDI-02 | Criação automática, proprietário, estado, início, desligamento e exclusão (8.3, p.7) | M | T-VDI-01 | Validado no ambiente (14–15/12) | [T-VDI-01](evidencias/laboratorio/T-VDI-01/README.md), [ciclo com VM descartável](evidencias/laboratorio/pend-004/README.md) |
| RF-VDI-03 | Identidade própria do clone: MAC, hostname, machine-id, chaves SSH, certificado xrdp, credencial, identidade DHCP (8.3.1 itens 3 e 6; 12.4) | M | Dois clones com todos os identificadores distintos e sem o MAC da base | Validado no ambiente (13–15/12), com limitação | [base v1.1.0/v1.2.0](evidencias/laboratorio/base-v1.1.0/README.md), [PEND-005](evidencias/laboratorio/pend-005/README.md). Limitação: a 1ª concessão DHCP registra o hostname `base-linux-v1` até a renovação (≈ 5 min); a DUID já é própria |
| RF-VDI-04 | Reserva transacional, cota por usuário, recusa/espera, idempotência (8.3.1 item 5) | M | T-VDI-02 | Validado no ambiente (13/12) | [T-VDI-02/04](evidencias/laboratorio/T-VDI-02-04/README.md); `lab.test.js` (concorrência) |
| RF-VDI-05 | Prontidão antes de liberar dados de conexão (8.3.1 item 7) | M | Conexão só em “Disponível” com RDP aberto | Validado no ambiente (14/12) | [T-VDI-01](evidencias/laboratorio/T-VDI-01/README.md) (sessão RDP real) |
| RF-VDI-06 | Estados mínimos, transições e reconciliação após reinício (8.3.1 item 8) | M | T-VDI-03 | Validado no ambiente (13/12) | [T-VDI-03](evidencias/laboratorio/T-VDI-03/README.md) |
| RF-VDI-07 | Autorização por proprietário e perfil (8.3, p.7) | M | T-VDI-04 | Validado no ambiente (13/12) | [T-VDI-02/04](evidencias/laboratorio/T-VDI-02-04/README.md) |
| RF-VDI-08 | Medições: prontidão, CPU/RAM/disco do host, perfis distintos, limites (8.3.1 item 10) | M | Tabela de medições com dois perfis | Validado no ambiente (14/12), com limitação | [medições](evidencias/laboratorio/medicoes.md): micro 103 s e power 89 s, CPU e RAM do host e da VM. Limitações: disco registrado só como "sem variação perceptível"; o limite por memória do host não foi exercido |
| RF-VDI-09 | Logs operacionais do executor do laboratório (8.5; 8.3.1 item 4) | M | Registros por operação, consultáveis no painel por `operationId` | Validado no ambiente (15/12) | [PEND-004](evidencias/laboratorio/pend-004/README.md) |
| RF-NTP-01 | Fontes e clientes, ações, versões, auditoria (8.4 item 6, p.9) | M | Fontes: `finalizacao/etapa-1/chrony-painel.json`; clientes (allow/deny → efeito no Ubuntu) | Validado no ambiente (04–15/12) | [prioridade-2](evidencias/prioridade-2/README.md), [ntp-clientes](evidencias/ntp-clientes/README.md) |
| RF-NTP-02 | Experimento: hipótese, carga controlada, métricas, comparação e limites (8.5, p.10) | M | Cenários A–E | Validado no ambiente (13/12); H1 rejeitada em parte (RTT p95) | [experimento](ntp/experimento.md), [ntp-carga](evidencias/ntp-carga/README.md) |
| RF-NTP-03 | Escolha do serviço exclusivo registrada **e validada pelo professor** (8.4, p.9; 14 item 3) | M | Registro com validação do professor | **Inconclusivo** | [registro](servico-exclusivo.md): aprovação declarada pelo desenvolvedor; original não anexado nem conferido |

## Não funcionais

| ID | Requisito | Prior. | Critério | Situação | Evidência |
|---|---|---|---|---|---|
| RNF-SEG-01 | HTTPS no painel e na comunicação com o agente (7.1) | M | TLS ≥ 1.2, CA interna, fixação do certificado do agente | Validado no ambiente (13/12) | [NV-08](evidencias/seguranca/README.md#nv-08--agente-autenticado-1552-utc), [HTTPS](evidencias/finalizacao/etapa-2/ubuntu-https-20261213-0904.png) |
| RNF-SEG-02 | Senhas com bcrypt, limite de tentativas, expiração (7.1) | M | 10 tentativas/15 min por origem | Implementado | [estratégia de sessão](seguranca/segredos.md#2-estratégia-de-sessão) |
| RNF-SEG-03 | Conta técnica de privilégio mínimo (6, 7.1) | M | `console-n2` sem shell, sudoers mínimo | Validado no ambiente (13/12; reconferido em 15/12) | [NV-05](evidencias/seguranca/README.md#nv-05--privilégios-efetivos-1627-utc); `sudo -l -U console-n2` em [segredos](seguranca/segredos.md) |
| RNF-SEG-04 | Listas permitidas, argumentos separados, sem shell (7.2) | M | `execFile` e auxiliares com JSON por stdin | Implementado | inspeção; testes `test_ntp_helper.py`, `lab-logs.test.js` (entradas inválidas → 400) |
| RNF-SEG-05 | Segredos fora do Git, do frontend e dos logs; armazenamento documentado (7.1, 9.3, 10) | M | Caminhos, donos e modos reais; nenhuma cópia fora do lugar | Validado no ambiente (15/12) | [segredos](seguranca/segredos.md) (R2 e R3 resolvidos) |
| RNF-SEG-06 | Fluxos legados sem TLS isolados na rede `lab`; rede administrativa restrita (7.1; obs. p.5) | M | 80/139/445 inacessíveis pela host-only | Validado no ambiente (15/12) | [PEND-002](evidencias/seguranca/pend-002/README.md) |
| RNF-OPS-01 | Reprodução a partir de clone limpo (9.4, 9.5) | M | Clone limpo, dependências, migrações, build e testes | Validado (13/12); a instalação dos serviços no Debian segue manual e documentada | [reprodução limpa](evidencias/implantacao/reproducao-limpa.md) |
| RNF-OPS-02 | Atualização, backup e reversão sem perda de dados (9.5) | M | Banco preservado; reversão só do código; restauração explícita | Validado no ambiente (15/12) | [PEND-001](evidencias/implantacao/pend-001/README.md), [produção](evidencias/implantacao/pend-001/producao.md) |
| RNF-DISP-01 | Falta de comunicação ≠ serviço parado (5) | M | Estado “desconhecido” e aviso de dados desatualizados | Implementado | `serviceControlService.safeStatus`; página Servidores e Laboratório |
