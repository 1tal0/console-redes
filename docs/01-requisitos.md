# Requisitos

Prioridade: **M** (obrigatório do enunciado), **D** (desejável). Situação: **Implementado** (código e teste
automatizado/manual), **Implementado — validar no ambiente** (código pronto; evidência real pendente),
**Parcial**, **Pendente**. A situação reflete a versão desta tag; detalhes em [CORRECOES.md](CORRECOES.md).

## Funcionais

| ID | Requisito (seção/página) | Prior. | Critério de aceitação | Situação |
|---|---|---|---|---|
| RF-SES-01 | Login, perfil visível, logout e sessão expirada voltando ao login (4, p.2) | M | Logout invalida token (401 após); inatividade 30 min e absoluta 8 h | Implementado |
| RF-UI-01 | Atualização ≤ 5 s e “desatualizado” após 3 ciclos (4, p.2) | M | Aviso textual após 15 s sem resposta em todas as telas ao vivo | Implementado |
| RF-UI-02 | Confirmação com servidor, serviço e consequência (4, p.2) | M | Diálogo antes de iniciar/parar/reiniciar/configurar/ligar/desligar/excluir | Implementado |
| RF-UI-03 | Abas resumo, operações, configurações e logs por serviço (4, p.2) | M | Cinco serviços com as quatro abas | Implementado |
| RF-LOG-01 | Logs com filtros e paginação (4, p.2) | M | Período, prioridade, texto e cursor | Implementado |
| RF-SVC-01 | Estados ativo, inativo, falha e desconhecido + saúde (5, p.3) | M | `failed`→falha; sem resposta→desconhecido; teste de protocolo | Implementado |
| RF-SVC-02 | Iniciar/parar/reiniciar com verificação posterior (5, p.3) | M | Sucesso só após `systemctl show` confirmar | Implementado |
| RF-FTP-01 | Upload/listagem/download por FTP, hash, limite de conexões (5.1, p.3) | M | T-BASE passos 1–4 | Implementado — validar (T-BASE) |
| RF-MAIL-01 | Postfix/Dovecot separados, fila, SMTP, IMAP, Enviados, caixas atribuídas (5.2, p.3) | M | T-BASE passos 5–9 | Implementado — validar (T-BASE) |
| RF-SSH-01 | Chave, host verificado, MaxAuthTries validado, nova conexão (5.3, p.3) | M | Alteração confirma nova conexão; falha reverte | Implementado |
| RF-OPS-01 | Registro antes da execução, idempotência, concorrência, desconhecido, reconciliação (6, p.4) | M | Testes `operations.test.js` | Implementado |
| RF-AUD-01 | Auditoria de todas as ações com correlação e diferenças (7.3, p.5) | M | `correlation_id` e `diff_json` em `audit_events` | Implementado |
| RF-DNS-01 | Zona direta/reversa, CRUD de registros, versões, restauração (8.1, p.6) | M | Evidências `docs/evidencias/prioridade-2/dns-*` | Implementado |
| RF-DNS-02 | Cliente resolve pelo resolvedor normal; NXDOMAIN; sem resolvedor aberto (8.1, p.6) | M | NV-02 | Implementado — validar (NV-02) |
| RF-DHCP-01 | Sub-rede, faixa, concessões, reservas, restauração (8.2, p.6) | M | Evidências `prioridade-1`, `prioridade-2/dhcp-*` | Implementado |
| RF-VDI-01 | Catálogo versionado e ≥ 2 perfis compatíveis com o host (8.3, p.7) | M | `infra/base-image/catalogo.json`, [capacidade](laboratorio/capacidade.md) | Implementado |
| RF-VDI-02 | Criação automática, proprietário, estado, início, desligamento e exclusão (8.3, p.7) | M | T-VDI-01 | Implementado — validar (T-VDI-01) |
| RF-VDI-03 | Identidade própria do clone (8.3.1 itens 3 e 6, p.8) | M | hostname/machine-id/chaves/credencial distintos | Implementado — validar (base preparada) |
| RF-VDI-04 | Reserva transacional, cota por usuário, recusa/espera, idempotência (8.3.1 item 5) | M | T-VDI-02 (automatizado) | Implementado |
| RF-VDI-05 | Prontidão antes de liberar dados de conexão (8.3.1 item 7) | M | Conexão só em “Disponível” com RDP aberto | Implementado |
| RF-VDI-06 | Estados mínimos, transições e reconciliação após reinício (8.3.1 item 8) | M | T-VDI-03 (automatizado + roteiro real) | Implementado — validar (T-VDI-03 real) |
| RF-VDI-07 | Autorização por proprietário e perfil (8.3, p.7) | M | T-VDI-04 | Implementado |
| RF-VDI-08 | Medições: prontidão, CPU/RAM/disco do host, perfis distintos (8.3.1 item 10) | M | [medições](evidencias/laboratorio/medicoes.md) | Pendente de execução |
| RF-NTP-01 | Fontes e clientes, ações, versões, auditoria (8.4 item 6, p.9) | M | Fontes: `finalizacao/etapa-1/chrony-painel.json`; clientes (allow/deny → efeito no Ubuntu): [ntp-clientes](evidencias/ntp-clientes/README.md) | Implementado e validado (15/12) |
| RF-NTP-02 | Experimento: hipótese, carga controlada, métricas, comparação e limites (8.5, p.10) | M | [experimento](ntp/experimento.md), [ntp-carga](evidencias/ntp-carga/README.md) | Executado (cenários A–E, 13/12); H1 rejeitada parcialmente (RTT p95) |

## Não funcionais

| ID | Requisito | Prior. | Critério | Situação |
|---|---|---|---|---|
| RNF-SEG-01 | HTTPS no painel e na comunicação com o agente (7.1) | M | TLS ≥ 1.2, CA interna, pinning opcional | Implementado |
| RNF-SEG-02 | Senhas com bcrypt, limite de tentativas, expiração (7.1) | M | 10 tentativas/15 min por origem | Implementado |
| RNF-SEG-03 | Conta técnica de privilégio mínimo (6, 7.1) | M | `console-n2` sem shell, sudoers mínimo | Implementado — aplicar no Debian |
| RNF-SEG-04 | Listas permitidas, argumentos separados, sem shell (7.2) | M | `execFile`/auxiliares com JSON por stdin | Implementado |
| RNF-SEG-05 | Segredos fora do Git, do frontend e dos logs (7.1, 10) | M | [segredos](seguranca/segredos.md) | Implementado |
| RNF-OPS-01 | Reprodução a partir de clone limpo (9.4, 9.5) | M | [implantação](implantacao.md) | Implementado — evidência de reprodução pendente |
| RNF-DISP-01 | Falta de comunicação ≠ serviço parado (5) | M | Estado “desconhecido” e aviso de dados desatualizados | Implementado |
