const express = require('express');
const { requireAuth, requireRole } = require('../middleware/auth');
const { getStats, getQueue, moderateItem } = require('../controllers/admin.controller');

const router = express.Router();

router.use(requireAuth, requireRole('admin'));

router.get('/stats', getStats);
router.get('/queue', getQueue);
router.patch('/items/:id', moderateItem);

module.exports = router;
