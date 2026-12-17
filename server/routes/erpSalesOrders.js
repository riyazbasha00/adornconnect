const express = require('express');
const router = express.Router();
const {
  getSalesOrders,
  getSalesOrder,
  createSalesOrder,
  updateSalesOrder,
  deleteSalesOrder,
  findErpUserByUsername,
  getErpUsers
} = require('../db');
const { requireErpAuth, requireStandardErpUser, isSuperAdminUser } = require('../middleware/erpAuth');
const { generateSalesOrderExcelBuffer } = require('../utils/exportSalesOrderExcel');

function enrichOrderSignature(order, currentUser) {
  if (!order) return order;
  const owner = order.createdBy ? findErpUserByUsername(order.createdBy) : null;
  const isOwner = currentUser && order.createdBy && order.createdBy.toLowerCase() === (currentUser.username || '').toLowerCase();
  const sig = (owner && owner.signature) || order.preparedBySignature || (isOwner && currentUser.signature) || '';
  return { ...order, preparedBySignature: sig };
}

router.use(requireErpAuth, requireStandardErpUser);

// GET /api/erp/sales-orders/salespersons (Manager only)
router.get('/salespersons', (req, res) => {
  if ((req.erpUser.role || '').toLowerCase() !== 'manager') {
    return res.status(403).json({ error: 'Manager access required.' });
  }
  const users = getErpUsers()
    .filter(u => !isSuperAdminUser(u))
    .map(u => ({
      username: u.username,
      fullName: u.fullName || u.username,
      role: u.role || 'User'
    }));
  res.json({ ok: true, salespersons: users });
});

// GET /api/erp/sales-orders
router.get('/', (req, res) => {
  const { status, search, salesPerson } = req.query;
  let list = getSalesOrders();

  if (status && status !== 'all') {
    list = list.filter(o => (o.status || '').toLowerCase() === status.toLowerCase());
  }

  if (salesPerson && salesPerson !== 'all') {
    const sp = salesPerson.trim().toLowerCase();
    list = list.filter(o =>
      (o.createdBy || '').toLowerCase() === sp ||
      (o.salesPerson || '').toLowerCase() === sp ||
      (o.createdByName || '').toLowerCase() === sp
    );
  }

  if (search && search.trim()) {
    const q = search.trim().toLowerCase();
    list = list.filter(o =>
      (o.salesOrderNo || o.soNumber || '').toLowerCase().includes(q) ||
      (o.customerName || '').toLowerCase().includes(q) ||
      (o.supplierLpoNo || o.lpoNumber || '').toLowerCase().includes(q) ||
      (o.salesPerson || '').toLowerCase().includes(q) ||
      (o.tradeLicenseVat || '').toLowerCase().includes(q) ||
      (o.createdByName || '').toLowerCase().includes(q) ||
      (o.items || []).some(it =>
        (it.partNo || it.sku || it.description || '').toLowerCase().includes(q) ||
        (it.colours || '').toLowerCase().includes(q) ||
        (it.supplierTerms || '').toLowerCase().includes(q)
      )
    );
  }

  res.json({ ok: true, orders: list.map(o => enrichOrderSignature(o, req.erpUser)) });
});

// GET /api/erp/sales-orders/:id/excel
router.get('/:id/excel', (req, res) => {
  const order = getSalesOrder(req.params.id);
  if (!order) return res.status(404).json({ error: 'Sales order not found.' });

  try {
    const buffer = generateSalesOrderExcelBuffer(enrichOrderSignature(order, req.erpUser));
    const safeName = String(order.salesOrderNo || order.soNumber || 'SalesOrder')
      .replace(/[^a-zA-Z0-9._-]/g, '_');
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${safeName}.xlsx"`);
    res.send(buffer);
  } catch (err) {
    console.error('Excel export failed:', err);
    res.status(500).json({ error: 'Failed to generate Excel file: ' + err.message });
  }
});

// GET /api/erp/sales-orders/:id
router.get('/:id', (req, res) => {
  const order = getSalesOrder(req.params.id);
  if (!order) return res.status(404).json({ error: 'Sales order not found.' });
  res.json({ ok: true, order: enrichOrderSignature(order, req.erpUser) });
});

// POST /api/erp/sales-orders
router.post('/', (req, res) => {
  const result = createSalesOrder(req.body || {}, req.erpUser);
  if (!result.ok) {
    return res.status(400).json({ error: result.error });
  }
  res.status(201).json({ ok: true, order: result.order });
});

// PATCH /api/erp/sales-orders/:id
router.patch('/:id', (req, res) => {
  const result = updateSalesOrder(req.params.id, req.body || {});
  if (!result.ok) {
    return res.status(400).json({ error: result.error });
  }
  res.json({ ok: true, order: result.order });
});

// DELETE /api/erp/sales-orders/:id
router.delete('/:id', (req, res) => {
  const deleted = deleteSalesOrder(req.params.id);
  if (!deleted) return res.status(404).json({ error: 'Sales order not found.' });
  res.json({ ok: true });
});

module.exports = router;
