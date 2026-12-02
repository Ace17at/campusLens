const express = require('express');
const { requireAuth } = require('../middleware/auth');
const { listMyClaims, reviewClaim } = require('../controllers/claims.controller');

const router = express.Router();

router.get('/mine', requireAuth, listMyClaims);
router.patch('/:id', requireAuth, reviewClaim);

module.exports = router;
