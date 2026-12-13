# Reprodução em diretório limpo (seção 9.5, p.12)

- **Máquina / usuário:** host físico Windows 11, usuário dono do repositório; Node.js v22.20.0; Python 3.13
- **Origem:** `git clone https://github.com/1tal0/console-redes.git` em diretório temporário novo (sem node_modules, sem .env, sem banco)
- **Ação:** `npm ci` (backend, vdi-agent, frontend) → `npm test` (backend) → `vite build` → teste do frontend → teste Python do auxiliar NTP → `py_compile` do gerador de carga → `bash -n` do provisionamento → busca de arquivos sensíveis versionados

## Saída registrada

```
inicio 2026-12-13T14:39:04Z
HEAD 4cf22ca41dacc55139b4edeb1d8f6acb9839c317
0
added 240 packages in 31s
added 69 packages in 5s
added 82 packages in 24s
# tests 10
# pass 10
# fail 0
[32m✓ built in 2.88s[39m
# pass 1
# fail 0
ok - test_ntp_helper (8 verificações)
py_compile ok
bash -n ok
0
fim 2026-12-13T14:40:31Z
```

| Verificação | Esperado | Obtido |
|---|---|---|
| Árvore limpa após clone | 0 alterações | 0 |
| Testes do backend | 10/10 | 10/10 |
| Build do frontend | sucesso | sucesso |
| Teste do frontend | 1/1 | 1/1 |
| Teste do auxiliar NTP | ok | ok |
| Arquivos .env/.key/.sqlite/.vdi versionados | 0 | 0 |

**Continua manual (não validado aqui):** instalação dos serviços no Debian, certificados, conta técnica (`infra/provisionar-conta-tecnica.sh`), preparação da imagem-base e agente como tarefa agendada.
