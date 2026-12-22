const UUID_RE = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const MAX_NAME = 255;

// LV#69: validates the "who is going to pay" input ({ partner_id } or { name }; both empty
// clears it). Returns { partnerId, name } or { status, error }.
exports.resolvePayer = async (db, payer) => {
  if (payer === null || typeof payer !== 'object') {
    return { status: 400, error: 'payer must have a partner_id or a name' };
  }
  const { partner_id } = payer;
  if (partner_id) {
    const { rows } = typeof partner_id === 'string' && UUID_RE.test(partner_id)
      ? await db.query(`SELECT id FROM users WHERE id = $1 AND role = 'partner'`, [partner_id])
      : { rows: [] };
    if (!rows[0]) return { status: 404, error: 'Partner not found' };
    return { partnerId: rows[0].id, name: null };
  }
  const name = typeof payer.name === 'string' ? payer.name.trim() : '';
  if (name.length > MAX_NAME) return { status: 400, error: 'Payer name is too long' };
  return { partnerId: null, name: name || null };
};
