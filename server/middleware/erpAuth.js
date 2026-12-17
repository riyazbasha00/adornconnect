const crypto = require('crypto');
const { findErpUserByUsername, sanitizeErpUser } = require('../db');

const TOKEN_SECRET = process.env.ERP_TOKEN_SECRET || 'adorn-erp-session-key-2026';
const TOKEN_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

function isSuperAdminUser(user) {
  if (!user) return false;
  return user.role === 'Super Admin' || (user.username || '').toLowerCase() === 'admin';
}

function signToken(payload) {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', TOKEN_SECRET).update(body).digest('base64url');
  return `${body}.${sig}`;
}

function verifyToken(token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const [body, sig] = token.split('.');
  if (!body || !sig) return null;
  const expected = crypto.createHmac('sha256', TOKEN_SECRET).update(body).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const data = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (!data.exp || Date.now() > data.exp) return null;
    return data;
  } catch {
    return null;
  }
}

function requireErpAuth(req, res, next) {
  const auth = req.headers.authorization || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  const decoded = verifyToken(token);
  if (!decoded) {
    return res.status(401).json({ error: 'Session expired or unauthorized' });
  }
  const user = findErpUserByUsername(decoded.username);
  if (!user || user.active === false) {
    return res.status(401).json({ error: 'Account unavailable' });
  }
  req.erpUser = sanitizeErpUser(user);
  next();
}

function requireSuperAdmin(req, res, next) {
  if (!isSuperAdminUser(req.erpUser)) {
    return res.status(403).json({ error: 'Super Admin privileges required.' });
  }
  next();
}

function requireStandardErpUser(req, res, next) {
  if (isSuperAdminUser(req.erpUser)) {
    return res.status(403).json({ error: 'Sales Order module is available to ERP users (excluding Super Admin).' });
  }
  next();
}

module.exports = {
  TOKEN_TTL_MS,
  isSuperAdminUser,
  signToken,
  verifyToken,
  requireErpAuth,
  requireSuperAdmin,
  requireStandardErpUser,
};
