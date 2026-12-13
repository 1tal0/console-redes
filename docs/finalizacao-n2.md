> **Diário histórico de 9–13/12/2026.** Os identificadores PEND deste diário são anteriores à auditoria final; a situação atual está em [CORRECOES.md](CORRECOES.md).

# Finalização do Console N2

## Preparação em 9 de dezembro de 2026

A árvore de trabalho escolhida é o main em OneDrive. O remoto está no commit 4b1be28abc9642c9f5728d52ecda1d44f5cd1590. O outro worktree, Console-Redes, está em 08de8c1 e contém docs/evidencias não rastreado. Uma cópia de 45 arquivos foi conferida por SHA-256 em %LOCALAPPDATA%/ConsoleN2/recuperacao-20261209/evidencias-iniciais. O agente fica no diretório irmão vdi-agent. Debian e Ubuntu estão ligados, a base está desligada e não havia clone ativo. Na primeira amostra o host tinha 455044 KiB de memória física livre. O navegador do Ubuntu exibia o painel real e HTTP 200 no probe do Apache. O listener do agente na porta 4000 não foi encontrado na primeira consulta do host.

## Acompanhamento

| ID | Etapa | Requisito e próxima ação | Estado | Dependência |
|---|---:|---|---|---|
| PEND-001 | 2 | Revogar credenciais expostas | EM IMPLEMENTAÇÃO | acesso alternativo e HTTPS |
| PEND-002 | 2 | HTTPS do painel e da API, TLS e autenticação do agente | CONCLUÍDA E VALIDADA | evidências de boot e de segurança de 13/12 |
| PEND-003 | 1 | DHCP e DNS persistentes no Ubuntu | CONCLUÍDA E VALIDADA | backup e console |
| PEND-004 | 4 | Propriedade e UUID da VM. Recusa entre operadores demonstrada; conferir identidade nas operações de ciclo completo | IMPLEMENTADA, AGUARDANDO VALIDAÇÃO | RBAC, clone utilizável |
| PEND-005 | 4 | Recuperação de provisionamento. Queda do agente e retomada por UUID demonstradas; conferir recuperação até o desktop | IMPLEMENTADA, AGUARDANDO VALIDAÇÃO | 004, 007, 015 |
| PEND-006 | 1 | Auxiliar e permissões do Chrony | CONCLUÍDA E VALIDADA | backup e sudo |
| PEND-007 | 4 | Preparar nova versão da imagem e conferir identidade no convidado. O primeiro boot do clone excedeu 600 s | EM IMPLEMENTAÇÃO | preservar base e snapshot anteriores |
| PEND-008 | 1 | Sincronização do Ubuntu | CONCLUÍDA E VALIDADA | diagnóstico no cliente |
| PEND-009 | 2 | Sessão e limitação de login | IMPLEMENTADA, AGUARDANDO VALIDAÇÃO | 001, 002 |
| PEND-010 | 2 | Identidade SSH por chave Ed25519 confiável. Recusa de chave divergente em teste isolado e nova conexão real após aplicação e restauração | CONCLUÍDA E VALIDADA | evidências T-BASE, auxiliar 7b12d52 |
| PEND-011 | 2 | Caixas atribuídas a admin e operador; recusas auditadas. Falta demonstrar o fluxo autorizado SMTP/IMAP | IMPLEMENTADA, AGUARDANDO VALIDAÇÃO | credenciais das caixas no ambiente |
| PEND-012 | 2 | Matriz de permissões | EM IMPLEMENTAÇÃO | papéis e servidor |
| PEND-013 | 3 | Persistência e reconciliação | PENDENTE | backup SQLite |
| PEND-014 | 3 | Auditoria correlacionada | PENDENTE | 013 |
| PEND-015 | 4 | Cota, capacidade, repetição e liberação observadas; conferir admissão sob pedidos simultâneos na implantação | IMPLEMENTADA, AGUARDANDO VALIDAÇÃO | 004 |
| PEND-016 | 4 | Prontidão e medições. Duas tentativas micro; zero sessões acessadas. Faltam desktop e segundo perfil | EM IMPLEMENTAÇÃO | 004, 005, 007, 015 |
| PEND-017 | 4 | Distribuição do agente e da base | PENDENTE | 007 |
| PEND-018 | 5 | Estados operacionais | PENDENTE | etapa 4 |
| PEND-019 | 5 | Polling e dados vencidos | PENDENTE | 018 |
| PEND-020 | 5 | Confirmação de ações | PENDENTE | 018 |
| PEND-021 | 5 | Paginação dos logs | PENDENTE | 012 |
| PEND-022 | 6 | Documentação de engenharia | PENDENTE | etapas 1–5 |
| PEND-023 | 6 | Reprodução, backup e reversão | PENDENTE | 017, 022 |
| PEND-024 | 6 | Experimento A–E registrado; reunir evidências das demais correções para a versão demonstrada | EM IMPLEMENTAÇÃO | medições e evidências finais; aprovação declarada pelo desenvolvedor |
| PEND-025 | 7 | Versão de avaliação | PENDENTE | 022–024 e autorização de publicação |

NV-01 a NV-10 permanecem abertas até verificação da versão de entrega. O diário abaixo registra arquivos, evidências e bloqueios por ID.

## Diário de implantação

- **Preparação.** No console real do Debian, `git rev-parse HEAD` confirmou o commit do main. O backup nativo online do SQLite está em `/home/italo/n2-recovery-20261209/database.sqlite` no Debian, em diretório privado. `PRAGMA integrity_check` retornou `ok`. Para reverter uma migração futura, parar o processo que usa o banco, preservar o conjunto atual (inclusive WAL/SHM, se existentes) e restaurar a cópia consistente com o proprietário e o modo originais antes de iniciar a versão correspondente.
- **PEND-003.** O Ubuntu conservou as configurações dos dois perfis em `~/n2-recovery-20261209/`. O perfil DHCP enp0s3 e o perfil estático netplan-enp0s3 tinham prioridade zero. Alterada apenas a prioridade de autoconexão de enp0s3 para 100, seguida de ativação na interface interna. A consulta pelo resolvedor retornou 192.168.100.10 pela enp0s3 e o Apache respondeu HTTP 200 por nome. Reversão pelo console: `nmcli con mod enp0s3 connection.autoconnect-priority 0` e `nmcli con up netplan-enp0s3 ifname enp0s3`.
- **PEND-006.** O arquivo privado `/home/italo/n2-recovery-20261209/chrony.tar` no Debian contém a configuração, o auxiliar anterior e o módulo de recibos com os metadados originais. A listagem do tar foi verificada antes da alteração. Instalado o auxiliar versionado em `/usr/local/sbin/console-redes-ntp`. O auxiliar e o módulo de recibos passaram na comparação byte a byte com o repositório. A configuração `/etc/chrony/chrony.conf` passou de 0664 root:italo para 0644 root:root. Para reversão controlada, restaurar esses três arquivos com sudo a partir da raiz, usando o tar privado, validar a configuração e conferir o serviço. A evidência de transação pelo painel é registrada separadamente.
- **PEND-008.** Antes da correção de DHCP, o Ubuntu já selecionava 192.168.100.10 com `^*`. Após a reativação da rede, referência C0A8640A, stratum 3, leap Normal e diferença instantânea de 0,046941 ms. Não houve alteração nas regras de seleção NTP do cliente. Falta confirmar a persistência após boot e recuperação na versão definitiva.
- **PEND-006 — validação real.** Pela tela NTP implantada, usando uma sessão administrativa do console, foi adicionada a fonte 143.107.229.210, pertencente ao conjunto de fontes externas já observado no Debian. A API confirmou a operação 2 (HTTP 201). A mesma tela restaurou o estado anterior na operação 3 (HTTP 201). A lista de fontes final coincide com a inicial, o serviço está ativo e a auditoria registrou sucesso nos eventos 17422 e 17430. Evidência em `docs/evidencias/finalizacao/etapa-1/chrony-painel.json`.
- **PEND-003 — reinicialização.** O Ubuntu reiniciou de forma controlada pela sessão gráfica. O Kea emitiu outra concessão ativa para 08:00:27:22:87:5b, IP 192.168.100.20, duração de 600 s e origem reserva. Evidência em `docs/evidencias/finalizacao/etapa-1/kea-apos-boot.json`. A validação no cliente aguarda a entrada na sessão gráfica após boot.


- **Fechamento da etapa 1.** Após o boot, DNS por enp0s3 devolveu .10, HTTP por nome retornou 200, NAT permaneceu a rota padrão e o Chrony selecionou .10 com alcance 377, stratum 3 e leap Normal. A tela DHCP apresentou .20 por reserva, MAC 08:00:27:22:87:5b, duração de 600 segundos. Ver as capturas ubuntu-apos-boot.png e dhcp-painel.png na pasta de evidências da etapa 1.
- **Início da etapa 2.** O desenvolvedor autorizou desligar o acesso administrativo HTTP e revogar credenciais antigas após validar HTTPS confiável no Ubuntu, uma conta administrativa alternativa e recuperação pelo console local. As três condições precisam ser demonstradas antes da troca.

### Retomada em 12 de dezembro

- **PEND-001 e 009.** Os arquivos de inicialização, o CLI local em `backend/scripts/account` e os controles de sessão estão em trabalho no main. A verificação isolada com API e SQLite cobriu administrador inicial, duplicidade, expiração absoluta e por inatividade, logout, rotação local e limitação de tentativas. Falta validar e efetuar a transição real. Nenhuma credencial da implantação foi revogada nesta verificação.
- **PEND-002.** O agente no Windows respondeu em TLS 1.3 na interface administrativa, porta 4443. O teste pelo host confirmou validação da CA/SAN e recusa da origem não autorizada. A aceitação exige também inventário autenticado solicitado pelo Debian. O certificado público da CA fica em `%LOCALAPPDATA%/ConsoleN2/pki-public/ca.crt`. A chave da CA fica fora do Git.
- **PEND-010 a 012.** Conferir o estado das alterações locais de verificação da chave Ed25519, atribuição das caixas e filtros por perfil antes da instalação. Atribuição de caixas e registro original do serviço exclusivo solicitados ao desenvolvedor.
- **Implantação.** A chave SSH temporária concedida em 9/12 tinha expiração em 10/12 às 02:37:50 UTC. Optou-se por transferir os artefatos públicos por mídia óptica de leitura sem afrouxar a política do sshd. A unidade IDE 0:0 do Debian estava vazia antes de receber a mídia de preparação. Ao concluir o uso, retornar a unidade ao estado de bandeja vazia. Conservar o HTTP até haver evidência dos três critérios de transição.
- **Decisões confirmadas pelo desenvolvedor.** As caixas aluno@empresa.test e suporte@empresa.test devem ser atribuídas aos usuários individuais admin e operador. A atribuição efetiva e o teste de recusa para uma conta sem vínculo requerem a implantação do controle novo. O desenvolvedor informou possuir a aprovação original da categoria Chrony e dispensou seu anexo. O documento não foi inspecionado nesta execução.
- **PEND-002, certificado.** A chave privada do painel foi gerada no Debian. O pedido verificado por OpenSSL no console da VM tinha SHA-256 cbe02c3cc6eb810c0bfc5c9e400b0d3a51728fab576801256295256882a15c03. A CA interna assinou o certificado para console.empresa.test. A compilação de produção do frontend terminou com sucesso. O pacote de transição contém apenas o frontend, certificados públicos e utilitários de implantação.
- **Retomada da etapa 2 em 12/12.** O Debian validou o certificado, criou o backup SQLite pre-conta.sqlite com verificação de integridade e abriu a escuta HTTPS de transição em 192.168.100.10:3443. O primeiro teste ocorreu antes da abertura da porta. A segunda execução do empacotamento encontrou dist/index.html existente, e o CLI local de criação da conta n2-recuperacao foi iniciado diretamente e chegou ao prompt de senha. No Ubuntu, a mídia em /run/media/italo/N2ETAPA2 passou na verificação do hash da CA e o instalador solicitou sudo. A próxima evidência é o login no Firefox via HTTPS e a validação do acesso alternativo. A chave privada SSH temporária expirada foi removida do host após conferência de sua impressão digital.

### Revisão da unidade permanente em 13 de dezembro

- **PEND-002 — implantação pendente.** A unidade `infra/console-n2.service` inicia a API como `italo`, exige `frontend/dist/index.html` pelo ponto de entrada do backend e fornece a CA do agente ao iniciar o Node. O comando de início fixa `CONSOLE_TRANSITION_HTTP=0` e `NODE_TLS_REJECT_UNAUTHORIZED=1`. Isso impede que valores residuais no `backend/.env` reativem HTTP ou desabilitem a validação TLS quando o dotenv ler o arquivo.
- **Limite da evidência.** A revisão local cobre código, unidade e rotas de mesma origem. O diário comprova HTTPS pelo processo de transição; a operação da unidade definitiva no boot do Debian segue sem evidência. No corte autorizado, conferir a localização de Node no PATH do systemd, os caminhos e permissões do certificado e da chave, o processo proprietário de 3443 e as portas 3000/5173 após encerrar os listeners anteriores. Confirmar inventário via HTTPS a partir do backend e preservar a associação com o SQLite existente. A sequência de implantação e reversão está em [Transporte HTTPS](TRANSPORTE_HTTPS.md).
- **13/12, 09h04. PEND-002.** Após o boot, a API estava na porta 3000. Reativei o processo HTTPS transitório na porta 3443. O Firefox do Ubuntu abriu o painel, carregou a atualização de 09h04min54s e exibiu CPU, memória, disco, uptime e resposta Apache HTTP 200. Evidência em [captura do Ubuntu](evidencias/finalizacao/etapa-2/ubuntu-https-20261213-0904.png). O SQLite implantado ainda não continha a conta n2-recuperacao. O CLI de criação está aguardando senha no console local do Debian. Próximo passo é confirmar a criação e um login com essa identidade antes da troca definitiva.
- **13/12, inicialização automática validada.** Backup SQLite e verificação de integridade antes do corte, com cópia privada de código e ambiente no Debian. A versão permanente substituiu a ponte e a API antiga. A unidade ficou enabled/active e retornou health online. Após reboot controlado, o console mostrou o início de console-n2.service no boot e o Ubuntu recebeu status online de Debian 13 às 12:16:48 UTC em https://console.empresa.test:3443/api/health usando a confiança normal, antes de login no servidor. Evidências em etapa-2/boot-debian-systemd.png e etapa-2/boot-ubuntu-health.png. Falta validar login, métricas autenticadas e inventário do agente na implantação permanente.
