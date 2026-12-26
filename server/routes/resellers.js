const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const os = require('os');
const {
  getResellers,
  getReseller,
  addReseller,
  updateReseller,
  deleteReseller,
  RESELLER_OFFERS,
  getResellerOffers,
  addResellerOffer,
  updateResellerOffer,
  deleteResellerOffer,
  registerResellerCustomer,
  findCustomerById,
  authenticateResellerCustomer,
  getCustomerWalletForReseller,
  submitCustomerInvoice,
  redeemResellerPoints,
  getResellerLoyaltyAdmin,
  markResellerRedemptionUsed,
  getScanClaimSettings,
  updateScanClaimSettings,
  createOfferClaim,
  lookupOfferClaim,
  redeemOfferClaim,
  getAllOfferClaimsAdmin,
  getAdornNotifications,
  markAdornNotificationRead,
  authenticateResellerPartner,
  getResellerPortalSummary,
  getEmailLogs,
} = require('../db');
const {
  sendTestEmail,
  dispatchOfferClaimEmails,
  dispatchOfferRedeemedEmails,
  dispatchResellerAccountEmails,
} = require('../utils/mailer');
const { signToken, verifyToken } = require('../middleware/erpAuth');

function getAppBaseUrl(req) {
  if (req.headers && req.headers.origin) return req.headers.origin;
  const host = req.get && req.get('host');
  return host ? `${req.protocol || 'https'}://${host}` : 'https://adornconnect.com';
}

const uploadsDir = path.join(__dirname, '..', 'uploads');
if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });

const invoiceStorage = multer.diskStorage({
  destination: uploadsDir,
  filename(req, file, cb) {
    const ext = path.extname(file.originalname || '').toLowerCase();
    cb(null, 'inv-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6) + ext);
  },
});

const invoiceUpload = multer({
  storage: invoiceStorage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter(req, file, cb) {
    const allowed = ['.jpg', '.jpeg', '.png', '.pdf'];
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (!allowed.includes(ext)) {
      return cb(new Error('Only JPG, PNG, or PDF invoice files (max 5 MB) are allowed.'));
    }
    cb(null, true);
  },
});

function signCustomerToken(customer) {
  return signToken({
    type: 'customer',
    customerId: customer.id,
    username: customer.username,
    exp: Date.now() + 30 * 24 * 60 * 60 * 1000, // 30 days
  });
}

function requireCustomerAuth(req, res, next) {
  const auth = req.headers.authorization || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  const decoded = verifyToken(token);
  if (!decoded || decoded.type !== 'customer' || !decoded.customerId) {
    return res.status(401).json({ error: 'Customer session expired. Please sign in again.' });
  }
  const customer = findCustomerById(decoded.customerId);
  if (!customer) {
    return res.status(401).json({ error: 'Customer account not found.' });
  }
  req.customer = customer;
  next();
}

function signResellerToken(reseller) {
  return signToken({
    type: 'reseller',
    resellerId: reseller.code || reseller.id,
    portalUsername: reseller.portalUsername || '',
    exp: Date.now() + 12 * 60 * 60 * 1000, // 12 hours
  });
}

function requireResellerAuth(req, res, next) {
  const auth = req.headers.authorization || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  const decoded = verifyToken(token);
  if (!decoded || decoded.type !== 'reseller' || !decoded.resellerId) {
    return res.status(401).json({ error: 'Reseller portal session expired. Please sign in again.' });
  }
  const reseller = getReseller(decoded.resellerId);
  if (!reseller) {
    return res.status(401).json({ error: 'Reseller account not found.' });
  }
  if ((reseller.status || 'Active') === 'Inactive') {
    return res.status(403).json({ error: 'Reseller portal access is currently inactive.' });
  }
  req.reseller = reseller;
  next();
}

// GET /api/resellers
router.get('/', (req, res) => {
  const { status, search } = req.query;
  let list = getResellers();

  if (status && status !== 'all') {
    list = list.filter(r => (r.status || 'Active').toLowerCase() === status.toLowerCase());
  }

  if (search && search.trim()) {
    const q = search.trim().toLowerCase();
    list = list.filter(r =>
      (r.code && r.code.toLowerCase().includes(q)) ||
      (r.name && r.name.toLowerCase().includes(q)) ||
      (r.contactPerson && r.contactPerson.toLowerCase().includes(q)) ||
      (r.contactNumber && r.contactNumber.toLowerCase().includes(q)) ||
      (r.mobileNumber && r.mobileNumber.toLowerCase().includes(q)) ||
      (r.email && r.email.toLowerCase().includes(q)) ||
      (r.address && r.address.toLowerCase().includes(q)) ||
      (r.city && r.city.toLowerCase().includes(q))
    );
  }

  res.json(list);
});

// GET /api/resellers/network-info (Helps local admin generate phone-scannable Wi-Fi URLs)
router.get('/network-info', (req, res) => {
  const nets = os.networkInterfaces();
  let lanIp = '';
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal) {
        lanIp = net.address;
        break;
      }
    }
    if (lanIp) break;
  }
  res.json({ lanIp });
});

// ── Restricted Reseller Partner Portal Routes (Authenticated & Scoped to Token's Reseller Only) ──

// POST /api/resellers/portal/login
router.post('/portal/login', (req, res) => {
  const { username, password } = req.body || {};
  const authRes = authenticateResellerPartner(username, password);
  if (!authRes.ok) {
    return res.status(authRes.status || 401).json({ error: authRes.error });
  }
  const rCode = authRes.reseller.code || authRes.reseller.id;
  const token = signResellerToken(authRes.reseller);
  const summary = getResellerPortalSummary(rCode);
  res.json({ ok: true, token, ...summary });
});

// GET /api/resellers/portal/me (Strictly isolated to req.reseller from signed token)
router.get('/portal/me', requireResellerAuth, (req, res) => {
  const rCode = req.reseller.code || req.reseller.id;
  const summary = getResellerPortalSummary(rCode, req.query || {});
  if (!summary) return res.status(404).json({ error: 'Reseller portal not found.' });
  res.json({ ok: true, ...summary });
});

// GET /api/resellers/portal/verify/:code (Strictly locked to signed-in reseller store)
router.get('/portal/verify/:code', requireResellerAuth, (req, res) => {
  const rCode = req.reseller.code || req.reseller.id;
  const result = lookupOfferClaim(req.params.code, rCode);
  if (!result.ok) {
    const safeError = result.reason === 'WRONG_RESELLER'
      ? `Access restricted: This redemption code does not belong to ${req.reseller.name} (${rCode}).`
      : result.error;
    return res.status(result.status || 400).json({ ok: false, reason: result.reason, error: safeError });
  }
  res.json(result);
});

// POST /api/resellers/portal/redeem (Strictly locked to signed-in reseller store)
router.post('/portal/redeem', requireResellerAuth, async (req, res) => {
  const rCode = req.reseller.code || req.reseller.id;
  const { code, redeemedBy } = req.body || {};
  const result = redeemOfferClaim(code, {
    resellerId: rCode,
    redeemedBy: redeemedBy || req.reseller.portalUsername || req.reseller.name,
  });
  if (!result.ok) {
    const safeError = result.reason === 'WRONG_RESELLER'
      ? `Access restricted: This redemption code does not belong to ${req.reseller.name} (${rCode}).`
      : result.error;
    return res.status(result.status || 400).json({ ok: false, reason: result.reason, error: safeError, claim: result.reason === 'WRONG_RESELLER' ? undefined : result.claim });
  }
  const emailLogs = await dispatchOfferRedeemedEmails({
    claim: result.claim,
    reseller: result.reseller || req.reseller,
    baseUrl: getAppBaseUrl(req),
  }).catch(() => []);
  res.json({ ...result, emailLogs });
});

// ── Scan & Claim Routes (must stay above /:id) ──

// POST /api/resellers/claims/redeem (ADORN Admin confirms redemption from admin dashboard)
router.post('/claims/redeem', async (req, res) => {
  const { code, resellerId, redeemedBy } = req.body || {};
  const result = redeemOfferClaim(code, { resellerId, redeemedBy });
  if (!result.ok) {
    return res.status(result.status || 400).json(result);
  }
  const emailLogs = await dispatchOfferRedeemedEmails({
    claim: result.claim,
    reseller: result.reseller,
    baseUrl: getAppBaseUrl(req),
  }).catch(() => []);
  res.json({ ...result, emailLogs });
});

// GET /api/resellers/claims/admin (Centralized ADORN admin tracking + filters + stats)
router.get('/claims/admin', (req, res) => {
  const report = getAllOfferClaimsAdmin(req.query || {});
  res.json({ ok: true, ...report });
});

// GET /api/resellers/claims/settings
router.get('/claims/settings', (req, res) => {
  res.json({ ok: true, settings: getScanClaimSettings() });
});

// PUT /api/resellers/claims/settings
router.put('/claims/settings', (req, res) => {
  const result = updateScanClaimSettings(req.body || {});
  if (!result.ok) return res.status(400).json({ error: result.error });
  res.json(result);
});

// GET /api/resellers/notifications
router.get('/notifications', (req, res) => {
  const unreadOnly = String(req.query.unreadOnly || '') === 'true';
  res.json({ ok: true, ...getAdornNotifications({ unreadOnly }) });
});

// PATCH /api/resellers/notifications/:notifId/read
router.patch('/notifications/:notifId/read', (req, res) => {
  const result = markAdornNotificationRead(req.params.notifId);
  if (!result.ok) return res.status(404).json({ error: result.error });
  res.json(result);
});

// GET /api/resellers/email-logs (Outbound email notification audit logs)
router.get('/email-logs', (req, res) => {
  res.json({ ok: true, logs: getEmailLogs(req.query || {}) });
});

// POST /api/resellers/claims/test-email
router.post('/claims/test-email', async (req, res) => {
  const to = String(req.body?.to || getScanClaimSettings().notifyEmail || '').trim();
  const result = await sendTestEmail({ to, fromAppUrl: getAppBaseUrl(req) });
  if (!result.ok) {
    return res.status(400).json({ ok: false, error: result.error, log: result.log });
  }
  res.json(result);
});

// ── Special Offers CRUD Routes (must stay above /:id) ──

// GET /api/resellers/offers
router.get('/offers', (req, res) => {
  const activeOnly = String(req.query.activeOnly || '') === 'true';
  res.json({ ok: true, offers: getResellerOffers({ activeOnly }) });
});

// POST /api/resellers/offers
router.post('/offers', (req, res) => {
  const result = addResellerOffer(req.body || {});
  if (!result.ok) return res.status(400).json({ error: result.error });
  res.status(201).json({ ok: true, offer: result.offer, offers: getResellerOffers() });
});

// PUT /api/resellers/offers/:offerId
router.put('/offers/:offerId', (req, res) => {
  const result = updateResellerOffer(req.params.offerId, req.body || {});
  if (!result.ok) {
    return res.status(result.error === 'Special offer not found.' ? 404 : 400).json({ error: result.error });
  }
  res.json({ ok: true, offer: result.offer, offers: getResellerOffers() });
});

// DELETE /api/resellers/offers/:offerId
router.delete('/offers/:offerId', (req, res) => {
  const ok = deleteResellerOffer(req.params.offerId);
  if (!ok) return res.status(404).json({ error: 'Special offer not found.' });
  res.json({ ok: true, offers: getResellerOffers() });
});

// GET /api/resellers/:id (Public QR profile lookup + active offers + active expiry setting)
router.get('/:id', (req, res) => {
  const reseller = getReseller(req.params.id);
  if (!reseller) {
    return res.status(404).json({ found: false, error: 'Reseller not found.' });
  }
  res.json({
    found: true,
    reseller,
    offers: getResellerOffers({ activeOnly: true }),
    settings: getScanClaimSettings(),
  });
});

// POST /api/resellers/:id/claim-offer (Scan & Claim: Customer chooses offer -> GET OFFER -> submits details -> generates unique code & notifies Customer, Reseller & ADORN)
router.post('/:id/claim-offer', async (req, res) => {
  const auth = req.headers.authorization || '';
  const bearer = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  const decoded = bearer ? verifyToken(bearer) : null;
  const existingCustomerId = decoded && decoded.type === 'customer' ? decoded.customerId : null;

  const result = createOfferClaim(req.params.id, req.body || {}, existingCustomerId);
  if (!result.ok) {
    return res.status(result.status || 400).json({ error: result.error });
  }

  const webhookUrl = result.settings?.notifyWebhookUrl || process.env.SCAN_CLAIM_WEBHOOK_URL || '';
  if (webhookUrl && typeof fetch === 'function') {
    fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        event: 'ADORN_SCAN_AND_CLAIM_GENERATED',
        notification: result.notification,
        claim: result.claim,
      }),
    }).catch(() => {});
  }

  const emailLogs = await dispatchOfferClaimEmails({
    claim: result.claim,
    reseller: result.reseller,
    offer: result.offer,
    customer: result.customer,
    generatedCredentials: result.generatedCredentials,
    baseUrl: getAppBaseUrl(req),
  }).catch(() => []);

  const token = signCustomerToken(result.customer);
  res.status(201).json({
    ok: true,
    token,
    claim: result.claim,
    customer: result.customer,
    generatedCredentials: result.generatedCredentials,
    isReturningCustomer: result.isReturningCustomer,
    reseller: result.reseller,
    offer: result.offer,
    notification: result.notification,
    settings: result.settings,
    emailLogs,
  });
});

// POST /api/resellers
router.post('/', async (req, res) => {
  const result = addReseller(req.body || {});
  if (!result.ok) {
    return res.status(400).json({ error: result.error });
  }
  const emailLogs = await dispatchResellerAccountEmails({
    actionType: 'Created',
    reseller: result.reseller,
    plainPassword: String(req.body?.portalPassword || '').trim(),
    baseUrl: getAppBaseUrl(req),
  }).catch(() => []);
  res.status(201).json({ ok: true, reseller: result.reseller, emailLogs });
});

// PUT /api/resellers/:id
router.put('/:id', async (req, res) => {
  const result = updateReseller(req.params.id, req.body || {});
  if (!result.ok) {
    const status = result.error === 'Reseller not found.' ? 404 : 400;
    return res.status(status).json({ error: result.error });
  }
  const emailLogs = await dispatchResellerAccountEmails({
    actionType: 'Updated',
    reseller: result.reseller,
    plainPassword: String(req.body?.portalPassword || '').trim(),
    baseUrl: getAppBaseUrl(req),
  }).catch(() => []);
  res.json({ ok: true, reseller: result.reseller, emailLogs });
});

// DELETE /api/resellers/:id
router.delete('/:id', (req, res) => {
  const ok = deleteReseller(req.params.id);
  if (!ok) return res.status(404).json({ error: 'Reseller not found.' });
  res.json({ success: true });
});

// POST /api/resellers/:id/register-customer (Step 1 Scan-to-Win -> registers into ADORN & generates username/password)
router.post('/:id/register-customer', (req, res) => {
  const result = registerResellerCustomer(req.params.id, req.body || {});
  if (!result.ok) {
    return res.status(result.status || 400).json({
      error: result.error,
      alreadyRegistered: Boolean(result.alreadyRegistered),
      existingUsername: result.existingUsername || '',
    });
  }
  const token = signCustomerToken(result.customer);
  res.status(201).json({
    ok: true,
    token,
    customer: result.customer,
    generatedCredentials: result.generatedCredentials,
    reseller: result.reseller,
    offers: getResellerOffers({ activeOnly: true }),
  });
});

// POST /api/resellers/:id/customer-login (Returning customer sign in for this reseller)
router.post('/:id/customer-login', (req, res) => {
  const reseller = getReseller(req.params.id);
  if (!reseller) return res.status(404).json({ error: 'Reseller not found.' });

  const { username, password } = req.body || {};
  const customer = authenticateResellerCustomer(username, password);
  if (!customer) {
    return res.status(401).json({ error: 'Invalid username/email or password.' });
  }
  const wallet = getCustomerWalletForReseller(customer.id, reseller.code || reseller.id);
  const token = signCustomerToken(customer);
  res.json({
    ok: true,
    token,
    ...wallet,
    offers: getResellerOffers({ activeOnly: true }),
  });
});

// GET /api/resellers/:id/customer-me
router.get('/:id/customer-me', requireCustomerAuth, (req, res) => {
  const wallet = getCustomerWalletForReseller(req.customer.id, req.params.id);
  if (!wallet) return res.status(404).json({ error: 'Reseller not found.' });
  res.json({ ok: true, ...wallet, offers: getResellerOffers({ activeOnly: true }) });
});

// POST /api/resellers/:id/upload-invoice (Step 3 upload purchased invoice -> earn loyalty points)
router.post('/:id/upload-invoice', requireCustomerAuth, (req, res) => {
  invoiceUpload.single('file')(req, res, (err) => {
    if (err) {
      return res.status(400).json({ error: err.message || 'Invoice file upload failed.' });
    }
    if (!req.file) {
      return res.status(400).json({ error: 'Please select an invoice file (JPG, PNG, or PDF up to 5 MB).' });
    }

    const result = submitCustomerInvoice(req.customer.id, req.params.id, {
      selectedOfferId: req.body?.selectedOfferId,
      invoiceNumber: req.body?.invoiceNumber,
      purchaseAmount: req.body?.purchaseAmount,
      invoiceUrl: 'uploads/' + req.file.filename,
      invoiceFileName: req.file.originalname || req.file.filename,
    });

    if (!result.ok) {
      return res.status(result.status || 400).json({ error: result.error });
    }

    res.status(201).json({
      ok: true,
      invoice: result.invoice,
      pointsBalance: result.pointsBalance,
    });
  });
});

// POST /api/resellers/:id/redeem (Step 4 redeem earned loyalty points at this particular reseller anytime)
router.post('/:id/redeem', requireCustomerAuth, (req, res) => {
  const result = redeemResellerPoints(req.customer.id, req.params.id, req.body || {});
  if (!result.ok) {
    return res.status(result.status || 400).json({ error: result.error });
  }
  res.status(201).json({
    ok: true,
    redemption: result.redemption,
    pointsBalance: result.pointsBalance,
  });
});

// GET /api/resellers/:id/loyalty-admin (Admin panel customers, invoices & redemptions viewer)
router.get('/:id/loyalty-admin', (req, res) => {
  const report = getResellerLoyaltyAdmin(req.params.id);
  if (!report) return res.status(404).json({ error: 'Reseller not found.' });
  res.json({ ok: true, ...report });
});

// PATCH /api/resellers/:id/redemptions/:redemptionId
router.patch('/:id/redemptions/:redemptionId', (req, res) => {
  const result = markResellerRedemptionUsed(req.params.id, req.params.redemptionId, req.body?.status);
  if (!result.ok) return res.status(404).json({ error: result.error });
  res.json({ ok: true, redemption: result.redemption });
});

module.exports = router;
