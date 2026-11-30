const router = require('express').Router();
const { verifyToken, checkRole } = require('../middleware/authMiddleware');
const { read, query, mutate } = require('../controllers/dnsController');

const readers = checkRole(['admin', 'operador', 'leitor']);
const admins = checkRole(['admin']);
router.get('/', verifyToken, readers, read);
router.get('/query', verifyToken, readers, query);
router.post('/', verifyToken, admins, mutate('create'));
router.put('/', verifyToken, admins, mutate('update'));
router.delete('/', verifyToken, admins, mutate('delete'));
router.post('/restore', verifyToken, admins, mutate('restore'));

module.exports = router;
