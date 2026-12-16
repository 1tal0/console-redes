# Evidências da documentação oficial

| Arquivo | Conteúdo |
|---|---|
| `inventario.csv` | todos os arquivos de `docs/evidencias/` (identificador, tema, caminho, tipo, tamanho e se está versionado), gerado por `scripts/gerar-inventario.py` |
| `esquema-banco-20261216.sql` | esquema do banco de produção, sem dados, extraído em 16/12/2026 com `sqlite3 -readonly database.sqlite .schema`; fonte do dicionário de dados |

As evidências propriamente ditas permanecem em [`docs/evidencias/`](../../evidencias/), organizadas por tema, cada
uma com um `README.md` que informa versão, ambiente, ação e resultado. Elas são referenciadas pelo documento por
caminho relativo, sem cópias.

**Dados sensíveis:** as evidências não contêm senhas, tokens nem chaves; credenciais aparecem mascaradas. A captura
da aprovação do serviço exclusivo teve a foto de perfil coberta. Os arquivos PCAP originais da N1.2 permanecem
apenas no Debian, fora do Git, porque podem conter credenciais de FTP, SMTP e IMAP em texto claro; o documento usa
somente estatísticas de cabeçalho obtidas com `scripts/pcap-estatisticas.py`.
