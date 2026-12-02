const express = require('express');
const { requireAuth } = require('../middleware/auth');
const { listNotifications, markRead } = require('../controllers/notifications.controller');

const router = express.Router();

router.get('/', requireAuth, listNotifications);
router.patch('/:id/read', requireAuth, markRead);

module.exports = router;
