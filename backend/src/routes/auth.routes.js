const router = require('express').Router();
const ctrl = require('../controllers/auth.controller');
const authenticate = require('../middleware/authenticate');
const validate = require('../middleware/validate');
const rateLimit = require('../middleware/rateLimit');
const { loginSchema } = require('../validators/auth.validator');

router.post('/login', rateLimit({ windowMs: 15 * 60 * 1000, max: 20 }), validate(loginSchema), ctrl.login);
router.post('/refresh', rateLimit({ windowMs: 60 * 1000, max: 60 }), ctrl.refresh);
router.post('/logout', ctrl.logout);
router.get('/me', authenticate, ctrl.me);

module.exports = router;
