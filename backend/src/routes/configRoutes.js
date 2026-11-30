const router = require('express').Router();
const { verifyToken, checkRole } = require('../middleware/authMiddleware');
const { readConfig, queue, updateConfig, restoreVersion } = require('../controllers/configController');

const readers = checkRole(['admin', 'operador', 'leitor']);
const admins = checkRole(['admin']);

router.get('/postfix/queue', verifyToken, readers, queue);
router.get('/:service', verifyToken, readers, readConfig);
router.put('/:service', verifyToken, admins, updateConfig);
router.post('/:service/restore/:versionId', verifyToken, admins, restoreVersion);

module.exports = router;
