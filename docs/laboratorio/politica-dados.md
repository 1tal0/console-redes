# Persistência e retenção dos desktops (8.3.1, “Persistência”, p.8)

- **Tipo:** desktop **descartável**. Cada instância tem disco próprio (clone completo); nada é sincronizado com
  outros sistemas.
- **Destino dos dados:** os arquivos do usuário ficam no disco da VM até a exclusão. Ao **desligar**, o disco é
  preservado (a reserva de CPU/RAM é liberada). Ao **excluir** — manualmente ou ao fim da validade — a VM e o disco
  são apagados do host (`unregistervm --delete`).
- **Validade (TTL):** escolhida na solicitação (15–480 min, padrão 120). A partir de 15 min antes do fim, o painel
  mostra “Expira em breve: salve seus arquivos”. A exclusão por validade usa o mesmo caminho controlado
  (UUID + proprietário + estado “em exclusão” + auditoria com ator `SYSTEM`).
- **Logout:** sair do painel **não** apaga nem desliga a VM.
- **Credencial:** gerada por instância, guardada cifrada (AES-256-GCM, chave fora do banco), entregue só ao
  proprietário após a prontidão e apagada do banco quando a instância é excluída. A cópia transitória no canal
  host→convidado é removida pelo primeiro boot.
- **Atualização da base:** novas versões valem apenas para novas instâncias; instâncias existentes devem ser
  excluídas e solicitadas novamente.
