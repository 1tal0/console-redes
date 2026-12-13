const express = require('express');
const router = express.Router();
const { getLogs, listSources } = require('../controllers/logController');
const { verifyToken, requirePermission } = require('../middleware/authMiddleware');

router.get('/sources', verifyToken, requirePermission('logs.read'), listSources);
router.get('/', verifyToken, requirePermission('logs.read'), getLogs);

module.exports = router;
