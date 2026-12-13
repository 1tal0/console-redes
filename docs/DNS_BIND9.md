# DNS interno do Console N2

O módulo gerencia duas zonas primárias estáticas no Debian 192.168.100.10. Os arquivos devem ser regulares, pertencer ao root e permitir leitura ao processo do BIND. Use a rede interna 192.168.100.0/24. Atualizações dinâmicas e arquivos de journal são incompatíveis com a edição pelo console.

## Preparar o Debian

Instale `bind9`, `bind9-utils` e `dnsutils`. Se já houver zonas no servidor, confira os caminhos e preserve os registros locais. Em `/etc/bind/named.conf.local`, declare:

```conf
zone "empresa.test" {
    type primary;
    file "/etc/bind/db.empresa.test";
    allow-update { none; };
    allow-transfer { none; };
};
zone "100.168.192.in-addr.arpa" {
    type primary;
    file "/etc/bind/db.192.168.100";
    allow-update { none; };
    allow-transfer { none; };
};
```

Inclua ou ajuste estas diretivas dentro do bloco `options` existente em `/etc/bind/named.conf.options`:

Configuração **efetivamente implantada** (conferida com `named-checkconf -p` em 13/12/2026):

```conf
acl "redes_lab" { 127.0.0.1/32; 192.168.100.0/24; };
options {
    listen-on { 127.0.0.1; 192.168.100.10; };
    allow-query { "redes_lab"; };
    recursion yes;
    allow-recursion { "redes_lab"; };
};
```

A recursão existe apenas para a rede do laboratório (clientes resolvem nomes externos pelo Debian); o BIND não
escuta na host-only nem na NAT e não responde fora da `redes_lab` (consulta a partir do host 192.168.56.1: sem
resposta). Não é um resolvedor aberto (seção 8.1). Para um servidor só autoritativo, use `recursion no;`.

Exemplo inicial de `/etc/bind/db.empresa.test`:

```dns
$TTL 300
@ IN SOA ns.empresa.test. hostmaster.empresa.test. (2026113000 3600 600 604800 300)
@ IN NS ns.empresa.test.
@ IN MX 10 mail.empresa.test.
ns IN A 192.168.100.10
site IN A 192.168.100.10
mail IN A 192.168.100.10
console IN A 192.168.100.10
```

Exemplo inicial de `/etc/bind/db.192.168.100`:

```dns
$TTL 300
@ IN SOA ns.empresa.test. hostmaster.empresa.test. (2026113000 3600 600 604800 300)
@ IN NS ns.empresa.test.
10 IN PTR console.empresa.test.
```

Em uma instalação nova, ajuste o serial de exemplo para a data UTC de implantação no formato `YYYYMMDD00`. Para zonas existentes, preserve a sequência de seriais.

```bash
sudo named-checkconf -z
sudo systemctl restart named.service
sudo install -D -o root -g root -m 0644 infra/console_redes_receipt.py /usr/local/sbin/console_redes_receipt.py
sudo install -D -o root -g root -m 0755 infra/console-redes-dns /usr/local/sbin/console-redes-dns
sudo visudo -f /etc/sudoers.d/console-n2
```

Acrescente a regra ao arquivo de sudoers. A conta abaixo é a utilizada para executar o backend no laboratório:

```sudoers
italo ALL=(root) NOPASSWD: /usr/local/sbin/console-redes-dns ""
```

O auxiliar chama `named-checkzone`, `named-checkconf` e `rndc reload` com argumentos controlados. Também consulta o journal fixo de `named.service` e escreve somente nos dois arquivos de zona e no diretório privado de backups. Valide com `sudo visudo -c` e reinicie o backend.

## Teste de aceitação no Ubuntu

1. Configure 192.168.100.10 como DNS da conexão do laboratório e retire do arquivo hosts as entradas manuais dos nomes usados no teste.
2. Execute `dig @192.168.100.10 site.empresa.test A`, `getent ahostsv4 site.empresa.test` e abra `http://site.empresa.test` no navegador.
3. Crie `teste.empresa.test` no painel como A para 192.168.100.10. Confirme o novo serial e o resultado no Ubuntu. Execute `dig @192.168.100.10 -x 192.168.100.10` para verificar o PTR principal.
4. Consulte `inexistente.empresa.test` e confira `NXDOMAIN`. No histórico, restaure o estado anterior à criação e repita a consulta de `teste.empresa.test` após expirar o TTL ou limpar o cache do cliente.
5. Entre como operador ou leitor e confira que a consulta continua disponível e a API devolve 403 para alterações.

Os backups ficam em `/var/backups/console-redes/dns`. O SQLite registra os snapshots anterior e posterior. A restauração usa o backup do estado anterior à operação escolhida e grava novos seriais. Alterações feitas diretamente nos arquivos podem ser substituídas ao restaurar. Preserve o SQLite e o diretório de backups juntos.


O histórico identifica cada alteração antes de chamar o auxiliar. Em caso de perda da resposta,
atualize o painel. A API consulta o recibo privado da operação sob o bloqueio do serviço e
recupera a versão e seu backup. Enquanto o resultado permanecer desconhecido, novas alterações
ficam bloqueadas. Após reinício da API, uma operação em execução tem uma janela de até 310 segundos
antes da inspeção. Se o arquivo divergir tanto do original como do candidato, confira no Debian
a configuração, o serviço e o backup antes de restaurar manualmente um estado verificável.
