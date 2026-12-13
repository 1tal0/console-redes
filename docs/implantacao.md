# Implantação, atualização e reversão

> Documento em construção nesta fase; a versão completa é consolidada na Fase 5.

## Conferir que o código implantado é o do repositório (NV-06)

Máquina: **Debian-Server**. Usuário: o administrador humano (não a conta do serviço).

```bash
cd ~/console-redes            # ou /opt/console-n2 após a PEND-011
git remote -v                 # deve apontar para https://github.com/1tal0/console-redes.git
git fetch origin --tags
git status --short            # deve sair vazio (nenhuma alteração local)
git rev-parse HEAD            # anotar
git rev-parse origin/main     # deve ser igual ao anterior (ou à tag entrega-final-n2)
```

Se o diretório veio da mídia de preparação (ISO) e não for um clone Git, substitua-o por um clone real:

```bash
sudo systemctl stop console-n2
mv ~/console-redes ~/console-redes.iso-$(date +%Y%m%d%H%M)
git clone https://github.com/1tal0/console-redes.git ~/console-redes
cp ~/console-redes.iso-*/backend/.env ~/console-redes/backend/.env      # segredos locais
cp -a ~/console-redes.iso-*/backend/keys ~/console-redes/backend/       # chave SSH local
cp -a ~/console-redes.iso-*/backend/src/database/database.sqlite* ~/console-redes/backend/src/database/
cd ~/console-redes/backend && npm ci --omit=dev
cd ../frontend && npm ci && npm run build
sudo systemctl start console-n2 && systemctl is-active console-n2
curl --fail https://console.empresa.test:3443/api/health
```

Registre a saída em `docs/evidencias/implantacao/nv-06.txt`.
