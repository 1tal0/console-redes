# Transporte do painel e do agente

O Ubuntu acessa `https://console.empresa.test:3443` na rede interna. O processo Node do Debian atende o HTML de produção, as rotas do navegador e a API em `/api`. O cliente usa uma URL relativa. O site publicado pelo Apache continua disponível no endereço definido para o laboratório. A API consulta o agente por `https://192.168.56.1:4443` na rede host-only. O agente verifica a origem administrativa e o bearer antes de executar operações.

## Emissão dos certificados

1. No Windows, com a conta do host que executa o VirtualBox, rode `infra/emitir-certificados.ps1` a partir da árvore do projeto. O script usa OpenSSL, disponível também com Git para Windows. A chave da CA, a chave do agente e o certificado do agente ficam em `%LOCALAPPDATA%\ConsoleN2\pki-private`, com ACL para essa conta e SYSTEM. A CA pública é copiada para `pki-public\ca.crt`. Guarde o hash desse arquivo para conferir sua transferência.
2. No console do Debian, como a conta técnica do backend, crie o pedido abaixo na primeira instalação. Preserve uma chave já usada por outra implantação.

```sh
mkdir -p "$HOME/.local/share/console-n2/tls"
cd "$HOME/.local/share/console-n2/tls"
umask 077
test ! -e painel.key && openssl req -new -newkey rsa:3072 -nodes \
  -keyout painel.key -out painel.csr -subj '/CN=console.empresa.test'
sha256sum painel.csr
```

3. Transfira apenas o CSR para o Windows. Confira o hash lido no próprio console Debian e assine o pedido. Substitua os dois argumentos pelo caminho e pelo hash reais.

```powershell
.\infra\emitir-certificados.ps1 -PainelCsr $caminhoDoPedido -ImpressaoCsr $hashConferidoNoDebian
```

4. Transfira os arquivos públicos `ca.crt` e `painel.crt` de `pki-public` para o diretório TLS do Debian. Confira a CA pelo hash original do Windows. Naquele diretório, execute `openssl verify -CAfile ca.crt -verify_hostname console.empresa.test painel.crt`. A chave do painel deve permanecer legível apenas pela conta técnica.
5. No Ubuntu, instale a mesma CA conferida em `/usr/local/share/ca-certificates/console-n2.crt` e execute `sudo update-ca-certificates`. Se o perfil do Firefox usar o depósito NSS próprio, importe a CA como autoridade confiável nesse perfil. Verifique pela interface do Firefox o emissor, o nome e a ausência de alerta ao abrir a URL do painel.

## Agente no Windows

Copie `vdi-agent/` e seu lockfile para um diretório da conta que administra as VMs. Execute `npm ci --omit=dev` nesse diretório com Node 22. Crie o arquivo privado `%LOCALAPPDATA%\ConsoleN2\pki-private\agent.env` usando os nomes de `.env.example`. Configure `AGENT_TLS_KEY` e `AGENT_TLS_CERT` para os arquivos correspondentes em `pki-private`. Configure o mesmo `VDI_AGENT_TOKEN` no agente e na API por canal privado. O inicializador `iniciar.ps1` carrega esse arquivo no processo do agente. No host medido, o diretório de execução é `%LOCALAPPDATA%\ConsoleN2\agent-runtime`.

No Debian, o processo Node precisa receber `NODE_EXTRA_CA_CERTS` **ao iniciar** para confiar na CA do agente. A unidade abaixo fornece essa variável. Para iniciar manualmente no console do Debian, exporte-a antes de `npm start`.

## Implantação permanente no Debian

1. Preserve a versão em execução, o arquivo de ambiente, um backup SQLite consistente e os parâmetros usados para iniciar as aplicações. Confirme acesso ao console do VirtualBox. Na transição, valide no Ubuntu o HTTPS, a conta administrativa alternativa e a recuperação local antes de substituir o processo que mantém o acesso anterior.
2. No checkout do Debian, instale as dependências a partir dos lockfiles. O material gerado pelo build precisa estar ao lado do backend em `frontend/dist`.

```sh
cd /home/italo/console-redes
npm --prefix frontend ci
npm --prefix frontend run build
npm --prefix backend ci --omit=dev
test -r frontend/dist/index.html
```

3. No arquivo privado `/etc/console-n2/backend.env` (root:console-n2 0640; `sudoedit`), preencha as variáveis de `backend/.env.example`. Até 13/12 este passo usava `backend/.env` no checkout; essa cópia foi removida em 15/12 ([segredos](seguranca/segredos.md)). Preserve seu proprietário e permissões restritas. Confirme que `node` está no PATH do systemd com a versão instalada para o projeto. Ajuste usuário, grupo e diretórios de `infra/console-n2.service` se o ambiente usar outro inventário. O processo mantém as permissões técnicas delimitadas aos auxiliares dos serviços.
4. Depois das validações prévias, encerre de forma ordenada o processo de transição que ocupa 3443 e o processo anterior da API que usa o mesmo banco e a fila. A unidade definitiva cria uma única API e desabilita a escuta de transição. Aplique a unidade a partir do checkout.

```sh
sudo install -m 0644 infra/console-n2.service /etc/systemd/system/console-n2.service
sudo systemctl daemon-reload
sudo systemctl enable --now console-n2
systemctl status console-n2 --no-pager
```

5. No Ubuntu, faça login em `https://console.empresa.test:3443`, abra uma rota do menu diretamente e confira o polling. O healthcheck deve responder com o certificado confiável. Em Laboratório, confira o inventário obtido pelo agente a partir do Debian. Encerre o Vite de desenvolvimento após a troca e confira os listeners da implantação.

```sh
# Ubuntu
curl --fail https://console.empresa.test:3443/api/health

# Debian
ss -ltn
journalctl -u console-n2 --since today --no-pager
```

O estado final esperado é a escuta 3443 na interface interna do Debian, o agente em 4443 na interface host-only do Windows e as antigas portas administrativas 3000 e 5173 fechadas. Ao reverter, pare a unidade nova antes de iniciar a anterior. Verifique a compatibilidade entre versão e banco e use os backups preservados se houver migração incompatível. Use o console independente para revalidar a identidade do servidor e o acesso administrativo.
