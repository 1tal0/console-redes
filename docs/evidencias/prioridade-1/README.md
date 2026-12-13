# Migração do Ubuntu para DHCP e DNS interno

Verificação realizada em 4 de dezembro de 2026 pelo console local das VMs.

| Item | Resultado observado |
| --- | --- |
| Debian | `enp0s8` configurada como estática em `/etc/network/interfaces`, endereço `192.168.100.10/24`. Cópia anterior de `kea-dhcp4.conf` e inventário de rede em `~/rede-antes-Ak0Z/`. |
| Reserva no Console N2 | Criada pelo administrador na aba DHCP. Versão 1, evento de auditoria 6019, resultado sucesso, HTTP 201. Reserva confirmada em `/etc/kea/kea-dhcp4.conf`. |
| Kea | Ativo na interface interna. Faixa dinâmica de `.100` a `.150`. O painel mostrou o cliente `ubuntu`, MAC `08:00:27:22:87:5b`, endereço `192.168.100.20`, estado ativo e origem “Reserva atual”. Concessão observada das 13:44:07 às 13:54:07. [Captura do console](concessao.png) |
| Ubuntu | Perfil `enp0s3` em modo automático. O NetworkManager recebeu IP `.20/24`, identificador do servidor DHCP `.10`, DNS `.10` e validade de 600 segundos. |
| DNS interno | A primeira consulta após o DHCP falhou. Foi aplicado o domínio de roteamento persistente `~empresa.test` na conexão interna. Após a limpeza do cache, `resolvectl query` identificou a interface `enp0s3` e o endereço `.10`. A entrada antiga do site em `/etc/hosts` estava comentada. |
| HTTP e rota externa | `getent ahostsv4 site.empresa.test` retornou `.10`. O Apache retornou HTTP 200 por nome e o Firefox abriu o site. A rota padrão continuou via `10.0.3.2` na `enp0s8`, e o teste HTTPS externo retornou HTTP 200. [Captura do Ubuntu](site-ubuntu.png) |

## Retorno ao endereço manual

O inventário e a configuração anterior do perfil estão em `~/rede-antes-eg5H/` no Ubuntu, juntamente com a saída dos testes em `validacao.txt`. Para recuperar a conexão manual na sessão local do VirtualBox, execute:

```sh
nmcli connection up enp0s3-retorno-manual ifname enp0s3
```

Para voltar à configuração DHCP validada, execute `nmcli connection up enp0s3 ifname enp0s3`. Para desfazer também a reserva no servidor, use a restauração do estado anterior à operação 1 no histórico DHCP, após conferir eventuais alterações posteriores.
