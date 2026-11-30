// LV#35: "Become Partner" applications, admin only (the public form posts to /api/public)
const router = require('express').Router();
const ctrl = require('../controllers/partnerApplications.controller');
const authenticate = require('../middleware/authenticate');
const authorize = require('../middleware/authorize');

router.use(authenticate, authorize('admin'));
router.get('/', ctrl.list);
router.get('/count', ctrl.countNew);
router.patch('/:id/contacted', ctrl.markContacted);

module.exports = router;
