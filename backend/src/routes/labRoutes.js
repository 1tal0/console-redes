const express = require('express');
const router = express.Router();
const labController = require('../controllers/labController');

const { verifyToken, checkRole } = require('../middleware/authMiddleware');

router.use(verifyToken, checkRole(['admin']));

router.get('/overview', labController.overview);
router.get('/history', labController.history);
router.post('/provision', labController.provision);
router.post('/vms/:name/power', labController.power);
router.delete('/vms/:name', labController.remove);

module.exports = router;