# Casos de uso (seção 9.1, p.11)

## UC-DNS-01 — Criar ou alterar registro interno
- **Ator:** administrador. **Precondições:** sessão HTTPS válida; BIND ativo; auxiliar `console-redes-dns` instalado.
- **Fluxo principal:** (1) abre DNS; (2) informa nome, tipo e valor; (3) confirma com servidor e consequência;
  (4) a API valida nome/tipo/valor/duplicidade; (5) o auxiliar faz backup, incrementa o serial, valida com
  `named-checkzone`/`named-checkconf` e recarrega; (6) o painel mostra a nova versão e o resultado da consulta.
- **Falha:** valor inválido → 400 e a versão válida permanece; falha de recarga → restauração automática; timeout →
  resultado desconhecido e bloqueio até a reconciliação.
- **Resultado:** `dig` no Ubuntu retorna o valor aplicado; evento de auditoria com correlação e diferença.

## UC-DHCP-01 — Criar reserva e obter endereço
- **Ator:** administrador; cliente Ubuntu. **Precondições:** Kea apenas em enp0s8; Ubuntu em DHCP (NetworkManager).
- **Fluxo:** cria reserva MAC→IP fora da faixa dinâmica → validação (`kea-dhcp4 -t`), backup e reinício → Ubuntu
  renova (`nmcli con up enp0s3`) → concessão aparece no painel com origem “reserva”.
- **Falha:** IP de infraestrutura, MAC/IP duplicado → recusado sem alterar a configuração. Excluir reserva não revoga
  a concessão ativa (ela expira ou é renovada).
- **Resultado:** cliente com IP reservado, DNS 192.168.100.10 entregue pelo DHCP.

## UC-VDI-01 — Solicitar e usar um desktop
- **Ator:** operador com `lab.read/provision/power/delete`. **Precondições:** base com snapshot do catálogo (`v1.3.0` em 15/12/2026); agente
  disponível; cota e capacidade livres.
- **Fluxo:** escolhe perfil e validade → API reserva CPU/RAM em transação e registra a tarefa (`requestId`) →
  agente clona do snapshot, aplica CPU/RAM/MAC e identidade, inicia headless → backend obtém o IP (Kea) e testa
  RDP 3389 → estado **Disponível** → usuário obtém dados de conexão e acessa pelo Ubuntu.
- **Falha:** cota/capacidade → 409 com motivo; memória do host insuficiente → espera até 15 min e falha com
  liberação; timeout → resultado desconhecido e reconciliação pelo `operationId` antes de repetir; falha
  confirmada → remove só o clone desta operação e libera a reserva.
- **Resultado:** VM com UUID, proprietário, hostname e credencial próprios; transições e auditoria registradas.

## UC-VDI-02 — Excluir desktop
- **Ator:** proprietário ou administrador. **Fluxo:** confirma → estado “em exclusão” → agente confere marcador,
  proprietário e UUID → `unregistervm --delete` → “excluída”, reservas liberadas.
- **Falha:** UUID/proprietário divergentes → 409 no agente; outro usuário → 403 no backend.

## UC-NTP-01 — Simular indisponibilidade da fonte e recuperar
- **Ator:** administrador ou operador com `ntp.simulate_offline`/`ntp.recover_online`.
- **Fluxo:** coleta de referência → “Simular indisponibilidade” (`chronyc offline`) → acompanha desvio/stratum →
  “Recuperar sincronização” (`online` + `burst`) → mede o tempo até nova referência → exporta CSV.
- **Falha:** Chrony não confirma (sem “200 OK”) → falha registrada; nenhuma alteração de arquivo.
- **Resultado:** desvio do Debian e do Ubuntu registrados por fase; auditoria das ações.

## UC-NTP-02 — Autorizar clientes NTP
- **Ator:** administrador. **Fluxo:** adiciona `allow 192.168.100.0/24` (ou `/32`) → validação `chronyd -p`,
  backup, reinício → Ubuntu sincroniza; removendo, o Ubuntu perde a fonte (efeito observável).
- **Falha:** sub-rede fora de 192.168.100.0/24 → 400.

## UC-AUD-01 — Consultar a trilha
- **Ator:** administrador (global) ou operador (próprias ações). Leitor → 403.
- **Fluxo:** filtra por módulo, resultado, usuário, período ou `correlationId`.
- **Resultado:** eventos imutáveis pelo painel (gatilhos `audit_no_update/audit_no_delete`).

## UC-REC-01 — Recuperar o SSH parado
- **Ator:** administrador. **Precondição:** o console não depende do SSH (controle local via sudo restrito).
- **Fluxo:** Gestão de Serviços → OpenSSH → Iniciar → verificação `systemctl show` → banner `SSH-2.0` na aba Resumo.
- **Contingência:** console da VM no VirtualBox (documentado em [recuperação](recuperacao.md)).
- **Situação:** executado no ambiente em 15/12/2026: parar → inativo, porta 22 recusada, painel respondendo; iniciar → `SSH-2.0` ([evidência](evidencias/base/rf-mail-02-rf-ssh-02.md)).

## UC-REC-02 — Retomar após queda do agente ou do backend
- **Fluxo:** tarefas `running` viram `unknown` no reinício; quando o agente volta, a reconciliação consulta a VM pelo
  `operationId` e retoma da etapa correta, sem clonar de novo (T-VDI-03).
