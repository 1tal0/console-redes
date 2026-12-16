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
| Validação do professor | **Declarada pelo desenvolvedor com data e canal:** aprovação da categoria 6 (sincronização de tempo, Chrony) pelo professor Matias via **WhatsApp em 23/11/2026** (informação registrada em 16/12/2026). **Comprovante não anexado:** a conversa original não foi inspecionada pela auditoria. Para tornar o registro verificável, anexar uma captura sanitizada da mensagem (sem números de telefone nem dados pessoais de terceiros) em `docs/evidencias/servico-exclusivo/`. |

## Utilidade empresarial
Uma fonte de hora interna e monitorada mantém consistentes os registros de auditoria do console, os logs de
todos os servidores e a validade de certificados e sessões, mesmo quando o acesso à Internet falha (contingência
`local stratum 10`). O console permite que a equipe verifique a sincronização, autorize sub-redes clientes e
recupere a sincronização sem acesso ao terminal, com cada ação auditada.
