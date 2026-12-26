// LV#114: WhatsApp Cloud API
const express = require('express');
const ctrl = require('../controllers/whatsapp.controller');
const authenticate = require('../middleware/authenticate');
const authorize = require('../middleware/authorize');

// Public webhook for Meta. Mounted before express.json() in app.js: the signature
// check needs the raw request body.
const webhook = express.Router();
webhook.get('/', ctrl.verifyWebhook);
webhook.post('/', express.raw({ type: '*/*', limit: '1mb' }), ctrl.receiveWebhook);

// Admin only
const admin = express.Router();
admin.use(authenticate, authorize('admin'));
admin.get('/status', ctrl.getStatus);
admin.post('/consent-requests', ctrl.sendConsentRequests);
admin.post('/exam-results', ctrl.sendExamResults);
admin.get('/marketing/recipients', ctrl.listMarketingRecipients);
admin.post('/marketing', ctrl.sendMarketing);
admin.get('/queue', ctrl.getQueue);
admin.post('/queue/pause', ctrl.pauseQueue);
admin.post('/queue/resume', ctrl.resumeQueue);
admin.post('/queue/cancel', ctrl.cancelQueue);
admin.get('/messages', ctrl.listMessages);
admin.get('/consents', ctrl.listConsents);
admin.put('/consents/:phone', ctrl.setConsent);

module.exports = { webhook, admin };
