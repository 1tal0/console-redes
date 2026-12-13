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

## Contrato
Ver [07-api.md](../07-api.md#camada-remota-vdi-agent-https19216856.14443).
