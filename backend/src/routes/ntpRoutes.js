const router = require('express').Router();
const { verifyToken, checkRole } = require('../middleware/authMiddleware');
const { read, telemetry, action, mutate, exportSamples } = require('../controllers/ntpController');

const readers = checkRole(['admin', 'operador', 'leitor']);
const admins = checkRole(['admin']);
router.get('/', verifyToken, readers, read);
router.post('/export', verifyToken, readers, exportSamples);
router.get('/telemetry', verifyToken, readers, telemetry);
router.post('/sources', verifyToken, admins, mutate('create'));
router.delete('/sources', verifyToken, admins, mutate('delete'));
router.post('/action', verifyToken, admins, action);
router.post('/restore/:versionId', verifyToken, admins, mutate('restore'));

module.exports = router;
