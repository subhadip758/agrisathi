const express = require('express');
const router = express.Router();
const { getLiveAgriNews } = require('../controllers/newsController');

router.get('/live', getLiveAgriNews);

module.exports = router;
