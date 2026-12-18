const { z } = require('zod');

// Azerbaijani mobile: operator prefix + 7 digits (same as the exam application form)
const MOBILE_RE = /^(010|050|051|055|070|077|099)\d{7}$/;

const namePart = z.string().trim().min(1).max(50);

exports.CONTACT_METHODS = ['whatsapp', 'call'];
exports.HEARD_FROM = ['friend', 'booklet', 'hedef_call', 'social_media', 'my_child'];

// LV#35: every field is required; the preferred call time only when "Call" is chosen
exports.createPartnerApplicationSchema = z.object({
  first_name: namePart,
  last_name: namePart,
  father_name: namePart,
  address: z.string().trim().min(1).max(150),
  mobile_number: z.string().regex(MOBILE_RE, 'Invalid mobile number'),
  contact_method: z.enum(exports.CONTACT_METHODS),
  call_time: z.string().trim().max(100).optional().nullable(),
  heard_from: z.enum(exports.HEARD_FROM),
  whatsapp_consent: z.literal(true), // LV#109: the consent box is required
}).superRefine((v, ctx) => {
  if (v.contact_method === 'call' && !v.call_time) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['call_time'], message: 'Required' });
  }
}).transform(v => ({ ...v, call_time: v.contact_method === 'call' ? v.call_time : null }));
