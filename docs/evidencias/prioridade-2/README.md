# Evidências da Prioridade 2 — Testes de aceitação (DHCP, DNS e Chrony)

Verificação executada em **4 de dezembro de 2026** contra o Console N2 no `Debian-Server` (`192.168.100.10`) e o cliente `Ubuntu` (`192.168.100.20`).

---

## 1. DHCP (Kea DHCPv4)

| Item testado | Ação no console / cliente | Resultado observado | Evidência |
| --- | --- | --- | --- |
| **Reserva e concessão inicial** | Aba **Concessões** e **Reservas estáticas**; `nmcli dev show enp0s3` no Ubuntu | Reserva `08:00:27:22:87:5b` → `192.168.100.20` ativa; concessão `192.168.100.20/24` com `dhcp_server_identifier = 192.168.100.10`, `domain_name_servers = 192.168.100.10`, `dhcp_lease_time = 600`, início `1796407149`, expiração `1796407749`, origem `Reserva atual`. | [dhcp-inicial.json](dhcp-inicial.json), [dhcp-concessao-inicial.png](dhcp-concessao-inicial.png), [dhcp-reservas-inicial.png](dhcp-reservas-inicial.png), [dhcp-ubuntu-inicial.txt](dhcp-ubuntu-inicial.txt) |
| **Renovação / reaquisição** | Reativação da interface `enp0s3` no Ubuntu | IP mantido em `192.168.100.20/24`; janela da concessão avançou para `1796407163` → `1796407763` (`600 s`), preservando servidor DHCP e DNS `.10`. | [dhcp-renovado.json](dhcp-renovado.json), [dhcp-concessao-renovada.png](dhcp-concessao-renovada.png), [dhcp-ubuntu-renovado.txt](dhcp-ubuntu-renovado.txt) |
| **Conflito de IP (`.20`)** | Cadastro de `02:00:00:00:00:01` → `192.168.100.20` pelo console | API recusou com **HTTP 409** (`"MAC ou IPv4 já cadastrado."`); Kea permaneceu `active` e a reserva do Ubuntu foi preservada. | [dhcp-operacoes.json](dhcp-operacoes.json), [dhcp-conflito-ip.png](dhcp-conflito-ip.png) |
| **Conflito de MAC** | Cadastro de `08:00:27:22:87:5B` → `192.168.100.21` pelo console | API recusou com **HTTP 409** (`"MAC ou IPv4 já cadastrado."`). | [dhcp-operacoes.json](dhcp-operacoes.json) |
| **IPs protegidos e fora da sub-rede** | Tentativa com `192.168.100.10`, `192.168.200.20` (UI e API) e `192.168.100.120` (API) | Botão **Salvar reserva** bloqueado na UI com aviso de validação; na API direta, todos recusados com **HTTP 400** (`"IPv4 reservado ao Debian ou à faixa dinâmica."` e `"IPv4 fora da faixa de hosts da sub-rede."`). | [dhcp-invalido-ui.txt](dhcp-invalido-ui.txt), [dhcp-rbac-validacao.json](dhcp-rbac-validacao.json) |
| **Exclusão mantendo concessão** | Exclusão da reserva pelo console (operação `#5`, **HTTP 201**) antes de agir no Ubuntu | `reservations: []` no Kea; a concessão `.20` continuou **Ativa** no painel com origem `"Fora do pool, sem reserva correspondente"` (`outside`). | [dhcp-apos-exclusao.json](dhcp-apos-exclusao.json), [dhcp-reservas-apos-exclusao.png](dhcp-reservas-apos-exclusao.png), [dhcp-concessao-sem-reserva.png](dhcp-concessao-sem-reserva.png) |
| **Faixa dinâmica (`.100–.150`)** | Reativação da `enp0s3` no Ubuntu sem reserva | Ubuntu recebeu **`192.168.100.100/24`**, `dhcp_server_identifier = 192.168.100.10`, `domain_name_servers = 192.168.100.10`; painel exibiu origem `Pool dinâmico` (`pool`). | [dhcp-dinamico.json](dhcp-dinamico.json), [dhcp-concessao-dinamica.png](dhcp-concessao-dinamica.png), [dhcp-ubuntu-dinamico.txt](dhcp-ubuntu-dinamico.txt) |
| **Restauração e retorno ao `.20`** | **Restaurar estado anterior** à operação `#5` (operação `#6`, **HTTP 201**) + reativação da `enp0s3` | Reserva `08:00:27:22:87:5b` → `192.168.100.20` restaurada; Ubuntu voltou a obter `192.168.100.20/24` (`1796407206` → `1796407806`), origem `Reserva atual`, e `resolvectl query site.empresa.test` retornou `192.168.100.10` pela `enp0s3`. | [dhcp-restaurado.json](dhcp-restaurado.json), [dhcp-concessao-restaurada.png](dhcp-concessao-restaurada.png), [dhcp-ubuntu-restaurado.txt](dhcp-ubuntu-restaurado.txt), [dhcp-rbac-validacao.json](dhcp-rbac-validacao.json) |
| **RBAC e Auditoria** | Consultas e tentativa `POST /api/dhcp/reservations` com `operador` e `leitor` | Leituras **HTTP 200**; escrita recusada com **HTTP 403** (`"Permissão insuficiente. Operação não autorizada para este perfil."`); eventos registrados no módulo `DHCP` da auditoria (ex.: `#9791`, `#9795`, `#9797`, `#9798`, `#9801`). | [dhcp-rbac-validacao.json](dhcp-rbac-validacao.json) |

---

## 2. DNS (BIND 9)

### Ciclo completo pelo painel e efeito no Ubuntu

| Etapa | Operação / Serial | Resultado no Ubuntu (`dig @192.168.100.10`, resolvedor do sistema e `getent`) | Evidência |
| --- | --- | --- | --- |
| **Estado inicial e obrigatórios** | Serial `2026120402` (após pré-limpeza) | SOA, NS (`ns1.empresa.test.`), MX (`10 mail.empresa.test.`), A de `site`, `mail`, `console` (`192.168.100.10`), PTR de `.20` (`ubuntu.empresa.test.`), PTR de `.10`, `dig +tcp` para `site.empresa.test` e `resolvectl query site.empresa.test` validados. | [dns-inicial.txt](dns-inicial.txt) |
| **Criar registro** | Op. `#16` (`POST /api/dns`, **201**), serial `2026120403` | `teste-dns.empresa.test` (TTL 5 s) criado com `192.168.100.211`; resolvido pelo `@192.168.100.10`, pelo resolvedor local e por `getent ahostsv4`. | [dns-operacoes.json](dns-operacoes.json), [dns-criado.txt](dns-criado.txt) |
| **Duplicidade e entrada inválida** | Tentativa duplicada (**400**, `"Registro duplicado."`); IP `999.1.1.1` na UI; API direta com `999.1.1.1` e domínio fora da zona (**400**) | Zona preservada com serial `2026120403` e registro `.211` intacto; botão **Aplicar** desabilitado na UI para IP inválido. | [dns-duplicado.txt](dns-duplicado.txt), [dns-invalido.txt](dns-invalido.txt) |
| **Alterar registro** | Op. `#18` (`PUT /api/dns`, **201**), serial `2026120404` | `teste-dns.empresa.test` alterado para `192.168.100.212`; ambos os resolvedores e `getent` passaram a retornar `.212`. | [dns-operacoes.json](dns-operacoes.json), [dns-alterado.txt](dns-alterado.txt) |
| **Excluir registro** | Op. `#20` (`DELETE /api/dns`, **201**), serial `2026120405` | `dig @192.168.100.10` e resolvedor local retornaram **`status: NXDOMAIN`**. | [dns-operacoes.json](dns-operacoes.json), [dns-excluido.txt](dns-excluido.txt) |
| **Restaurar versão anterior** | Op. `#21` (`POST /api/dns/restore` da op. `#20`, **201**), serial `2026120406` | `teste-dns.empresa.test` voltou a resolver para `192.168.100.212` no Ubuntu. | [dns-operacoes.json](dns-operacoes.json), [dns-restaurado.txt](dns-restaurado.txt) |
| **Limpeza final** | Op. `#23` (`DELETE /api/dns`, **201**), serial `2026120407` | `teste-dns.empresa.test` removido e confirmado em **`NXDOMAIN`**. | [dns-final.txt](dns-final.txt), [dns-painel.png](dns-painel.png) |

### Restrições do BIND 9, RBAC e alinhamento do DNS reverso

- **Configuração ativa no Debian (`/etc/bind/named.conf.options` e `named.conf.local`):**
  - `listen-on { 127.0.0.1; 192.168.100.10; };` (restrito ao loopback e à interface interna `enp0s8`).
  - `acl "redes_lab" { 127.0.0.1; 192.168.100.0/24; };` com `allow-query { redes_lab; };` e `allow-recursion { redes_lab; };` (`recursion yes`, sem resolvedor aberto para a internet).
  - `allow-update { none; };` nas duas zonas (`empresa.test` e `100.168.192.in-addr.arpa`).
- **RBAC e Auditoria:** `operador` e `leitor` obtiveram **HTTP 200** em `GET /api/dns` e `GET /api/dns/query`, e **HTTP 403** em `POST /api/dns`; eventos registrados no módulo `DNS` da auditoria (ex.: `#9527`, `#9535`, `#9541`, `#9544`).
- **Alinhamento do DNS reverso (`.10`):** na VM, `/etc/bind/db.192.168.100` possui quatro registros PTR para `10.100.168.192.in-addr.arpa.` (`ns1`, `mail`, `site` e `console.empresa.test.`), enquanto [DNS_BIND9.md](../../DNS_BIND9.md) documenta apenas `10 IN PTR console.empresa.test.`. Como `console.empresa.test` aponta de volta para `192.168.100.10`, há duas opções antes da apresentação:
  1. **Padronizar com um PTR único (recomendado):** manter apenas `10 IN PTR console.empresa.test.` em `/etc/bind/db.192.168.100` (editando como `root` no Debian e executando `sudo named-checkconf -z && sudo rndc reload`).
  2. **Manter os quatro PTRs:** atualizar o resultado esperado em [DNS_BIND9.md](../../DNS_BIND9.md) explicando que o `.10` responde pelos quatro nomes de serviço.

---

## 3. Sincronização de tempo (Chrony) — Serviço exclusivo

### Experimento de indisponibilidade e recuperação

O experimento foi executado pelo console (**Sincronização NTP**, coleta a cada ~5 s no Debian) em paralelo com consultas no Ubuntu (`chronyc -c tracking`, `chronyc -n sources -v` e `chronyc tracking`). A contingência local (`local stratum 10`) está ativa em `/etc/chrony/chrony.conf` no Debian.

| Fase | Amostras (Debian / Ubuntu) | Estado das fontes no Debian | Stratum (Debian / Ubuntu) | Maior desvio absoluto (Debian) | Maior desvio absoluto (Ubuntu) | Evidência |
| --- | --- | --- | --- | --- | --- | --- |
| **Referência (baseline)** (`17:21:11Z`–`17:22:20Z`) | 14 / 14 | 4 online (`^* 162.159.200.123`, ref `Fri Dec 04 17:13:46 2026`) | 4 / 5 (`^* 192.168.100.10`) | **0,1558 ms** | **0,0238 ms** | [ntp-baseline.png](ntp-baseline.png), [ntp-ubuntu-baseline.txt](ntp-ubuntu-baseline.txt) |
| **Indisponibilidade** (`17:22:22Z`–`17:23:31Z`; ação às `17:22:21.6Z`, duração **~71,6 s**) | 14 / 14 | 4 offline, 0 online (`sincronizado: não`) | 4 / 5 (`^* 192.168.100.10`) | **0,1526 ms** | **0,0215 ms** | [ntp-offline.png](ntp-offline.png), [ntp-ubuntu-offline.txt](ntp-ubuntu-offline.txt) |
| **Recuperação** (`17:23:33Z`–`17:24:40Z`; ação às `17:23:33.2Z`) | 14 / 14 | `4 in burst` → 4 online (`^* 162.159.200.123`, nova ref `Fri Dec 04 17:23:38 2026` após **5,6 s**) | 4 / 5 (`^* 192.168.100.10`) | **0,1493 ms** | **0,1024 ms** | [ntp-recovery.png](ntp-recovery.png), [ntp-ubuntu-recovery.txt](ntp-ubuntu-recovery.txt), [experimento-ntp.csv](experimento-ntp.csv) |

- **Clientes observados no painel:** `192.168.100.20 · 52 consultas · 0 descartadas` ao final do experimento (`64` consultas na checagem posterior). [ntp-painel.txt](ntp-painel.txt)
- **RBAC e Auditoria:** `operador` e `leitor` obtiveram **HTTP 200** em `GET /api/ntp` e `GET /api/ntp/telemetry`, e **HTTP 403** em `POST /api/ntp/action` e `POST /api/ntp/sources`, com eventos registrados no módulo `NTP` (ex.: `#9826`, `#9827`, `#9832`, `#9833`). [ntp-rbac-auditoria.json](ntp-rbac-auditoria.json)

### Pendências identificadas no servidor Debian (NTP) e no projeto

1. **Permissão de `/etc/chrony/chrony.conf` no Debian:** o arquivo está como `-rw-rw-r-- 1 root italo` (`0664`), por isso o painel exibe `"O arquivo Chrony deve ser regular, pertencer ao root e impedir escrita por terceiros."`. Correção necessária como `root` no Debian:
   ```bash
   sudo chown root:root /etc/chrony/chrony.conf && sudo chmod 0644 /etc/chrony/chrony.conf
   ```
2. **Versão instalada de `/usr/local/sbin/console-redes-ntp` no Debian:** o binário instalado é de `Dec 1 15:38` (`7634 bytes`), anterior à versão do repositório (`infra/console-redes-ntp`) que implementa `{"operation":"protocol"}` e recibos (`console_redes_receipt.py`). Por isso `POST /api/ntp/sources` retornou **HTTP 412** (`"Verifique a instalação e a versão do auxiliar no Debian."`). Correção necessária no Debian (na raiz do repositório):
   ```bash
   sudo install -D -o root -g root -m 0644 infra/console_redes_receipt.py /usr/local/sbin/console_redes_receipt.py
   sudo install -D -o root -g root -m 0755 infra/console-redes-ntp /usr/local/sbin/console-redes-ntp
   ```
   Após esses dois ajustes, executar o teste de criação, remoção e restauração de fonte NTP pelo painel.
3. **Escopo de "gerenciar fontes e clientes" e validação do serviço exclusivo:**
   - Atualmente, o console administra fontes em `/etc/chrony/chrony.conf` e exibe contadores reais de clientes (`chronyc -n clients`), sem edição da diretiva `allow` pelo painel. Confirmar com o professor se a observação dos clientes atende ou se ele exige gerenciar redes/clientes autorizados pelo console.
   - Não há no repositório um registro formal (documento/anexo) da aprovação da categoria **"sincronização de tempo"** pelo professor; anexar essa comprovação na entrega final.
