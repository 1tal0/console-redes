# A15-PEND-003: página Servidores (seção 4, item 2, p.2)

**Requisito:** "Menu e contexto: navegação por visão geral, servidores, serviços, auditoria e usuários. O servidor
selecionado deverá permanecer visível antes de qualquer ação."

## Implementação (commit `736504e`)
| Camada | Arquivo | O que faz |
|---|---|---|
| Menu e rota | `frontend/src/App.jsx` | entrada "Servidores" (ícone `Server`) logo após Observabilidade; rota `/servidores` no roteamento existente; sem restrição de perfil |
| Página | `frontend/src/components/ServersView.jsx` | somente consulta, com `startPolling` (5 s) e aviso de dados desatualizados após 3 ciclos. **Debian**: nome, IP, rede, SO, kernel, tempo ligado, última coleta válida, selo "SELECIONADO" e estado de comunicação (sem resposta = "DESCONHECIDO", nunca "desligado"). **Host do laboratório**: identificação, endpoint do agente, estado (disponível, indisponível desde…, ainda não verificado), última coleta válida do agente, VirtualBox, selo "NÃO SELECIONÁVEL" e aviso de que agente sem resposta não significa VMs desligadas. Estados também em texto e símbolo, regiões com `aria-labelledby`, estado em `role="status"` |
| API | `backend/src/routes/serverRoutes.js`, `backend/src/controllers/serverController.js` | `GET /api/servers` com `verifyToken` (qualquer perfil); dados do backend (`os.hostname`, `/etc/os-release`, `os.uptime`) e do último ciclo de verificação do agente já feito pelo laboratório (sem nova chamada ao host) |
| Agente (resumo) | `backend/src/services/labService.js` | `agentSummary()`: `online`, `since`, `checkedAt`, `lastOkAt` (novo), hostname, plataforma e versões; **sem** a mensagem de erro, o inventário de VMs ou as credenciais |
| Auditoria | `backend/src/middleware/auditMiddleware.js` | "Observabilidade / Consultar servidores": a primeira carga é registrada; repetições automáticas bem-sucedidas, não; recusas e falhas, sempre |
| Testes | `backend/test/servers.test.js`, `audit-polling.test.js` | rota só GET e com `verifyToken`; Debian selecionado e host não selecionável; agente null → true → false com `lastOkAt` preservado; nenhum token, caminho, inventário ou `error` na resposta; auditoria do polling |

O servidor selecionado continua identificado no cabeçalho ("Painel Administrativo - Servidor Debian · 192.168.100.10"),
no menu lateral e no diálogo de confirmação de toda ação que altera serviços (`ConfirmActionDialog`, campo "Servidor").

## Verificações
**Automatizadas (host, `736504e`):**
- `npm --prefix backend test`: 15/15;
- `node --test frontend/test/*.mjs`: 1/1;
- `vite build`: ok.

**Implantação (Debian, 15/12/2026 15:34–15:36 UTC−3):** `sudo bash infra/atualizar-console.sh`, de `5e8c3d0` para
`736504e`:
- usuários 10 → 10 e auditoria 22 941 → 22 942, com impressões iguais;
- instâncias 12 → 12;
- NV-06 igual ao commit;
- backup em `/var/backups/console-n2/pre-736504e-20261215153441`.

**API real a partir do Ubuntu (2026-12-15T18:39:24Z), contas fictícias dos três perfis:**
```
sem token: GET /api/servers 401 · GET /servidores 200 text/html (o bundle contém a rota e a página)
admin (admin):       /servers 200 (polling 200); /lab/overview 200
operador (operador): /servers 200 (polling 200); /lab/overview 403
leitor (leitor):     /servers 200 (polling 200); /lab/overview 403
Debian:   name=Debian-Server ip=192.168.100.10 selected=True os=Debian GNU/Linux 13 (trixie) uptime=9873s
Host lab: selectable=False endpoint=192.168.56.1:4443 agente.online=True host=italo vbox=7.2.16r174877
          checkedAt=lastOkAt=2026-12-15T18:39:24.222Z
campos sensíveis (error, token, password, managedVms, inventory) ausentes: True (três perfis)
logout 204; o mesmo token depois do logout: /servers 401 (três perfis)
```
A página fica disponível para operador e leitor, que não têm `lab.read`, e mostra o estado do agente sem dar
acesso aos dados do laboratório. Os valores conferem com o ambiente: `hostname` do Windows = `italo`, VirtualBox
7.2.16r174877 e Debian ligado havia ≈ 2 h 44 min.

**Trilha de auditoria** (eventos 22958–22972, banco de produção, só leitura): para cada perfil, "Entrar", "Consultar
servidores" (sucesso 200, mesmo `correlation_id` devolvido pela API, por exemplo `12bed6a0`, `fbb46eef` e
`d16d985d`), "Consultar laboratório" (200 no admin, `negado` 403 nos outros), "Sair" 204 e "Consultar servidores"
`negado` 401 com o token revogado. As leituras com `X-Console-Polling: 1` bem-sucedidas não foram gravadas.

## Limitação
A aparência e a navegação por teclado no navegador não foram operadas pelo assistente, que não controla o navegador
do Ubuntu. O que se verificou: a página usa só elementos nativos (links do menu já navegáveis por Tab; cartões
estáticos sem controles), segue o padrão visual dos cartões e selos existentes e comunica cada estado por texto.
Conferência manual sugerida: no Ubuntu, Tab até "Servidores", Enter e leitura dos dois cartões com os três perfis.
