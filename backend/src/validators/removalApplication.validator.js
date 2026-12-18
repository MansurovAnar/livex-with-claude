const { z } = require('zod');

// LV#102: the reason is required
exports.createRemovalApplicationSchema = z.object({
  reason: z.string().trim().min(1).max(500),
});
