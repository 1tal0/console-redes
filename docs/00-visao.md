# Visão do produto — Console N2

## Problema
A empresa (cenário do enunciado, seção 1) opera arquivos (FTP/Apache), correio (Postfix/Dovecot) e acesso remoto (OpenSSH)
por comandos manuais e conhecimento concentrado. Falta rastreabilidade de quem alterou o quê, e não há meio padronizado
de oferecer nomes internos, endereçamento automático, desktops de laboratório e hora confiável.

## Público-alvo
- **Administrador**: gerencia usuários, configurações e todos os serviços.
- **Operador**: executa operações explicitamente atribuídas (por ação e serviço) e usa o laboratório virtual.
- **Leitor**: acompanha métricas e logs autorizados.
- Cenário de aplicação: laboratório do IFCE Campus Acopiara (seção 8.3) — estações leves acessando desktops em um servidor.

## Objetivos
1. Operar os serviços por um console web único, com efeito verificável no servidor real.
2. Garantir autorização no backend e no executor, auditoria persistente e recuperação de falhas.
3. Acrescentar DNS, DHCP, laboratório virtual sob demanda e o serviço exclusivo (sincronização de tempo com Chrony).

## Escopo
| Incluído | Fora do escopo (limitações declaradas) |
|---|---|
| Console React + API Express em HTTPS no Debian | Publicação do console na Internet |
| Apache, vsftpd, Postfix, Dovecot, OpenSSH (base N1) | Alta disponibilidade, múltiplos hosts, migração de VMs |
| DNS (BIND 9), DHCP (Kea DHCPv4) | Acesso ao desktop pelo navegador (Guacamole é opcional) |
| Laboratório virtual (VirtualBox + vdi-agent no host Windows) | QoS de sessões, múltiplas imagens-base |
| Serviço exclusivo: sincronização de tempo (Chrony) | Testes de capacidade para uma turma inteira |

## Restrições
- Um único host físico (Windows 11, i5-1235U, 16 GB) executando Debian 13, Ubuntu 25.04 e os clones.
- Rede interna `lab` (192.168.100.0/24) sem gateway; host-only 192.168.56.0/24 apenas para backend↔agente.
- Simulações só em testes automatizados; a demonstração usa o ambiente real (seção 3).

## Funcionalidades existentes (N1/Parte 1) e incrementos finais
| Origem | Funcionalidade |
|---|---|
| Parte 1 | Login, RBAC, métricas, FTP com SHA-256, correio com cópia em Enviados, SSH reversível, logs |
| Final | Contrato de operações (seção 6), auditoria com correlação, HTTPS, sessões persistentes |
| Incremento 1 | DNS interno `empresa.test` com zona reversa, versões e restauração |
| Incremento 2 | DHCP com reservas, concessões e restauração |
| Incremento 3 | Laboratório virtual: catálogo, perfis, cotas, provisionamento automático, RDP |
| Incremento 4 | Chrony: fontes, clientes, ações operacionais e experimento de indisponibilidade/carga |

Ver [requisitos](01-requisitos.md), [casos de uso](02-casos-de-uso.md) e [rastreabilidade](03-rastreabilidade.md).
