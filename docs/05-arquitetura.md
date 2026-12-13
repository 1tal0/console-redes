# Arquitetura (seção 9.3, p.11)

## Componentes

```mermaid
flowchart TB
  subgraph Navegador["Navegador (Ubuntu) — zona não confiável"]
    FE["Frontend React/Vite\nsessão (bearer em localStorage), polling 5 s"]
  end
  subgraph Debian["Debian-Server — zona administrativa"]
    API["API Express (HTTPS 3443)\nautenticação · autorização por ação/recurso · validação · correlação"]
    OPS["Executor de operações\n(operations / lab_tasks no SQLite)\nidempotência · bloqueio · desconhecido · reconciliação"]
    DB[("SQLite\nusuários · sessões · auditoria · versões · operações · laboratório")]
    HLP["Auxiliares privilegiados (root via sudoers mínimo)\nconsole-redes-config/dns/dhcp/ntp — JSON por stdin"]
    SVC["Serviços: apache2 · vsftpd · postfix · dovecot · ssh · named · kea · chrony"]
  end
  subgraph Host["Host físico — zona do hipervisor"]
    AG["vdi-agent (HTTPS 4443)\nlista permitida de operações · verificação de UUID/dono/marcador"]
    VB["VirtualBox (VBoxManage)"]
  end
  FE -- "HTTPS + Bearer" --> API
  API --> OPS --> DB
  API --> DB
  OPS -- "execFile sudo -n" --> HLP --> SVC
  OPS -- "systemctl (sudo -n, lista permitida)" --> SVC
  OPS -- "HTTPS + token + CA/pinning" --> AG --> VB
```

**Fronteiras de confiança:** (1) navegador → API: tudo é revalidado no backend; esconder botões não é controle;
(2) API → auxiliares root: entrada só JSON validado, sem argumentos livres, sudoers com comandos exatos;
(3) Debian → host: TLS, token, origem 192.168.56.10, operações fechadas e verificação de propriedade no próprio agente.

## Implantação

```mermaid
flowchart LR
  U["Ubuntu 25.04\nFirefox"] -->|HTTPS 3443| D
  subgraph D["Debian 13 — console-n2.service (User=console-n2)"]
    N["/usr/bin/node /opt/console-n2/backend/src/index.js"]
    S[("/var/lib/console-n2/database.sqlite")]
    E["/etc/console-n2 (backend.env, tls/, ssh/)"]
  end
  D -->|HTTPS 4443 host-only| W["Windows 11 · tarefa ConsoleN2-vdi-agent\nnode vdi-agent/server.js"]
  W --> V["VirtualBox · BASE-LINUX-v1@v1.0.0 → LAB-*"]
```

## Fluxo de uma alteração (seção 6)
1. `correlation` atribui `X-Correlation-Id`; `verifyToken` confere JWT + sessão no SQLite; `requirePermission`
   confere a ação (e o serviço) do usuário; o serviço confere o recurso (proprietário no laboratório).
2. `operationService.begin` grava `requested` com `Idempotency-Key` (repetição devolve a mesma operação) e o índice
   único por recurso impede operações concorrentes, inclusive após reinício.
3. Execução com conta técnica via `sudo -n` e auxiliar; resultado e duração gravados; estado reconsultado
   (`systemctl show`, valor efetivo, nova conexão SSH) antes de `succeeded`.
4. Timeout → `unknown`; repetição bloqueada (409) até `POST /api/operations/:id/reconcile` consultar o recurso.
   No laboratório, a reconciliação é automática a cada 5 s pelo `operationId` gravado na VM.

## Recuperação do canal SSH (seção 6, p.4)
O backend executa no próprio Debian e controla os serviços localmente (sudo restrito), **sem depender do SSH**.
Parar o SSH pelo painel não impede iniciá-lo de novo pelo painel; o SSH é usado apenas pelo módulo de operação
remota (hostname reversível e teste de nova conexão). O painel indica indisponibilidade (estado e saúde
`SSH-2.0`) e o restabelecimento. O Apache também não hospeda o console (Node serve a porta 3443).
Contingência documentada: console da VM no VirtualBox ([recuperação](recuperacao.md)).

## Latência exibida
“Latência HTTP (Apache)” = duração de um `GET http://192.168.100.10/` feito pelo backend, por ciclo de 5 s; não é
a latência do navegador nem de toda a aplicação. A saúde por serviço mostra o tempo do teste de protocolo.

Decisões: [ADR-001](adr/ADR-001-comunicacao-remota.md), [ADR-002](adr/ADR-002-dns-dhcp.md),
[ADR-003](adr/ADR-003-provisionamento-vms.md), [ADR-004](adr/ADR-004-servico-exclusivo-chrony.md).
