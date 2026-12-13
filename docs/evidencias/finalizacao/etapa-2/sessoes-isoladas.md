# Sessões e recuperação de contas

Verificação de 12 de dezembro de 2026 no host Windows, em diretórios temporários, sobre a árvore de trabalho baseada em `4b1be28abc9642c9f5728d52ecda1d44f5cd1590`. A API Express recebeu requisições HTTP reais em loopback e usou SQLite e bcrypt. Nenhuma senha do laboratório entrou no teste.

| Requisito | Verificação | Resultado observado |
|---|---|---|
| PEND-001 | Iniciar o esquema vazio e executar `scripts/account.js create-admin` com uma senha aleatória por stdin | Zero usuários iniciais, criação de uma conta administrativa e recusa de duplicidade |
| PEND-001 | Executar `rotate` no banco de teste | Login com a senha anterior devolveu 401. A nova senha autenticou |
| PEND-009 | Reutilizar token após logout | Logout devolveu 204 e a consulta posterior a `/api/auth/me` devolveu 401 |
| PEND-009 | Consultar sessão por polling e depois informar interação | O polling manteve o horário de atividade. A requisição com atividade atualizou o horário |
| PEND-009 | Atingir o prazo de inatividade ou o prazo absoluto | Ambos resultaram em 401. As datas das sessões foram antecipadas diretamente no banco de teste |
| PEND-009 | Enviar 11 tentativas concorrentes da mesma origem com credenciais inválidas | Dez tentativas obtiveram 401 e uma obteve 429. Após avançar a janela no banco, a conta autorizada autenticou |
| PEND-009 | Alterar a senha de uma conta com sessão ativa | A consulta com o token anteriormente emitido devolveu 401 |

Para verificar a compatibilidade do CLI antes da migração, foi criado outro banco temporário com a instrução `CREATE TABLE users` e a migração de `permissions_json` extraídas diretamente do commit implantado. Com uma conta de operador preexistente, a criação de um administrador alternativo funcionou, a duplicidade e a rotação de usuário inexistente foram recusadas, e a rotação da conta alternativa produziu um hash que aceitou somente a nova senha. A linha de operador permaneceu idêntica e `PRAGMA integrity_check` retornou `ok`.

As duas verificações de regressão já existentes do backend passaram e o frontend compilou em um diretório temporário. A validação de HTTPS, a recuperação pelo console das VMs e a substituição efetiva das credenciais do ambiente exigem evidências da implantação.
