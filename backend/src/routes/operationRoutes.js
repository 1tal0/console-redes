const router = require('express').Router();
const controller = require('../controllers/operationController');
const { verifyToken, checkRole } = require('../middleware/authMiddleware');

router.use(verifyToken, checkRole(['admin', 'operador']));
router.get('/', controller.list);
router.get('/:id', controller.find);
router.post('/:id/reconcile', controller.reconcile);

module.exports = router;
