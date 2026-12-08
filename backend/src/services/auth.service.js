const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const pool = require('../config/database');
const jwtConfig = require('../config/jwt');

// Compared against when the email is unknown, so a missing user takes as long as a wrong password
// (otherwise response time reveals which emails have accounts).
const DUMMY_HASH = bcrypt.hashSync('dummy-password-for-timing', 12);

const invalidCredentials = () => ({ status: 401, code: 'INVALID_CREDENTIALS', message: 'Invalid email or password' });

async function login(email, password) {
  const { rows } = await pool.query(
    'SELECT * FROM users WHERE email = $1 AND is_active = true',
    [email]
  );
  const user = rows[0];

  const valid = await bcrypt.compare(password, user ? user.password_hash : DUMMY_HASH);
  if (!user || !valid) throw invalidCredentials();

  const payload = { id: user.id, email: user.email, role: user.role, full_name: user.full_name };
  const accessToken = jwt.sign(payload, jwtConfig.accessSecret, { expiresIn: jwtConfig.accessTTL, algorithm: jwtConfig.algorithm });
  const refreshToken = jwt.sign({ id: user.id }, jwtConfig.refreshSecret, { expiresIn: jwtConfig.refreshTTL, algorithm: jwtConfig.algorithm });

  await pool.query(
    'INSERT INTO refresh_tokens (user_id, token, expires_at) VALUES ($1, $2, NOW() + $3 * interval \'1 second\')',
    [user.id, refreshToken, jwtConfig.refreshTTL]
  );

  return { accessToken, refreshToken, user: payload };
}

async function refresh(refreshToken) {
  try {
    jwt.verify(refreshToken, jwtConfig.refreshSecret, { algorithms: [jwtConfig.algorithm] });
  } catch {
    throw { status: 401, code: 'INVALID_TOKEN', message: 'Refresh token invalid or expired' };
  }

  // A deactivated user must not keep getting new access tokens from an old refresh token
  const { rows } = await pool.query(
    `SELECT rt.user_id, u.email, u.role, u.full_name
     FROM refresh_tokens rt JOIN users u ON u.id = rt.user_id
     WHERE rt.token = $1 AND rt.expires_at > NOW() AND u.is_active = true`,
    [refreshToken]
  );
  if (!rows[0]) throw { status: 401, code: 'INVALID_TOKEN', message: 'Refresh token not found or expired' };

  const user = rows[0];
  const newPayload = { id: user.user_id, email: user.email, role: user.role, full_name: user.full_name };
  const accessToken = jwt.sign(newPayload, jwtConfig.accessSecret, { expiresIn: jwtConfig.accessTTL, algorithm: jwtConfig.algorithm });

  return { accessToken, user: newPayload };
}

async function logout(refreshToken) {
  await pool.query('DELETE FROM refresh_tokens WHERE token = $1', [refreshToken]);
}

// Ends every session of a user (deactivation, role change); `db` may be a transaction client
async function revokeUserSessions(db, userId) {
  await db.query('DELETE FROM refresh_tokens WHERE user_id = $1', [userId]);
}

module.exports = { login, refresh, logout, revokeUserSessions };
