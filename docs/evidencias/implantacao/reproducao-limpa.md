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

## Reprodução do pacote em 13 de dezembro de 2026

Clone novo do repositório remoto em diretório temporário do Windows, com checkout do commit `8fa15902367a327033e62795796622b968af5456`. O Git informou zero alterações antes e depois das verificações. Ambiente de execução com Node.js 22.20.0, npm 10.9.3, Python 3.13.7 e Bash do Git para Windows. A última verificação terminou às 23:42:28 UTC.

| Procedimento no clone | Resultado observado |
|---|---|
| `npm ci --no-audit --no-fund --prefer-offline` em backend, vdi-agent e frontend, nessa ordem | Código zero em cada instalação. Foram instalados 240, 69 e 82 pacotes, respectivamente. O npm pôde utilizar o cache local. |
| `npm --prefix backend test` | 12 testes passaram, zero falhas e zero testes ignorados. Os cenários do VirtualBox deste comando usam um substituto de teste. |
| `npm --prefix frontend run build` | Vite 8.3.5 gerou o frontend em 3,11 s. Houve aviso de tamanho de bundle. |
| `node --test frontend/test/service-poll.test.mjs` | Passou o teste da última amostra válida e da indicação de três ciclos sem resposta. |
| `python tests/unit/test_ntp_helper.py` | Oito verificações passaram. |
| `python -m py_compile tests/carga/ntp-carga.py` e `bash -n infra/provisionar-conta-tecnica.sh` | Ambos terminaram com código zero. |
| Consulta aos nomes retornados por `git ls-files` | Zero arquivos com nome exato `.env` ou extensões `.key`, `.sqlite`, `.vdi`, `.vmdk`, `.vhd` e `.vhdx`. A conferência abrangeu somente os nomes dos arquivos deste commit. |

O resultado comprova a instalação das dependências e a construção do pacote a partir do repositório. A reprodução integral da implantação no Debian e no Ubuntu, o serviço do agente no Windows, o provisionamento real e o acesso RDP dependem de evidências de execução nos respectivos ambientes.
