# Console N2: console integrado e serviços de rede

Console web para operar, monitorar e auditar os serviços de um servidor Debian de laboratório, com DNS, DHCP,
laboratório virtual sob demanda e sincronização de tempo (Chrony) integrados. Projeto final de Redes de
Computadores II / Engenharia de Software, IFCE Campus Acopiara, Prof. Dr. Matias Romário Pinheiro dos Santos.

| Campo | Valor |
|---|---|
| Responsável | Ítalo Renan Ferreira de Queiroz |
| Repositório | https://github.com/1tal0/console-redes |
| Versão de avaliação | tag anotada `entrega-final-n2`; hash, conferência e limitações no [pacote de entrega](docs/ENTREGA.md) |
| Versão implantada | `/opt/console-n2/VERSAO` no Debian (commit e tag de cada implantação) |

## Documentação acadêmica e técnica oficial
Documento consolidado do projeto, em LaTeX (abnTeX2) e PDF, com contexto, evolução desde a N1.1, requisitos,
arquitetura, implementação, segurança, testes, experimentos, auditorias e limitações:

- **PDF:** [docs/documentacao-oficial/Console-N2-Documentacao-Oficial.pdf](docs/documentacao-oficial/Console-N2-Documentacao-Oficial.pdf)
- **Diretório e instruções de compilação:** [docs/documentacao-oficial/](docs/documentacao-oficial/README.md)
- **Código-fonte LaTeX:** [docs/documentacao-oficial/main.tex](docs/documentacao-oficial/main.tex)
- **Inventário de evidências:** [docs/documentacao-oficial/evidencias/inventario.csv](docs/documentacao-oficial/evidencias/inventario.csv)
- **Relatório de verificação:** [docs/documentacao-oficial/RELATORIO-VERIFICACAO.md](docs/documentacao-oficial/RELATORIO-VERIFICACAO.md)

A documentação em Markdown de `docs/` continua disponível como documentação técnica e operacional complementar.

## Apresentação final
Quatro slides (16:9, cerca de 7min30s): evolução do projeto, tecnologias e arquitetura, infraestrutura de rede e
protocolos, automação, segurança e resultados.

- **PDF:** [docs/apresentacao-final/Console-N2-Apresentacao-Final.pdf](docs/apresentacao-final/Console-N2-Apresentacao-Final.pdf)
- **PowerPoint editável:** [docs/apresentacao-final/Console-N2-Apresentacao-Final.pptx](docs/apresentacao-final/Console-N2-Apresentacao-Final.pptx)
- **Diretório, fontes e regeneração:** [docs/apresentacao-final/](docs/apresentacao-final/README.md)

## Problema
Serviços de arquivos, correio e acesso remoto eram operados por comandos manuais, sem rastreabilidade. O console
permite que usuários autorizados operem esses serviços com efeito verificável, acompanhem a saúde, consultem
evidências e rastreiem alterações ([visão](docs/00-visao.md)).

## Funcionalidades
- **Base N1 preservada:**
  - Apache: estado, HTTP e arquivos publicados;
  - FTP: upload e download por FTP com SHA-256 e limite de conexões;
  - correio: Postfix e Dovecot separados, fila, envio SMTP, leitura IMAP, cópia em Enviados e caixas atribuídas;
  - SSH: chave, host verificado, MaxAuthTries com nova conexão confirmada.
- **Operação segura (seção 6):** operações registradas antes da execução, `Idempotency-Key`, bloqueio por recurso,
  resultado desconhecido em timeout e reconciliação; estados ativo/inativo/falha/desconhecido e saúde por protocolo.
- **Interface:** visão geral, **Servidores** (Debian selecionado e host do laboratório), serviços com abas Resumo,
  Operações, Configurações e Logs, auditoria e usuários; atualização a cada 5 s; dados desatualizados após 3 ciclos;
  confirmação antes de toda alteração.
- **Incremento 1, DNS (BIND 9):** zona `empresa.test` e reversa, CRUD de registros, versões e restauração.
- **Incremento 2, DHCP (Kea):** faixa .100–.150, reservas, concessões reais, validação e restauração.
- **Incremento 3, laboratório virtual:**
  - catálogo versionado (base **v1.3.0**) e 3 perfis;
  - cotas e reserva transacional;
  - clonagem automática com identidade própria (inclusive DHCP), prontidão RDP, estados e reconciliação;
  - autorização por proprietário e logs operacionais do agente no painel.
- **Incremento 4, Chrony (categoria 6):** fontes e clientes, ações operacionais, experimento de indisponibilidade e
  carga.
- **Segurança e auditoria:**
  - HTTPS e sessões com expiração;
  - RBAC por ação e recurso;
  - trilha somente inserção com `correlation_id` e diferenças sanitizadas;
  - conta técnica de privilégio mínimo;
  - serviços sem TLS restritos à rede interna.

## Arquitetura resumida
```
Ubuntu (navegador) ──HTTPS 3443──▶ Debian 192.168.100.10: API Express + SQLite + executor ──sudo restrito──▶ auxiliares root ▶ serviços
                                         │
                                         └──HTTPS 4443 (host-only, token, CA, fixação)──▶ host Windows: vdi-agent ▶ VirtualBox ▶ LAB-* (base v1.3.0)
```
Detalhes: [arquitetura](docs/05-arquitetura.md), [infraestrutura e portas](docs/04-infraestrutura.md), [ADRs](docs/adr/).

## Execução rápida
```bash
git clone https://github.com/1tal0/console-redes.git && cd console-redes && git checkout entrega-final-n2
npm --prefix backend ci && npm --prefix frontend ci && npm --prefix frontend run build
npm --prefix backend test                         # 17 testes automatizados
```
- Primeira implantação no Debian e agente no host: [docs/implantacao.md](docs/implantacao.md).
- Atualização sem perda de dados: `sudo bash infra/atualizar-console.sh --simular`, depois
  `sudo bash infra/atualizar-console.sh`.

## Testes
- **Automatizados:** `npm --prefix backend test` (17), `node --test frontend/test/*.mjs` (1),
  `python3 -I tests/unit/test_ntp_helper.py`, `python3 -I tests/unit/test_lab_firstboot.py` (7).
- **Reais:** roteiros em `tests/e2e/`. Plano, resultados e evidências: [docs/testes.md](docs/testes.md).

## Documentação
| Tema | Documento |
|---|---|
| Visão, requisitos, casos de uso, rastreabilidade | [00](docs/00-visao.md) · [01](docs/01-requisitos.md) · [02](docs/02-casos-de-uso.md) · [03](docs/03-rastreabilidade.md) |
| Infraestrutura e VMs | [04-infraestrutura](docs/04-infraestrutura.md) |
| Arquitetura, dados, API, permissões | [05](docs/05-arquitetura.md) · [06](docs/06-modelo-de-dados.md) · [07](docs/07-api.md) · [08](docs/08-permissoes.md) |
| Auditoria, segredos e sessão, recuperação | [auditoria](docs/auditoria.md) · [segredos](docs/seguranca/segredos.md) · [recuperação](docs/recuperacao.md) |
| Implementação e laboratório | [09-implementacao](docs/09-implementacao.md) · [agente](docs/laboratorio/agente.md) · [capacidade](docs/laboratorio/capacidade.md) · [política de dados](docs/laboratorio/politica-dados.md) · [imagem-base](infra/base-image/preparar-base.md) |
| Serviços | [DNS](docs/DNS_BIND9.md) · [DHCP](docs/DHCP_KEA.md) · [Chrony](docs/NTP_CHRONY.md) · [HTTPS](docs/TRANSPORTE_HTTPS.md) |
| Serviço exclusivo | [registro](docs/servico-exclusivo.md) · [experimento](docs/ntp/experimento.md) |
| Operação | [implantação](docs/implantacao.md) · [manual operacional](docs/manual-operacional.md) · [demonstração](docs/demonstracao.md) |
| Situação da entrega | [CORRECOES.md](docs/CORRECOES.md) |

## Limitações
- **Um único host físico** (≈ 2,5 GiB livres com Debian e Ubuntu ligados): até 2 instâncias do laboratório, no
  máximo 1 por usuário. Não demonstra capacidade para uma turma nem alta disponibilidade. Duas sessões testadas em
  sequência, mais uma sessão RDP real ([medições](docs/evidencias/laboratorio/medicoes.md)).
- **Agente:** roda como tarefa agendada na sessão do usuário dono das VMs (o VirtualBox é por usuário).
- **Serviços sem TLS** (FTP, SMTP, IMAP, HTTP do site): escutam só em 192.168.100.10, na rede `lab`; pela host-only,
  o Debian expõe apenas o SSH.
- **Auditoria:** a trilha não é inviolável para o administrador do sistema ou do banco.
- **Sessão:** o token fica no `localStorage`, sem CSP ([riscos residuais](docs/seguranca/segredos.md#3-segurança-do-armazenamento-no-navegador)).
- **Identidade DHCP dos clones:** a primeira concessão ainda registra o hostname da base até a renovação seguinte
  (≈ 5 min); a DUID já é própria.
