# Console N2 — console integrado e serviços de rede

Console web para operar, monitorar e auditar os serviços de um servidor Debian de laboratório, com DNS, DHCP,
laboratório virtual sob demanda e sincronização de tempo (Chrony) integrados. Projeto final de Redes de
Computadores II / Engenharia de Software — IFCE Campus Acopiara — Prof. Dr. Matias Romário Pinheiro dos Santos.

| Campo | Valor |
|---|---|
| Responsável | Ítalo Renan Ferreira de Queiroz |
| Repositório | https://github.com/1tal0/console-redes |
| Versão de avaliação | tag `entrega-final-n2` — hash registrado em [docs/CORRECOES.md](docs/CORRECOES.md) ao criar a tag |

## Problema
Serviços de arquivos, correio e acesso remoto operados por comandos manuais, sem rastreabilidade. O console
permite que usuários autorizados operem esses serviços com efeito verificável, acompanhem a saúde, consultem
evidências e rastreiem alterações ([visão](docs/00-visao.md)).

## Funcionalidades
- **Base N1 preservada:** Apache (estado, HTTP, arquivos publicados), FTP (upload/download por FTP com SHA-256,
  limite de conexões), correio (Postfix e Dovecot separados, fila, envio SMTP, leitura IMAP, cópia em Enviados,
  caixas atribuídas), SSH (chave, host verificado, MaxAuthTries com nova conexão confirmada).
- **Operação segura (seção 6):** operações registradas antes da execução, `Idempotency-Key`, bloqueio por recurso,
  resultado desconhecido em timeout e reconciliação; estados ativo/inativo/falha/desconhecido e saúde por protocolo.
- **Incremento 1 — DNS (BIND 9):** zona `empresa.test` e reversa, CRUD de registros, versões e restauração.
- **Incremento 2 — DHCP (Kea):** faixa .100–.150, reservas, concessões reais, validação e restauração.
- **Incremento 3 — Laboratório virtual:** catálogo versionado, 3 perfis, cotas, reserva transacional, clonagem
  automática com identidade própria, prontidão RDP, estados e reconciliação, autorização por proprietário.
- **Incremento 4 — Chrony (categoria 6):** fontes e clientes, ações operacionais, experimento de indisponibilidade e carga.
- **Segurança e auditoria:** HTTPS, sessões com expiração, RBAC por ação/recurso, trilha somente inserção com
  `correlation_id` e diferenças sanitizadas, conta técnica de privilégio mínimo.

## Arquitetura resumida
```
Ubuntu (navegador) ──HTTPS 3443──▶ Debian: API Express + SQLite + executor ──sudo restrito──▶ auxiliares root ▶ serviços
                                         │
                                         └──HTTPS 4443 (host-only, token, CA)──▶ host Windows: vdi-agent ▶ VirtualBox ▶ LAB-*
```
Detalhes: [arquitetura](docs/05-arquitetura.md), [infraestrutura](docs/04-infraestrutura.md), [ADRs](docs/adr/).

## Execução rápida
```bash
git clone https://github.com/1tal0/console-redes.git && cd console-redes && git checkout entrega-final-n2
npm --prefix backend ci && npm --prefix frontend ci && npm --prefix frontend run build
npm --prefix backend test                         # 10 testes automatizados
```
Implantação no Debian (conta técnica, segredos, unidade systemd) e no host (agente): [docs/implantacao.md](docs/implantacao.md).

## Testes
Automatizados: `npm --prefix backend test`, `node --test frontend/test/*.mjs`, `python3 -I tests/unit/test_ntp_helper.py`.
Reais: `tests/e2e/`. Plano e resultados: [docs/testes.md](docs/testes.md).

## Documentação
| Tema | Documento |
|---|---|
| Visão, requisitos, casos de uso, rastreabilidade | [00](docs/00-visao.md) · [01](docs/01-requisitos.md) · [02](docs/02-casos-de-uso.md) · [03](docs/03-rastreabilidade.md) |
| Infraestrutura e VMs | [04-infraestrutura](docs/04-infraestrutura.md) |
| Arquitetura, dados, API, permissões | [05](docs/05-arquitetura.md) · [06](docs/06-modelo-de-dados.md) · [07](docs/07-api.md) · [08](docs/08-permissoes.md) |
| Auditoria, segredos, recuperação | [auditoria](docs/auditoria.md) · [segredos](docs/seguranca/segredos.md) · [recuperação](docs/recuperacao.md) |
| Implementação e laboratório | [09-implementacao](docs/09-implementacao.md) · [agente](docs/laboratorio/agente.md) · [capacidade](docs/laboratorio/capacidade.md) · [política de dados](docs/laboratorio/politica-dados.md) · [imagem-base](infra/base-image/preparar-base.md) |
| Serviços | [DNS](docs/DNS_BIND9.md) · [DHCP](docs/DHCP_KEA.md) · [Chrony](docs/NTP_CHRONY.md) · [HTTPS](docs/TRANSPORTE_HTTPS.md) |
| Serviço exclusivo | [registro](docs/servico-exclusivo.md) · [experimento](docs/ntp/experimento.md) |
| Operação | [implantação](docs/implantacao.md) · [manual operacional](docs/manual-operacional.md) · [demonstração](docs/demonstracao.md) |
| Situação da entrega | [CORRECOES.md](docs/CORRECOES.md) |

## Limitações
- Um único host físico; ≈ 2,5 GiB livres com Debian e Ubuntu ligados → **um** desktop ativo por vez; não
  demonstra capacidade para uma turma nem alta disponibilidade.
- O agente roda como tarefa agendada na sessão do usuário dono das VMs (o VirtualBox é por usuário).
- Serviços legados sem TLS (FTP, SMTP, IMAP, HTTP do site) escutam só em 192.168.100.10, na rede interna `lab`; na
  rede administrativa host-only, o Debian expõe apenas o SSH ([exposição por interface](docs/04-infraestrutura.md#exposição-por-interface-do-debian-pend-002-conferida-em-15122026)).
- A trilha de auditoria não é inviolável para o administrador do sistema ou do banco.
- Itens ainda dependentes de execução no ambiente real (T-VDI-01/03/04 reais, medições do laboratório, experimento
  NTP com carga, conta técnica aplicada no Debian, registro do professor anexado) estão listados em
  [CORRECOES.md](docs/CORRECOES.md).
