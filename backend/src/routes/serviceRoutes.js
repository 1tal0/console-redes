const router = require('express').Router();
const { executeServiceAction, listServices, getService } = require('../controllers/serviceController');
const { verifyToken, requirePermission } = require('../middleware/authMiddleware');

router.get('/', verifyToken, listServices);
router.get('/:serviceName', verifyToken, getService);
router.post('/:serviceName/:action', verifyToken, requirePermission(req => `services.${req.params.serviceName}.${req.params.action}`), executeServiceAction);

module.exports = router;
