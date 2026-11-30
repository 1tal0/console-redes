# DHCP interno do Console N2

O modelo gerenciado usa Kea DHCPv4 exclusivamente em `enp0s8/192.168.100.10`, com pool `192.168.100.100–150`, servidor DNS `192.168.100.10` e validade de 600 segundos. O Debian conserva IP estático. A rede interna fica sem gateway anunciado. O painel altera apenas reservas por MAC. O restante da configuração deve corresponder ao modelo, em JSON padrão, inclusive ao restaurar um backup.

## Preparação no Debian e no VirtualBox

1. No VirtualBox, confirme que o adaptador correspondente a `enp0s8` está em **Rede Interna** e que o Ubuntu está na mesma rede. Compare o MAC do adaptador com `ip link show enp0s8`. Garanta que não existe outro DHCP no segmento, inclusive no hipervisor. Reserve no plano de endereçamento todos os IPs estáticos antes de ativar o pool. Guarde a configuração de rede atual do Ubuntu e mantenha o console da VM acessível.
2. Instale `kea-dhcp4-server` no Debian com o segmento de laboratório isolado durante a preparação. Use a unidade padrão `kea-dhcp4-server.service`, que deve carregar `/etc/kea/kea-dhcp4.conf`. Confira com `systemctl cat kea-dhcp4-server` antes de reiniciar, em especial se houver overrides.
3. O modelo usa memfile no caminho padrão com compactação LFC desativada para o laboratório. Em uma migração com dados existentes, preserve o CSV e seus arquivos de compactação. Se houver `.1`, `.2` ou `.completed`, o painel informa a necessidade de migrar o memfile. Use uma instância de laboratório nova ou consolide os dados em manutenção com as ferramentas do Kea. Preserve os leases ao restaurar configurações.
4. Na raiz do repositório, instale o auxiliar e o modelo como arquivos protegidos do root:

```bash
sudo install -D -o root -g root -m 0755 infra/console-redes-dhcp /usr/local/sbin/console-redes-dhcp
sudo install -D -o root -g root -m 0644 infra/kea-dhcp4.lab.json /usr/local/share/console-redes/kea-dhcp4.lab.json
```

Faça backup do arquivo existente antes de aplicar o modelo. Se precisar preservar reservas, inclua no arquivo somente pares de MAC e IPv4 compatíveis com o modelo. Valide o candidato antes de instalá-lo na configuração ativa.

```bash
sudo cp -a /etc/kea/kea-dhcp4.conf "/etc/kea/kea-dhcp4.conf.antes-console.$(date +%Y%m%d%H%M%S)"
sudo /usr/sbin/kea-dhcp4 -t /usr/local/share/console-redes/kea-dhcp4.lab.json
```

Para uma instalação inicial sem reservas a preservar, após a validação:

```bash
sudo install -o root -g root -m 0644 /usr/local/share/console-redes/kea-dhcp4.lab.json /etc/kea/kea-dhcp4.conf
sudo /usr/sbin/kea-dhcp4 -t /etc/kea/kea-dhcp4.conf && sudo systemctl restart kea-dhcp4-server
sudo visudo -f /etc/sudoers.d/console-n2
```

No editor do sudoers, acrescente para a conta Linux que executa o backend:

```sudoers
italo ALL=(root) NOPASSWD: /usr/local/sbin/console-redes-dhcp ""
```

O auxiliar executa `kea-dhcp4 -t` e `systemctl restart kea-dhcp4-server` com argumentos controlados. Valide com `sudo visudo -c` e reinicie o backend. Teste como `italo`:

```bash
printf '%s\n' '{"operation":"read"}' | sudo -n /usr/local/sbin/console-redes-dhcp
printf '%s\n' '{"operation":"leases"}' | sudo -n /usr/local/sbin/console-redes-dhcp
```

## Aceitação

| Teste | Resultado esperado |
| --- | --- |
| Mude a conexão interna do Ubuntu de estática para DHCP usando o gerenciador de rede da VM. | IP entre .100 e .150 sem reserva, DNS .10 e concessão ativa no painel. Confira `ip -4 addr` e `resolvectl status` para a interface do laboratório. |
| Registre quem respondeu durante a obtenção ou renovação. | No Debian, execute `sudo tcpdump -ni enp0s8 -vv 'udp port 67 or udp port 68'` se o tcpdump estiver instalado. O Server Identifier esperado é 192.168.100.10. Confira também `sudo journalctl -u kea-dhcp4-server -n 30 --no-pager`. |
| Valide o DNS recebido. | No Ubuntu, consulte `resolvectl query site.empresa.test` e abra o site. Remova apenas a entrada manual de teste do arquivo hosts se existir. |
| No Console, crie reserva .20 para o MAC real do Ubuntu, confirmando que o IP está livre. Libere a concessão anterior e reconecte a interface pelo gerenciador de rede. | O Ubuntu obtém .20 e o painel mostra a concessão correspondente à reserva atual. |
| Tente usar .10 ou duplicar o MAC/IP. | A operação é rejeitada e a configuração permanece igual. |
| Exclua a reserva e atualize o painel antes de agir no cliente. | A reserva some. A concessão existente pode continuar ativa até liberação, renovação ou expiração. |
| Restaure o estado anterior à exclusão. | A reserva volta, surge nova versão na aba de histórico e a ação aparece na auditoria DHCP. |

Os backups ficam em `/var/backups/console-redes/dhcp`. A restauração recupera o arquivo anterior à operação escolhida. Para reverter a migração do cliente, reaplique os parâmetros estáticos previamente registrados pelo gerenciador de rede da VM.
