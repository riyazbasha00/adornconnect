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
  registerResellerCustomer,
  findCustomerById,
  authenticateResellerCustomer,
  getCustomerWalletForReseller,
  submitCustomerInvoice,
  redeemResellerPoints,
  getResellerLoyaltyAdmin,
  markResellerRedemptionUsed,
} = require('../db');
const { signToken, verifyToken } = require('../middleware/erpAuth');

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

// GET /api/resellers/:id (Public QR profile lookup + offers)
router.get('/:id', (req, res) => {
  const reseller = getReseller(req.params.id);
  if (!reseller) {
    return res.status(404).json({ found: false, error: 'Reseller not found.' });
  }
  res.json({ found: true, reseller, offers: RESELLER_OFFERS });
});

// POST /api/resellers
router.post('/', (req, res) => {
  const result = addReseller(req.body || {});
  if (!result.ok) {
    return res.status(400).json({ error: result.error });
  }
  res.status(201).json({ ok: true, reseller: result.reseller });
});

// PUT /api/resellers/:id
router.put('/:id', (req, res) => {
  const result = updateReseller(req.params.id, req.body || {});
  if (!result.ok) {
    const status = result.error === 'Reseller not found.' ? 404 : 400;
    return res.status(status).json({ error: result.error });
  }
  res.json({ ok: true, reseller: result.reseller });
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
    offers: RESELLER_OFFERS,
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
    offers: RESELLER_OFFERS,
  });
});

// GET /api/resellers/:id/customer-me
router.get('/:id/customer-me', requireCustomerAuth, (req, res) => {
  const wallet = getCustomerWalletForReseller(req.customer.id, req.params.id);
  if (!wallet) return res.status(404).json({ error: 'Reseller not found.' });
  res.json({ ok: true, ...wallet, offers: RESELLER_OFFERS });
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
