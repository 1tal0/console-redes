# Registro do serviço exclusivo (seção 8.4, p.9; seção 14 item 3, p.16)

| Campo | Registro |
|---|---|
| Responsável | Ítalo Renan Ferreira de Queiroz |
| Categoria | **6 — Sincronização de tempo** (exclusividade por função) |
| Software | chrony (servidor no Debian, cliente no Ubuntu e nos desktops do laboratório) |
| Problema | Relógios divergentes invalidam auditoria, correlação de logs, validade de certificados/sessões e tokens; o laboratório precisa de hora interna mesmo sem Internet |
| Operações do console | consultar estado (tracking, fontes, atividade, clientes, logs); adicionar/remover fontes `server/pool`; autorizar/negar clientes (`allow/deny` na rede `lab`); `makestep`, `burst`, simular indisponibilidade (`offline`) e recuperar (`online`+`burst`); histórico com restauração; exportar CSV |
| Recursos | Chrony no Debian (UDP 123 em 192.168.100.10), auxiliar `/usr/local/sbin/console-redes-ntp`, sudoers mínimo, cliente chrony no Ubuntu |
| Testes | T-EXT-01 (operação → efeito no Ubuntu: fonte selecionada `^* 192.168.100.10`), T-EXT-02 (indisponibilidade/recuperação), regras de clientes (remover `allow` → Ubuntu perde a fonte; restaurar → recupera), `tests/unit/test_ntp_helper.py`, experimento com carga ([ntp/experimento.md](ntp/experimento.md)) |
| Validação do professor | **Comprovada:** em 23/11/2026, às 11:51, o desenvolvedor informou ao professor Matias pelo WhatsApp "Incremento 4: Opção 6 - Sincronização de tempo" (e que também comentou no Classroom), e o professor respondeu "Certo" às 11:51. [Captura](evidencias/servico-exclusivo/aprovacao-whatsapp-20261123.png), anexada em 16/12/2026, com a foto de perfil coberta e sem número de telefone. O comentário no Classroom não foi anexado. |

## Utilidade empresarial
Uma fonte de hora interna e monitorada mantém consistentes os registros de auditoria do console, os logs de
todos os servidores e a validade de certificados e sessões, mesmo quando o acesso à Internet falha (contingência
`local stratum 10`). O console permite que a equipe verifique a sincronização, autorize sub-redes clientes e
recupere a sincronização sem acesso ao terminal, com cada ação auditada.
