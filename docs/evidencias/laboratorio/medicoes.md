# Medições do laboratório (8.3.1 item 10, p.8) — **a executar**

Preencher **somente** com valores medidos após T-VDI-01. Registrar versão (`git rev-parse HEAD`), data/hora e
condição do host (VMs ligadas). Fontes: coluna “Pronto em” do painel (`ready_seconds` = solicitação → RDP pronto),
`GET /api/lab/metrics` (agente: CPU do host amostrada a cada 5 s via `os.cpus`, memória via `os.freemem`, VMs via
`VBoxManage metrics`) e Gerenciador de Tarefas/`Get-Counter` no host para disco.

| Perfil | Rodada | Tempo até RDP pronto (s) | CPU host pico (%) | RAM livre host antes/depois (MiB) | Disco livre antes/depois (GB) | CPU/RAM medidos na VM | Observação |
|---|---|---|---|---|---|---|---|
| micro (1/1024) | 1 | | | | | | |
| micro (1/1024) | 2 | | | | | | |
| power (2/2048) | 1 | | | | | | |

## Testes de limite
| Teste | Resultado esperado | Resultado obtido |
|---|---|---|
| Cota excedida (2ª VM do mesmo usuário) | 409 “Cota do usuário excedida” | |
| Capacidade (memória do host insuficiente) | “Aguardando memória do host…” e falha após 15 min, reserva liberada | |
| Acesso de outro usuário | 403 + evento “negado” | |
| Falha do agente (T-VDI-03) | “resultado desconhecido” → reconciliado | |

**Sessões efetivamente testadas:** ___ (o protótipo admite 1 desktop ativo com Debian e Ubuntu ligados; ver
[capacidade](../../laboratorio/capacidade.md)). Limites observados: ___.
