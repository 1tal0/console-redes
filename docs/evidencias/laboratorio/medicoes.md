# Medições do laboratório (8.3.1 item 10, p.8)

Preencher **somente** com valores medidos após T-VDI-01. Registrar versão (`git rev-parse HEAD`), data/hora e
condição do host (VMs ligadas). Fontes: coluna “Pronto em” do painel (`ready_seconds` = solicitação → RDP pronto),
`GET /api/lab/metrics` (agente: CPU do host amostrada a cada 5 s via `os.cpus`, memória via `os.freemem`, VMs via
`VBoxManage metrics`) e Gerenciador de Tarefas/`Get-Counter` no host para disco.

| Perfil | Rodada | Tempo até RDP pronto (s) | CPU host pico (%) | RAM livre host antes/depois (MiB) | Disco livre antes/depois (GB) | CPU/RAM medidos na VM | Observação |
|---|---|---|---|---|---|---|---|
| micro (1/1024) | 1 | Falhou antes da prontidão | — | — | — | — | Clonagem de 65 s. A leitura do marcador da VM falhou logo após a inicialização. |
| micro (1/1024) | 2 | Expirou após 600 s de espera | 88,6 | — | — | Indisponível | Concessão .100. Durante a espera, a memória livre variou de 1205 a 2360 MiB. |
| power (2/2048) | — | Pendente | — | — | — | — | Aguardando a validação da imagem preparada. |

As duas tentativas ocorreram em 13/12/2026. A segunda usou o backend `8e07a58`. A coleta posterior das métricas da VM foi alterada em `8fa1590`. [Registros das duas tentativas](T-VDI-01/README.md)

## Testes de limite
| Teste | Resultado esperado | Resultado obtido |
|---|---|---|
| Cota excedida (2ª VM do mesmo usuário) | 409 “Cota do usuário excedida” | |
| Capacidade (memória do host insuficiente) | “Aguardando memória do host…” e falha após 15 min, reserva liberada | |
| Acesso de outro usuário | 403 + evento “negado” | |
| Falha do agente (T-VDI-03) | “resultado desconhecido” → reconciliado | |

**Sessões RDP efetivamente acessadas nessas tentativas: 0.** A porta 3389 permaneceu fechada na segunda tentativa. Repetir em dois perfis sequenciais após a confirmação de primeiro boot, autenticação RDP e execução de uma tarefa no desktop. [Capacidade do host](../../laboratorio/capacidade.md)
