const BASE = '/api';

export function imgUrl(path) {
  if (!path) return '';
  if (path.startsWith('http://') || path.startsWith('https://')) return path;
  const normalized = '/' + path.replace(/^\//, '');
  try {
    return encodeURI(decodeURI(normalized));
  } catch {
    return encodeURI(normalized);
  }
}

export async function fetchProducts(params = {}) {
  const qs = new URLSearchParams(params).toString();
  return api(`${BASE}/products${qs ? '?' + qs : ''}`);
}

export async function fetchProduct(sku) {
  return api(`${BASE}/products?sku=${encodeURIComponent(sku)}`);
}

async function parseRes(res) {
  const text = await res.text();
  try { return JSON.parse(text); }
  catch { throw new Error(res.ok ? 'Invalid response' : (text.startsWith('<') ? 'Server error (received HTML)' : text)); }
}

async function api(url, opts = {}) {
  const res = await fetch(url, opts);
  const data = await parseRes(res);
  if (!res.ok) throw new Error(data.error || 'Request failed');
  return data;
}

export async function createProduct(data) {
  return api(`${BASE}/products`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
}

export async function updateProduct(sku, data) {
  return api(`${BASE}/products?sku=${encodeURIComponent(sku)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
}

export async function deleteProduct(sku) {
  return api(`${BASE}/products?sku=${encodeURIComponent(sku)}`, { method: 'DELETE' });
}

export async function fetchCategories(all = false) {
  return api(`${BASE}/categories${all ? '?all=true' : ''}`);
}

export async function createCategory(data) {
  return api(`${BASE}/categories`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
}

export async function updateCategory(id, data) {
  return api(`${BASE}/categories?id=${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
}

export async function deleteCategory(id) {
  return api(`${BASE}/categories?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export async function uploadImage(file) {
  const formData = new FormData();
  formData.append('image', file);
  return api(`${BASE}/upload`, { method: 'POST', body: formData });
}

export async function uploadBulkImages(files) {
  const formData = new FormData();
  for (const f of files) formData.append('images', f);
  return api(`${BASE}/upload/bulk`, { method: 'POST', body: formData });
}

export async function fetchBanner() {
  return api(`${BASE}/banner`);
}

export async function updateBanner(data) {
  return api(`${BASE}/banner`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
}

export async function fetchDownloads(category) {
  const qs = category ? `?category=${encodeURIComponent(category)}` : '';
  return api(`${BASE}/downloads${qs}`);
}

export async function addDownload(data) {
  return api(`${BASE}/downloads`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
}

export async function deleteDownload(id) {
  return api(`${BASE}/downloads?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export async function uploadDocument(file) {
  const formData = new FormData();
  formData.append('file', file);
  return api(`${BASE}/docs`, { method: 'POST', body: formData });
}

export async function fetchEnrollments(params = {}) {
  const qs = new URLSearchParams(params).toString();
  return api(`${BASE}/enrollments${qs ? '?' + qs : ''}`);
}

export async function createEnrollment(data) {
  return api(`${BASE}/enrollments`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
}

export async function updateEnrollment(id, data) {
  return api(`${BASE}/enrollments?id=${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
}

export async function deleteEnrollment(id) {
  return api(`${BASE}/enrollments?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
}

// Certificate APIs
export async function fetchCertificates(params = {}) {
  const qs = new URLSearchParams(params).toString();
  return api(`${BASE}/certificates${qs ? '?' + qs : ''}`);
}

export async function verifyCertificate(number) {
  const clean = number.toString().replace(/[\s-]/g, '');
  return api(`${BASE}/certificates/verify/${encodeURIComponent(clean)}`);
}

export async function createCertificate(data) {
  return api(`${BASE}/certificates`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
}

export async function updateCertificate(id, data) {
  return api(`${BASE}/certificates/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
}

export async function deleteCertificate(id) {
  return api(`${BASE}/certificates/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

// ERP Auth APIs
export async function erpLogin(username, password) {
  return api(`${BASE}/erp/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
}

export async function erpVerifySession(token) {
  return api(`${BASE}/erp/me`, {
    headers: { Authorization: `Bearer ${token}` },
  });
}

export async function erpLogout(token) {
  return api(`${BASE}/erp/logout`, {
    method: 'POST',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
}

export async function erpChangePassword(token, currentPassword, newPassword) {
  return api(`${BASE}/erp/change-password`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ currentPassword, newPassword }),
  });
}

export async function fetchErpUsers(token) {
  return api(`${BASE}/erp/users`, {
    headers: { Authorization: `Bearer ${token}` },
  });
}

export async function createErpUser(token, userData) {
  return api(`${BASE}/erp/users`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(userData),
  });
}

export async function updateErpUser(token, id, updates) {
  return api(`${BASE}/erp/users/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(updates),
  });
}

export async function deleteErpUser(token, id) {
  return api(`${BASE}/erp/users/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
}

// ERP Sales Order APIs (all ERP users except Super Admin)
export async function fetchErpSalesOrders(token, params = {}) {
  const qs = new URLSearchParams(params).toString();
  return api(`${BASE}/erp/sales-orders${qs ? '?' + qs : ''}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
}

export async function fetchErpSalesPersons(token) {
  return api(`${BASE}/erp/sales-orders/salespersons`, {
    headers: { Authorization: `Bearer ${token}` },
  });
}

export async function createErpSalesOrder(token, orderData) {
  return api(`${BASE}/erp/sales-orders`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(orderData),
  });
}

export async function updateErpSalesOrder(token, id, updates) {
  return api(`${BASE}/erp/sales-orders/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(updates),
  });
}

export async function deleteErpSalesOrder(token, id) {
  return api(`${BASE}/erp/sales-orders/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
}

export async function downloadErpSalesOrderExcel(token, id, filenameHint = 'SalesOrder') {
  const res = await fetch(`${BASE}/erp/sales-orders/${encodeURIComponent(id)}/excel`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    let errMsg = 'Failed to download Excel file';
    try {
      const data = await res.json();
      if (data && data.error) errMsg = data.error;
    } catch {}
    throw new Error(errMsg);
  }
  const blob = await res.blob();
  const safeName = String(filenameHint || 'SalesOrder').replace(/[^a-zA-Z0-9._-]/g, '_');
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${safeName}.xlsx`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function saveErpSignature(token, signature) {
  return api(`${BASE}/erp/signature`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ signature }),
  });
}

export async function fetchErpSettings(token) {
  return api(`${BASE}/erp/settings`, {
    headers: { Authorization: `Bearer ${token}` },
  });
}

export async function updateErpSettings(token, settings) {
  return api(`${BASE}/erp/settings`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(settings),
  });
}

// Insights Articles APIs
export async function fetchInsights(all = false) {
  return api(`${BASE}/insights${all ? '?all=true' : ''}`);
}

export async function fetchNextInsightEdition() {
  return api(`${BASE}/insights/next-edition`);
}

export async function createInsight(data) {
  return api(`${BASE}/insights`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
}

export async function updateInsight(id, data) {
  return api(`${BASE}/insights/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
}

export async function deleteInsight(id) {
  return api(`${BASE}/insights/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export async function importInsightFile(file) {
  const formData = new FormData();
  formData.append('file', file);
  return api(`${BASE}/insights/import-file`, { method: 'POST', body: formData });
}

export async function fetchInsightComments(idOrSlug, admin = false) {
  return api(`${BASE}/insights/${encodeURIComponent(idOrSlug)}/comments${admin ? '?admin=1' : ''}`);
}

export async function submitInsightComment(idOrSlug, data) {
  return api(`${BASE}/insights/${encodeURIComponent(idOrSlug)}/comments`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
}

export async function deleteInsightComment(idOrSlug, commentId) {
  return api(
    `${BASE}/insights/${encodeURIComponent(idOrSlug)}/comments/${encodeURIComponent(commentId)}`,
    { method: 'DELETE' }
  );
}

// Resellers APIs
export async function fetchResellers(params = {}) {
  const qs = new URLSearchParams(params).toString();
  return api(`${BASE}/resellers${qs ? '?' + qs : ''}`);
}

export async function fetchResellerNetworkInfo() {
  return api(`${BASE}/resellers/network-info`);
}

export async function fetchReseller(idOrCode) {
  return api(`${BASE}/resellers/${encodeURIComponent(idOrCode)}`);
}

export async function createReseller(data) {
  return api(`${BASE}/resellers`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
}

export async function updateReseller(id, data) {
  return api(`${BASE}/resellers/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
}

export async function deleteReseller(id) {
  return api(`${BASE}/resellers/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export async function registerResellerCustomer(resellerId, data) {
  return api(`${BASE}/resellers/${encodeURIComponent(resellerId)}/register-customer`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
}

export async function loginResellerCustomer(resellerId, username, password) {
  return api(`${BASE}/resellers/${encodeURIComponent(resellerId)}/customer-login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
}

export async function fetchResellerCustomerWallet(resellerId, customerToken) {
  return api(`${BASE}/resellers/${encodeURIComponent(resellerId)}/customer-me`, {
    headers: { Authorization: `Bearer ${customerToken}` },
  });
}

export async function uploadResellerCustomerInvoice(resellerId, customerToken, formData) {
  return api(`${BASE}/resellers/${encodeURIComponent(resellerId)}/upload-invoice`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${customerToken}` },
    body: formData,
  });
}

export async function redeemResellerCustomerPoints(resellerId, customerToken, data) {
  return api(`${BASE}/resellers/${encodeURIComponent(resellerId)}/redeem`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${customerToken}`,
    },
    body: JSON.stringify(data),
  });
}

export async function fetchResellerLoyaltyAdmin(resellerId) {
  return api(`${BASE}/resellers/${encodeURIComponent(resellerId)}/loyalty-admin`);
}

export async function updateResellerRedemptionStatus(resellerId, redemptionId, status) {
  return api(
    `${BASE}/resellers/${encodeURIComponent(resellerId)}/redemptions/${encodeURIComponent(redemptionId)}`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    }
  );
}

// Customer Loyalty Portal APIs
export async function customerPortalLogin(username, password) {
  return api(`${BASE}/customer/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
}

export async function fetchCustomerPortalMe(customerToken) {
  return api(`${BASE}/customer/me`, {
    headers: { Authorization: `Bearer ${customerToken}` },
  });
}

export async function redeemCustomerPortalPoints(customerToken, data) {
  return api(`${BASE}/customer/redeem`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${customerToken}`,
    },
    body: JSON.stringify(data),
  });
}

export async function updateCustomerMarketingConsent(customerToken, optedIn) {
  return api(`${BASE}/customer/marketing-consent`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${customerToken}`,
    },
    body: JSON.stringify({ optedIn: Boolean(optedIn) }),
  });
}

export async function unsubscribeCustomerMarketing(payload) {
  return api(`${BASE}/customer/unsubscribe`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload || {}),
  });
}

// ADORN – SCAN & CLAIM APIs
export async function claimResellerOffer(resellerId, data, customerToken = '') {
  const headers = { 'Content-Type': 'application/json' };
  if (customerToken) headers.Authorization = `Bearer ${customerToken}`;
  return api(`${BASE}/resellers/${encodeURIComponent(resellerId)}/claim-offer`, {
    method: 'POST',
    headers,
    body: JSON.stringify(data),
  });
}

export async function resellerPortalLogin(username, password) {
  return api(`${BASE}/resellers/portal/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
}

export async function fetchResellerPortalMe(resellerToken, filters = {}) {
  const params = new URLSearchParams();
  Object.entries(filters || {}).forEach(([k, v]) => {
    if (v !== undefined && v !== null && String(v).trim() !== '') {
      params.set(k, String(v));
    }
  });
  const qs = params.toString();
  return api(`${BASE}/resellers/portal/me${qs ? '?' + qs : ''}`, {
    headers: { Authorization: `Bearer ${resellerToken}` },
  });
}

export async function verifyResellerPortalCode(resellerToken, code) {
  return api(`${BASE}/resellers/portal/verify/${encodeURIComponent(String(code || '').trim())}`, {
    headers: { Authorization: `Bearer ${resellerToken}` },
  });
}

export async function redeemResellerPortalCode(resellerToken, payload) {
  return api(`${BASE}/resellers/portal/redeem`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${resellerToken}`,
    },
    body: JSON.stringify(payload || {}),
  });
}

export async function verifyOfferClaimCode(code, resellerId = '') {
  const qs = resellerId ? `?resellerId=${encodeURIComponent(resellerId)}` : '';
  return api(`${BASE}/resellers/claims/verify/${encodeURIComponent(String(code || '').trim())}${qs}`);
}

export async function redeemOfferClaimCode(payload) {
  return api(`${BASE}/resellers/claims/redeem`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload || {}),
  });
}

export async function fetchAdminOfferClaims(filters = {}) {
  const params = new URLSearchParams();
  Object.entries(filters || {}).forEach(([k, v]) => {
    if (v !== undefined && v !== null && String(v).trim() !== '') {
      params.set(k, String(v));
    }
  });
  const qs = params.toString();
  return api(`${BASE}/resellers/claims/admin${qs ? '?' + qs : ''}`);
}

export async function fetchScanClaimSettings() {
  return api(`${BASE}/resellers/claims/settings`);
}

export async function updateScanClaimSettingsApi(updates) {
  return api(`${BASE}/resellers/claims/settings`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(updates || {}),
  });
}

export async function fetchAdornNotifications(unreadOnly = false) {
  return api(`${BASE}/resellers/notifications${unreadOnly ? '?unreadOnly=true' : ''}`);
}

export async function markAdornNotificationReadApi(notifId) {
  return api(`${BASE}/resellers/notifications/${encodeURIComponent(notifId)}/read`, {
    method: 'PATCH',
  });
}

// Special Offers Admin CRUD APIs
export async function fetchSpecialOffers(activeOnly = false) {
  return api(`${BASE}/resellers/offers${activeOnly ? '?activeOnly=true' : ''}`);
}

export async function createSpecialOfferApi(data) {
  return api(`${BASE}/resellers/offers`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data || {}),
  });
}

export async function updateSpecialOfferApi(id, updates) {
  return api(`${BASE}/resellers/offers/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(updates || {}),
  });
}

export async function deleteSpecialOfferApi(id) {
  return api(`${BASE}/resellers/offers/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export async function fetchEmailLogsApi(filters = {}) {
  const params = new URLSearchParams();
  Object.entries(filters || {}).forEach(([k, v]) => {
    if (v !== undefined && v !== null && String(v).trim() !== '') {
      params.set(k, String(v));
    }
  });
  const qs = params.toString();
  return api(`${BASE}/resellers/email-logs${qs ? '?' + qs : ''}`);
}

export async function sendTestEmailApi(to) {
  return api(`${BASE}/resellers/claims/test-email`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ to }),
  });
}

// ERP Day Activities APIs (Morning to Evening logs)
export async function fetchErpDayActivities(token, params = {}) {
  const qs = new URLSearchParams(params).toString();
  return api(`${BASE}/erp/day-activities${qs ? '?' + qs : ''}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
}

export async function fetchErpActivitySalesPersons(token) {
  return api(`${BASE}/erp/day-activities/salespersons`, {
    headers: { Authorization: `Bearer ${token}` },
  });
}

export async function createErpDayActivity(token, data) {
  return api(`${BASE}/erp/day-activities`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(data),
  });
}

export async function updateErpDayActivity(token, id, updates) {
  return api(`${BASE}/erp/day-activities/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(updates),
  });
}

export async function deleteErpDayActivity(token, id) {
  return api(`${BASE}/erp/day-activities/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
}
