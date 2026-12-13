# ADR-001 — Comunicação entre console, executor e servidores

**Status:** aceito (13/12/2026).

## Contexto
O console precisa operar serviços do Debian e VMs no host físico, com autorização no backend e no executor,
sem comandos livres e sem perder o controle quando o SSH estiver parado (seções 6 e 7).

## Alternativas
1. Backend executa tudo por SSH no Debian e no host.
2. Backend local no Debian + auxiliares root com contrato JSON por stdin via sudoers restrito; agente HTTPS no host
   para o VirtualBox.
3. Mensageria externa (RabbitMQ) e workers dedicados.

## Escolha
Alternativa 2.

## Justificativa
- Parar o SSH não remove o canal de controle (requisito da seção 6, p.4).
- O sudoers lista comandos exatos; cada auxiliar valida a entrada e executa validadores dos próprios serviços.
- O VirtualBox pertence ao usuário do host; um agente com operações fechadas, TLS, token e origem restrita é
  menor e mais auditável que dar SSH ao host.
- A fila em SQLite (`operations`, `lab_tasks`) atende idempotência e reconciliação sem novo produto (o enunciado
  dispensa microserviços/mensageria).

## Consequências
- Backend e auxiliares compartilham a VM: a separação é por processo, conta e contrato.
- O agente depende da sessão do usuário dono das VMs (tarefa agendada no logon) — limitação documentada.
- O módulo SSH continua usando SSH com verificação da chave de host apenas para as operações remotas predefinidas.
