const router = require('express').Router();
const { verifyToken, checkRole } = require('../middleware/authMiddleware');
const { read, leases, mutate } = require('../controllers/dhcpController');

const readers = checkRole(['admin', 'operador', 'leitor']);
const admins = checkRole(['admin']);
router.get('/', verifyToken, readers, read);
router.get('/leases', verifyToken, readers, leases);
router.post('/reservations', verifyToken, admins, mutate('create'));
router.put('/reservations', verifyToken, admins, mutate('update'));
router.delete('/reservations', verifyToken, admins, mutate('delete'));
router.post('/restore/:versionId', verifyToken, admins, mutate('restore'));

module.exports = router;
