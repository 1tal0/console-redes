# ADR-003 — Provisionamento de desktops virtuais

**Status:** aceito.

## Contexto
Criar desktops sob demanda a partir de uma imagem-base, com reserva de capacidade, identidade própria,
recuperação de falhas e acesso remoto pelo Ubuntu (seções 8.3 e 8.3.1), em um único host Windows com ~2,5 GiB livres.

## Alternativas
1. Clones vinculados (`--options link`) a partir de snapshot.
2. Clones completos a partir de snapshot versionado (`clonevm --snapshot <versão do catálogo> --mode machine`; `v1.0.0` na decisão original).
3. Personalização por ISO de seed/cloud-init vs. **guest properties** do VirtualBox.
4. Agente como serviço do Windows vs. **tarefa agendada** do usuário dono das VMs.

## Escolha
Clone completo a partir do snapshot indicado no catálogo (`v1.0.0` na decisão; `v1.3.0` em uso desde 15/12/2026, ver
histórico em `infra/base-image/preparar-base.md`); personalização por guest properties lidas por
`lab-firstboot.service` (Guest Additions); agente como tarefa agendada no logon do usuário dono das VMs;
estado, reservas e tarefas no SQLite do console.

## Justificativa
- O snapshot torna o VDI da base somente leitura e fixa a versão de todas as instâncias; clone completo
  permite excluir a instância sem depender da cadeia de discos (clones vinculados travariam a base).
- Guest properties não exigem gerar mídia por instância e permitem ao convidado apagar a credencial após o uso
  e sinalizar `/Lab/FirstbootDone` (prontidão do convidado); cloud-init exigiria datasource NoCloud.
- O VBoxSVC é por usuário: um serviço do Windows em outra conta não enxergaria as VMs do projeto.
- Reserva em transação SQLite (`BEGIN IMMEDIATE`) impede dupla reserva; o `operationId` gravado na VM permite
  reconciliar timeouts sem clonar de novo.

## Consequências
- Clone completo ocupa disco (≈ 8 GB por instância) e leva mais tempo que o vinculado; medido em
  [medições](../evidencias/laboratorio/medicoes.md).
- Depende de Guest Additions na base e do usuário logado no host.
- Desktop **descartável**: dados apagados na exclusão ou ao fim da validade (política em
  [politica-dados.md](../laboratorio/politica-dados.md)).
