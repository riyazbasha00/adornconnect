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
};
