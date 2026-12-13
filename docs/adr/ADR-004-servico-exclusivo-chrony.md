# ADR-004 — Serviço exclusivo: sincronização de tempo com Chrony

**Status:** aceito; categoria 6 do enunciado (seção 8.4, p.9). Registro e validação: [servico-exclusivo.md](../servico-exclusivo.md).

## Contexto
Escolher um serviço de rede adicional, exclusivo por função na turma, com operações no console e experimento
técnico (seção 8.5).

## Alternativas
1. ntpd (NTP clássico), 2. systemd-timesyncd (somente cliente), 3. **chrony** (cliente e servidor),
4. outra categoria (ex.: coleta de eventos).

## Escolha
Chrony como servidor NTP no Debian para a rede `lab` e como cliente no Ubuntu/clones.

## Justificativa
- Chrony é servidor e cliente, recupera rápido após indisponibilidade (`burst`), expõe `tracking`, `sources`,
  `clients`, `activity` e `serverstats` para medição, e valida configuração com `chronyd -p`.
- timesyncd não serve clientes; ntpd tem convergência mais lenta e menos telemetria.
- Hora consistente é pré-requisito de auditoria, Kerberos/TLS e correlação de logs na empresa.

## Consequências
- O console administra fontes e regras de clientes no arquivo principal; linhas com opções extras são
  preservadas e só editadas no Debian.
- O experimento mede o Debian (painel) e o Ubuntu (cliente) separadamente; resolução limitada ao intervalo de coleta.
