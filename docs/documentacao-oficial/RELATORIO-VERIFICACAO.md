# Relatório de verificação da documentação oficial

Produzido em 16/12/2026. A seção final é gerada por `scripts/verificar-documentacao.py` a partir dos arquivos
efetivamente produzidos (PDF, `build/` e fontes); as contagens não foram estimadas.

## Fontes utilizadas

- **Documentos acadêmicos:** relatório da N1.1 (10/09/2026); *checklist* de demonstração e as duas fichas de
  documentação e diagnóstico da N1.2 (capturas de 21/09 e 30/09/2026); roteiros de avaliação da N1.1 e da N1.2;
  material da N2 (partes 1 e final); enunciado do projeto final (23/11/2026); documento de arquitetura da N1
  (18/09/2026). Todos lidos integralmente, com as imagens extraídas e inspecionadas.
- **Repositório:** `docs/` (requisitos, rastreabilidade, arquitetura, API, permissões, ADRs, implantação, segurança,
  testes, demonstração, correções e evidências), código de `backend/`, `frontend/`, `vdi-agent/`, `infra/` e
  `tests/`, e o histórico Git (157 commits até a tag).
- **Ambiente (somente leitura):** VirtualBox no host, Debian e Ubuntu por SSH: versões de pacotes, configuração
  real de BIND, Kea, Chrony, vsftpd e Apache, esquema do banco, interfaces, perfis do NetworkManager e o arquivo
  `VERSAO` da implantação.
- **Normas:** manual de normalização do IFCE, 3. ed. (2020), obtido no portal do IFCE; normas ABNT citadas.

## Problemas encontrados e corrigidos durante a produção

| Problema | Correção |
|---|---|
| A classe abnTeX2/memoir com `longtable` gera "ignored error: Infinite glue shrinkage" | aviso aceito pelos scripts de compilação; o PDF não é afetado (testado sem estilos, sem `caption` e com `longtable` carregado antes da classe) |
| O `latexmk` interrompe as repetições por causa desse aviso, deixando citações sem resolver | passagem explícita do BibTeX dentro de `build/` e duas passagens finais do `pdflatex` |
| Anos entre colchetes (`[2026]`) quebravam o `\bibitem` | anos protegidos com chaves |
| 135 linhas acima da margem por identificadores e caminhos sem pontos de quebra | `\arq` e `\comando` com o pacote `url`; `\hash` com `seqsplit`; conversor Markdown com larguras mínimas por coluna e quebras; ajustes pontuais de tabelas; restaram 2 linhas com menos de 12 pt de excesso |
| Diagramas com rótulos sobrepostos (topologia, componentes, implantação) | posições fixas, rótulos numerados e legendas abaixo do desenho |
| Afirmações conferidas contra o código e corrigidas antes da versão final | tipos de registro DNS editáveis (A, MX e CNAME), recibo do auxiliar (não é assinado), estados do laboratório (não há estado "aguardando"), propriedades gravadas na VM, total de permissões (30), contagem de requisitos validados (30 de 33), formato real da resposta da API |

## Divergências encontradas entre as fontes e o ambiente (registradas no texto)

- O Ubuntu informa **26.04 LTS** em `/etc/os-release`; a documentação Markdown e o tipo da VM no VirtualBox dizem
  25.04. Não há registro da data da atualização.
- A zona reversa tem **quatro registros PTR** para 192.168.100.10; o exemplo de instalação do `DNS_BIND9.md` mostra um.
- A tela de Observabilidade marca dados desatualizados após **10 s** (dois ciclos); as demais telas usam 15 s.
- O tamanho de um clone completo diverge entre o ADR-003 (≈ 8 GB) e as medições (≈ 100 MB); nenhuma das estimativas
  foi medida diretamente.
- Os percentis p95 recalculados dos dados brutos diferem dos do repositório em até 0,03 ms (método de interpolação).

## Limitações documentais e informações que não puderam ser verificadas

- **Logo do IFCE:** o portal do IFCE recusou o download automatizado; o logo do *Campus* Acopiara foi fornecido pelo
  desenvolvedor em 16/12/2026 e usado sem alterações (`figuras/institucionais/logo-ifce.png`, 1080 × 329 px), com
  proporções preservadas.
- **Nome e titulação do professor:** os documentos oficiais trazem apenas "Prof. Matias"; o nome completo e a
  titulação usados na folha de rosto foram confirmados pelo desenvolvedor.
- **Pontuação da N1.1:** o valor 10,0 consta do relatório do aluno; não há comprovação de nota oficial.
- **Conformidade com as normas:** a formatação foi configurada a partir do manual do IFCE e das normas citadas, mas não
  houve conferência por bibliotecário; não se declara conformidade integral.
- **Reação visual à expiração de sessão:** não observada ao vivo; a expiração foi confirmada pela API.
- **Ensaio com fala:** a duração da apresentação depende de um ensaio com cronômetro, ainda não realizado.
- **Capturas de pacotes:** os PCAP originais não foram abertos em ferramenta de conteúdo; apenas estatísticas de
  cabeçalho foram extraídas, e as cópias temporárias foram apagadas.
- **Revisão visual do PDF:** feita por renderização das páginas com diagramas, tabelas e figuras e pela verificação
  automatizada de margens; não houve leitura humana página a página de todo o documento.

<!-- verificacao-automatica -->
## Resultado da verificação automatizada

Gerado por `scripts/verificar-documentacao.py` a partir dos arquivos efetivamente produzidos.

| Item | Valor |
|---|---|
| avisos conhecidos da longtable (ignorados) | 22 |
| linhas excedendo a margem em mais de 10 pt (Overfull hbox) | 2 |
| referências bibliográficas listadas | 72 |
| capítulos (numerados) | 24 |
| partes | 7 |
| apêndices | 16 |
| anexos | 3 |
| figuras | 48 |
| tabelas | 23 |
| quadros | 42 |
| códigos (listagens) | 13 |
| diagramas TikZ (fontes) | 13 |
| figuras históricas copiadas (N1.1 e N1.2) | 21 |
| gráficos gerados dos dados | 4 |
| evidências inventariadas | 188 |
| páginas do PDF | 241 |
| páginas com texto a menos de 1 cm da borda | 0 |
| páginas em branco | 0 |

**Problemas:** 0


**Avisos:** 1

- 2 linhas excedem a margem em mais de 10 pt (maior: 17.6 pt)
