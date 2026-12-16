# Pacote de entrega: Console N2 (seções 9.5, 10 e 14)

## Identificação da versão
| Campo | Valor |
|---|---|
| Projeto | Console N2: console integrado e serviços de rede (IFCE Campus Acopiara, Redes de Computadores II) |
| Repositório | https://github.com/1tal0/console-redes |
| Branch | `main` |
| Tag de avaliação | `entrega-final-n2` (tag anotada) |
| Commit da tag | registrado depois da criação da tag, em [Registro da tag](#registro-da-tag) (um commit não pode conter o próprio hash). Para conferir: `git rev-parse "entrega-final-n2^{commit}"` |
| Data da versão | 16/12/2026 |
| Imagem-base do laboratório | `BASE-LINUX-v1`, snapshot **v1.3.0**, SHA-256 do disco `483A9CE110D51D4A9870E518A702A1F47FC0C3F2BD59BD613F0AFFB9FE384166` ([catálogo](../infra/base-image/catalogo.json), [PEND-005](evidencias/laboratorio/pend-005/README.md)) |
| Agente do laboratório | `vdi-agent` 2.1.0 (tarefa agendada `ConsoleN2-vdi-agent` no host) |
| Implantação | Debian-Server 192.168.100.10, `/opt/console-n2`, unidade `console-n2`. O commit implantado fica em `/opt/console-n2/VERSAO`, gravado por [`infra/atualizar-console.sh`](implantacao.md) |

## Como conferir a equivalência
```bash
git ls-remote origin "refs/tags/entrega-final-n2^{}"   # commit apontado pela tag no remoto
git rev-parse "entrega-final-n2^{commit}"              # o mesmo commit no clone local
cat /opt/console-n2/VERSAO                             # no Debian: commit= deve ser igual
```
O script de atualização também compara o conteúdo de `/opt/console-n2` com o commit (verificação NV-06). Os
auxiliares, o sudoers e a unidade são comparados por SHA-256 com `infra/`
([validação final, NV-E](evidencias/validacao-final/README.md#nv-e-privilégios-da-conta-técnica)).

## Documentação
- **Visão geral, instalação e limitações:** [README](../README.md).
- **Requisitos e rastreabilidade:** [requisitos](01-requisitos.md), [casos de uso](02-casos-de-uso.md),
  [rastreabilidade](03-rastreabilidade.md).
- **Infraestrutura e implantação:** [infraestrutura](04-infraestrutura.md), [implantação](implantacao.md),
  [arquitetura](DIAGRAMA_ARQUITETURA.md).
- **API, permissões e segurança:** [API](07-api.md), [permissões](08-permissoes.md),
  [segredos e sessões](seguranca/segredos.md), [transporte HTTPS](TRANSPORTE_HTTPS.md).
- **Serviço exclusivo (Chrony):** [registro e aprovação](servico-exclusivo.md), [NTP](NTP_CHRONY.md),
  [experimento](ntp/experimento.md).
- **Laboratório virtual:** [agente](laboratorio/agente.md), [preparação da base](../infra/base-image/preparar-base.md).
- **Testes e correções:** [testes](testes.md), [histórico de correções e pendências](CORRECOES.md).

## Demonstração
[Roteiro de 10 minutos, contingências e checklist do dia](demonstracao.md), com tempos medidos no
[ensaio técnico](evidencias/demonstracao/ensaio-20261215.md).

## Evidências principais
| Tema | Evidência |
|---|---|
| Validação final NV-A a NV-E (16/12) | [validacao-final](evidencias/validacao-final/README.md) |
| Atualização sem perda de dados | [PEND-001](evidencias/implantacao/pend-001/README.md) |
| Isolamento dos serviços de rede | [PEND-002](evidencias/seguranca/pend-002/README.md) |
| Página Servidores | [console-servidores](evidencias/console-servidores/README.md) |
| Logs do laboratório | [PEND-004](evidencias/laboratorio/pend-004/README.md) |
| Identidade DHCP dos clones, base v1.3.0 | [PEND-005](evidencias/laboratorio/pend-005/README.md) |
| Correio e SSH pelo painel | [RF-MAIL-02 e RF-SSH-02](evidencias/base/rf-mail-02-rf-ssh-02.md) |
| Experimento NTP com carga (A–E) | [ntp-carga](evidencias/ntp-carga/README.md) |
| Aprovação do serviço exclusivo | [captura](evidencias/servico-exclusivo/aprovacao-whatsapp-20261123.png) |

## Limitações reais desta versão
- **Expiração por inatividade:** validada no servidor (401 após 30 min sem atividade). A volta automática da
  interface à tela de login não foi observada ao vivo: nas duas tentativas, a sessão foi renovada por uso da VM.
- **Agente indisponível:** além do aviso correto do laboratório, aparece uma notificação de perda de comunicação com o
  console (observação O1 da validação final; não corrigida).
- **Leitor na tela OpenSSH:** o backend permite a leitura (`ssh.read`), mas a tela não mostra os dados ao leitor.
- **Escala:** no máximo 2 VMs de laboratório no total e 1 por usuário; não há alta disponibilidade.
- **Identidade DHCP dos clones:** a primeira concessão registra o hostname da base até a renovação seguinte (≈ 5 min).
- **Sessão no navegador:** token no `localStorage`, sem CSP ([riscos residuais](seguranca/segredos.md)).
- **Auditoria:** a trilha não é inviolável para o administrador do sistema ou do banco.
- **Ensaio da apresentação:** os tempos do sistema foram medidos; a duração da fala ainda depende de um ensaio com
  cronômetro.
- **Acesso ao repositório:** a leitura anônima foi conferida; isso não comprova outras condições de acesso que o
  professor venha a exigir.

## Registro da tag
Registro feito em 16/12/2026 em um commit **posterior** à tag, só de documentação. Esse commit não foi implantado e
não muda o código avaliado.

| Item | Valor |
|---|---|
| Commit da tag `entrega-final-n2` | `0388f7b517f023883f0a6ccb2e3a7bd59dadb1cd` |
| Objeto da tag anotada | `4c2cef8df48de5a95e0da1ff1096160ab75e9d9e` |
| Publicação | 16/12/2026, `git push origin HEAD:main entrega-final-n2`, sem force e sem reescrever o histórico |
| Implantação | `/opt/console-n2/VERSAO`: `commit=0388f7b517f023883f0a6ccb2e3a7bd59dadb1cd`, `tag=entrega-final-n2`, `implantado_em=2026-12-16T11:40:30Z`, backup `/var/backups/console-n2/pre-0388f7b-20261216084000` |

**Verificações (16/12/2026):**
- **Remoto:** `git ls-remote origin "refs/tags/entrega-final-n2^{}"` devolveu `0388f7b517f023883f0a6ccb2e3a7bd59dadb1cd`, o mesmo commit de
  `refs/heads/main` naquele momento e do `VERSAO`.
- **Acesso anônimo:** o mesmo `ls-remote` sem credenciais deu o mesmo commit. Responderam 200, sem login, a árvore da
  tag, o `docs/ENTREGA.md`, a evidência da validação final e a captura da aprovação. Isso não comprova outras
  condições de acesso que o professor venha a exigir.
- **Implantação:** `atualizar-console.sh` com NV-06 igual ao commit. O banco ficou íntegro, com 10 usuários e 18
  instâncias, e nenhum evento da auditoria foi perdido. Os 9 serviços estavam ativos.
- **Auxiliares, sudoers, unidade e agente:** SHA-256 iguais aos do repositório. O agente 2.1.0 estava em execução.
- **Testes:** backend 17/17, frontend 3/3 com build ok, `test_lab_firstboot` 7/7 e `test_ntp_helper` 8/8.
- **API como admin:** DNS, DHCP, NTP, serviços, operações, auditoria, métricas e laboratório responderam 200. A base
  v1.3.0 estava registrada e desligada, com capacidade 0/2. Depois do logout, o token recebeu 401.
