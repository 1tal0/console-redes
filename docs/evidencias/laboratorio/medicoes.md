# Medições do laboratório (8.3.1 item 10, p.8)

Preencher **somente** com valores medidos após T-VDI-01. Registrar versão (`git rev-parse HEAD`), data/hora e
condição do host (VMs ligadas). Fontes: coluna “Pronto em” do painel (`ready_seconds` = solicitação → RDP pronto),
`GET /api/lab/metrics` (agente: CPU do host amostrada a cada 5 s via `os.cpus`, memória via `os.freemem`, VMs via
`VBoxManage metrics`) e Gerenciador de Tarefas/`Get-Counter` no host para disco.

| Perfil | Rodada | Tempo até RDP pronto (s) | CPU host pico (%) | RAM livre host antes/depois (MiB) | Disco livre antes/depois (GB) | CPU/RAM medidos na VM | Observação |
|---|---|---|---|---|---|---|---|
| micro (1/1024) | 1 | Falhou antes da prontidão | — | — | — | — | Clonagem de 65 s. A leitura do marcador da VM falhou logo após a inicialização. |
| micro (1/1024) | 2 | Expirou após 600 s de espera | 88,6 | — | — | Indisponível | Concessão .100. Durante a espera, a memória livre variou de 1205 a 2360 MiB. |
| micro (1/1024) | 3 | Expirou após 600 s de espera | — | — | — | — | Base v1.1.0. O primeiro boot ficou travado no `lab-firstboot` (corrigido na v1.2.0). |
| micro (1/1024) | 4 | **103** | 58,8 (média 47,4) | 2656 / 2357 (mín. 2300) | — | VM 19 % CPU, 185 MiB usados; processo VirtualBox 683 MiB | Base v1.2.0. Clonagem ≈ 23 s, boot ≈ 10 s, primeiro boot até o RDP ≈ 69 s. IP .105. |
| power (2/2048) | 1 | **89** | 63,2 (média 43,5) | 3174 / 2538 | — | VM 15 % CPU, 205 MiB usados; processo VirtualBox 744 MiB | Base v1.2.0. Clonagem ≈ 22 s, primeiro boot até o RDP ≈ 54 s. IP .106; `nproc`=2, 1973 MiB. |

As tentativas 1 e 2 ocorreram em 13/12/2026 com o backend `8e07a58`. As tentativas 3, 4 e power 1 ocorreram em 14/12/2026 (UTC), com o backend `7b12d52` no Debian e o agente `8fa1590` no host. Disco livre do host: 125,55 GB, sem variação perceptível (clones de ≈ 100 MB sobre o snapshot, removidos ao final). [Registros](T-VDI-01/README.md)

## Testes de limite
| Teste | Resultado esperado | Resultado obtido |
|---|---|---|
| Cota excedida (2ª VM do mesmo usuário) | 409 “Cota do usuário excedida” | 409 (T-VDI-02, 13/12) |
| Capacidade (memória do host insuficiente) | “Aguardando memória do host…” e falha após 15 min, reserva liberada | Não executado (o limite global de 2 VMs/3072 MiB recusou antes: 409, T-VDI-02) |
| Acesso de outro usuário | 403 + evento “negado” | 403 em 4 de 4 operações (T-VDI-04, 13/12) |
| Falha do agente (T-VDI-03) | “resultado desconhecido” → reconciliado | `unknown` → reconciliado pelo `operationId`, sem duplicar (13/12) |

**Sessões efetivamente testadas: 2, em sequência (micro e power), uma ativa por vez.** Em cada uma, a credencial entregue pelo console autenticou o proprietário (login por senha no SSH do clone, com o mesmo usuário e senha usados no RDP), o xrdp estava ativo e escutando na 3389, e os comandos executados confirmaram identidade própria. Em 14/12, uma terceira instância (micro) recebeu uma **sessão RDP real** do Ubuntu (`xfreerdp3`): o desktop XFCE abriu e uma tarefa foi executada nele. Ver T-VDI-01, tentativa 6. [Capacidade do host](../../laboratorio/capacidade.md)
