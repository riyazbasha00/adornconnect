const express = require('express');
const router = express.Router();
const {
  authenticateErpUser,
  updateErpUserPassword,
  getErpUsers,
  createErpUser,
  updateErpUser,
  deleteErpUser,
  updateErpUserSignature,
  getErpSettings,
  updateErpSettings,
  getSalesOrders,
  generateNextSoNumber
} = require('../db');
const {
  TOKEN_TTL_MS,
  signToken,
  requireErpAuth,
  requireSuperAdmin
} = require('../middleware/erpAuth');

// POST /api/erp/login
router.post('/login', (req, res) => {
  const { username, password } = req.body || {};
  if (!username || !username.trim() || !password) {
    return res.status(400).json({ error: 'Username and password are required.' });
  }

  const user = authenticateErpUser(username, password);
  if (!user) {
    return res.status(401).json({ error: 'Invalid username or password.' });
  }

  const token = signToken({
    sub: user.id,
    username: user.username,
    role: user.role,
    exp: Date.now() + TOKEN_TTL_MS
  });

  res.json({ ok: true, token, user });
});

// GET /api/erp/me
router.get('/me', requireErpAuth, (req, res) => {
  res.json({ ok: true, user: req.erpUser });
});

// POST /api/erp/logout
router.post('/logout', (req, res) => {
  res.json({ ok: true });
});

// POST /api/erp/change-password
router.post('/change-password', requireErpAuth, (req, res) => {
  const { currentPassword, newPassword } = req.body || {};
  if (!currentPassword || !newPassword) {
    return res.status(400).json({ error: 'Current password and new password are required.' });
  }
  if (String(newPassword).length < 4) {
    return res.status(400).json({ error: 'New password must be at least 4 characters.' });
  }

  const result = updateErpUserPassword(req.erpUser.username, currentPassword, newPassword);
  if (!result.ok) {
    return res.status(400).json({ error: result.error });
  }
  res.json({ ok: true, message: 'Password updated successfully.', user: result.user });
});

// POST /api/erp/signature (Any authenticated ERP user)
router.post('/signature', requireErpAuth, (req, res) => {
  const { signature } = req.body || {};
  if (signature === '' || signature === null || signature === undefined) {
    const result = updateErpUserSignature(req.erpUser.username, '');
    if (!result.ok) return res.status(400).json({ error: result.error });
    return res.json({ ok: true, user: result.user, message: 'Digital signature removed.' });
  }
  const str = String(signature).trim();
  if (!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(str)) {
    return res.status(400).json({ error: 'Signature must be a valid PNG image.' });
  }
  if (str.length > 650000) {
    return res.status(400).json({ error: 'Signature image is too large (max ~450KB).' });
  }
  const result = updateErpUserSignature(req.erpUser.username, str);
  if (!result.ok) return res.status(400).json({ error: result.error });
  res.json({ ok: true, user: result.user, message: 'Digital signature saved.' });
});

// GET /api/erp/users (Super Admin only)
router.get('/users', requireErpAuth, requireSuperAdmin, (req, res) => {
  res.json({ ok: true, users: getErpUsers() });
});

// POST /api/erp/users (Super Admin only)
router.post('/users', requireErpAuth, requireSuperAdmin, (req, res) => {
  const result = createErpUser(req.body || {});
  if (!result.ok) {
    return res.status(400).json({ error: result.error });
  }
  res.status(201).json({ ok: true, user: result.user });
});

// PATCH /api/erp/users/:id (Super Admin only)
router.patch('/users/:id', requireErpAuth, requireSuperAdmin, (req, res) => {
  const result = updateErpUser(req.params.id, req.body || {});
  if (!result.ok) {
    return res.status(400).json({ error: result.error });
  }
  res.json({ ok: true, user: result.user });
});

// DELETE /api/erp/users/:id (Super Admin only)
router.delete('/users/:id', requireErpAuth, requireSuperAdmin, (req, res) => {
  const result = deleteErpUser(req.params.id, req.erpUser.username);
  if (!result.ok) {
    return res.status(400).json({ error: result.error });
  }
  res.json({ ok: true });
});

// GET /api/erp/settings (Super Admin only)
router.get('/settings', requireErpAuth, requireSuperAdmin, (req, res) => {
  const settings = getErpSettings();
  const preview = generateNextSoNumber(getSalesOrders(), settings);
  res.json({ ok: true, settings, preview });
});

// PUT /api/erp/settings (Super Admin only)
router.put('/settings', requireErpAuth, requireSuperAdmin, (req, res) => {
  const result = updateErpSettings(req.body || {});
  if (!result.ok) {
    return res.status(400).json({ error: result.error });
  }
  const preview = generateNextSoNumber(getSalesOrders(), result.settings);
  res.json({ ok: true, settings: result.settings, preview, message: 'Sales Order number format updated.' });
});

module.exports = router;
