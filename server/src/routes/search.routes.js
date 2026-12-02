const express = require('express');
const { searchItems } = require('../controllers/search.controller');

const router = express.Router();

router.get('/', searchItems);

module.exports = router;
