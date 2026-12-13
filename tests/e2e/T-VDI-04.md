# T-VDI-04 — Outro usuário tenta acesso; o proprietário exclui

Requisito: 7 (p.4), 8.3 (p.7), 8.3.1 item 9 (p.8). Automatizado em `backend/test/lab.test.js`.

| # | Ação | Resultado esperado |
|---|---|---|
| 1 | Operador A solicita VM; aguarda Disponível | Instância de A |
| 2 | Operador B abre Laboratório | A instância de A **não aparece** |
| 3 | Operador B chama `GET /api/lab/instances/<id-de-A>/connection` e `DELETE /api/lab/instances/<id-de-A>` (curl com o token de B) | **403** nas duas; eventos “negado” na auditoria |
| 4 | Leitor abre `/laboratorio` | Menu ausente; API responde 403 |
| 5 | Operador A exclui a própria VM | 202 → Excluída; base e VMs Debian/Ubuntu intactas (`VBoxManage list vms`) |
