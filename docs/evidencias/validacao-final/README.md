# Validação final: NV-A a NV-E (16/12/2026)

**Versão implantada:** `726ad1b` (`/opt/console-n2/VERSAO`; desde então só houve commits de documentação). Imagem-base
v1.3.0; agente 2.1.0.
- **Executor:** o assistente, com acesso SSH temporário e sudo autorizado pelo desenvolvedor.
- **Interface:** Firefox do Ubuntu operado **somente pelo teclado**, com teclas enviadas pelo VirtualBox
  (`keyboardputscancode`) e telas capturadas por `screenshotpng`. Não houve mouse.

| ID | Requisito | Resultado |
|---|---|---|
| NV-A | Escolha do serviço exclusivo registrada e validada pelo professor (8.4, p.9; 14 item 3) | **VALIDADO** (comprovante anexado depois da validação) |
| NV-B | Parar o SSH pelo painel e recuperá-lo por mecanismo independente do SSH (5.3; 6, p.4) | **VALIDADO** |
| NV-C | Integridade e persistência do banco; coerência com o VirtualBox (7.3; 8.3.1 item 8) | **VALIDADO** |
| NV-D | Interface, estados, sessão, logout e revogação (4, p.2; 7.1) | **VALIDADO**, exceto a reação visual da interface à expiração por inatividade (**INCONCLUSIVO**) |
| NV-E | Privilégio mínimo da conta técnica (6 item 3; 7.1) | **VALIDADO** |

## NV-A: validação do serviço exclusivo
- **Procedimento:** procurei no repositório um registro de aprovação e pedi ao desenvolvedor a data, o canal e uma
  referência comprobatória.
- **Evidência:** declaração do desenvolvedor: aprovação da categoria 6 (sincronização de tempo, Chrony) pelo
  professor Matias via **WhatsApp em 23/11/2026**. Ficou registrada em [servico-exclusivo.md](../../servico-exclusivo.md).
- **Resultado na validação:** INCONCLUSIVO. Havia data e canal, mas nenhum comprovante anexado.
- **Atualização (16/12/2026):** **VALIDADO.** O desenvolvedor forneceu a captura da conversa: em 23/11/2026, às 11:51,
  enviou "Incremento 4: Opção 6 - Sincronização de tempo" e o professor Matias respondeu "Certo" às 11:51.
  [Captura](../servico-exclusivo/aprovacao-whatsapp-20261123.png) com a foto de perfil coberta e sem número de telefone.

## NV-B: recuperação do SSH independente do próprio SSH
- **Procedimento:** reutilizada, por decisão do desenvolvedor, a execução de 15/12/2026 às 21:14 na **mesma versão
  implantada** ([evidência](../base/rf-mail-02-rf-ssh-02.md)). A recuperação local armada (timer do systemd) existia
  como salvaguarda e não precisou disparar. O console das VMs (sessão `GUI/Qt` no host) estava disponível como
  contingência, conferido em 16/12.

| Passo pedido | Resultado registrado |
|---|---|
| 1. Consultar o OpenSSH | ativo, saúde `SSH-2.0-OpenSSH_10.0p2`, porta 22 aberta |
| 2–3. Parar pelo painel; estado inativo | operação `60ba0312…` `succeeded` (204 ms); estado `inativo (inactive/dead)` |
| 4. Indisponibilidade | saúde `ECONNREFUSED`; porta 22 recusada; o painel continuou respondendo (controle local, sem SSH) |
| 5. Iniciar pelo mecanismo independente | backend local (`sudo -n systemctl start ssh` pela conta técnica): operação `94c8e546…` `succeeded` (311 ms) |
| 6. Nova conexão autenticada | conexão SSH nova a partir do host às 21:14:29 (sshd PID 37851) |
| 7. Auditoria | "Parar serviço" (`d731b53b`) e "Iniciar serviço" (`9f7c1643`), ambos `sucesso` |

- **Limitação:** o segundo mecanismo, o timer armado, não precisou ser usado (o painel recuperou primeiro).

## NV-C: integridade e persistência
**Procedimento:** consultas só de leitura no banco de produção (`sqlite3 -readonly`, sem cópia), comparadas com o
inventário do VirtualBox no host.

| Verificação | Resultado |
|---|---|
| `PRAGMA integrity_check` / `quick_check` / `foreign_key_check` | `ok` / `ok` / 0 linhas; journal `delete` |
| Instâncias | 18, todas `DELETED`; nenhuma ativa. VirtualBox: 0 VMs `LAB-*` (coerente) |
| Proprietário / UUID | 0 sem proprietário; 1 sem UUID (`LAB-TESTEADMIN-6D52E9`, falha antes da clonagem, esperado) |
| Credenciais cifradas remanescentes | 0 |
| Reservas | 22, todas `released`; 0 reservas ativas de instâncias encerradas |
| Tarefas / transições | 39 `succeeded` e 5 `failed`, nenhuma em andamento; 119 transições, toda instância com histórico |
| Sessões | 1 válida, 0 vencidas gravadas, 0 de usuário inexistente |
| Usuários e permissões | 10 usuários, todos com hash bcrypt `$2b$` (60 caracteres); JSON válido; só operadores têm permissões |
| Auditoria | 23 507 eventos (22/11 a 16/12); gatilhos `audit_no_update`/`audit_no_delete` e de revogação presentes; **0** segredos (`Bearer`, `"password":"`, `"senha":"`) |
| Eventos sem `correlation_id` | todos anteriores a 13/12 15:34Z (implantação do identificador de correlação) |
| `interrompido` (807) | atualizações automáticas abortadas ao trocar de tela (consultar configuração, concessões, métricas) |

**Limitação:** uma primeira tentativa de consulta, por erro meu de redirecionamento, gerou três falhas de `sudo` no
log de autenticação do Debian. Não alterou nada.

## NV-D: interface e sessões (Firefox no Ubuntu, só teclado)
| Item | Resultado | Captura |
|---|---|---|
| Foco visível e navegação do menu por Tab/Shift+Tab/Enter | anel de foco no item; rotas abertas por Enter | [01](01-foco-teclado-menu.png), [02](02-servidores-por-teclado.png) |
| Página Servidores | Debian selecionado e comunicando; host não selecionável; agente disponível | [02](02-servidores-por-teclado.png) |
| Laboratório | imagem v1.3.0; capacidade, cota, medições com fonte; abas Instâncias/Histórico/Logs | [03](03-laboratorio-v1.3.0.png) |
| Estado de carregamento | "Carregando estado dos serviços…" com o servidor selecionado visível | [04](04-estado-carregando.png) |
| Estados em texto e símbolo; abas por serviço | "ATIVO", "aplicação responde"; Resumo/Operações/Configurações/Logs (setas no padrão ARIA) | [05](05-servicos-estado-e-abas.png), [06](06-aba-operacoes.png) |
| Diálogo de confirmação | servidor, alvo (unidade) e consequência; foco inicial em "Cancelar" | [07](07-dialogo-confirmacao.png) |
| Cancelamento | Esc fecha, o foco volta ao botão e **nenhuma** operação nova é registrada | [08](08-cancelado-sem-operacao.png) |
| Agente indisponível (tráfego do Debian para `192.168.56.1:4443` bloqueado por ≈ 30 s com nftables, remoção automática armada) | "Agente indisponível desde 07:33:11" e "Isso não significa que as VMs estejam paradas"; volta sozinho a "Agente disponível"; a base continuou `poweroff` | [09](09-agente-indisponivel.png), [10](10-agente-recuperado.png) |
| Console sem resposta (`console-n2` parado ≈ 24 s, religamento automático armado) | "DESCONECTADO" e "Conexão perdida… Tentando reconectar" | [11](11-console-sem-resposta.png) |
| **Dados desatualizados após 3 ciclos** | "Dados desatualizados: sem resposta do console há mais de 3 ciclos (15 s). Última coleta válida: 07:34:18" | [12](12-dados-desatualizados-15s.png) |
| Recuperação | "CONECTADO", nova coleta e a sessão preservada | [13](13-console-recuperado.png) |
| Estado vazio | "Nenhuma instância ativa." e a política de dados | [14](14-estado-vazio.png) |
| Logout | tela de login; sessão `admin` removida do banco (1 → 0); evento "Sair" 204 | [15](15-logout.png) |
| Erro de login | "Utilizador ou palavra-passe incorretos.", sem detalhes internos | [16](16-erro-login-generico.png) |
| Perfil leitor | menu sem Serviços, Usuários, Auditoria e Laboratório; "PERFIL: LEITOR"; aviso de permissão do bloco de operações | [17](17-perfil-leitor.png) |
| Revogação do token (API) | `/auth/me` 200 → logout 204 → **mesmo token 401 `SESSION_INVALID`** (07:38) | — |
| Expiração por inatividade no servidor (API) | sessão do `operador` sem atividade desde 07:38:01 → às 08:09:54 `/auth/me` **401 `SESSION_INVALID`** "Sessão revogada ou expirada." (token e script temporários apagados) | — |
| Reação da interface à expiração | **não observada:** a sessão do `leitor` no Firefox (sem teclas enviadas desde 07:37) teve a atividade renovada às 08:07:38 (`last_activity` no banco), antes de completar 30 min, e às 08:09 ainda estava aberta. O frontend só renova com clique, tecla ou rolagem real na janela, então houve interação com a VM perto das 08:07, de origem não determinada. O retorno ao login com aviso em `SESSION_INVALID` está implementado (`api.js`, `forceLogout`), mas não foi visto ao vivo | [18](18-leitor-apos-espera.png) |

**Observações (não violam o requisito; correção mínima indicada):**
- **O1:** durante a indisponibilidade só do agente, apareceu também a notificação "Perda de comunicação com
  192.168.100.10". A causa é que `GET /api/lab/metrics` espera o agente até 15 s, mais que o timeout de 4,9 s do
  navegador, e o frontend classifica esse timeout como falha de rede do console. O selo do console continuou
  "CONECTADO". **Correção mínima:** limitar a espera do backend pelo agente nessa rota a menos de 4,9 s, ou usar um
  timeout maior nessa chamada do `LabView`.
- **O2:** o leitor via a notificação "Permissão insuficiente" na Observabilidade, repetida a cada 5 s pelo bloco
  "Operações recentes". **Corrigida depois desta validação** ([CORRECOES](../../CORRECOES.md#o2-corrigida-recusa-repetida-na-observabilidade-do-leitor-16122026)).
- **O3:** o Firefox do Ubuntu guarda senhas das contas de teste e as preenche sozinho. Para a apresentação, evitar
  salvar senhas no navegador.
- **Para concluir a reação da interface à expiração:** abrir uma sessão no Firefox e não tocar na VM por 31 min; a
  tela deve voltar ao login com o aviso de sessão expirada.

## NV-E: privilégios da conta técnica
| Verificação | Resultado |
|---|---|
| Versionado × produção | SHA-256 iguais: `/etc/sudoers.d/console-n2`, os 4 auxiliares e `console_redes_receipt.py`, `console-n2.service` |
| `sudo -l -U console-n2` | só `console-redes-{config,dns,dhcp,ntp} ""` (sem argumentos), start/stop/restart de apache2, vsftpd, postfix, dovecot e ssh, `chronyc` com argumentos fixos e `journalctl -u chrony.service -n 30 --no-pager` |
| Conta | uid 997, shell `/usr/sbin/nologin`, senha bloqueada (`L`), grupos `adm` e `systemd-journal` (leitura de logs); o processo do console roda como `console-n2` |
| Escrita pela conta técnica | **não** grava auxiliares, `/usr/local/sbin`, `/etc/sudoers.d`, `/etc/console-n2`, `backend.env`, `/opt/console-n2` nem a unidade; grava só `/var/lib/console-n2/{database.sqlite, uploads}` |
| Segredos | lê `backend.env` (necessário), não lê `/etc/shadow`; `/etc/console-n2` root:console-n2 0750/0640 |
| Outros sudoers | `console-n2-{dhcp,dns,ntp}` e `console-redes` sem regras (neutralizados em 13/12); `n2-hostnamectl`: só `hostnamectl` para a conta `administrador` do módulo SSH |
