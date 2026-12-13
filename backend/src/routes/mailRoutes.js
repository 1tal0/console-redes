const express = require('express');
const router = express.Router();
const { getEmails, getEmail, sendEmail } = require('../controllers/mailController');
const { verifyToken, requirePermission } = require('../middleware/authMiddleware');

const { requireMailbox } = require('../services/mailboxAccess');

router.get('/', verifyToken, requirePermission('mail.read'), requireMailbox, getEmails);
router.get('/message', verifyToken, requirePermission('mail.read'), requireMailbox, getEmail);
router.post('/send', verifyToken, requirePermission('mail.send'), requireMailbox, sendEmail);

module.exports = router;
