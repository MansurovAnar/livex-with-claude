// Public endpoints for the landing page, no authentication (LV#81)
const router = require('express').Router();
const ctrl = require('../controllers/examApplications.controller');
const validate = require('../middleware/validate');
const rateLimit = require('../middleware/rateLimit');
const { createApplicationSchema } = require('../validators/examApplication.validator');
const partnerCtrl = require('../controllers/partnerApplications.controller');
const { createPartnerApplicationSchema } = require('../validators/partnerApplication.validator');

router.get('/exams', rateLimit({ windowMs: 60 * 1000, max: 60 }), ctrl.listPublicExams);
router.post('/applications', rateLimit({ windowMs: 15 * 60 * 1000, max: 10 }), validate(createApplicationSchema), ctrl.createPublic);
// "Become Partner" form (LV#35)
router.post('/partner-applications', rateLimit({ windowMs: 15 * 60 * 1000, max: 10 }), validate(createPartnerApplicationSchema), partnerCtrl.createPublic);

module.exports = router;
