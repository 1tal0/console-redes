# Plano e resultados de testes (seção 9.5, p.12)

A suíte formal da seção 11 é optativa para a turma; os testes abaixo comprovam os requisitos obrigatórios.
Simulações (VBoxManage ou `execFile` falsos) só existem nos testes automatizados e **não** contam como evidência real.

## Automatizados: executados em 15/12/2026 sobre a árvore de `be625b9`
Comando: `npm --prefix backend test && node --test frontend/test/*.mjs && python3 -I tests/unit/test_ntp_helper.py && python3 -I tests/unit/test_lab_firstboot.py`.

| Suíte | Resultado | Cobre |
|---|---|---|
| `backend/test/*.test.js` | **17/17** | T-SEG; T-VDI-01/02/03/04 (agente real com VBox simulado; concorrência 5 × 2); T-OPS (idempotência, concorrência, desconhecido, reconciliação); recuperação de configuração; logs (filtros, cursor, erros); auditoria das leituras automáticas; `/api/servers`; logs do agente (ciclo, filtros, paginação, proprietário, segredos, rotação) |
| `frontend/test/service-poll.test.mjs` | **1/1** | polling e mescla de histórico |
| `tests/unit/test_ntp_helper.py` | **ok** (8 verificações) | validação de regras `allow`/`deny` e fontes do auxiliar NTP |
| `tests/unit/test_lab_firstboot.py` | **7/7** | firstboot sem impasse; identidade DHCP antes da rede, uma vez, sem `sleep` |

Histórico: em 13/12/2026, no clone limpo de `4cf22ca`, a suíte do backend tinha 10/10 testes
([reprodução limpa](evidencias/implantacao/reproducao-limpa.md)); os 7 testes seguintes vieram das correções da
auditoria de 15/12.

## Reais no ambiente: executados
Cada evidência registra versão, máquina, ação e resultado.

| ID | Data | Evidência | Resultado |
|---|---|---|---|
| T-DNS-01/02 | 04/12 (reconferido em 13 e 15/12) | [prioridade-2](evidencias/prioridade-2/README.md), [NV-02](evidencias/dns-dhcp/README.md), [PEND-002](evidencias/seguranca/pend-002/README.md) | criação, alteração, duplicado e inválido recusados, exclusão, restauração; resolução pelo Ubuntu; NXDOMAIN |
| T-DHCP-01/02 | 04–09/12 (reconferido em 13/12) | [prioridade-1](evidencias/prioridade-1/README.md), [prioridade-2](evidencias/prioridade-2/README.md) | concessão dinâmica, reserva, conflito, exclusão, restauração, renovação |
| T-EXT-01/02 | 04/12 e 13/12 | [prioridade-2](evidencias/prioridade-2/README.md), [ntp-carga](evidencias/ntp-carga/README.md) | indisponibilidade e recuperação da fonte; cenários A–E com carga |
| NTP clientes | 15/12 | [ntp-clientes](evidencias/ntp-clientes/README.md) | `deny` pelo painel → o Ubuntu perde a fonte; restauração → recupera |
| T-BASE / NV-07 | 13–14/12 | [T-BASE](evidencias/base/README.md) | FTP com hash e publicação, travessia recusada, vsftpd e SSH configurados e restaurados, correio (SMTP, IMAP, Enviados, nova sessão), restrição por caixa |
| T-VDI-01 | 13–14/12 | [T-VDI-01](evidencias/laboratorio/T-VDI-01/README.md) | perfis micro e power prontos; sessão RDP real com tarefa no desktop |
| T-VDI-02/04 | 13/12 | [T-VDI-02/04](evidencias/laboratorio/T-VDI-02-04/README.md) | cota, capacidade, idempotência e acesso de outro usuário recusados |
| T-VDI-03 | 13/12 | [T-VDI-03](evidencias/laboratorio/T-VDI-03/README.md) | queda do agente e reinício do backend durante a clonagem → reconciliado, sem duplicar |
| Medições | 14/12 | [medições](evidencias/laboratorio/medicoes.md) | prontidão em 103 s (micro) e 89 s (power); CPU e RAM do host e da VM |
| NV-03/05/06/08 | 13–14/12 | [segurança](evidencias/seguranca/README.md), [NV-06](evidencias/implantacao/nv-06.txt) | revogação (401/530), privilégios, código implantado = repositório, agente autenticado |
| Sessões e HTTPS | 12–13/12 | [etapa-2](evidencias/finalizacao/etapa-2/sessoes-isoladas.md) | expiração, logout e HTTPS confiável no Ubuntu |
| A15-PEND-001 | 15/12 | [pend-001](evidencias/implantacao/pend-001/README.md) | atualização, trava do `--migrar`, restauração e reversão (cópia isolada, 32/32); produção sem perda de dados |
| A15-PEND-002 | 15/12 | [pend-002](evidencias/seguranca/pend-002/README.md) | host-only só com SSH; serviços conferidos do Ubuntu e do Debian |
| A15-PEND-003 | 15/12 | [servidores](evidencias/console-servidores/README.md) | página e API reais nos três perfis; auditoria |
| A15-PEND-004 | 15/12 | [pend-004](evidencias/laboratorio/pend-004/README.md) | ciclo com VM descartável registrado no log do agente e correlacionado à auditoria |
| A15-PEND-005 | 15/12 | [pend-005](evidencias/laboratorio/pend-005/README.md) | base v1.3.0; dois clones com identidade DHCP própria; reinício preserva a identidade |

## Verificações reais ainda não executadas
| Item | Por quê | Roteiro mínimo |
|---|---|---|
| RF-MAIL-02: configuração do Postfix (`message_size_limit`) e do Dovecot (`mail_max_userip_connections`) | implementado, sem execução registrada | Serviços → Postfix/Dovecot → Configurações: valor fora da faixa (recusa), valor válido (aplicado e verificado), restaurar |
| RF-SSH-02: parar e iniciar o SSH pelo painel | o enunciado não exige interromper o SSH na apresentação; precisa de janela controlada | com o console da VM aberto: OpenSSH → Parar → saúde indisponível → Iniciar → `SSH-2.0` e evento de auditoria |
| Escopo por proprietário dos logs do agente com conta real | as contas fictícias `operador`/`leitor` não têm `lab.read` | operador com `lab.read` consulta `/lab/logs` e recebe só as próprias VMs (coberto por `lab-logs.test.js`) |
