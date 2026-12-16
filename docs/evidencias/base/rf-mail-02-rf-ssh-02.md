# RF-MAIL-02 e RF-SSH-02: verificação real em 15/12/2026 (UTC−3)

- **Versão implantada:** `726ad1b`; código dos serviços sem alteração desde então.
- **Execução:** chamadas à API HTTPS do painel feitas do Ubuntu com a conta fictícia `admin`. Conferência direta no
  Debian com sudo (somente leitura). Os relógios estavam sincronizados.

## RF-MAIL-02: configuração básica validada do Postfix e do Dovecot (seção 5.2, p.3)
| Passo | Postfix `message_size_limit` | Dovecot `mail_max_userip_connections` |
|---|---|---|
| Valor inicial (painel e serviço) | 10240000 | 10 |
| Fora da faixa (`max+1`) | 400 "entre 1048576 e 52428800" | 400 "entre 2 e 50" |
| Valor não inteiro (`"10; rm -rf /"`) | 400 | 400 |
| Aplicar pelo painel | 10240000 → **20971520**: 201, versão #9 `applied`, serviço `active/running` | 10 → **20**: 201, versão #10 `applied`, serviço `active/running` |
| Efeito real no Debian | `postconf -h message_size_limit` = 20971520; `main.cf` com a linha nova | `doveconf -h mail_max_userip_connections` = 20 |
| Serviço depois da alteração | `active`; banner SMTP `220 mail.empresa.test ESMTP Postfix` | `active`; banner IMAP `* OK` |
| Restaurar pelo painel (versão #9 / #10) | 201, nova versão #11 `reverted`, 20971520 → 10240000 | 201, nova versão #12 `reverted`, 20 → 10 |
| Efeito real depois da restauração | `postconf` = 10240000 | `doveconf` = 10 |

**Banco** (`service_config_versions`, ids 9–12): `previous_value` e `applied_value` corretos, `created_by=admin`.

**Auditoria** ("Serviços"):
- as quatro recusas aparecem como `falha 400`;
- as duas aplicações (correlação `00f0898d`, `b41ccd47`) e as duas restaurações (`4cca766d`, `b056d4b4`) aparecem como
  `sucesso 201`;
- cada uma traz a diferença sanitizada, por exemplo
  `{"antes":"10240000","depois":"20971520","parametro":"message_size_limit"}`.

## RF-SSH-02: parar e iniciar o SSH pelo painel com recuperação independente (seções 5.3, p.3, e 6, p.4)
**Salvaguarda prévia:** antes de parar, foi armada no Debian uma recuperação local independente do SSH e do painel:
`systemd-run --unit=cn2-ssh-guarda --on-active=300 /bin/systemctl start ssh.service`. Como o painel restabeleceu o
serviço, ela foi desarmada sem disparar. O `ssh.service` tem `KillMode=process`: parar o serviço encerra só o
processo que aceita conexões novas, e as sessões estabelecidas permanecem.

Sequência, numa única sessão já aberta no Ubuntu:
```
21:14:17 antes: estado=ativo (active/running) saúde=True SSH-2.0-OpenSSH_10.0p2 Debian-7+deb13u4 | porta 22 aberta
21:14:17 PARAR pelo painel → 200 operação 60ba0312-07a5-401a-a449-2290580d39c6 succeeded 204 ms
21:14:17 indisponível: estado=inativo (inactive/dead) saúde=False ECONNREFUSED | porta 22 fechada (ConnectionRefusedError)
21:14:18 painel continua respondendo (controle local, sem SSH): 200
21:14:18 INICIAR pelo painel → 200 operação 94c8e546-b0a3-4bee-9bb8-8dca177546f7 succeeded 311 ms
21:14:18 restabelecido: estado=ativo (active/running) saúde=True SSH-2.0-OpenSSH_10.0p2 Debian-7+deb13u4 | porta 22 aberta
```
Conferências:
- **Nova conexão:** uma conexão SSH nova a partir do host às 21:14:29 foi aceita (`sshd` com novo PID 37851).
- **Journal:** `Stopped ssh.service` às 21:14:17 e `Server listening on 0.0.0.0 port 22` / `Started` às 21:14:18.
- **Operações:** as duas foram persistidas em `operations` como `service/ssh stop|start succeeded`, com 204 e 311 ms.
- **Auditoria:** "Parar serviço" (`d731b53b`) e "Iniciar serviço" (`9f7c1643`), ambas `sucesso 200`.

**Como o painel volta a controlar um SSH parado:** o backend roda no próprio Debian e controla os serviços localmente
(`sudo -n /bin/systemctl start ssh` pela conta `console-n2`, com sudoers mínimo), sem depender do SSH. A contingência
documentada continua sendo o console da VM no VirtualBox ([recuperação](../../recuperacao.md)).
