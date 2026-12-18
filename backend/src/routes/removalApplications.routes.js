// LV#102: partners' applications to remove a student from an exam, admin only
// (partners apply via POST /api/partner/registrations/:id/removal-application)
const router = require('express').Router();
const ctrl = require('../controllers/removalApplications.controller');
const authenticate = require('../middleware/authenticate');
const authorize = require('../middleware/authorize');

router.use(authenticate, authorize('admin'));
router.get('/', ctrl.list);
router.get('/count', ctrl.countPending);
router.post('/:id/approve', ctrl.approve);
router.post('/:id/reject', ctrl.reject);

module.exports = router;
