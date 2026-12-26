const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { sanitizeArticleHtml } = require('./utils/sanitizeHtml');

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derived = crypto.scryptSync(String(password), salt, 64);
  if (keyBuf.length !== derived.length) return false;
  return crypto.timingSafeEqual(keyBuf, derived);
}

function defaultErpUsers() {
  return [
    {
      id: 'ERP-USR-001',
      username: 'admin',
      passwordHash: hashPassword('adorn@2026'),
      fullName: 'ADORN Super Admin',
      role: 'Super Admin',
      department: 'IT & Operations',
      active: true,
      created_at: new Date().toISOString(),
      lastLogin: null
    }
  ];
}

const candidateDataPaths = [
  path.join(__dirname, '..', 'data.json'),
  path.join(process.cwd(), 'data.json'),
  path.join(__dirname, 'data.json'),
  path.join(__dirname, '..', 'nodejs', 'data.json'),
  path.join(process.cwd(), 'nodejs', 'data.json'),
  path.join(__dirname, 'nodejs', 'data.json'),
  '/home/u341249923/domains/adornconnect.com/nodejs/data.json',
  '/home/u341249923/domains/adornconnect.com/data.json',
];

function resolveDataPath() {
  for (const p of candidateDataPaths) {
    try {
      if (fs.existsSync(p)) {
        return p;
      }
    } catch (e) {}
  }
  const def = path.join(__dirname, '..', 'data.json');
  try {
    const initialData = {
      products: [],
      categories: [],
      banner: { images: [] },
      downloads: [],
      enrollments: [],
      certificates: []
    };
    fs.writeFileSync(def, JSON.stringify(initialData, null, 2), 'utf8');
    return def;
  } catch (err) {
    try {
      const fallback = path.join(__dirname, 'data.json');
      if (!fs.existsSync(fallback)) {
        fs.writeFileSync(fallback, JSON.stringify({
          products: [],
          categories: [],
          banner: { images: [] },
          downloads: [],
          enrollments: [],
          certificates: []
        }, null, 2), 'utf8');
      }
      return fallback;
    } catch (e2) {
      return def;
    }
  }
}

let DATA_PATH = resolveDataPath();
let data = null;

function load() {
  if (!data) {
    DATA_PATH = resolveDataPath();
    let raw = '';
    try {
      raw = fs.readFileSync(DATA_PATH, 'utf-8');
      data = JSON.parse(raw);
    } catch (err) {
      data = {
        products: [],
        categories: [],
        banner: { images: [] },
        downloads: [],
        enrollments: []
      };
      try {
        fs.writeFileSync(DATA_PATH, JSON.stringify(data, null, 2), 'utf8');
      } catch (e) {}
    }

    if (!data.products) data.products = [];
    if (!data.categories) data.categories = [];
    if (!data.banner) data.banner = { images: [] };
    if (!data.downloads) data.downloads = [];
    if (!data.enrollments) data.enrollments = [];
    if (!data.certificates) data.certificates = [];
    if (!Array.isArray(data.resellers)) {
      data.resellers = [];
      save();
    }
    if (!Array.isArray(data.erpDayActivities)) {
      data.erpDayActivities = [];
      save();
    }
    if (!Array.isArray(data.resellerCustomers)) {
      data.resellerCustomers = [];
      save();
    }
    if (!Array.isArray(data.resellerInvoices)) {
      data.resellerInvoices = [];
      save();
    }
    if (!Array.isArray(data.resellerRedemptions)) {
      data.resellerRedemptions = [];
      save();
    }
    if (!data.erpSettings || typeof data.erpSettings !== 'object') {
      data.erpSettings = defaultErpSettings();
      save();
    }
    if (!Array.isArray(data.salesOrders)) {
      data.salesOrders = defaultSalesOrders();
      save();
    }
    if (!Array.isArray(data.insights)) {
      data.insights = [];
      save();
    }
    if (!Array.isArray(data.erpUsers) || data.erpUsers.length === 0) {
      data.erpUsers = defaultErpUsers();
      save();
    } else {
      const rootAdmin = data.erpUsers.find(u => (u.username || '').toLowerCase() === 'admin');
      if (rootAdmin && rootAdmin.role === 'Administrator') {
        rootAdmin.role = 'Super Admin';
        if (rootAdmin.fullName === 'ADORN ERP Administrator') rootAdmin.fullName = 'ADORN Super Admin';
        save();
      }
    }

    if (!data.erpInitialUsersSynced) {
      try {
        const seedPath = path.join(__dirname, 'erp-seed-users.json');
        if (fs.existsSync(seedPath)) {
          const seedUsers = JSON.parse(fs.readFileSync(seedPath, 'utf8'));
          if (Array.isArray(seedUsers)) {
            const existingNames = new Set(data.erpUsers.map(u => (u.username || '').toLowerCase()));
            seedUsers.forEach(su => {
              const uname = (su.username || '').toLowerCase();
              if (uname && !existingNames.has(uname)) {
                data.erpUsers.push(su);
                existingNames.add(uname);
              }
            });
          }
        }
      } catch (e) {
        console.error('Failed to sync initial ERP users:', e);
      }
      data.erpInitialUsersSynced = true;
      save();
    }
  }
  return data;
}

function save() {
  try {
    fs.writeFileSync(DATA_PATH, JSON.stringify(data, null, 2));
  } catch (err) {
    try {
      DATA_PATH = resolveDataPath();
      fs.writeFileSync(DATA_PATH, JSON.stringify(data, null, 2));
    } catch (e) {
      console.error('Failed to save data.json:', e);
    }
  }
}

function getProducts() {
  return load().products;
}

function getProduct(sku) {
  return load().products.find(p => p.sku === sku) || null;
}

function addProduct(p) {
  const d = load();
  d.products.unshift({ ...p, created_at: new Date().toISOString() });
  save();
}

function updateProduct(sku, updates) {
  const d = load();
  const idx = d.products.findIndex(p => p.sku === sku);
  if (idx === -1) return false;
  d.products[idx] = { ...d.products[idx], ...updates, sku };
  save();
  return true;
}

function deleteProduct(sku) {
  const d = load();
  const len = d.products.length;
  d.products = d.products.filter(p => p.sku !== sku);
  if (d.products.length === len) return false;
  save();
  return true;
}

function getCategories() {
  return load().categories.map(c => ({ ...c, enabled: c.enabled !== false }));
}

function getCategory(id) {
  const c = load().categories.find(c => c.id === id) || null;
  if (c && c.enabled === undefined) c.enabled = true;
  return c;
}

function addCategory(c) {
  const d = load();
  d.categories.push({ ...c });
  save();
}

function updateCategory(id, updates) {
  const d = load();
  const idx = d.categories.findIndex(c => c.id === id);
  if (idx === -1) return false;
  d.categories[idx] = { ...d.categories[idx], ...updates, id };
  save();
  return true;
}

function deleteCategory(id) {
  const d = load();
  d.products.forEach(p => { if (p.cat === id) p.cat = null; });
  const len = d.categories.length;
  d.categories = d.categories.filter(c => c.id !== id);
  if (d.categories.length === len) return false;
  save();
  return true;
}

function getBanner() {
  const b = load().banner || {};
  if (Array.isArray(b.images)) return { images: b.images };
  return { images: b.image ? [b.image] : [] };
}

function updateBanner(updates) {
  const d = load();
  const current = getBanner();
  if (Array.isArray(updates.images)) {
    d.banner = { images: updates.images };
  } else {
    d.banner = { ...current, ...updates };
  }
  save();
  return d.banner;
}

function getDownloads() {
  return load().downloads || [];
}

function addDownload(item) {
  const d = load();
  if (!d.downloads) d.downloads = [];
  d.downloads.unshift({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), ...item, created_at: new Date().toISOString() });
  save();
}

function deleteDownload(id) {
  const d = load();
  if (!d.downloads) return false;
  const len = d.downloads.length;
  d.downloads = d.downloads.filter(dl => dl.id !== id);
  if (d.downloads.length === len) return false;
  save();
  return true;
}

function getEnrollments() {
  return load().enrollments || [];
}

function getEnrollment(id) {
  return (load().enrollments || []).find(e => e.id === id) || null;
}

function addEnrollment(item) {
  const d = load();
  if (!d.enrollments) d.enrollments = [];
  const enrollment = {
    id: 'ENR-' + Date.now().toString(36).toUpperCase() + '-' + Math.random().toString(36).slice(2, 6).toUpperCase(),
    ...item,
    status: item.status || 'Pending',
    created_at: new Date().toISOString()
  };
  d.enrollments.unshift(enrollment);
  save();
  return enrollment;
}

function updateEnrollment(id, updates) {
  const d = load();
  if (!d.enrollments) return false;
  const idx = d.enrollments.findIndex(e => e.id === id);
  if (idx === -1) return false;
  d.enrollments[idx] = { ...d.enrollments[idx], ...updates, id };
  save();
  return d.enrollments[idx];
}

function deleteEnrollment(id) {
  const d = load();
  if (!d.enrollments) return false;
  const len = d.enrollments.length;
  d.enrollments = d.enrollments.filter(e => e.id !== id);
  if (d.enrollments.length === len) return false;
  save();
  return true;
}

function getCertificates() {
  return load().certificates || [];
}

function getCertificate(idOrNumber) {
  if (!idOrNumber) return null;
  const list = load().certificates || [];
  const cleanQuery = idOrNumber.toString().replace(/[\s-]/g, '').toLowerCase();
  return list.find(c => {
    const cleanCertNum = (c.certNumber || '').toString().replace(/[\s-]/g, '').toLowerCase();
    const cleanId = (c.id || '').toString().toLowerCase();
    return cleanCertNum === cleanQuery || cleanId === cleanQuery;
  }) || null;
}

function addCertificate(item) {
  const d = load();
  if (!d.certificates) d.certificates = [];

  let certNum = (item.certNumber || '').toString().replace(/[\s-]/g, '');
  if (!certNum || certNum.length !== 12 || !/^\d{12}$/.test(certNum)) {
    let exists = true;
    while (exists) {
      certNum = Math.floor(100000000000 + Math.random() * 900000000000).toString();
      exists = d.certificates.some(c => c.certNumber === certNum);
    }
  }

  const certificate = {
    id: 'CERT-' + Date.now().toString(36).toUpperCase() + '-' + Math.random().toString(36).slice(2, 6).toUpperCase(),
    ...item,
    certNumber: certNum,
    status: item.status || 'Active',
    created_at: new Date().toISOString()
  };
  d.certificates.unshift(certificate);
  save();
  return certificate;
}

function updateCertificate(id, updates) {
  const d = load();
  if (!d.certificates) return false;
  const idx = d.certificates.findIndex(c => c.id === id || c.certNumber === id);
  if (idx === -1) return false;

  if (updates.certNumber) {
    updates.certNumber = updates.certNumber.toString().replace(/[\s-]/g, '');
  }

  d.certificates[idx] = { ...d.certificates[idx], ...updates, id: d.certificates[idx].id };
  save();
  return d.certificates[idx];
}

function deleteCertificate(id) {
  const d = load();
  if (!d.certificates) return false;
  const len = d.certificates.length;
  d.certificates = d.certificates.filter(c => c.id !== id && c.certNumber !== id);
  if (d.certificates.length === len) return false;
  save();
  return true;
}

function sanitizeErpUser(user) {
  if (!user) return null;
  const { passwordHash, ...safe } = user;
  return safe;
}

function findErpUserByUsername(username) {
  if (!username) return null;
  const clean = username.toString().trim().toLowerCase();
  const users = load().erpUsers || [];
  return users.find(u => (u.username || '').toLowerCase() === clean) || null;
}

function authenticateErpUser(username, password) {
  const user = findErpUserByUsername(username);
  if (!user || user.active === false) return null;
  if (!verifyPassword(password, user.passwordHash)) return null;
  user.lastLogin = new Date().toISOString();
  save();
  return sanitizeErpUser(user);
}

function updateErpUserPassword(username, currentPassword, newPassword) {
  const d = load();
  const clean = (username || '').toString().trim().toLowerCase();
  const idx = (d.erpUsers || []).findIndex(u => (u.username || '').toLowerCase() === clean);
  if (idx === -1) return { ok: false, error: 'User not found' };
  if (!verifyPassword(currentPassword, d.erpUsers[idx].passwordHash)) {
    return { ok: false, error: 'Current password is incorrect' };
  }
  d.erpUsers[idx].passwordHash = hashPassword(newPassword);
  d.erpUsers[idx].updated_at = new Date().toISOString();
  save();
  return { ok: true, user: sanitizeErpUser(d.erpUsers[idx]) };
}

function getErpUsers() {
  return (load().erpUsers || []).map(sanitizeErpUser);
}

function createErpUser({ fullName, username, password, role, department }) {
  const d = load();
  if (!Array.isArray(d.erpUsers)) d.erpUsers = defaultErpUsers();

  const cleanUsername = (username || '').toString().trim().toLowerCase();
  const cleanName = (fullName || '').toString().trim();

  if (!cleanName) return { ok: false, error: 'Name is required.' };
  if (!cleanUsername || !/^[a-z0-9._-]{3,32}$/.test(cleanUsername)) {
    return { ok: false, error: 'Username must be 3-32 characters (letters, numbers, dot, dash, or underscore).' };
  }
  if (!password || String(password).length < 4) {
    return { ok: false, error: 'Password must be at least 4 characters.' };
  }
  if (d.erpUsers.some(u => (u.username || '').toLowerCase() === cleanUsername)) {
    return { ok: false, error: 'Username already exists.' };
  }

  const newUser = {
    id: 'ERP-USR-' + Date.now().toString(36).toUpperCase().slice(-4) + Math.random().toString(36).slice(2, 4).toUpperCase(),
    username: cleanUsername,
    passwordHash: hashPassword(password),
    fullName: cleanName,
    role: (role || 'User').trim() || 'User',
    department: (department || 'General').trim() || 'General',
    active: true,
    created_at: new Date().toISOString(),
    lastLogin: null
  };

  d.erpUsers.push(newUser);
  save();
  return { ok: true, user: sanitizeErpUser(newUser) };
}

function updateErpUser(id, updates) {
  const d = load();
  if (!Array.isArray(d.erpUsers)) return { ok: false, error: 'No users found' };
  const idx = d.erpUsers.findIndex(u => u.id === id);
  if (idx === -1) return { ok: false, error: 'User not found' };

  const target = d.erpUsers[idx];
  if ((target.username || '').toLowerCase() === 'admin' && updates.active === false) {
    return { ok: false, error: 'Primary Super Admin cannot be disabled.' };
  }

  if (typeof updates.active === 'boolean') target.active = updates.active;
  if (typeof updates.fullName === 'string' && updates.fullName.trim()) target.fullName = updates.fullName.trim();
  if (typeof updates.role === 'string' && updates.role.trim()) target.role = updates.role.trim();
  if (typeof updates.department === 'string' && updates.department.trim()) target.department = updates.department.trim();
  if (typeof updates.password === 'string' && updates.password.length >= 4) {
    target.passwordHash = hashPassword(updates.password);
  }
  target.updated_at = new Date().toISOString();

  save();
  return { ok: true, user: sanitizeErpUser(target) };
}

function updateErpUserSignature(username, signature) {
  const d = load();
  const clean = (username || '').toString().trim().toLowerCase();
  const idx = (d.erpUsers || []).findIndex(u => (u.username || '').toLowerCase() === clean);
  if (idx === -1) return { ok: false, error: 'User not found' };
  d.erpUsers[idx].signature = signature || '';
  d.erpUsers[idx].updated_at = new Date().toISOString();
  save();
  return { ok: true, user: sanitizeErpUser(d.erpUsers[idx]) };
}

function deleteErpUser(id, currentUsername) {
  const d = load();
  if (!Array.isArray(d.erpUsers)) return { ok: false, error: 'User not found' };
  const target = d.erpUsers.find(u => u.id === id);
  if (!target) return { ok: false, error: 'User not found' };
  if ((target.username || '').toLowerCase() === 'admin') {
    return { ok: false, error: 'Primary Super Admin cannot be deleted.' };
  }
  if ((target.username || '').toLowerCase() === (currentUsername || '').toLowerCase()) {
    return { ok: false, error: 'You cannot delete your own active account.' };
  }
  d.erpUsers = d.erpUsers.filter(u => u.id !== id);
  save();
  return { ok: true };
}

function defaultSalesOrders() {
  const sample1Items = normalizeOrderItems([
    { partNo: 'IPH16PM-256', colours: 'Desert Titanium', qty: 20, salesPrice: 1180, purchasePrice: 1120, supplierTerms: 'Al Masaood Mobile / CDC 15 Days' },
    { partNo: 'S25U-512', colours: 'Titanium Black', qty: 15, salesPrice: 1090, purchasePrice: 1025, supplierTerms: 'Jebel Ali Telecom / Cash' }
  ]);
  const sample2Items = normalizeOrderItems([
    { partNo: 'MBA-M3-16-512', colours: 'Midnight', qty: 10, salesPrice: 1240, purchasePrice: 1170, supplierTerms: 'Gulf Tech Dist / 30 Days PDC' }
  ]);

  return [
    {
      id: 'SO-2026-0001',
      soNumber: 'SO-2026-0001',
      salesOrderNo: 'SO-2026-0001',
      orderDate: '2026-12-10',
      salesPerson: 'Sales Executive',
      customerName: 'Emirates Horizon Trading LLC',
      currentExposure: 'AED 45,000',
      supplierLpoNo: 'LPO-EHT-8821',
      paymentTermsCustomer: '30 Days PDC',
      localExport: 'Local',
      tradeLicenseVat: 'TL-998120 / TRN 100492817200003',
      verified: 'Yes',
      pdcInHand: 'AED 85,000',
      idPpEid: '784-1988-4829102-1',
      status: 'Confirmed',
      items: sample1Items,
      ...computeOrderTotals(sample1Items),
      remarks: 'Deliver to Deira Main Warehouse before 4 PM.',
      approvedBy: 'Faisal',
      creditOfficer: 'Chandana',
      creditController: 'Sumaya',
      preparedBy: 'Sales Executive',
      createdBy: 'sales',
      createdByName: 'Sales Executive',
      created_at: '2026-12-10T09:15:00.000Z'
    },
    {
      id: 'SO-2026-0002',
      soNumber: 'SO-2026-0002',
      salesOrderNo: 'SO-2026-0002',
      orderDate: '2026-12-14',
      salesPerson: 'Sales Executive',
      customerName: 'Gulf Secure Systems FZCO',
      currentExposure: 'AED 12,500',
      supplierLpoNo: 'LPO-GS-419',
      paymentTermsCustomer: '100% TT Advance',
      localExport: 'Export',
      tradeLicenseVat: 'JAFZA-44120 / Export Exempt',
      verified: 'Yes',
      pdcInHand: 'N/A (TT)',
      idPpEid: 'P-99482101',
      status: 'Processing',
      items: sample2Items,
      ...computeOrderTotals(sample2Items),
      remarks: 'Air freight packing list & COO required.',
      approvedBy: 'Faisal',
      creditOfficer: 'Chandana',
      creditController: 'Sumaya',
      preparedBy: 'Sales Executive',
      createdBy: 'sales',
      createdByName: 'Sales Executive',
      created_at: '2026-12-14T11:30:00.000Z'
    }
  ];
}

function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function parseNum(val) {
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  const parsed = parseFloat(String(val || '').replace(/,/g, '').trim());
  return Number.isFinite(parsed) ? parsed : 0;
}

function normalizeOrderItems(items) {
  if (!Array.isArray(items)) return [];
  return items
    .filter(it => it && (
      String(it.partNo || it.sku || it.description || '').trim() !== '' ||
      parseNum(it.qty) > 0 ||
      parseNum(it.salesPrice !== undefined ? it.salesPrice : it.unitPrice) > 0 ||
      parseNum(it.purchasePrice) > 0
    ))
    .map(it => {
      const qty = Math.max(0, parseNum(it.qty));
      const salesPrice = Math.max(0, parseNum(it.salesPrice !== undefined ? it.salesPrice : it.unitPrice));
      const purchasePrice = Math.max(0, parseNum(it.purchasePrice));
      const salesTotal = round2(qty * salesPrice);
      const purchaseTotal = round2(qty * purchasePrice);
      const margins = round2(salesTotal - purchaseTotal);
      return {
        partNo: String(it.partNo || it.sku || it.description || '').trim(),
        colours: String(it.colours || '').trim(),
        qty,
        salesPrice,
        salesTotal,
        purchasePrice,
        purchaseTotal,
        margins,
        supplierTerms: String(it.supplierTerms || '').trim()
      };
    });
}

function computeOrderTotals(items) {
  const totalQty = round2(items.reduce((s, it) => s + (Number(it.qty) || 0), 0));
  const totalSalesUsd = round2(items.reduce((s, it) => s + (Number(it.salesTotal) || 0), 0));
  const totalPurchaseUsd = round2(items.reduce((s, it) => s + (Number(it.purchaseTotal) || 0), 0));
  const totalMarginsUsd = round2(items.reduce((s, it) => s + (Number(it.margins) || 0), 0));
  const avgMarginPerUnit = totalQty > 0 ? round2(totalMarginsUsd / totalQty) : 0;

  // Exact Excel formulas (Rows 31-37)
  const grossSalesAed = round2(totalSalesUsd * 3.675);
  const grossPurchaseAed = round2(totalPurchaseUsd * 3.674);
  const grossMarginAed = round2(grossSalesAed - grossPurchaseAed);

  const financeCharges = round2(grossMarginAed * 0.03);
  const forexRevenue = round2(totalPurchaseUsd * 0.001);
  const commissionUsd = round2(totalQty * 2);
  const commissionAed = round2(commissionUsd * 3.675);
  const reserveUsd = round2(totalQty * 5);
  const reserveAed = round2(reserveUsd * 3.675);

  const netTotal = round2(grossMarginAed - financeCharges - forexRevenue - commissionAed - reserveAed);
  const grossProfitPct = grossSalesAed > 0 ? round2((grossMarginAed / grossSalesAed) * 100) : 0;

  return {
    totalQty,
    totalSalesUsd,
    totalPurchaseUsd,
    totalMarginsUsd,
    avgMarginPerUnit,
    grossSalesAed,
    grossPurchaseAed,
    grossMarginAed,
    financeCharges,
    forexRevenue,
    commissionUsd,
    commissionAed,
    reserveUsd,
    reserveAed,
    netTotal,
    grossProfitPct,
    totalAmount: grossSalesAed
  };
}

function getSalesOrders() {
  return load().salesOrders || [];
}

function getSalesOrder(id) {
  if (!id) return null;
  const clean = String(id).trim().toLowerCase();
  return (load().salesOrders || []).find(
    o => (o.id || '').toLowerCase() === clean || (o.soNumber || '').toLowerCase() === clean
  ) || null;
}

function defaultErpSettings() {
  return {
    soNumberPrefix: 'SO-',
    soYearFormat: 'YYYY', // 'YYYY' | 'YY' | 'NONE'
    soSeparator: '-',     // '-' | '/' | ''
    soSeqDigits: 4,       // 3..6
    soNextSequence: 1
  };
}

function getErpSettings() {
  const d = load();
  return { ...defaultErpSettings(), ...(d.erpSettings || {}) };
}

function updateErpSettings(updates) {
  const d = load();
  const current = getErpSettings();

  const prefix = updates.soNumberPrefix !== undefined
    ? String(updates.soNumberPrefix).trim().slice(0, 24)
    : current.soNumberPrefix;
  if (!prefix) {
    return { ok: false, error: 'Sales Order prefix cannot be empty.' };
  }

  const allowedYears = ['YYYY', 'YY', 'NONE'];
  const yearFmt = updates.soYearFormat !== undefined
    ? String(updates.soYearFormat).toUpperCase()
    : current.soYearFormat;
  if (!allowedYears.includes(yearFmt)) {
    return { ok: false, error: 'Invalid year format.' };
  }

  const allowedSeps = ['-', '/', ''];
  const sep = updates.soSeparator !== undefined ? String(updates.soSeparator) : current.soSeparator;
  if (!allowedSeps.includes(sep)) {
    return { ok: false, error: 'Invalid separator.' };
  }

  const digits = updates.soSeqDigits !== undefined
    ? Math.min(8, Math.max(2, parseInt(updates.soSeqDigits, 10) || 4))
    : current.soSeqDigits;

  const startSeq = updates.soNextSequence !== undefined
    ? Math.max(1, parseInt(updates.soNextSequence, 10) || 1)
    : current.soNextSequence;

  d.erpSettings = {
    soNumberPrefix: prefix,
    soYearFormat: yearFmt,
    soSeparator: sep,
    soSeqDigits: digits,
    soNextSequence: startSeq
  };
  save();
  return { ok: true, settings: d.erpSettings };
}

function buildSoNumberBase(settings) {
  const prefix = String(settings.soNumberPrefix || 'SO-');
  const yearFmt = String(settings.soYearFormat || 'YYYY').toUpperCase();
  const sep = settings.soSeparator !== undefined ? String(settings.soSeparator) : '-';
  const fullYear = String(new Date().getFullYear());

  if (yearFmt === 'NONE') {
    if (sep && !prefix.endsWith(sep) && !prefix.endsWith('-') && !prefix.endsWith('/')) {
      return prefix + sep;
    }
    return prefix;
  }

  const yearStr = yearFmt === 'YY' ? fullYear.slice(-2) : fullYear;
  return prefix + yearStr + sep;
}

function generateNextSoNumber(existing, customSettings) {
  const settings = customSettings || getErpSettings();
  const base = buildSoNumberBase(settings);
  const digits = Math.min(8, Math.max(2, parseInt(settings.soSeqDigits, 10) || 4));
  const minStart = Math.max(1, parseInt(settings.soNextSequence, 10) || 1);

  const escapedBase = base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`^${escapedBase}(\\d+)$`, 'i');

  let maxSeq = 0;
  for (const o of (existing || [])) {
    const match = String(o.soNumber || o.salesOrderNo || '').match(re);
    if (match) {
      const n = parseInt(match[1], 10);
      if (n > maxSeq) maxSeq = n;
    }
  }

  let seq = Math.max(maxSeq + 1, minStart);
  let candidate = base + String(seq).padStart(digits, '0');
  while ((existing || []).some(o => (o.soNumber || o.salesOrderNo || o.id || '').toLowerCase() === candidate.toLowerCase())) {
    seq += 1;
    candidate = base + String(seq).padStart(digits, '0');
  }
  return candidate;
}

function createSalesOrder(payload, actor) {
  const d = load();
  if (!Array.isArray(d.salesOrders)) d.salesOrders = [];

  const customerName = String(payload.customerName || '').trim();
  if (!customerName) return { ok: false, error: 'Customer name is required.' };

  const items = normalizeOrderItems(payload.items);
  if (items.length === 0) return { ok: false, error: 'Add at least one item row with PartNo. or Qty.' };

  const totals = computeOrderTotals(items);
  const rawSoNo = String(payload.salesOrderNo || payload.soNumber || '').trim();
  const soNumber = rawSoNo || generateNextSoNumber(d.salesOrders);

  if (d.salesOrders.some(o => (o.soNumber || o.id || '').toLowerCase() === soNumber.toLowerCase())) {
    return { ok: false, error: `Sales Order ${soNumber} already exists.` };
  }

  const actorName = actor ? (actor.fullName || actor.username) : '';

  const order = {
    id: soNumber,
    soNumber,
    salesOrderNo: soNumber,
    orderDate: String(payload.orderDate || new Date().toISOString().slice(0, 10)).trim(),
    salesPerson: String(payload.salesPerson || actorName || '').trim(),
    customerName,
    currentExposure: String(payload.currentExposure || '').trim(),
    supplierLpoNo: String(payload.supplierLpoNo || payload.lpoNumber || '').trim(),
    paymentTermsCustomer: String(payload.paymentTermsCustomer || '').trim(),
    localExport: String(payload.localExport || 'Local').trim(),
    tradeLicenseVat: String(payload.tradeLicenseVat || '').trim(),
    verified: String(payload.verified || 'Yes').trim(),
    pdcInHand: String(payload.pdcInHand || '').trim(),
    idPpEid: String(payload.idPpEid || '').trim(),
    status: String(payload.status || 'Pending').trim() || 'Pending',
    items,
    ...totals,
    remarks: String(payload.remarks || payload.notes || '').trim(),
    approvedBy: String(payload.approvedBy || 'Faisal').trim(),
    creditOfficer: String(payload.creditOfficer || 'Chandana').trim(),
    creditController: String(payload.creditController || 'Sumaya').trim(),
    preparedBy: String(payload.preparedBy || actorName || '').trim(),
    preparedBySignature: (actor && actor.signature) ? actor.signature : '',
    createdBy: actor ? actor.username : '',
    createdByName: actorName,
    created_at: new Date().toISOString()
  };

  d.salesOrders.unshift(order);
  save();
  return { ok: true, order };
}

function updateSalesOrder(id, updates) {
  const d = load();
  if (!Array.isArray(d.salesOrders)) return { ok: false, error: 'Sales order not found.' };
  const idx = d.salesOrders.findIndex(o => o.id === id || o.soNumber === id);
  if (idx === -1) return { ok: false, error: 'Sales order not found.' };

  const existing = d.salesOrders[idx];
  const nextItems = updates.items ? normalizeOrderItems(updates.items) : (existing.items || []);
  if (updates.items && nextItems.length === 0) {
    return { ok: false, error: 'Sales order must have at least one item row.' };
  }
  const totals = computeOrderTotals(nextItems);

  const allowedFields = [
    'salesOrderNo', 'orderDate', 'salesPerson', 'customerName', 'currentExposure',
    'supplierLpoNo', 'paymentTermsCustomer', 'localExport', 'tradeLicenseVat',
    'verified', 'pdcInHand', 'idPpEid', 'status', 'remarks',
    'approvedBy', 'creditOfficer', 'creditController', 'preparedBy'
  ];
  const merged = { ...existing };
  for (const field of allowedFields) {
    if (updates[field] !== undefined) {
      merged[field] = String(updates[field]).trim();
    }
  }
  if (updates.salesOrderNo) merged.soNumber = merged.salesOrderNo;
  merged.items = nextItems;
  Object.assign(merged, totals);
  merged.updated_at = new Date().toISOString();

  d.salesOrders[idx] = merged;
  save();
  return { ok: true, order: merged };
}

function deleteSalesOrder(id) {
  const d = load();
  if (!Array.isArray(d.salesOrders)) return false;
  const len = d.salesOrders.length;
  d.salesOrders = d.salesOrders.filter(o => o.id !== id && o.soNumber !== id);
  if (d.salesOrders.length === len) return false;
  save();
  return true;
}

function parseEditionNumber(editionStr, fallback = 0) {
  const match = String(editionStr || '').match(/(\d+)/);
  return match ? parseInt(match[1], 10) : fallback;
}

function formatEditionLabel(num) {
  const n = Math.max(1, parseInt(num, 10) || 1);
  return `Edition ${String(n).padStart(3, '0')}`;
}

function maskEmail(email) {
  const str = String(email || '').trim();
  const atIdx = str.indexOf('@');
  if (atIdx <= 0) return '';
  const local = str.slice(0, atIdx);
  const domain = str.slice(atIdx);
  if (local.length <= 2) return local[0] + '***' + domain;
  return local[0] + '***' + local[local.length - 1] + domain;
}

function formatPublicComment(c) {
  return {
    id: c.id,
    name: c.name || 'Reader',
    maskedEmail: c.maskedEmail || maskEmail(c.email),
    comment: c.comment,
    created_at: c.created_at,
  };
}

function formatAdminComment(c) {
  return {
    ...formatPublicComment(c),
    email: c.email || '',
  };
}

function getNextInsightEdition(list) {
  const items = Array.isArray(list) ? list : (load().insights || []);
  let maxNum = 0;
  for (const item of items) {
    const n = Number(item.editionNumber) || parseEditionNumber(item.edition, 0);
    if (n > maxNum) maxNum = n;
  }
  const nextNum = maxNum + 1;
  return {
    editionNumber: nextNum,
    edition: formatEditionLabel(nextNum)
  };
}

function getInsights({ includeDrafts = false } = {}) {
  const list = [...(load().insights || [])];
  const filtered = includeDrafts
    ? list
    : list.filter(a => (a.status || 'Published').toLowerCase() === 'published');
  const sorted = filtered.sort((a, b) => {
    const na = Number(a.editionNumber) || parseEditionNumber(a.edition, 0);
    const nb = Number(b.editionNumber) || parseEditionNumber(b.edition, 0);
    if (na !== nb) return na - nb;
    return String(a.created_at || '').localeCompare(String(b.created_at || ''));
  });
  return sorted.map((a) => {
    const rawComments = Array.isArray(a.comments) ? a.comments : [];
    const sortedComments = [...rawComments].sort((x, y) =>
      String(y.created_at || '').localeCompare(String(x.created_at || ''))
    );
    return {
      ...a,
      commentCount: rawComments.length,
      comments: includeDrafts
        ? sortedComments.map(formatAdminComment)
        : sortedComments.map(formatPublicComment),
    };
  });
}

function findInsightIndex(list, idOrSlug) {
  if (!idOrSlug || !Array.isArray(list)) return -1;
  const key = String(idOrSlug).trim().toLowerCase();
  return list.findIndex(a =>
    String(a.id || '').toLowerCase() === key ||
    String(a.slug || '').toLowerCase() === key ||
    String(a.edition || '').toLowerCase().replace(/\s+/g, '-') === key
  );
}

function getInsight(idOrSlug, { includeEmails = false } = {}) {
  if (!idOrSlug) return null;
  const list = load().insights || [];
  const idx = findInsightIndex(list, idOrSlug);
  if (idx === -1) return null;
  const a = list[idx];
  const rawComments = Array.isArray(a.comments) ? a.comments : [];
  const sortedComments = [...rawComments].sort((x, y) =>
    String(y.created_at || '').localeCompare(String(x.created_at || ''))
  );
  return {
    ...a,
    commentCount: rawComments.length,
    comments: includeEmails
      ? sortedComments.map(formatAdminComment)
      : sortedComments.map(formatPublicComment),
  };
}

function addInsight(payload = {}) {
  const d = load();
  if (!Array.isArray(d.insights)) d.insights = [];

  const title = String(payload.title || '').trim();
  if (!title) return { ok: false, error: 'Article title is required.' };

  const displayMode = String(payload.displayMode || 'editor').trim() === 'pdf' ? 'pdf' : 'editor';
  const attachmentUrl = String(payload.attachmentUrl || '').trim();
  const rawContent = String(payload.content || '').trim();
  const content = /<[a-z][\s\S]*>/i.test(rawContent) ? sanitizeArticleHtml(rawContent) : rawContent;
  if (displayMode === 'pdf' && !attachmentUrl) {
    return { ok: false, error: 'Please attach a PDF file when using PDF Document mode.' };
  }
  if (displayMode !== 'pdf' && !content) return { ok: false, error: 'Article content is required.' };

  const auto = getNextInsightEdition(d.insights);
  const rawEdition = String(payload.edition || '').trim();
  const parsedNum = Number(payload.editionNumber) || parseEditionNumber(rawEdition, auto.editionNumber);
  const edition = rawEdition || formatEditionLabel(parsedNum);
  const slug = edition.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

  const article = {
    id: 'INS-' + Date.now().toString(36).toUpperCase() + '-' + Math.random().toString(36).slice(2, 5).toUpperCase(),
    editionNumber: parsedNum,
    edition,
    slug,
    title,
    subtitle: String(payload.subtitle || '').trim(),
    category: String(payload.category || 'Technical Insights').trim() || 'Technical Insights',
    author: String(payload.author || 'ADORN Engineering Team').trim() || 'ADORN Engineering Team',
    publishedDate: String(payload.publishedDate || new Date().toISOString().slice(0, 10)).trim(),
    coverImage: String(payload.coverImage || '').trim(),
    attachmentUrl,
    attachmentName: String(payload.attachmentName || '').trim(),
    displayMode,
    content,
    status: String(payload.status || 'Published').trim() === 'Draft' ? 'Draft' : 'Published',
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString()
  };

  d.insights.push(article);
  save();
  return { ok: true, article };
}

function updateInsight(id, updates = {}) {
  const d = load();
  if (!Array.isArray(d.insights)) return { ok: false, error: 'Article not found.' };
  const idx = d.insights.findIndex(a => a.id === id);
  if (idx === -1) return { ok: false, error: 'Article not found.' };

  const existing = d.insights[idx];
  const nextDisplayMode = updates.displayMode !== undefined
    ? (String(updates.displayMode).trim() === 'pdf' ? 'pdf' : 'editor')
    : (existing.displayMode || 'editor');
  const nextAttachmentUrl = updates.attachmentUrl !== undefined ? String(updates.attachmentUrl).trim() : existing.attachmentUrl;
  const nextTitle = updates.title !== undefined ? String(updates.title).trim() : existing.title;
  const rawNextContent = updates.content !== undefined ? String(updates.content).trim() : existing.content;
  const nextContent = /<[a-z][\s\S]*>/i.test(rawNextContent) ? sanitizeArticleHtml(rawNextContent) : rawNextContent;
  if (!nextTitle) return { ok: false, error: 'Article title is required.' };
  if (nextDisplayMode === 'pdf' && !nextAttachmentUrl) {
    return { ok: false, error: 'Please attach a PDF file when using PDF Document mode.' };
  }
  if (nextDisplayMode !== 'pdf' && !nextContent) return { ok: false, error: 'Article content is required.' };

  const nextEdition = updates.edition !== undefined ? String(updates.edition).trim() : existing.edition;
  const nextNum = updates.editionNumber !== undefined
    ? (Number(updates.editionNumber) || parseEditionNumber(nextEdition, existing.editionNumber))
    : parseEditionNumber(nextEdition, existing.editionNumber);

  const merged = {
    ...existing,
    editionNumber: nextNum,
    edition: nextEdition || existing.edition,
    slug: (nextEdition || existing.edition).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
    title: nextTitle,
    subtitle: updates.subtitle !== undefined ? String(updates.subtitle).trim() : existing.subtitle,
    category: updates.category !== undefined ? (String(updates.category).trim() || 'Technical Insights') : existing.category,
    author: updates.author !== undefined ? (String(updates.author).trim() || 'ADORN Engineering Team') : existing.author,
    publishedDate: updates.publishedDate !== undefined ? String(updates.publishedDate).trim() : existing.publishedDate,
    coverImage: updates.coverImage !== undefined ? String(updates.coverImage).trim() : existing.coverImage,
    attachmentUrl: nextAttachmentUrl,
    attachmentName: updates.attachmentName !== undefined ? String(updates.attachmentName).trim() : existing.attachmentName,
    displayMode: nextDisplayMode,
    content: nextContent,
    status: updates.status !== undefined ? (String(updates.status).trim() === 'Draft' ? 'Draft' : 'Published') : existing.status,
    updated_at: new Date().toISOString()
  };

  d.insights[idx] = merged;
  save();
  return { ok: true, article: merged };
}

function deleteInsight(id) {
  const d = load();
  if (!Array.isArray(d.insights)) return false;
  const len = d.insights.length;
  d.insights = d.insights.filter(a => a.id !== id);
  if (d.insights.length === len) return false;
  save();
  return true;
}

function getInsightComments(idOrSlug, { includeEmail = false } = {}) {
  const d = load();
  const idx = findInsightIndex(d.insights, idOrSlug);
  if (idx === -1) return null;
  const raw = Array.isArray(d.insights[idx].comments) ? d.insights[idx].comments : [];
  const sorted = [...raw].sort((a, b) =>
    String(b.created_at || '').localeCompare(String(a.created_at || ''))
  );
  return sorted.map(includeEmail ? formatAdminComment : formatPublicComment);
}

function addInsightComment(idOrSlug, payload = {}) {
  const d = load();
  const idx = findInsightIndex(d.insights, idOrSlug);
  if (idx === -1) return { ok: false, status: 404, error: 'Edition not found.' };

  const email = String(payload.email || '').trim().slice(0, 160);
  if (!email) return { ok: false, status: 400, error: 'Email address is required.' };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    return { ok: false, status: 400, error: 'Please enter a valid email address.' };
  }

  const comment = String(payload.comment || '').trim();
  if (comment.length < 3) {
    return { ok: false, status: 400, error: 'Please enter at least 3 characters of feedback.' };
  }
  if (comment.length > 2000) {
    return { ok: false, status: 400, error: 'Feedback must be 2000 characters or fewer.' };
  }

  const name = String(payload.name || '').trim().slice(0, 80) || 'Reader';
  if (!Array.isArray(d.insights[idx].comments)) d.insights[idx].comments = [];

  const entry = {
    id: 'CMT-' + Date.now().toString(36).toUpperCase() + '-' + Math.random().toString(36).slice(2, 5).toUpperCase(),
    name,
    email,
    maskedEmail: maskEmail(email),
    comment,
    created_at: new Date().toISOString(),
  };

  d.insights[idx].comments.push(entry);
  save();
  return {
    ok: true,
    comment: formatPublicComment(entry),
    commentCount: d.insights[idx].comments.length,
  };
}

function deleteInsightComment(idOrSlug, commentId) {
  const d = load();
  const idx = findInsightIndex(d.insights, idOrSlug);
  if (idx === -1) return false;
  const existing = Array.isArray(d.insights[idx].comments) ? d.insights[idx].comments : [];
  const next = existing.filter(c => c.id !== commentId);
  if (next.length === existing.length) return false;
  d.insights[idx].comments = next;
  save();
  return true;
}

// ── Resellers CRUD ──
function sanitizeReseller(r) {
  if (!r) return null;
  const { portalPasswordHash, ...rest } = r;
  return {
    ...rest,
    portalUsername: r.portalUsername || '',
    hasPortalLogin: Boolean(r.portalUsername && portalPasswordHash),
  };
}

function getResellers() {
  const list = [...(load().resellers || [])];
  return list
    .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')))
    .map(sanitizeReseller);
}

function getReseller(idOrCode) {
  if (!idOrCode) return null;
  const key = String(idOrCode).trim().toLowerCase();
  const found = (load().resellers || []).find(r =>
    String(r.id || '').toLowerCase() === key ||
    String(r.code || '').toLowerCase() === key
  ) || null;
  return sanitizeReseller(found);
}

function generateNextResellerCode(list) {
  let maxNum = 0;
  for (const r of list || []) {
    const m = String(r.code || r.id || '').match(/RSL-(\d+)/i);
    if (m) {
      const n = parseInt(m[1], 10);
      if (n > maxNum) maxNum = n;
    }
  }
  return `RSL-${String(maxNum + 1).padStart(3, '0')}`;
}

function normalizePortalUsername(val) {
  return String(val || '').trim().toLowerCase().replace(/\s+/g, '');
}

function addReseller(payload = {}) {
  const d = load();
  if (!Array.isArray(d.resellers)) d.resellers = [];

  const name = String(payload.name || '').trim();
  if (!name) return { ok: false, error: 'Reseller name is required.' };

  const email = String(payload.email || '').trim();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    return { ok: false, error: 'Please enter a valid email address.' };
  }

  const code = generateNextResellerCode(d.resellers);
  let portalUsername = normalizePortalUsername(payload.portalUsername);
  const rawPortalPass = String(payload.portalPassword || '').trim();
  if (rawPortalPass && !portalUsername) {
    portalUsername = code.toLowerCase();
  }
  if (portalUsername && !/^[a-z0-9._-]{3,40}$/.test(portalUsername)) {
    return { ok: false, error: 'Portal username must be 3–40 characters (letters, numbers, ., _, -).' };
  }
  if (portalUsername && d.resellers.some(r => normalizePortalUsername(r.portalUsername) === portalUsername)) {
    return { ok: false, error: `Portal username "${portalUsername}" is already assigned to another reseller.` };
  }
  if (portalUsername && rawPortalPass.length < 4) {
    return { ok: false, error: 'Please enter a portal password of at least 4 characters.' };
  }

  const reseller = {
    id: code,
    code,
    name,
    contactPerson: String(payload.contactPerson || '').trim(),
    contactNumber: String(payload.contactNumber || '').trim(),
    mobileNumber: String(payload.mobileNumber || '').trim(),
    email,
    address: String(payload.address || '').trim(),
    city: String(payload.city || '').trim(),
    logo: String(payload.logo || '').trim(),
    tier: String(payload.tier || 'Authorized Reseller').trim() || 'Authorized Reseller',
    status: String(payload.status || 'Active').trim() === 'Inactive' ? 'Inactive' : 'Active',
    portalUsername,
    portalPasswordHash: rawPortalPass ? hashPassword(rawPortalPass) : '',
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  d.resellers.push(reseller);
  save();
  return { ok: true, reseller: sanitizeReseller(reseller) };
}

function updateReseller(id, updates = {}) {
  const d = load();
  if (!Array.isArray(d.resellers)) return { ok: false, error: 'Reseller not found.' };
  const idx = d.resellers.findIndex(r => r.id === id || r.code === id);
  if (idx === -1) return { ok: false, error: 'Reseller not found.' };

  const existing = d.resellers[idx];
  const nextName = updates.name !== undefined ? String(updates.name).trim() : existing.name;
  if (!nextName) return { ok: false, error: 'Reseller name is required.' };

  const nextEmail = updates.email !== undefined ? String(updates.email).trim() : existing.email;
  if (nextEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(nextEmail)) {
    return { ok: false, error: 'Please enter a valid email address.' };
  }

  let nextPortalUsername = updates.portalUsername !== undefined
    ? normalizePortalUsername(updates.portalUsername)
    : normalizePortalUsername(existing.portalUsername);
  const newPortalPass = updates.portalPassword !== undefined ? String(updates.portalPassword).trim() : '';

  if (newPortalPass && !nextPortalUsername) {
    nextPortalUsername = String(existing.code || existing.id).toLowerCase();
  }
  if (nextPortalUsername && !/^[a-z0-9._-]{3,40}$/.test(nextPortalUsername)) {
    return { ok: false, error: 'Portal username must be 3–40 characters (letters, numbers, ., _, -).' };
  }
  if (
    nextPortalUsername &&
    d.resellers.some((r, i) => i !== idx && normalizePortalUsername(r.portalUsername) === nextPortalUsername)
  ) {
    return { ok: false, error: `Portal username "${nextPortalUsername}" is already assigned to another reseller.` };
  }
  if (newPortalPass && newPortalPass.length < 4) {
    return { ok: false, error: 'Portal password must be at least 4 characters.' };
  }
  if (nextPortalUsername && !existing.portalPasswordHash && !newPortalPass) {
    return { ok: false, error: 'Please set a portal password for this reseller login.' };
  }

  const nextPasswordHash = !nextPortalUsername
    ? ''
    : (newPortalPass ? hashPassword(newPortalPass) : (existing.portalPasswordHash || ''));

  const merged = {
    ...existing,
    name: nextName,
    contactPerson: updates.contactPerson !== undefined ? String(updates.contactPerson).trim() : (existing.contactPerson || ''),
    contactNumber: updates.contactNumber !== undefined ? String(updates.contactNumber).trim() : (existing.contactNumber || ''),
    mobileNumber: updates.mobileNumber !== undefined ? String(updates.mobileNumber).trim() : (existing.mobileNumber || ''),
    email: nextEmail,
    address: updates.address !== undefined ? String(updates.address).trim() : (existing.address || ''),
    city: updates.city !== undefined ? String(updates.city).trim() : (existing.city || ''),
    logo: updates.logo !== undefined ? String(updates.logo).trim() : (existing.logo || ''),
    tier: updates.tier !== undefined ? (String(updates.tier).trim() || 'Authorized Reseller') : (existing.tier || 'Authorized Reseller'),
    status: updates.status !== undefined ? (String(updates.status).trim() === 'Inactive' ? 'Inactive' : 'Active') : (existing.status || 'Active'),
    portalUsername: nextPortalUsername,
    portalPasswordHash: nextPasswordHash,
    updated_at: new Date().toISOString(),
  };

  d.resellers[idx] = merged;
  save();
  return { ok: true, reseller: sanitizeReseller(merged) };
}

function deleteReseller(id) {
  const d = load();
  if (!Array.isArray(d.resellers)) return false;
  const len = d.resellers.length;
  d.resellers = d.resellers.filter(r => r.id !== id && r.code !== id);
  if (d.resellers.length === len) return false;
  save();
  return true;
}

// ── Reseller Scan-to-Win Customers, Offers, Invoices & Loyalty Points ──
const RESELLER_OFFERS = [
  {
    id: 'offer-100',
    spendAed: 100,
    spendLabel: 'AED 100',
    title: 'Get 2 × 2-metre Patch Cords',
    pointsBonus: 10,
    visual: 'patch-2',
    active: true,
    sortOrder: 1,
  },
  {
    id: 'offer-200',
    spendAed: 200,
    spendLabel: 'AED 200',
    title: 'Get 4 Patch Cords OR 1 Packet of 50 RJ45 UTP Connectors',
    pointsBonus: 20,
    visual: 'patch-rj45',
    active: true,
    sortOrder: 2,
  },
  {
    id: 'offer-500',
    spendAed: 500,
    spendLabel: 'AED 500',
    title: 'Get 2 HDMI Cables',
    pointsBonus: 50,
    visual: 'hdmi-2',
    active: true,
    sortOrder: 3,
  },
  {
    id: 'offer-2000',
    spendAed: 2000,
    spendLabel: 'AED 2,000',
    title: 'Get ADORN Products Worth AED 100 Free',
    badgeValue: 'AED 100 Value',
    pointsBonus: 200,
    visual: 'gift-100',
    active: true,
    sortOrder: 4,
  },
  {
    id: 'offer-5000',
    spendAed: 5000,
    spendLabel: 'AED 5,000',
    title: 'Get ADORN Products Worth AED 200 Free',
    badgeValue: 'AED 200 Value',
    pointsBonus: 500,
    visual: 'gift-200',
    active: true,
    sortOrder: 5,
  },
];

function ensureResellerOffers(d) {
  if (!Array.isArray(d.resellerOffers)) {
    d.resellerOffers = RESELLER_OFFERS.map((o, idx) => ({ ...o, sortOrder: idx + 1, active: true }));
    d.resellerOffersSeeded = true;
    save();
  }
  return d.resellerOffers;
}

function getResellerOffers({ activeOnly = false } = {}) {
  const d = load();
  const list = ensureResellerOffers(d)
    .map((o, idx) => ({
      ...o,
      active: o.active !== false,
      sortOrder: Number.isFinite(Number(o.sortOrder)) ? Number(o.sortOrder) : idx + 1,
      visual: o.visual || 'gift-100',
    }))
    .sort((a, b) => a.sortOrder - b.sortOrder || (Number(a.spendAed) || 0) - (Number(b.spendAed) || 0));
  return activeOnly ? list.filter(o => o.active !== false) : list;
}

function addResellerOffer(payload = {}) {
  const d = load();
  const list = ensureResellerOffers(d);
  const title = String(payload.title || '').trim();
  if (!title) return { ok: false, error: 'Offer title / reward description is required.' };

  const rawSpend = Number(payload.spendAed);
  const spendAed = Number.isFinite(rawSpend) && rawSpend >= 0 ? Math.round(rawSpend * 100) / 100 : 0;
  const spendLabel = String(payload.spendLabel || '').trim() || `AED ${spendAed.toLocaleString('en-US')}`;
  const maxOrder = list.reduce((m, o) => Math.max(m, Number(o.sortOrder) || 0), 0);

  const offer = {
    id: 'offer-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 5),
    spendAed,
    spendLabel,
    title,
    badgeValue: String(payload.badgeValue || '').trim(),
    visual: String(payload.visual || 'gift-100').trim() || 'gift-100',
    imageUrl: String(payload.imageUrl || '').trim(),
    active: payload.active !== false,
    sortOrder: Number.isFinite(Number(payload.sortOrder)) ? Number(payload.sortOrder) : maxOrder + 1,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  list.push(offer);
  d.resellerOffersSeeded = true;
  save();
  return { ok: true, offer };
}

function updateResellerOffer(id, updates = {}) {
  const d = load();
  const list = ensureResellerOffers(d);
  const idx = list.findIndex(o => o.id === id);
  if (idx === -1) return { ok: false, error: 'Special offer not found.' };

  const existing = list[idx];
  const nextTitle = updates.title !== undefined ? String(updates.title).trim() : existing.title;
  if (!nextTitle) return { ok: false, error: 'Offer title cannot be empty.' };

  const rawSpend = updates.spendAed !== undefined ? Number(updates.spendAed) : Number(existing.spendAed || 0);
  const nextSpendAed = Number.isFinite(rawSpend) && rawSpend >= 0 ? Math.round(rawSpend * 100) / 100 : 0;
  const nextSpendLabel = updates.spendLabel !== undefined
    ? (String(updates.spendLabel).trim() || `AED ${nextSpendAed.toLocaleString('en-US')}`)
    : existing.spendLabel;

  const merged = {
    ...existing,
    spendAed: nextSpendAed,
    spendLabel: nextSpendLabel,
    title: nextTitle,
    badgeValue: updates.badgeValue !== undefined ? String(updates.badgeValue).trim() : (existing.badgeValue || ''),
    visual: updates.visual !== undefined ? (String(updates.visual).trim() || 'gift-100') : (existing.visual || 'gift-100'),
    imageUrl: updates.imageUrl !== undefined ? String(updates.imageUrl).trim() : (existing.imageUrl || ''),
    active: updates.active !== undefined ? Boolean(updates.active) : (existing.active !== false),
    sortOrder: updates.sortOrder !== undefined && Number.isFinite(Number(updates.sortOrder))
      ? Number(updates.sortOrder)
      : (Number.isFinite(Number(existing.sortOrder)) ? Number(existing.sortOrder) : idx + 1),
    updated_at: new Date().toISOString(),
  };

  list[idx] = merged;
  save();
  return { ok: true, offer: merged };
}

function deleteResellerOffer(id) {
  const d = load();
  const list = ensureResellerOffers(d);
  const before = list.length;
  d.resellerOffers = list.filter(o => o.id !== id);
  if (d.resellerOffers.length === before) return false;
  d.resellerOffersSeeded = true;
  save();
  return true;
}

function sanitizeCustomer(c, resellerCode = '') {
  if (!c) return null;
  const wallets = c.wallets && typeof c.wallets === 'object' ? c.wallets : {};
  const balance = resellerCode ? Number(wallets[resellerCode] || 0) : 0;
  return {
    id: c.id,
    username: c.username,
    fullName: c.fullName,
    contactNumber: c.contactNumber,
    whatsappNumber: c.whatsappNumber || c.contactNumber || '',
    email: c.email,
    registeredResellerId: c.registeredResellerId || '',
    registeredResellerName: c.registeredResellerName || '',
    marketingConsent: Boolean(c.marketingConsent),
    marketingConsentAt: c.marketingConsentAt || null,
    marketingUnsubscribedAt: c.marketingUnsubscribedAt || null,
    unsubscribeToken: c.unsubscribeToken || '',
    pointsBalance: balance,
    wallets,
    created_at: c.created_at,
  };
}

function generateCustomerUsername(fullName, existingList) {
  const base = String(fullName || 'adorn')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .slice(0, 8) || 'adorn';
  let candidate = '';
  for (let i = 0; i < 20; i++) {
    const suffix = Math.floor(1000 + Math.random() * 9000);
    candidate = `${base}${suffix}`;
    if (!existingList.some(c => (c.username || '').toLowerCase() === candidate)) {
      return candidate;
    }
  }
  return `${base}${Date.now().toString().slice(-5)}`;
}

function generateReadablePassword() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let tail = '';
  for (let i = 0; i < 5; i++) {
    tail += chars[Math.floor(Math.random() * chars.length)];
  }
  return `ADR-${tail}`;
}

function registerResellerCustomer(resellerIdOrCode, payload = {}) {
  const d = load();
  const reseller = getReseller(resellerIdOrCode);
  if (!reseller) return { ok: false, status: 404, error: 'Reseller not found.' };

  const fullName = String(payload.fullName || payload.name || '').trim();
  const contactNumber = String(payload.contactNumber || payload.phone || '').trim();
  const email = String(payload.email || '').trim().toLowerCase();

  if (!fullName) return { ok: false, status: 400, error: 'Full Name is required.' };
  if (!contactNumber) return { ok: false, status: 400, error: 'Contact Number is required.' };
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    return { ok: false, status: 400, error: 'Please enter a valid Email Address.' };
  }

  if (!Array.isArray(d.resellerCustomers)) d.resellerCustomers = [];

  const existing = d.resellerCustomers.find(
    c => (c.email || '').toLowerCase() === email
  );
  if (existing) {
    return {
      ok: false,
      status: 409,
      alreadyRegistered: true,
      existingUsername: existing.username,
      error: `Email ${email} is already registered with ADORN (@${existing.username}). Please sign in with your ADORN username & password.`,
    };
  }

  const username = generateCustomerUsername(fullName, d.resellerCustomers);
  const plainPassword = generateReadablePassword();
  const rCode = reseller.code || reseller.id;

  const customer = {
    id: 'CUST-' + Date.now().toString(36).toUpperCase() + '-' + Math.random().toString(36).slice(2, 5).toUpperCase(),
    username,
    passwordHash: hashPassword(plainPassword),
    fullName,
    contactNumber,
    email,
    registeredResellerId: rCode,
    registeredResellerName: reseller.name,
    wallets: { [rCode]: 0 },
    created_at: new Date().toISOString(),
  };

  d.resellerCustomers.push(customer);
  save();

  return {
    ok: true,
    reseller,
    customer: sanitizeCustomer(customer, rCode),
    generatedCredentials: {
      username,
      password: plainPassword,
    },
  };
}

function findCustomerById(id) {
  if (!id) return null;
  return (load().resellerCustomers || []).find(c => c.id === id) || null;
}

function authenticateResellerCustomer(usernameOrEmail, password) {
  const key = String(usernameOrEmail || '').trim().toLowerCase();
  if (!key || !password) return null;
  const d = load();
  const list = Array.isArray(d.resellerCustomers) ? d.resellerCustomers : [];
  const c = list.find(
    u => (u.username || '').toLowerCase() === key || (u.email || '').toLowerCase() === key
  );
  if (!c || !verifyPassword(password, c.passwordHash)) return null;
  return c;
}

function getCustomerWalletForReseller(customerId, resellerIdOrCode) {
  const d = load();
  const reseller = getReseller(resellerIdOrCode);
  if (!reseller) return null;
  const rCode = reseller.code || reseller.id;
  const customer = (d.resellerCustomers || []).find(c => c.id === customerId);
  if (!customer) return null;

  const invoices = (d.resellerInvoices || [])
    .filter(inv => inv.customerId === customerId && inv.resellerId === rCode)
    .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));

  const redemptions = (d.resellerRedemptions || [])
    .filter(rdm => rdm.customerId === customerId && rdm.resellerId === rCode)
    .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));

  return {
    reseller,
    customer: sanitizeCustomer(customer, rCode),
    pointsBalance: Number(customer.wallets?.[rCode] || 0),
    invoices,
    redemptions,
  };
}

function submitCustomerInvoice(customerId, resellerIdOrCode, payload = {}) {
  const d = load();
  const reseller = getReseller(resellerIdOrCode);
  if (!reseller) return { ok: false, status: 404, error: 'Reseller not found.' };
  const rCode = reseller.code || reseller.id;

  const cIdx = (d.resellerCustomers || []).findIndex(c => c.id === customerId);
  if (cIdx === -1) return { ok: false, status: 404, error: 'Customer account not found.' };

  const invoiceUrl = String(payload.invoiceUrl || '').trim();
  if (!invoiceUrl) {
    return { ok: false, status: 400, error: 'Please select and upload your purchase invoice (JPG, PNG, or PDF).' };
  }

  const invoiceNumber = String(payload.invoiceNumber || '').trim();
  const offer = getResellerOffers().find(o => o.id === payload.selectedOfferId) || null;
  const rawAmt = Number(payload.purchaseAmount);
  const purchaseAmount = Number.isFinite(rawAmt) && rawAmt > 0
    ? rawAmt
    : (offer ? offer.spendAed : 100);

  // 1 Loyalty Point per AED 10 spent (minimum 10 pts)
  const pointsEarned = Math.max(10, Math.round(purchaseAmount / 10));

  if (!Array.isArray(d.resellerInvoices)) d.resellerInvoices = [];
  const cust = d.resellerCustomers[cIdx];
  if (!cust.wallets || typeof cust.wallets !== 'object') cust.wallets = {};
  cust.wallets[rCode] = Number(cust.wallets[rCode] || 0) + pointsEarned;

  const entry = {
    id: 'INV-' + Date.now().toString(36).toUpperCase() + '-' + Math.random().toString(36).slice(2, 5).toUpperCase(),
    resellerId: rCode,
    resellerName: reseller.name,
    customerId: cust.id,
    customerUsername: cust.username,
    customerName: cust.fullName,
    selectedOfferId: offer ? offer.id : '',
    selectedOfferLabel: offer ? `${offer.spendLabel} — ${offer.title}` : 'Standard ADORN Purchase',
    invoiceNumber: invoiceNumber || 'N/A',
    purchaseAmount,
    pointsEarned,
    invoiceUrl,
    invoiceFileName: String(payload.invoiceFileName || 'invoice').trim(),
    status: 'Credited',
    created_at: new Date().toISOString(),
  };

  d.resellerInvoices.push(entry);
  save();

  return {
    ok: true,
    invoice: entry,
    pointsBalance: cust.wallets[rCode],
  };
}

function redeemResellerPoints(customerId, resellerIdOrCode, payload = {}) {
  const d = load();
  const reseller = getReseller(resellerIdOrCode);
  if (!reseller) return { ok: false, status: 404, error: 'Reseller not found.' };
  const rCode = reseller.code || reseller.id;

  const cIdx = (d.resellerCustomers || []).findIndex(c => c.id === customerId);
  if (cIdx === -1) return { ok: false, status: 404, error: 'Customer account not found.' };

  const cust = d.resellerCustomers[cIdx];
  if (!cust.wallets || typeof cust.wallets !== 'object') cust.wallets = {};
  const available = Number(cust.wallets[rCode] || 0);

  const pts = Math.floor(Number(payload.points));
  if (!Number.isFinite(pts) || pts <= 0) {
    return { ok: false, status: 400, error: 'Enter a valid number of points to redeem.' };
  }
  if (pts > available) {
    return {
      ok: false,
      status: 400,
      error: `Insufficient points at ${reseller.name}. Available balance: ${available} pts.`,
    };
  }

  cust.wallets[rCode] = available - pts;
  if (!Array.isArray(d.resellerRedemptions)) d.resellerRedemptions = [];

  const voucherCode = `RDM-${rCode.replace(/[^A-Z0-9]/gi, '')}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
  const redemption = {
    id: 'RDM-' + Date.now().toString(36).toUpperCase(),
    voucherCode,
    resellerId: rCode,
    resellerName: reseller.name,
    customerId: cust.id,
    customerUsername: cust.username,
    customerName: cust.fullName,
    pointsRedeemed: pts,
    rewardLabel: String(payload.rewardLabel || `Redeem ${pts} pts at ${reseller.name}`).trim(),
    status: 'Active Voucher',
    created_at: new Date().toISOString(),
  };

  d.resellerRedemptions.push(redemption);
  save();

  return {
    ok: true,
    redemption,
    pointsBalance: cust.wallets[rCode],
  };
}

function getResellerLoyaltyAdmin(resellerIdOrCode) {
  const d = load();
  const reseller = getReseller(resellerIdOrCode);
  if (!reseller) return null;
  const rCode = reseller.code || reseller.id;

  const invoices = (d.resellerInvoices || [])
    .filter(i => i.resellerId === rCode)
    .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));

  const redemptions = (d.resellerRedemptions || [])
    .filter(r => r.resellerId === rCode)
    .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));

  const custIdsWithActivity = new Set([
    ...invoices.map(i => i.customerId),
    ...redemptions.map(r => r.customerId),
  ]);

  const customers = (d.resellerCustomers || [])
    .filter(c => c.registeredResellerId === rCode || custIdsWithActivity.has(c.id))
    .map(c => sanitizeCustomer(c, rCode))
    .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));

  return { reseller, customers, invoices, redemptions };
}

function markResellerRedemptionUsed(resellerIdOrCode, redemptionId, nextStatus = 'Redeemed at Store') {
  const d = load();
  const reseller = getReseller(resellerIdOrCode);
  if (!reseller) return { ok: false, error: 'Reseller not found.' };
  const rCode = reseller.code || reseller.id;
  const list = Array.isArray(d.resellerRedemptions) ? d.resellerRedemptions : [];
  const item = list.find(r => r.id === redemptionId && r.resellerId === rCode);
  if (!item) return { ok: false, error: 'Voucher not found.' };
  item.status = nextStatus === 'Active Voucher' ? 'Active Voucher' : 'Redeemed at Store';
  item.updated_at = new Date().toISOString();
  save();
  return { ok: true, redemption: item };
}

function getScanClaimSettings() {
  const d = load();
  const s = d.scanClaimSettings && typeof d.scanClaimSettings === 'object' ? d.scanClaimSettings : {};
  const rawDays = Number(s.expiryDays);
  const rawPort = Number(s.smtpPort);
  const smtpPass = String(s.smtpPass || '').trim();
  return {
    expiryDays: Number.isFinite(rawDays) && rawDays >= 1 ? Math.round(rawDays) : 30,
    notifyEmail: String(s.notifyEmail || 'sales@adorn.ae').trim(),
    notifyWebhookUrl: String(s.notifyWebhookUrl || '').trim(),
    smtpHost: String(s.smtpHost || '').trim(),
    smtpPort: Number.isFinite(rawPort) && rawPort > 0 ? Math.round(rawPort) : 465,
    smtpSecure: s.smtpSecure !== undefined ? Boolean(s.smtpSecure) : true,
    smtpUser: String(s.smtpUser || '').trim(),
    smtpPassConfigured: Boolean(smtpPass || process.env.SMTP_PASS),
    fromName: String(s.fromName || 'ADORN').trim(),
    fromEmail: String(s.fromEmail || s.smtpUser || 'sales@adorn.ae').trim(),
  };
}

function getInternalSmtpConfig() {
  const d = load();
  const s = d.scanClaimSettings && typeof d.scanClaimSettings === 'object' ? d.scanClaimSettings : {};
  const pub = getScanClaimSettings();
  return {
    host: pub.smtpHost || String(process.env.SMTP_HOST || '').trim(),
    port: Number(pub.smtpPort || process.env.SMTP_PORT || 465),
    secure: s.smtpSecure !== undefined
      ? Boolean(s.smtpSecure)
      : (process.env.SMTP_SECURE !== undefined ? String(process.env.SMTP_SECURE) === 'true' : true),
    user: pub.smtpUser || String(process.env.SMTP_USER || '').trim(),
    pass: String(s.smtpPass || process.env.SMTP_PASS || '').trim(),
    fromName: pub.fromName || String(process.env.SMTP_FROM_NAME || 'ADORN').trim(),
    fromEmail: pub.fromEmail || String(process.env.SMTP_FROM_EMAIL || pub.smtpUser || 'sales@adorn.ae').trim(),
    notifyEmail: pub.notifyEmail || String(process.env.ADORN_NOTIFY_EMAIL || 'sales@adorn.ae').trim(),
  };
}

function updateScanClaimSettings(updates = {}) {
  const d = load();
  const s = d.scanClaimSettings && typeof d.scanClaimSettings === 'object' ? d.scanClaimSettings : {};
  const current = getScanClaimSettings();
  const nextDays = updates.expiryDays !== undefined ? Number(updates.expiryDays) : current.expiryDays;
  if (!Number.isFinite(nextDays) || nextDays < 1 || nextDays > 3650) {
    return { ok: false, error: 'Expiry duration must be between 1 and 3650 days.' };
  }
  const nextNotifyEmail = updates.notifyEmail !== undefined ? String(updates.notifyEmail).trim() : current.notifyEmail;
  const nextWebhook = updates.notifyWebhookUrl !== undefined ? String(updates.notifyWebhookUrl).trim() : current.notifyWebhookUrl;
  const nextPort = updates.smtpPort !== undefined ? Number(updates.smtpPort) : current.smtpPort;
  const nextSmtpPass = updates.smtpPass !== undefined && String(updates.smtpPass).trim() !== ''
    ? String(updates.smtpPass).trim()
    : (updates.clearSmtpPass ? '' : String(s.smtpPass || '').trim());

  d.scanClaimSettings = {
    expiryDays: Math.round(nextDays),
    notifyEmail: nextNotifyEmail || 'sales@adorn.ae',
    notifyWebhookUrl: nextWebhook,
    smtpHost: updates.smtpHost !== undefined ? String(updates.smtpHost).trim() : current.smtpHost,
    smtpPort: Number.isFinite(nextPort) && nextPort > 0 ? Math.round(nextPort) : 465,
    smtpSecure: updates.smtpSecure !== undefined ? Boolean(updates.smtpSecure) : current.smtpSecure,
    smtpUser: updates.smtpUser !== undefined ? String(updates.smtpUser).trim() : current.smtpUser,
    smtpPass: nextSmtpPass,
    fromName: updates.fromName !== undefined ? (String(updates.fromName).trim() || 'ADORN') : current.fromName,
    fromEmail: updates.fromEmail !== undefined ? (String(updates.fromEmail).trim() || 'sales@adorn.ae') : current.fromEmail,
    updated_at: new Date().toISOString(),
  };
  save();
  return { ok: true, settings: getScanClaimSettings() };
}

function recordEmailLog(entry = {}) {
  const d = load();
  if (!Array.isArray(d.emailLogs)) d.emailLogs = [];
  const item = {
    id: 'EML-' + Date.now().toString(36).toUpperCase() + '-' + Math.random().toString(36).slice(2, 5).toUpperCase(),
    action: String(entry.action || 'Notification'),
    recipientRole: String(entry.recipientRole || 'Recipient'),
    resellerId: String(entry.resellerId || ''),
    resellerName: String(entry.resellerName || ''),
    to: String(entry.to || ''),
    subject: String(entry.subject || ''),
    status: String(entry.status || 'Logged'),
    error: String(entry.error || ''),
    messageId: String(entry.messageId || ''),
    createdAt: new Date().toISOString(),
  };
  d.emailLogs.unshift(item);
  if (d.emailLogs.length > 500) {
    d.emailLogs = d.emailLogs.slice(0, 500);
  }
  save();
  return item;
}

function getEmailLogs(filters = {}) {
  const d = load();
  let list = Array.isArray(d.emailLogs) ? [...d.emailLogs] : [];
  if (filters.role && filters.role !== 'ALL') {
    list = list.filter(l => l.recipientRole === filters.role);
  }
  if (filters.status && filters.status !== 'ALL') {
    list = list.filter(l => l.status === filters.status);
  }
  if (filters.resellerId && filters.resellerId !== 'ALL') {
    list = list.filter(l => String(l.resellerId || '').toUpperCase() === String(filters.resellerId).toUpperCase());
  }
  const limit = Number(filters.limit);
  if (Number.isFinite(limit) && limit > 0) {
    list = list.slice(0, limit);
  }
  return list;
}

function getEffectiveClaimStatus(claim) {
  if (!claim) return 'Generated';
  if (claim.status === 'Redeemed' || claim.redeemedAt) return 'Redeemed';
  if (claim.expiresAt) {
    const expMs = new Date(claim.expiresAt).getTime();
    if (Number.isFinite(expMs) && Date.now() > expMs) {
      return 'Expired';
    }
  }
  return 'Generated';
}

function enrichClaim(claim, customerMap = null) {
  if (!claim) return null;
  const effectiveStatus = getEffectiveClaimStatus(claim);
  const cust = customerMap ? customerMap.get(claim.customerId) : findCustomerById(claim.customerId);
  const marketingOptIn = cust ? Boolean(cust.marketingConsent) : Boolean(claim.marketingConsentAtClaim);
  const marketingUnsubscribedAt = cust ? (cust.marketingUnsubscribedAt || null) : null;
  return {
    ...claim,
    effectiveStatus,
    status: effectiveStatus,
    marketingOptIn,
    marketingConsentAt: cust ? (cust.marketingConsentAt || null) : (claim.marketingConsentAt || null),
    marketingUnsubscribedAt,
  };
}

function generateUniqueOfferCode(existingClaims, resellerCode) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const rSlug = String(resellerCode || 'ADRN').replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 6) || 'ADRN';
  const used = new Set((existingClaims || []).map(c => (c.code || '').toUpperCase()));
  for (let attempt = 0; attempt < 50; attempt++) {
    let tail = '';
    for (let i = 0; i < 6; i++) {
      tail += chars[Math.floor(Math.random() * chars.length)];
    }
    const candidate = `CLM-${rSlug}-${tail}`;
    if (!used.has(candidate)) return candidate;
  }
  return `CLM-${rSlug}-${Date.now().toString(36).toUpperCase().slice(-6)}`;
}

function createOfferClaim(resellerIdOrCode, payload = {}, existingCustomerId = null) {
  const d = load();
  const reseller = getReseller(resellerIdOrCode);
  if (!reseller) return { ok: false, status: 404, error: 'Reseller not found.' };

  const offer = getResellerOffers({ activeOnly: true }).find(o => o.id === payload.offerId);
  if (!offer) {
    return { ok: false, status: 400, error: 'Please select an active valid offer.' };
  }

  const rCode = reseller.code || reseller.id;
  if (!Array.isArray(d.resellerCustomers)) d.resellerCustomers = [];
  if (!Array.isArray(d.offerClaims)) d.offerClaims = [];
  if (!Array.isArray(d.adornNotifications)) d.adornNotifications = [];

  let customer = existingCustomerId ? d.resellerCustomers.find(c => c.id === existingCustomerId) : null;
  const fullName = String(payload.fullName || payload.name || (customer && customer.fullName) || '').trim();
  const mobileNumber = String(payload.mobileNumber || payload.whatsappNumber || payload.contactNumber || payload.phone || (customer && customer.contactNumber) || '').trim();
  const email = String(payload.email || (customer && customer.email) || '').trim().toLowerCase();
  const marketingConsent = Boolean(payload.marketingConsent);

  if (!fullName) return { ok: false, status: 400, error: 'Full Name is required.' };
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    return { ok: false, status: 400, error: 'Please enter a valid Email Address.' };
  }
  if (!mobileNumber || mobileNumber.replace(/\D/g, '').length < 6) {
    return { ok: false, status: 400, error: 'Please enter a valid WhatsApp / Mobile Number.' };
  }

  if (!customer) {
    customer = d.resellerCustomers.find(c => (c.email || '').toLowerCase() === email) || null;
  }

  const now = new Date().toISOString();
  let generatedCredentials = null;
  let isReturningCustomer = false;

  if (!customer) {
    const username = generateCustomerUsername(fullName, d.resellerCustomers);
    const plainPassword = generateReadablePassword();
    const unsubToken = crypto.randomBytes(12).toString('hex');
    customer = {
      id: 'CUST-' + Date.now().toString(36).toUpperCase() + '-' + Math.random().toString(36).slice(2, 5).toUpperCase(),
      username,
      passwordHash: hashPassword(plainPassword),
      fullName,
      contactNumber: mobileNumber,
      whatsappNumber: mobileNumber,
      email,
      registeredResellerId: rCode,
      registeredResellerName: reseller.name,
      marketingConsent,
      marketingConsentAt: marketingConsent ? now : null,
      marketingUnsubscribedAt: null,
      unsubscribeToken: unsubToken,
      wallets: { [rCode]: 0 },
      created_at: now,
    };
    d.resellerCustomers.push(customer);
    generatedCredentials = { username, password: plainPassword };
  } else {
    isReturningCustomer = true;
    customer.fullName = fullName || customer.fullName;
    customer.contactNumber = mobileNumber || customer.contactNumber;
    customer.whatsappNumber = mobileNumber || customer.whatsappNumber || customer.contactNumber;
    if (!customer.unsubscribeToken) {
      customer.unsubscribeToken = crypto.randomBytes(12).toString('hex');
    }
    if (marketingConsent) {
      customer.marketingConsent = true;
      customer.marketingConsentAt = now;
      customer.marketingUnsubscribedAt = null;
    } else if (customer.marketingConsent === undefined) {
      customer.marketingConsent = false;
    }
  }

  const settings = getScanClaimSettings();
  const expiresAt = new Date(Date.now() + settings.expiryDays * 86400000).toISOString();
  const uniqueCode = generateUniqueOfferCode(d.offerClaims, rCode);

  const claim = {
    id: 'CLM-' + Date.now().toString(36).toUpperCase() + '-' + Math.random().toString(36).slice(2, 5).toUpperCase(),
    code: uniqueCode,
    resellerId: rCode,
    resellerName: reseller.name,
    resellerLogo: reseller.logo || '',
    offerId: offer.id,
    offerTitle: offer.title,
    spendLabel: offer.spendLabel,
    spendAed: offer.spendAed,
    badgeValue: offer.badgeValue || '',
    customerId: customer.id,
    customerName: customer.fullName,
    customerEmail: customer.email,
    customerMobile: customer.contactNumber,
    marketingConsentAtClaim: marketingConsent,
    marketingConsentAt: marketingConsent ? now : (customer.marketingConsentAt || null),
    status: 'Generated',
    expiryDays: settings.expiryDays,
    expiresAt,
    generatedAt: now,
    redeemedAt: null,
    redeemedBy: '',
    delivery: {
      emailTo: customer.email,
      whatsappTo: customer.contactNumber,
      adornNotifyEmail: settings.notifyEmail,
      adornNotifiedAt: now,
    },
  };

  d.offerClaims.unshift(claim);

  const notification = {
    id: 'NTF-' + Date.now().toString(36).toUpperCase() + '-' + Math.random().toString(36).slice(2, 5).toUpperCase(),
    type: 'OFFER_CLAIM_GENERATED',
    claimId: claim.id,
    redemptionCode: claim.code,
    resellerId: rCode,
    resellerName: reseller.name,
    customerId: customer.id,
    customerName: customer.fullName,
    customerEmail: customer.email,
    customerMobile: customer.contactNumber,
    selectedOffer: `${offer.spendLabel} — ${offer.title}`,
    offerId: offer.id,
    marketingConsent: Boolean(customer.marketingConsent),
    expiresAt,
    createdAt: now,
    read: false,
  };

  d.adornNotifications.unshift(notification);
  if (d.adornNotifications.length > 500) {
    d.adornNotifications = d.adornNotifications.slice(0, 500);
  }

  save();

  return {
    ok: true,
    reseller,
    offer,
    claim: enrichClaim(claim),
    customer: sanitizeCustomer(customer, rCode),
    generatedCredentials,
    isReturningCustomer,
    notification,
    settings,
  };
}

function lookupOfferClaim(code, resellerIdFilter = '') {
  const normalized = String(code || '').trim().toUpperCase();
  if (!normalized) {
    return { ok: false, status: 400, reason: 'MISSING_CODE', error: 'Please enter a redemption code.' };
  }
  const d = load();
  const claims = Array.isArray(d.offerClaims) ? d.offerClaims : [];
  const claim = claims.find(c => (c.code || '').toUpperCase() === normalized);
  if (!claim) {
    return { ok: false, status: 404, reason: 'INVALID_CODE', error: 'Invalid redemption code. Please verify and try again.' };
  }

  if (resellerIdFilter) {
    const filterReseller = getReseller(resellerIdFilter);
    const filterCode = filterReseller ? (filterReseller.code || filterReseller.id) : resellerIdFilter;
    if (String(claim.resellerId).toUpperCase() !== String(filterCode).toUpperCase()) {
      return {
        ok: false,
        status: 403,
        reason: 'WRONG_RESELLER',
        error: `This code was issued for ${claim.resellerName} (${claim.resellerId}) and cannot be verified under this store.`,
      };
    }
  }

  const enriched = enrichClaim(claim);
  const reseller = getReseller(claim.resellerId);
  return {
    ok: true,
    valid: enriched.effectiveStatus === 'Generated',
    effectiveStatus: enriched.effectiveStatus,
    claim: enriched,
    reseller,
  };
}

function redeemOfferClaim(code, { resellerId = '', redeemedBy = 'Store Representative' } = {}) {
  const normalized = String(code || '').trim().toUpperCase();
  if (!normalized) {
    return { ok: false, status: 400, reason: 'MISSING_CODE', error: 'Please enter a redemption code.' };
  }
  const d = load();
  const claims = Array.isArray(d.offerClaims) ? d.offerClaims : [];
  const claim = claims.find(c => (c.code || '').toUpperCase() === normalized);
  if (!claim) {
    return { ok: false, status: 404, reason: 'INVALID_CODE', error: 'Invalid redemption code. Please check with the customer.' };
  }

  if (resellerId) {
    const filterReseller = getReseller(resellerId);
    const filterCode = filterReseller ? (filterReseller.code || filterReseller.id) : resellerId;
    if (String(claim.resellerId).toUpperCase() !== String(filterCode).toUpperCase()) {
      return {
        ok: false,
        status: 403,
        reason: 'WRONG_RESELLER',
        error: `This code is strictly mapped to ${claim.resellerName} (${claim.resellerId}) and cannot be redeemed at another reseller.`,
      };
    }
  }

  const effectiveStatus = getEffectiveClaimStatus(claim);
  if (effectiveStatus === 'Redeemed') {
    return {
      ok: false,
      status: 409,
      reason: 'ALREADY_REDEEMED',
      error: `This redemption code has already been redeemed on ${claim.redeemedAt ? new Date(claim.redeemedAt).toLocaleString() : 'a previous visit'}.`,
      claim: enrichClaim(claim),
    };
  }
  if (effectiveStatus === 'Expired') {
    return {
      ok: false,
      status: 410,
      reason: 'EXPIRED',
      error: `This redemption code expired on ${claim.expiresAt ? new Date(claim.expiresAt).toLocaleDateString() : 'an earlier date'} and can no longer be redeemed.`,
      claim: enrichClaim(claim),
    };
  }

  claim.status = 'Redeemed';
  claim.redeemedAt = new Date().toISOString();
  claim.redeemedBy = String(redeemedBy || 'Store Representative').trim() || 'Store Representative';
  save();

  return {
    ok: true,
    claim: enrichClaim(claim),
    reseller: getReseller(claim.resellerId),
  };
}

function getAllOfferClaimsAdmin(filters = {}) {
  const d = load();
  const customers = Array.isArray(d.resellerCustomers) ? d.resellerCustomers : [];
  const custMap = new Map(customers.map(c => [c.id, c]));
  const rawClaims = Array.isArray(d.offerClaims) ? d.offerClaims : [];

  const allEnriched = rawClaims
    .map(c => enrichClaim(c, custMap))
    .sort((a, b) => String(b.generatedAt || '').localeCompare(String(a.generatedAt || '')));

  const perResellerMap = new Map();
  for (const r of (d.resellers || [])) {
    const code = r.code || r.id;
    perResellerMap.set(code, {
      resellerId: code,
      resellerName: r.name,
      resellerLogo: r.logo || '',
      total: 0,
      generated: 0,
      redeemed: 0,
      expired: 0,
      optedIn: 0,
    });
  }

  for (const cl of allEnriched) {
    if (!perResellerMap.has(cl.resellerId)) {
      perResellerMap.set(cl.resellerId, {
        resellerId: cl.resellerId,
        resellerName: cl.resellerName || cl.resellerId,
        resellerLogo: cl.resellerLogo || '',
        total: 0,
        generated: 0,
        redeemed: 0,
        expired: 0,
        optedIn: 0,
      });
    }
    const bucket = perResellerMap.get(cl.resellerId);
    bucket.total += 1;
    if (cl.effectiveStatus === 'Redeemed') bucket.redeemed += 1;
    else if (cl.effectiveStatus === 'Expired') bucket.expired += 1;
    else bucket.generated += 1;
    if (cl.marketingOptIn) bucket.optedIn += 1;
  }

  const summary = {
    total: allEnriched.length,
    generated: allEnriched.filter(c => c.effectiveStatus === 'Generated').length,
    redeemed: allEnriched.filter(c => c.effectiveStatus === 'Redeemed').length,
    expired: allEnriched.filter(c => c.effectiveStatus === 'Expired').length,
    optedIn: allEnriched.filter(c => c.marketingOptIn).length,
    uniqueCustomersOptedIn: customers.filter(c => Boolean(c.marketingConsent)).length,
  };

  let filtered = allEnriched;
  if (filters.resellerId && filters.resellerId !== 'ALL') {
    const target = String(filters.resellerId).trim().toUpperCase();
    filtered = filtered.filter(c => String(c.resellerId || '').toUpperCase() === target);
  }
  if (filters.status && filters.status !== 'ALL') {
    filtered = filtered.filter(c => c.effectiveStatus === filters.status);
  }
  if (filters.offerId && filters.offerId !== 'ALL') {
    filtered = filtered.filter(c => c.offerId === filters.offerId);
  }
  if (filters.marketingOptIn === 'opted_in') {
    filtered = filtered.filter(c => c.marketingOptIn === true);
  } else if (filters.marketingOptIn === 'unsubscribed') {
    filtered = filtered.filter(c => Boolean(c.marketingUnsubscribedAt) && !c.marketingOptIn);
  } else if (filters.marketingOptIn === 'not_opted_in') {
    filtered = filtered.filter(c => !c.marketingOptIn);
  }
  if (filters.search) {
    const q = String(filters.search).trim().toLowerCase();
    filtered = filtered.filter(c =>
      (c.code || '').toLowerCase().includes(q) ||
      (c.customerName || '').toLowerCase().includes(q) ||
      (c.customerEmail || '').toLowerCase().includes(q) ||
      (c.customerMobile || '').toLowerCase().includes(q) ||
      (c.resellerName || '').toLowerCase().includes(q) ||
      (c.offerTitle || '').toLowerCase().includes(q)
    );
  }

  const notifications = Array.isArray(d.adornNotifications) ? d.adornNotifications : [];
  const notificationsUnread = notifications.filter(n => !n.read).length;

  return {
    claims: filtered,
    summary,
    perReseller: Array.from(perResellerMap.values()).sort((a, b) => b.total - a.total),
    settings: getScanClaimSettings(),
    offers: getResellerOffers(),
    notificationsUnread,
  };
}

function getAdornNotifications({ unreadOnly = false } = {}) {
  const d = load();
  const list = Array.isArray(d.adornNotifications) ? d.adornNotifications : [];
  const notifications = unreadOnly ? list.filter(n => !n.read) : list;
  return {
    notifications,
    unreadCount: list.filter(n => !n.read).length,
    totalCount: list.length,
  };
}

function markAdornNotificationRead(id) {
  const d = load();
  if (!Array.isArray(d.adornNotifications)) d.adornNotifications = [];
  if (id === 'all') {
    d.adornNotifications.forEach(n => { n.read = true; });
  } else {
    const item = d.adornNotifications.find(n => n.id === id);
    if (!item) return { ok: false, error: 'Notification not found.' };
    item.read = true;
  }
  save();
  return {
    ok: true,
    unreadCount: d.adornNotifications.filter(n => !n.read).length,
  };
}

function updateCustomerMarketingConsent({ customerId = '', email = '', unsubscribeToken = '', optedIn = false } = {}) {
  const d = load();
  const list = Array.isArray(d.resellerCustomers) ? d.resellerCustomers : [];
  let customer = null;
  if (customerId) {
    customer = list.find(c => c.id === customerId) || null;
  } else if (unsubscribeToken) {
    customer = list.find(c => c.unsubscribeToken === unsubscribeToken) || null;
  } else if (email) {
    const em = String(email).trim().toLowerCase();
    customer = list.find(c => (c.email || '').toLowerCase() === em) || null;
  }
  if (!customer) {
    return { ok: false, status: 404, error: 'Customer record not found for marketing preference update.' };
  }
  const now = new Date().toISOString();
  customer.marketingConsent = Boolean(optedIn);
  if (optedIn) {
    customer.marketingConsentAt = now;
    customer.marketingUnsubscribedAt = null;
  } else {
    customer.marketingUnsubscribedAt = now;
  }
  save();
  return {
    ok: true,
    customer: sanitizeCustomer(customer, customer.registeredResellerId || ''),
  };
}

function authenticateResellerPartner(username, password) {
  const key = normalizePortalUsername(username);
  if (!key || !password) {
    return { ok: false, status: 400, error: 'Please enter your Reseller Portal username and password.' };
  }
  const d = load();
  const list = Array.isArray(d.resellers) ? d.resellers : [];
  const reseller = list.find(r =>
    r.portalPasswordHash && (
      (r.portalUsername && normalizePortalUsername(r.portalUsername) === key) ||
      normalizePortalUsername(r.code || r.id) === key
    )
  );
  if (!reseller || !verifyPassword(password, reseller.portalPasswordHash)) {
    return { ok: false, status: 401, error: 'Invalid reseller portal username/ID or password.' };
  }
  if ((reseller.status || 'Active') === 'Inactive') {
    return { ok: false, status: 403, error: 'Your reseller portal access is currently inactive. Please contact ADORN.' };
  }
  return { ok: true, reseller: sanitizeReseller(reseller) };
}

function getResellerPortalSummary(resellerIdOrCode, filters = {}) {
  const reseller = getReseller(resellerIdOrCode);
  if (!reseller) return null;
  const rCode = String(reseller.code || reseller.id).toUpperCase();

  const d = load();
  const rawClaims = Array.isArray(d.offerClaims) ? d.offerClaims : [];
  const ownClaims = rawClaims
    .filter(c => String(c.resellerId || '').toUpperCase() === rCode)
    .map(c => ({
      id: c.id,
      code: c.code,
      resellerId: c.resellerId,
      resellerName: c.resellerName,
      offerId: c.offerId,
      offerTitle: c.offerTitle,
      spendLabel: c.spendLabel,
      spendAed: c.spendAed,
      customerName: c.customerName,
      customerEmail: c.customerEmail,
      customerMobile: c.customerMobile,
      effectiveStatus: getEffectiveClaimStatus(c),
      status: getEffectiveClaimStatus(c),
      expiryDays: c.expiryDays,
      expiresAt: c.expiresAt,
      generatedAt: c.generatedAt,
      redeemedAt: c.redeemedAt || null,
      redeemedBy: c.redeemedBy || '',
    }))
    .sort((a, b) => String(b.generatedAt || '').localeCompare(String(a.generatedAt || '')));

  const summary = {
    total: ownClaims.length,
    generated: ownClaims.filter(c => c.effectiveStatus === 'Generated').length,
    redeemed: ownClaims.filter(c => c.effectiveStatus === 'Redeemed').length,
    expired: ownClaims.filter(c => c.effectiveStatus === 'Expired').length,
  };

  let filtered = ownClaims;
  if (filters.status && filters.status !== 'ALL') {
    filtered = filtered.filter(c => c.effectiveStatus === filters.status);
  }
  if (filters.offerId && filters.offerId !== 'ALL') {
    filtered = filtered.filter(c => c.offerId === filters.offerId);
  }
  if (filters.search) {
    const q = String(filters.search).trim().toLowerCase();
    filtered = filtered.filter(c =>
      (c.code || '').toLowerCase().includes(q) ||
      (c.customerName || '').toLowerCase().includes(q) ||
      (c.customerMobile || '').toLowerCase().includes(q) ||
      (c.offerTitle || '').toLowerCase().includes(q)
    );
  }

  return {
    reseller,
    claims: filtered,
    summary,
    offers: getResellerOffers({ activeOnly: true }),
    settings: getScanClaimSettings(),
  };
}

function getCustomerPortalSummary(customerId) {
  const d = load();
  const customer = (d.resellerCustomers || []).find(c => c.id === customerId);
  if (!customer) return null;

  const rawClaims = (d.offerClaims || [])
    .filter(cl => cl.customerId === customerId)
    .sort((a, b) => String(b.generatedAt || '').localeCompare(String(a.generatedAt || '')));
  const custMap = new Map([[customer.id, customer]]);
  const claims = rawClaims.map(c => enrichClaim(c, custMap));

  const storeMap = new Map();
  for (const cl of claims) {
    const code = cl.resellerId;
    if (!code) continue;
    if (!storeMap.has(code)) {
      const rObj = getReseller(code);
      storeMap.set(code, {
        resellerId: code,
        resellerName: (rObj && rObj.name) || cl.resellerName || code,
        resellerLogo: (rObj && rObj.logo) || cl.resellerLogo || '',
        resellerCity: (rObj && (rObj.city || rObj.address)) || '',
        resellerMobile: (rObj && (rObj.mobileNumber || rObj.contactNumber)) || '',
        totalClaims: 0,
        activeClaims: 0,
        redeemedClaims: 0,
        expiredClaims: 0,
      });
    }
    const st = storeMap.get(code);
    st.totalClaims += 1;
    if (cl.effectiveStatus === 'Redeemed') st.redeemedClaims += 1;
    else if (cl.effectiveStatus === 'Expired') st.expiredClaims += 1;
    else st.activeClaims += 1;
  }

  return {
    customer: sanitizeCustomer(customer, customer.registeredResellerId || ''),
    claims,
    resellerStores: Array.from(storeMap.values()),
    offers: getResellerOffers({ activeOnly: true }),
    settings: getScanClaimSettings(),
  };
}

// ── ERP Salesperson Day Activities (Morning to Evening) ──
function inferPeriodFromTime(timeStr) {
  const m = String(timeStr || '').match(/^(\d{1,2}):(\d{2})/);
  if (!m) return 'Morning';
  const hour = parseInt(m[1], 10);
  if (hour < 12) return 'Morning';
  if (hour < 16) return 'Afternoon';
  return 'Evening';
}

function normalizePeriod(rawPeriod, startTime) {
  const val = String(rawPeriod || '').trim().toLowerCase();
  if (val === 'morning') return 'Morning';
  if (val === 'afternoon') return 'Afternoon';
  if (val === 'evening') return 'Evening';
  return inferPeriodFromTime(startTime);
}

function getErpDayActivities() {
  const list = [...(load().erpDayActivities || [])];
  const periodOrder = { Morning: 1, Afternoon: 2, Evening: 3 };
  return list.sort((a, b) => {
    const dateCmp = String(b.activityDate || '').localeCompare(String(a.activityDate || ''));
    if (dateCmp !== 0) return dateCmp;
    const tA = String(a.startTime || '');
    const tB = String(b.startTime || '');
    if (tA && tB && tA !== tB) return tA.localeCompare(tB);
    const pCmp = (periodOrder[a.period] || 9) - (periodOrder[b.period] || 9);
    if (pCmp !== 0) return pCmp;
    return String(a.created_at || '').localeCompare(String(b.created_at || ''));
  });
}

function getErpDayActivity(id) {
  if (!id) return null;
  return (load().erpDayActivities || []).find(a => a.id === id) || null;
}

function createErpDayActivity(payload = {}, actor) {
  const d = load();
  if (!Array.isArray(d.erpDayActivities)) d.erpDayActivities = [];

  const activityDate = String(payload.activityDate || new Date().toISOString().slice(0, 10)).trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(activityDate)) {
    return { ok: false, error: 'Valid activity date (YYYY-MM-DD) is required.' };
  }

  const description = String(payload.description || '').trim();
  if (!description) {
    return { ok: false, error: 'Please describe the activity or task performed.' };
  }

  const startTime = String(payload.startTime || '').trim();
  const endTime = String(payload.endTime || '').trim();
  if (startTime && endTime && endTime < startTime) {
    return { ok: false, error: 'End time cannot be earlier than start time.' };
  }

  const period = normalizePeriod(payload.period, startTime);
  const actorName = actor ? (actor.fullName || actor.username) : '';

  const entry = {
    id: 'ACT-' + Date.now().toString(36).toUpperCase() + '-' + Math.random().toString(36).slice(2, 5).toUpperCase(),
    activityDate,
    period,
    startTime,
    endTime,
    activityType: String(payload.activityType || 'Client Visit').trim() || 'Client Visit',
    customerName: String(payload.customerName || '').trim(),
    contactInfo: String(payload.contactInfo || '').trim(),
    location: String(payload.location || '').trim(),
    description,
    outcome: String(payload.outcome || '').trim(),
    status: String(payload.status || 'Completed').trim() || 'Completed',
    createdBy: actor ? actor.username : '',
    createdByName: actorName,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  d.erpDayActivities.push(entry);
  save();
  return { ok: true, activity: entry };
}

function updateErpDayActivity(id, updates = {}, actor) {
  const d = load();
  if (!Array.isArray(d.erpDayActivities)) return { ok: false, status: 404, error: 'Activity not found.' };
  const idx = d.erpDayActivities.findIndex(a => a.id === id);
  if (idx === -1) return { ok: false, status: 404, error: 'Activity not found.' };

  const existing = d.erpDayActivities[idx];
  const roleLower = (actor?.role || '').toLowerCase();
  const isPrivileged = roleLower === 'manager' || roleLower === 'super admin' || (actor?.username || '').toLowerCase() === 'admin';
  const isOwner = actor && (existing.createdBy || '').toLowerCase() === (actor.username || '').toLowerCase();
  if (!isPrivileged && !isOwner) {
    return { ok: false, status: 403, error: 'You can only edit your own day activities.' };
  }

  const nextDate = updates.activityDate !== undefined ? String(updates.activityDate).trim() : existing.activityDate;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(nextDate)) {
    return { ok: false, status: 400, error: 'Valid activity date (YYYY-MM-DD) is required.' };
  }

  const nextDesc = updates.description !== undefined ? String(updates.description).trim() : existing.description;
  if (!nextDesc) {
    return { ok: false, status: 400, error: 'Activity description cannot be empty.' };
  }

  const nextStart = updates.startTime !== undefined ? String(updates.startTime).trim() : (existing.startTime || '');
  const nextEnd = updates.endTime !== undefined ? String(updates.endTime).trim() : (existing.endTime || '');
  if (nextStart && nextEnd && nextEnd < nextStart) {
    return { ok: false, status: 400, error: 'End time cannot be earlier than start time.' };
  }

  const nextPeriod = updates.period !== undefined
    ? normalizePeriod(updates.period, nextStart)
    : existing.period;

  const merged = {
    ...existing,
    activityDate: nextDate,
    period: nextPeriod,
    startTime: nextStart,
    endTime: nextEnd,
    activityType: updates.activityType !== undefined ? (String(updates.activityType).trim() || 'Client Visit') : existing.activityType,
    customerName: updates.customerName !== undefined ? String(updates.customerName).trim() : (existing.customerName || ''),
    contactInfo: updates.contactInfo !== undefined ? String(updates.contactInfo).trim() : (existing.contactInfo || ''),
    location: updates.location !== undefined ? String(updates.location).trim() : (existing.location || ''),
    description: nextDesc,
    outcome: updates.outcome !== undefined ? String(updates.outcome).trim() : (existing.outcome || ''),
    status: updates.status !== undefined ? (String(updates.status).trim() || 'Completed') : (existing.status || 'Completed'),
    updated_at: new Date().toISOString(),
  };

  d.erpDayActivities[idx] = merged;
  save();
  return { ok: true, activity: merged };
}

function deleteErpDayActivity(id, actor) {
  const d = load();
  if (!Array.isArray(d.erpDayActivities)) return { ok: false, status: 404, error: 'Activity not found.' };
  const idx = d.erpDayActivities.findIndex(a => a.id === id);
  if (idx === -1) return { ok: false, status: 404, error: 'Activity not found.' };

  const existing = d.erpDayActivities[idx];
  const roleLower = (actor?.role || '').toLowerCase();
  const isPrivileged = roleLower === 'manager' || roleLower === 'super admin' || (actor?.username || '').toLowerCase() === 'admin';
  const isOwner = actor && (existing.createdBy || '').toLowerCase() === (actor.username || '').toLowerCase();
  if (!isPrivileged && !isOwner) {
    return { ok: false, status: 403, error: 'You can only delete your own day activities.' };
  }

  d.erpDayActivities.splice(idx, 1);
  save();
  return { ok: true };
}

module.exports = {
  getProducts, getProduct, addProduct, updateProduct, deleteProduct,
  getCategories, getCategory, addCategory, updateCategory, deleteCategory,
  getBanner, updateBanner,
  getDownloads, addDownload, deleteDownload,
  getEnrollments, getEnrollment, addEnrollment, updateEnrollment, deleteEnrollment,
  getCertificates, getCertificate, addCertificate, updateCertificate, deleteCertificate,
  findErpUserByUsername, sanitizeErpUser, authenticateErpUser, updateErpUserPassword,
  getErpUsers, createErpUser, updateErpUser, deleteErpUser, updateErpUserSignature,
  getErpSettings, updateErpSettings, generateNextSoNumber,
  getSalesOrders, getSalesOrder, createSalesOrder, updateSalesOrder, deleteSalesOrder,
  getInsights, getInsight, addInsight, updateInsight, deleteInsight, getNextInsightEdition,
  getInsightComments, addInsightComment, deleteInsightComment,
  getResellers, getReseller, addReseller, updateReseller, deleteReseller,
  RESELLER_OFFERS, getResellerOffers, addResellerOffer, updateResellerOffer, deleteResellerOffer,
  registerResellerCustomer, findCustomerById, authenticateResellerCustomer,
  getCustomerWalletForReseller, submitCustomerInvoice, redeemResellerPoints,
  getResellerLoyaltyAdmin, markResellerRedemptionUsed, getCustomerPortalSummary,
  getScanClaimSettings, getInternalSmtpConfig, updateScanClaimSettings, recordEmailLog, getEmailLogs,
  createOfferClaim, lookupOfferClaim, redeemOfferClaim,
  getAllOfferClaimsAdmin, getAdornNotifications, markAdornNotificationRead, updateCustomerMarketingConsent,
  authenticateResellerPartner, getResellerPortalSummary,
  getErpDayActivities, getErpDayActivity, createErpDayActivity, updateErpDayActivity, deleteErpDayActivity,
};
