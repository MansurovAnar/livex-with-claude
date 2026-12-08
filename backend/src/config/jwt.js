require('dotenv').config();

const accessSecret = process.env.JWT_SECRET;
const refreshSecret = process.env.JWT_REFRESH_SECRET;

// Fail fast: without secrets every token would be signed/verified with `undefined`,
// and sharing one secret would let a refresh token pass as an access token.
if (!accessSecret || !refreshSecret) {
  throw new Error('JWT_SECRET and JWT_REFRESH_SECRET must be set');
}
if (accessSecret === refreshSecret) {
  throw new Error('JWT_SECRET and JWT_REFRESH_SECRET must be different');
}
if (process.env.NODE_ENV === 'production' && (accessSecret.length < 32 || refreshSecret.length < 32 || /changeme/i.test(accessSecret + refreshSecret))) {
  throw new Error('JWT secrets must be at least 32 characters and not the example values in production');
}

module.exports = {
  accessSecret,
  refreshSecret,
  algorithm: 'HS256',
  accessTTL: parseInt(process.env.ACCESS_TOKEN_TTL, 10) || 900,
  refreshTTL: parseInt(process.env.REFRESH_TOKEN_TTL, 10) || 604800,
};
