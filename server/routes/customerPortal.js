const express = require('express');
const router = express.Router();
const {
  authenticateResellerCustomer,
  findCustomerById,
  getCustomerPortalSummary,
  redeemResellerPoints,
} = require('../db');
const { signToken, verifyToken } = require('../middleware/erpAuth');

function signCustomerToken(customer) {
  return signToken({
    type: 'customer',
    customerId: customer.id,
    username: customer.username,
    exp: Date.now() + 30 * 24 * 60 * 60 * 1000,
  });
}

function requireCustomerAuth(req, res, next) {
  const auth = req.headers.authorization || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  const decoded = verifyToken(token);
  if (!decoded || decoded.type !== 'customer' || !decoded.customerId) {
    return res.status(401).json({ error: 'Session expired. Please sign in again.' });
  }
  const customer = findCustomerById(decoded.customerId);
  if (!customer) {
    return res.status(401).json({ error: 'Customer account not found.' });
  }
  req.customer = customer;
  next();
}

// POST /api/customer/login
router.post('/login', (req, res) => {
  const { username, password } = req.body || {};
  const customer = authenticateResellerCustomer(username, password);
  if (!customer) {
    return res.status(401).json({ error: 'Invalid username/email or password.' });
  }
  const token = signCustomerToken(customer);
  const summary = getCustomerPortalSummary(customer.id);
  res.json({ ok: true, token, ...summary });
});

// GET /api/customer/me
router.get('/me', requireCustomerAuth, (req, res) => {
  const summary = getCustomerPortalSummary(req.customer.id);
  if (!summary) return res.status(404).json({ error: 'Customer not found.' });
  res.json({ ok: true, ...summary });
});

// POST /api/customer/redeem
router.post('/redeem', requireCustomerAuth, (req, res) => {
  const { resellerId, points, rewardLabel } = req.body || {};
  if (!resellerId) {
    return res.status(400).json({ error: 'Please select which reseller store to redeem points at.' });
  }
  const result = redeemResellerPoints(req.customer.id, resellerId, { points, rewardLabel });
  if (!result.ok) {
    return res.status(result.status || 400).json({ error: result.error });
  }
  const summary = getCustomerPortalSummary(req.customer.id);
  res.status(201).json({
    ok: true,
    redemption: result.redemption,
    ...summary,
  });
});

module.exports = router;
