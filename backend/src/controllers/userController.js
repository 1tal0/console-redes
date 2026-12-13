const db = require('../database/init');
const bcrypt = require('bcryptjs');
const { PERMISSION_GROUPS, publicUser, validatePermissions } = require('../services/permissions');

const { MAILBOXES, validMailboxes, parseMailboxes } = require('../services/mailboxAccess');

const ROLES = ['admin', 'operador', 'leitor'];
const USER_FIELDS = 'id, name, username, role, created_at, permissions_json, mailboxes_json';
const INVALID_PERMISSIONS = 'Permissões inválidas para o perfil ou com dependências ausentes.';

function auditPermissions(res, permissions) {
  res.locals.auditReason = permissions.length
    ? `Permissões atribuídas: ${permissions.join(', ')}.`
    : 'Permissões específicas removidas.';
}

const getUsers = (req, res) => {
  db.all(
    `SELECT ${USER_FIELDS} FROM users ORDER BY id ASC`,
    [],
    (err, rows) => {
      if (err) {
        return res.status(500).json({ error: 'Erro ao listar utilizadores.' });
      }
      return res.json({ users: rows.map(publicUser), permissionGroups: PERMISSION_GROUPS, mailboxOptions: MAILBOXES });
    }
  );
};

const createUser = async (req, res) => {
  const { name, username, password, role, permissions = [], mailboxes = [] } = req.body || {};

  if (!name || !username || !password || !role) {
    return res.status(400).json({ error: 'Nome, utilizador, palavra-passe e perfil são obrigatórios.' });
  }

  if (!ROLES.includes(role)) {
    return res.status(400).json({ error: 'Perfil inválido. Utilize admin, operador ou leitor.' });
  }
  if (!validMailboxes(mailboxes)) return res.status(400).json({ error: 'Caixas de teste inválidas.' });
  if (!validatePermissions(permissions, role)) return res.status(400).json({ error: INVALID_PERMISSIONS });

  if (String(password).length < 6) {
    return res.status(400).json({ error: 'A palavra-passe deve ter no mínimo 6 caracteres.' });
  }

  try {
    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);

    db.run(
      'INSERT INTO users (name, username, password, role, permissions_json, mailboxes_json) VALUES (?, ?, ?, ?, ?, ?)',
      [name.trim(), username.trim(), hashedPassword, role, JSON.stringify([...new Set(permissions)]), JSON.stringify(mailboxes)],
      function (err) {
        if (err) {
          if (err.message && err.message.includes('UNIQUE')) {
            return res.status(409).json({ error: 'Já existe um utilizador com este username.' });
          }
          return res.status(500).json({ error: 'Erro ao criar utilizador.' });
        }

        res.locals.auditResource = `Usuário #${this.lastID}`;
        if (permissions.length) auditPermissions(res, permissions);
        if (mailboxes.length) res.locals.auditReason = [res.locals.auditReason, 'Caixas atribuídas: ' + mailboxes.join(', ')].filter(Boolean).join(' · ');
        db.get(
          `SELECT ${USER_FIELDS} FROM users WHERE id = ?`,
          [this.lastID],
          (getErr, user) => {
            if (getErr) {
              return res.status(201).json({ message: 'Utilizador criado com sucesso.', id: this.lastID });
            }
            return res.status(201).json({ message: 'Utilizador criado com sucesso.', user: publicUser(user) });
          }
        );
      }
    );
  } catch (err) {
    return res.status(500).json({ error: 'Erro ao processar a palavra-passe.' });
  }
};

const updateUser = (req, res) => {
  const { id } = req.params;
  const { name, role, password, permissions, mailboxes } = req.body || {};

  // A atribuição operacional altera somente as caixas e confere a identidade
  // e o perfil observados pelo administrador antes da gravação.
  if (req.body?.expectedUsername !== undefined) {
    const { expectedUsername, expectedRole } = req.body;
    if (!validMailboxes(mailboxes) || typeof expectedUsername !== 'string' || !ROLES.includes(expectedRole) ||
        Object.keys(req.body).some(key => !['expectedUsername', 'expectedRole', 'mailboxes'].includes(key))) {
      return res.status(400).json({ error: 'Atribuição de caixas inválida.' });
    }
    return db.get('SELECT mailboxes_json FROM users WHERE id = ? AND username = ? AND role = ?',
      [id, expectedUsername, expectedRole], (readError, row) => {
        if (readError) return res.status(500).json({ error: 'Falha ao consultar a atribuição.' });
        if (!row) return res.status(409).json({ error: 'Usuário ou perfil mudou. Confira a atribuição.' });
        const previous = parseMailboxes(row.mailboxes_json);
        db.run('UPDATE users SET mailboxes_json = ? WHERE id = ? AND username = ? AND role = ? AND mailboxes_json = ?',
          [JSON.stringify(mailboxes), id, expectedUsername, expectedRole, row.mailboxes_json], function (err) {
            if (err) return res.status(500).json({ error: 'Falha ao atribuir as caixas.' });
            if (this.changes !== 1) return res.status(409).json({ error: 'Atribuição alterada durante a operação.' });
            res.locals.auditResource = `Usuário #${id}`;
            res.locals.auditReason = `Caixas anteriores: ${previous.join(', ') || 'nenhuma'}. Caixas atuais: ${mailboxes.join(', ') || 'nenhuma'}.`;
            return res.json({ id: Number(id), username: expectedUsername, role: expectedRole, mailboxes });
          });
      });
  }

  if (!name || !role) {
    return res.status(400).json({ error: 'Nome e perfil são obrigatórios.' });
  }

  if (!ROLES.includes(role)) {
    return res.status(400).json({ error: 'Perfil inválido. Utilize admin, operador ou leitor.' });
  }
  if (mailboxes !== undefined && !validMailboxes(mailboxes)) return res.status(400).json({ error: 'Caixas de teste inválidas.' });
  if (permissions !== undefined && !validatePermissions(permissions, role)) {
    return res.status(400).json({ error: INVALID_PERMISSIONS });
  }

  db.get('SELECT * FROM users WHERE id = ?', [id], async (err, user) => {
    if (err) {
      return res.status(500).json({ error: 'Erro ao localizar o utilizador.' });
    }
    if (!user) {
      return res.status(404).json({ error: 'Utilizador não encontrado.' });
    }

    // Impede que o utilizador autenticado altere o próprio papel
    if (Number(req.user.id) === Number(user.id) && role !== user.role) {
      return res.status(400).json({ error: 'Você não pode alterar o seu próprio papel de acesso.' });
    }

    // Impede rebaixar o último administrador
    if (user.role === 'admin' && role !== 'admin') {
      db.get(
        "SELECT COUNT(*) AS total FROM users WHERE role = 'admin'",
        [],
        async (countErr, row) => {
          if (countErr) {
            return res.status(500).json({ error: 'Erro ao validar perfis de administrador.' });
          }
          if (row.total <= 1) {
            return res.status(400).json({ error: 'Não é permitido rebaixar o último administrador.' });
          }
          return persistUpdate();
        }
      );
    } else {
      return persistUpdate();
    }

    async function persistUpdate() {
      try {
        let hashedPassword = user.password;
        if (password && String(password).trim() !== '') {
          if (String(password).length < 6) {
            return res.status(400).json({ error: 'A palavra-passe deve ter no mínimo 6 caracteres.' });
          }
          const salt = await bcrypt.genSalt(10);
          hashedPassword = await bcrypt.hash(password, salt);
        }

        const assigned = permissions === undefined ? null : [...new Set(permissions)];
        db.run(
          `UPDATE users SET name = ?, role = ?, password = ?, mailboxes_json = COALESCE(?, mailboxes_json),
            permissions_json = CASE WHEN ? = 'operador'
              THEN COALESCE(?, permissions_json) ELSE '[]' END
            WHERE id = ?`,
          [name.trim(), role, hashedPassword, mailboxes === undefined ? null : JSON.stringify(mailboxes), role, assigned && JSON.stringify(assigned), id],
          function (updateErr) {
            if (updateErr) {
              return res.status(500).json({ error: 'Erro ao atualizar utilizador.' });
            }

            if (assigned && role === 'operador') auditPermissions(res, assigned);
            if (user.role === 'operador' && role !== 'operador') auditPermissions(res, []);
            if (mailboxes) {
              const previous = parseMailboxes(user.mailboxes_json);
              const added = mailboxes.filter(address => !previous.includes(address));
              const removed = previous.filter(address => !mailboxes.includes(address));
              if (added.length || removed.length) {
                res.locals.auditReason = [res.locals.auditReason,
                  added.length && 'Caixas atribuídas: ' + added.join(', '),
                  removed.length && 'Caixas revogadas: ' + removed.join(', ')
                ].filter(Boolean).join(' · ');
              }
            }
            db.get(
              `SELECT ${USER_FIELDS} FROM users WHERE id = ?`,
              [id],
              (getErr, updated) => {
                if (getErr) {
                  return res.json({ message: 'Utilizador atualizado com sucesso.' });
                }
                return res.json({ message: 'Utilizador atualizado com sucesso.', user: publicUser(updated) });
              }
            );
          }
        );
      } catch (hashErr) {
        return res.status(500).json({ error: 'Erro ao processar a palavra-passe.' });
      }
    }
  });
};

const deleteUser = (req, res) => {
  const { id } = req.params;
  const targetId = Number(id);

  if (Number(req.user.id) === targetId) {
    return res.status(400).json({ error: 'Não é permitido excluir o próprio utilizador autenticado.' });
  }

  db.get('SELECT * FROM users WHERE id = ?', [targetId], (err, user) => {
    if (err) {
      return res.status(500).json({ error: 'Erro ao localizar o utilizador.' });
    }
    if (!user) {
      return res.status(404).json({ error: 'Utilizador não encontrado.' });
    }

    const finishDelete = () => {
      db.run('DELETE FROM users WHERE id = ?', [targetId], function (delErr) {
        if (delErr) {
          return res.status(500).json({ error: 'Erro ao remover utilizador.' });
        }
        return res.json({ message: 'Utilizador removido com sucesso.' });
      });
    };

    if (user.role === 'admin') {
      db.get("SELECT COUNT(*) AS total FROM users WHERE role = 'admin'", [], (countErr, row) => {
        if (countErr) {
          return res.status(500).json({ error: 'Erro ao validar perfis de administrador.' });
        }
        if (row.total <= 1) {
          return res.status(400).json({ error: 'Não é permitido excluir o último administrador.' });
        }
        return finishDelete();
      });
    } else {
      return finishDelete();
    }
  });
};

module.exports = { getUsers, createUser, updateUser, deleteUser };
