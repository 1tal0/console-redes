# Sincronização de tempo com Chrony

Escopo das seções 8.4 e 8.5. Categoria exclusiva: sincronização de tempo (registro em [servico-exclusivo.md](servico-exclusivo.md)). O Debian fornece NTP ao Ubuntu no segmento interno. O painel administra o Chrony do Debian e observa os contadores de clientes. A configuração e o tracking do cliente são verificados no próprio Ubuntu.

## Implantação

1. Instale o pacote `chrony` em ambas as VMs. Use apenas um serviço de sincronização por VM. No Debian, confirme que `chrony.service` usa `/etc/chrony/chrony.conf`.
2. No Debian, configure pelo menos uma fonte externa autorizada e disponível. Para o experimento, escolha se o servidor manterá uma referência local de contingência. Ajuste o arquivo como administrador, preserve as diretivas apropriadas da distribuição e evite duplicar as opções abaixo.

```conf
bindaddress 192.168.100.10
allow 192.168.100.0/24
# Opcional para o cenário com contingência local:
# local stratum 10
```

No Ubuntu, use `server 192.168.100.10 iburst` como fonte do experimento. Revise também arquivos de fontes incluídos na configuração e fontes obtidas pelo DHCP para que a seleção do cliente seja atribuível ao Debian. O painel gerencia linhas simples `server/pool <host> iburst` do arquivo principal do Debian. Linhas com outras opções e fontes em arquivos incluídos são administradas no sistema.

Na raiz do projeto no Debian:

```bash
sudo install -D -o root -g root -m 0644 infra/console_redes_receipt.py /usr/local/sbin/console_redes_receipt.py
sudo install -D -o root -g root -m 0755 infra/console-redes-ntp /usr/local/sbin/console-redes-ntp
sudo /usr/sbin/chronyd -p -f /etc/chrony/chrony.conf
sudo systemctl restart chrony.service
sudo visudo -f /etc/sudoers.d/console-n2
```

As permissões do backend vêm de `infra/console-n2.sudoers`, instalado em `/etc/sudoers.d/console-n2` por
`infra/provisionar-conta-tecnica.sh`. A conta técnica `console-n2` recebe apenas:

```sudoers
Cmnd_Alias CN2_CHRONY = /usr/bin/chronyc -n clients, /usr/bin/chronyc -a makestep, /usr/bin/chronyc -a burst 4/4,                         /usr/bin/chronyc -a offline, /usr/bin/chronyc -a online,                         /usr/bin/journalctl -u chrony.service -n 30 --no-pager
```

O auxiliar `/usr/local/sbin/console-redes-ntp` está em `CN2_HELPERS`. A tela NTP permite editar fontes
`server/pool` e regras `allow/deny`, estas restritas a sub-redes contidas em 192.168.100.0/24.

Valide com `sudo visudo -c` e reinicie o backend (`systemctl restart console-n2`). Os backups do arquivo principal ficam em `/var/backups/console-redes/ntp`. A restauração pelo painel recupera o estado anterior à operação selecionada.

## Conferência do serviço (seção 12.3) — comandos e resultado esperado

Executar no sistema indicado. Os comandos conferem o estado e não substituem a operação pelo console.

| Onde | Comando | Resultado esperado |
|---|---|---|
| Debian | `systemctl show chrony -p ActiveState -p SubState -p UnitFileState` | `active`, `running`, `enabled` |
| Debian | `systemctl is-active systemd-timesyncd ntp ntpsec` | todos `inactive`: um só serviço de tempo |
| Debian | `ss -ulnp \| grep ':123 '` | escuta só em `192.168.100.10:123` (`bindaddress`) |
| Debian | `grep -nE '^(server\|pool\|allow\|deny\|local\|bindaddress)' /etc/chrony/chrony.conf` | fontes externas, `allow 192.168.100.0/24`, `bindaddress 192.168.100.10` e, no cenário com contingência, `local stratum 10` |
| Debian | `sudo chronyd -p -f /etc/chrony/chrony.conf >/dev/null && echo ok` | `ok` (configuração válida) |
| Debian | `chronyc -n tracking` | `Leap status: Normal`; stratum 2–4 com fonte externa; `System time` em frações de ms |
| Debian | `chronyc -n sources` | uma fonte externa com `^*`, alcance `377` |
| Debian | `sudo chronyc -n clients` | `192.168.100.20` com consultas crescentes e `Drop` 0 |
| Debian | `sudo journalctl -u chrony.service -n 30 --no-pager` | `Selected source …`; nenhum erro de configuração |
| Debian | `sha256sum /usr/local/sbin/console-redes-ntp infra/console-redes-ntp` | hashes iguais (auxiliar implantado = repositório) |
| Ubuntu | `grep -nE '^(server\|pool\|sourcedir\|confdir)' /etc/chrony/chrony.conf` | só `server 192.168.100.10 iburst prefer`; sem `sourcedir`/`confdir`, para que a seleção seja atribuível ao Debian |
| Ubuntu | `chronyc -n sources` | `^* 192.168.100.10` |
| Ubuntu | `chronyc -n tracking` | `Reference ID … (192.168.100.10)`, stratum = Debian + 1, `Leap status: Normal` |
| Ubuntu | `sudo chronyc -n ntpdata 192.168.100.10` | `Total RX` cresce com `Total TX`. Com uma regra `deny` para o Ubuntu, `TX` cresce e `RX` não ([evidência](evidencias/ntp-clientes/README.md)) |

Conferido no ambiente em 15/12/2026: [gestão de clientes](evidencias/ntp-clientes/README.md),
[experimento com carga](evidencias/ntp-carga/README.md).

## Experimento

**Hipótese.** Após a volta das fontes externas, o Debian volta a selecionar uma fonte externa e atualiza a hora de referência. Com referência local habilitada, o Ubuntu pode continuar recebendo hora do Debian durante a falha, com possível mudança de stratum.

1. Comece com o Debian sincronizado com uma fonte externa. No Ubuntu, confirme o Debian como fonte escolhida com `chronyc -n sources -v` e registre `chronyc tracking`. No painel, colha pelo menos 12 amostras em referência. Mantenha o mesmo cliente e intervalo em todas as fases.
2. No painel, clique em **Simular indisponibilidade**. Registre o horário, o resultado de `chronyc activity` no Debian e 12 amostras. Confira novamente `chronyc tracking` no Ubuntu. A última referência pode persistir por algum tempo. O indicador offline confirma a ação antes de uma eventual mudança no desvio ou no stratum.
3. Clique em **Recuperar sincronização**. Observe a volta de uma fonte externa selecionada e uma nova hora de referência. Registre o tempo mostrado, colha pelo menos 12 amostras e repita a consulta no Ubuntu. Se a fonte externa não voltar, registre recuperação não observada e o tempo de observação.
4. Exporte o CSV pela aba, compare o maior desvio absoluto, o stratum e a condição da fonte por fase. Registre a quantidade de amostras, a duração da interrupção e as configurações de contingência e de virtualização. A telemetria do painel mede o Debian, com resolução temporal limitada pelo intervalo de coleta. O teste do Ubuntu mede separadamente o efeito no cliente.
5. Confira a auditoria em **Trilha de Auditoria → NTP**. Teste a criação e remoção de uma fonte autorizada e a restauração. Confirme o perfil somente leitura com operador ou leitor.

Use `makestep` apenas na VM de laboratório quando uma correção imediata fizer parte do teste. Faça o experimento de falha e recuperação separadamente para distinguir o efeito do retorno da fonte do efeito de um salto manual do relógio.


O histórico identifica cada alteração antes de chamar o auxiliar. Em caso de perda da resposta,
atualize o painel. A API consulta o recibo privado da operação sob o bloqueio do serviço e
recupera a versão e seu backup. Enquanto o resultado permanecer desconhecido, novas alterações
ficam bloqueadas. Após reinício da API, uma operação em execução tem uma janela de até 310 segundos
antes da inspeção. Se o arquivo divergir tanto do original como do candidato, confira no Debian
a configuração, o serviço e o backup antes de restaurar manualmente um estado verificável.
