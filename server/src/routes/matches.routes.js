const express = require('express');
const { requireAuth } = require('../middleware/auth');
const { dismissMatch } = require('../controllers/matches.controller');

const router = express.Router();

router.post('/:id/dismiss', requireAuth, dismissMatch);

module.exports = router;
