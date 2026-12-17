const authService = require('../services/auth.service');
const { refreshTTL } = require('../config/jwt');

const refreshCookieOptions = () => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'strict',
});

exports.login = async (req, res, next) => {
  try {
    const { email, password } = req.body;
    const { accessToken, refreshToken, user } = await authService.login(email, password);
    res.cookie('refreshToken', refreshToken, { ...refreshCookieOptions(), maxAge: refreshTTL * 1000 });
    res.json({ success: true, data: { accessToken, user } });
  } catch (err) { next(err); }
};

exports.refresh = async (req, res, next) => {
  try {
    const token = req.cookies.refreshToken;
    if (!token) return res.status(401).json({ success: false, error: { code: 'NO_REFRESH_TOKEN', message: 'No refresh token' } });
    const { accessToken, user } = await authService.refresh(token);
    res.json({ success: true, data: { accessToken, user } });
  } catch (err) { next(err); }
};

exports.logout = async (req, res, next) => {
  try {
    const token = req.cookies.refreshToken;
    if (token) await authService.logout(token);
    res.clearCookie('refreshToken', refreshCookieOptions());
    res.json({ success: true });
  } catch (err) { next(err); }
};

exports.me = (req, res) => {
  res.json({ success: true, data: req.user });
};
