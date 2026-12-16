# Apresentação final do Console N2

Apresentação acadêmica final do Console N2 (Redes de Computadores II, Bacharelado em Engenharia de Software,
IFCE Campus Acopiara): **4 slides em 16:9**, para cerca de 7min30s, seguindo as orientações do professor
(3 a 4 slides, evolução do projeto, tecnologias e parte de redes detalhada).

| Arquivo | Conteúdo |
|---|---|
| [Console-N2-Apresentacao-Final.pptx](Console-N2-Apresentacao-Final.pptx) | versão editável (diagramas em formas nativas do PowerPoint) |
| [Console-N2-Apresentacao-Final.pdf](Console-N2-Apresentacao-Final.pdf) | versão para projeção e entrega, exportada pelo PowerPoint |
| [imagens/](imagens/) | capturas reais recortadas, usadas nos slides 1 e 4, e logotipo institucional |
| [fonte/](fonte/) | scripts que geram as imagens, o `.pptx` e o `.pdf` |

## Slides
| Nº | Título | Conteúdo | Tempo |
|---|---|---|---|
| 1 | Console N2 | identificação, problema e solução, portal da N1.1 × console da N2, linha do tempo N1.1 → N1.2 → N2 | 1min30s |
| 2 | Tecnologias e arquitetura | tecnologias por responsabilidade, arquitetura (navegador, API, SQLite, auxiliares, serviços, agente) e fluxo de uma operação | 1min30s |
| 3 | Infraestrutura de rede e protocolos | topologia real (host-only, `lab` e NAT), interfaces e endereços, tabela de serviços e portas, segmentação | 2min30s |
| 4 | Automação, segurança e resultados | gerência, configuração versionada, provisionamento, segurança, evidências de DNS, DHCP, NTP e RDP, resultados medidos e conclusão | 2min |

## Origem das informações
Todos os dados vêm da documentação e das evidências do repositório; nada foi estimado para a apresentação.

| Informação | Fonte |
|---|---|
| Linha do tempo e N1.1/N1.2 | [documentação oficial, cap. 4](../documentacao-oficial/capitulos/04-evolucao-projeto.tex) |
| Topologia, endereços, interfaces, portas e isolamento | [04-infraestrutura.md](../04-infraestrutura.md), [diagrama de topologia](../documentacao-oficial/diagramas/fontes/topologia.tex) |
| FTP passivo 30000–30010 | [documentação oficial, cap. 9](../documentacao-oficial/capitulos/09-servicos-base.tex) |
| DNS, DHCP e NTP | [DNS_BIND9.md](../DNS_BIND9.md), [DHCP_KEA.md](../DHCP_KEA.md), [NTP_CHRONY.md](../NTP_CHRONY.md) |
| Tecnologias e versões | `frontend/package.json`, `backend/package.json`, `infra/console-redes-*` |
| Segurança e RBAC | [documentação oficial, cap. 15](../documentacao-oficial/capitulos/15-seguranca.tex) |
| Resultados (30/33 RF, NTP 100% e ≤ 0,55 ms, VM pronta em 89–133 s) | [documentação oficial, cap. 20 e 22](../documentacao-oficial/capitulos/22-resultados.tex) |

| Imagem | Captura original |
|---|---|
| `s1-n11-portal.png` | `documentacao-oficial/figuras/historico/n1-1/n11-portal-firefox.png` |
| `s1-n2-console.png` | `evidencias/validacao-final/05-servicos-estado-e-abas.png` |
| `s4-dns.png` | `evidencias/prioridade-2/dns-painel.png` |
| `s4-dhcp.png` | `evidencias/prioridade-2/dhcp-concessao-dinamica.png` |
| `s4-ntp.png` | `evidencias/prioridade-2/ntp-recovery.png` |
| `s4-rdp.png` | `evidencias/laboratorio/T-VDI-01/rdp-02-tarefa-no-desktop.png` |
| `logo-ifce.png` | `documentacao-oficial/figuras/institucionais/logo-ifce.png` |

## Como regenerar
Requisitos: Node.js 22 e, para o PDF, Windows com Microsoft PowerPoint.

```bash
cd docs/apresentacao-final/fonte
npm install          # pptxgenjs, sharp, react-icons e jszip (node_modules fora do Git)
npm run imagens      # recorta as capturas para ../imagens
npm run slides       # gera ../Console-N2-Apresentacao-Final.pptx
npm run pdf          # exporta ../Console-N2-Apresentacao-Final.pdf pelo PowerPoint
```

Para alterar textos ou cores, edite `fonte/gerar-apresentacao.js` (paleta em `K`) e gere de novo, ou edite o `.pptx`
diretamente no PowerPoint e exporte o PDF com `npm run pdf`.
