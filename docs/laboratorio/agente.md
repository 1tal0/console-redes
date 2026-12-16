# vdi-agent — agente do host físico (8.3.1 item 4, p.8)

## Instalação (host Windows, usuário dono das VMs, PowerShell)
1. Node.js 22 LTS e VirtualBox 7.2 instalados; `node -v` e `& "C:\Program Files\Oracle\VirtualBox\VBoxManage.exe" -v`.
2. `cd vdi-agent; npm ci --omit=dev`.
3. Certificados: `infra/emitir-certificados.ps1` gera a CA interna e o certificado do agente (SAN 192.168.56.1) em
   `%LOCALAPPDATA%\ConsoleN2\pki-private`; copie `ca.crt` (público) para o Debian (`/etc/console-n2/tls/ca.crt`).
4. Ambiente: copie `vdi-agent/.env.example` para `%LOCALAPPDATA%\ConsoleN2\pki-private\agent.env` e preencha
   `VDI_AGENT_TOKEN` (≥ 32 bytes aleatórios; o mesmo vai no `backend.env`), `AGENT_TLS_KEY/CERT`.
5. Execução persistente: `powershell -ExecutionPolicy Bypass -File vdi-agent\instalar-tarefa.ps1`.
   Logs diários em `vdi-agent\logs\agent-AAAAMMDD.log` (14 dias).
6. Impressão do certificado para fixação no backend: `(Get-PfxCertificate <agent.crt>).GetCertHashString('SHA256')`
   → `VDI_AGENT_CERT_SHA256`.

## Garantias
- Só escuta em `BIND_HOST` (192.168.56.1, host-only) e só aceita a origem `ALLOWED_CLIENT_IP` (192.168.56.10).
- Token comparado em tempo constante; TLS ≥ 1.2; corpo ≤ 16 kB; `execFile` com argumentos separados e timeout.
- Opera apenas VMs `LAB-*` com `/Lab/ManagedBy=console-n2`; exige UUID e proprietário iguais (ou a mesma
  operação para limpeza parcial); recusa qualquer imagem do catálogo como alvo.
- Clonagem só a partir das imagens/snapshots do catálogo; CPU/RAM só nas combinações dos perfis.
- Lock por instância: chamadas concorrentes para a mesma VM recebem 409.

## Logs operacionais (A15-PEND-004; seções 8.3.1 item 4 e 8.5)
O agente registra cada operação executada, recusada ou com falha em `logs\operacoes-AAAAMMDD[-N].jsonl` (UTF-8, uma
linha JSON por registro), no diretório do agente (`%LOCALAPPDATA%\ConsoleN2\agent-runtime\logs`, ajustável por
`AGENT_LOG_DIR`). A saída do processo (inicializações e erros internos) vai para `agent-AAAAMMDD-HHmmss.log`, um arquivo por início, com retenção dos 14 mais recentes. Assim, um novo início nunca disputa o arquivo ainda aberto pelo PowerShell da execução anterior.

| Campo | Conteúdo |
|---|---|
| `id`, `ts` | instante UTC + sequência (ordem e cursor de paginação) |
| `action` | clonar, configurar, iniciar, desligar, excluir, limpar recurso parcial, limpar clone parcial, remover credencial temporária, reconciliar, consultar estado (só na reconciliação), inventariar/coletar métricas (só falhas), requisição recusada (origem ou token) |
| `purpose` | motivo informado pelo backend: provisionar, prontidao, iniciar, desligar, excluir, limpeza-parcial, reconciliar |
| `operationId`, `correlationId` | da tarefa do console (`lab_tasks`) e da requisição que a originou: ligam log, histórico e auditoria |
| `vm`, `uuid`, `state` | instância `LAB-*`, UUID do VirtualBox e estado resultante |
| `outcome`, `status`, `errorCode`, `durationMs` | sucesso, recusado (4xx) ou falha (5xx); código; duração real medida no agente |
| `message` | mensagem do erro saneada (sem `Bearer`, `password=`, a credencial do pedido; uma linha; ≤ 300 caracteres) |

Nunca são gravados cabeçalhos, corpo dos pedidos, token do agente, senhas, chaves ou a credencial do desktop. As
consultas de estado repetidas (prontidão, confirmação de desligamento) só entram quando mudam algo ou na reconciliação.
**Rotação e retenção:** troca diária e ao atingir `AGENT_LOG_MAX_BYTES` (padrão 5 MiB, sufixo `-N`), mantendo os
`AGENT_LOG_RETENTION_FILES` arquivos mais recentes (padrão 14).
**Consulta:** `GET /api/agent/logs` (token; filtros `operationId`, `vm` = nome ou UUID, `action`, `outcome`; cursor
`before`; `limit` 1–200), sempre sobre os arquivos do diretório configurado — o cliente não informa arquivo nem caminho.
No painel: Laboratório → **Logs** (o navegador fala só com o backend, `GET /api/lab/logs`).

Separação dos registros: **auditoria** = ações dos usuários e decisões de autorização (banco do console); **histórico e
transições** = ciclo de vida das instâncias (banco do console); **logs do agente** = execução no host (este arquivo).

## Contrato
Ver [07-api.md](../07-api.md#camada-remota-vdi-agent-https1921685614443).
