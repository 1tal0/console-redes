const express = require('express');
const lab = require('../controllers/labController');
const { verifyToken, requirePermission, checkRole } = require('../middleware/authMiddleware');

// Autorização por ação (permissões lab.*) e, no serviço, por proprietário da instância.
const router = express.Router();
router.use(verifyToken);

router.get('/overview', requirePermission('lab.read'), lab.overview);
router.get('/history', requirePermission('lab.read'), lab.history);
router.get('/logs', requirePermission('lab.read'), lab.logs);
router.get('/metrics', requirePermission('lab.read'), lab.metrics);
router.get('/tasks/:operationId', requirePermission('lab.read'), lab.task);
router.get('/instances/:id/transitions', requirePermission('lab.read'), lab.transitions);
router.get('/instances/:id/connection', requirePermission('lab.read'), lab.connection);
router.post('/instances', requirePermission('lab.provision'), lab.provision);
router.post('/instances/:id/start', requirePermission('lab.power'), lab.action('start'));
router.post('/instances/:id/stop', requirePermission('lab.power'), lab.action('stop'));
router.delete('/instances/:id', requirePermission('lab.delete'), lab.action('delete'));
router.get('/quotas/:userId', requirePermission('lab.read'), lab.getQuota);
router.put('/quotas/:userId', checkRole(['admin']), lab.setQuota);

module.exports = router;
