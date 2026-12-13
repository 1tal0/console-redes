# Capacidade e perfis do laboratório (8.3, p.7; 8.3.1 item 1, p.8)

## Inventário do host (13/12/2026, `vdi-agent` e `Get-CimInstance`)
| Recurso | Total | Já em uso pela estrutura | Observação |
|---|---|---|---|
| CPU | 10 núcleos / 12 threads (i5-1235U) | Debian 1 vCPU + Ubuntu 2 vCPU + Windows | vCPU não equivale a núcleo físico |
| RAM | 16 069 MiB | Debian 2048 + Ubuntu 4096 + Windows/aplicativos ≈ 7,4 GiB | **≈ 2,5 GiB livres medidos** com tudo ligado |
| Disco | C: ≈ 137 GB livres | Debian 15 GiB, Ubuntu 18 GiB, base 7,6 GiB ocupados | clone completo ≈ 8 GiB cada |

## Limites adotados (variáveis `LAB_*` do backend)
| Limite | Valor | Justificativa |
|---|---|---|
| VMs do laboratório (inclui desligadas) | 2 | disco e o teste completo com 3 VMs ativas (Debian, Ubuntu, 1 desktop) |
| vCPU reservadas | 4 | 12 threads − 3 vCPU já atribuídas − margem para o Windows |
| RAM reservada | 3072 MiB | teto teórico; a **memória física livre medida** é verificada antes de cada clonagem |
| Margem do host | 512 MiB | a clonagem só começa se `livre ≥ RAM do perfil + 512 MiB`; senão espera até 15 min e falha liberando a reserva |
| Cota padrão por usuário | 1 VM, 2 vCPU, 2048 MiB | uma sessão por pessoa no protótipo |

## Perfis
| Perfil | vCPU | RAM | Uso | Compatibilidade com o host atual |
|---|---|---|---|---|
| micro | 1 | 1024 MiB | desktop XFCE, navegador leve | cabe (1024 + 512 ≤ 2,5 GiB livres) |
| standard | 1 | 1536 MiB | IDE leve | cabe com folga reduzida |
| power | 2 | 2048 MiB | compilação | **no limite**: só com o Ubuntu reduzido ou o host atuando como terminal (adaptação prevista na seção 8.3) |

Os perfis do enunciado (1 vCPU/2 GiB e 2 vCPU/4 GiB) foram reduzidos porque 4 GiB não cabem na memória livre
medida. Capacidade para uma turma inteira **não** é demonstrada (limite declarado na seção 8.3).
