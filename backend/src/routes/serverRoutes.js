const router = require('express').Router();
const { getServers } = require('../controllers/serverController');
const { verifyToken } = require('../middleware/authMiddleware');

// Somente consulta, para os três perfis (seção 4, item 2, p.2): servidor gerenciado e host do laboratório.
router.get('/', verifyToken, getServers);

module.exports = router;
