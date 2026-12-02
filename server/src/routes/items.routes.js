const express = require('express');
const { requireAuth, optionalAuth } = require('../middleware/auth');
const { claimLimiter } = require('../middleware/security');
const {
  uploadImagesMiddleware,
  uploadSingleMiddleware,
} = require('../services/storage.service');
const {
  analyzeImage,
  createItem,
  listItems,
  getItemById,
  updateItem,
  deleteItem,
} = require('../controllers/items.controller');
const { getItemMatches } = require('../controllers/matches.controller');
const { submitClaim, listItemClaims } = require('../controllers/claims.controller');

const router = express.Router();

router.post('/analyze-image', requireAuth, uploadSingleMiddleware, analyzeImage);
router.post('/', requireAuth, uploadImagesMiddleware, createItem);
router.get('/', optionalAuth, listItems);
router.get('/:id/matches', getItemMatches);
router.get('/:id/claims', requireAuth, listItemClaims);
router.post('/:id/claims', requireAuth, claimLimiter, submitClaim);
router.get('/:id', getItemById);
router.patch('/:id', requireAuth, updateItem);
router.delete('/:id', requireAuth, deleteItem);

module.exports = router;
