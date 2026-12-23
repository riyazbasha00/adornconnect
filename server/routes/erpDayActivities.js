const express = require('express');
const router = express.Router();
const {
  getErpDayActivities,
  createErpDayActivity,
  updateErpDayActivity,
  deleteErpDayActivity,
  getErpUsers,
} = require('../db');
const { requireErpAuth, isSuperAdminUser } = require('../middleware/erpAuth');

router.use(requireErpAuth);

function canViewAllActivities(user) {
  if (!user) return false;
  return isSuperAdminUser(user) || (user.role || '').toLowerCase() === 'manager';
}

// GET /api/erp/day-activities/salespersons (Manager or Super Admin)
router.get('/salespersons', (req, res) => {
  if (!canViewAllActivities(req.erpUser)) {
    return res.status(403).json({ error: 'Manager or Super Admin access required.' });
  }
  const users = getErpUsers()
    .filter(u => !isSuperAdminUser(u))
    .map(u => ({
      username: u.username,
      fullName: u.fullName || u.username,
      role: u.role || 'User',
    }));
  res.json({ ok: true, salespersons: users });
});

// GET /api/erp/day-activities
router.get('/', (req, res) => {
  const { date, fromDate, toDate, period, salesPerson, search } = req.query;
  const viewAll = canViewAllActivities(req.erpUser);

  let list = getErpDayActivities();

  if (!viewAll) {
    const me = (req.erpUser.username || '').toLowerCase();
    list = list.filter(a => (a.createdBy || '').toLowerCase() === me);
  } else if (salesPerson && salesPerson !== 'all') {
    const sp = salesPerson.trim().toLowerCase();
    list = list.filter(a =>
      (a.createdBy || '').toLowerCase() === sp ||
      (a.createdByName || '').toLowerCase() === sp
    );
  }

  if (date && date.trim()) {
    const d = date.trim();
    list = list.filter(a => a.activityDate === d);
  } else {
    if (fromDate && fromDate.trim()) {
      list = list.filter(a => (a.activityDate || '') >= fromDate.trim());
    }
    if (toDate && toDate.trim()) {
      list = list.filter(a => (a.activityDate || '') <= toDate.trim());
    }
  }

  if (period && period !== 'all') {
    list = list.filter(a => (a.period || '').toLowerCase() === period.toLowerCase());
  }

  if (search && search.trim()) {
    const q = search.trim().toLowerCase();
    list = list.filter(a =>
      (a.customerName && a.customerName.toLowerCase().includes(q)) ||
      (a.activityType && a.activityType.toLowerCase().includes(q)) ||
      (a.description && a.description.toLowerCase().includes(q)) ||
      (a.outcome && a.outcome.toLowerCase().includes(q)) ||
      (a.location && a.location.toLowerCase().includes(q)) ||
      (a.contactInfo && a.contactInfo.toLowerCase().includes(q)) ||
      (a.createdByName && a.createdByName.toLowerCase().includes(q)) ||
      (a.createdBy && a.createdBy.toLowerCase().includes(q))
    );
  }

  res.json({ ok: true, activities: list });
});

// POST /api/erp/day-activities
router.post('/', (req, res) => {
  const result = createErpDayActivity(req.body || {}, req.erpUser);
  if (!result.ok) {
    return res.status(400).json({ error: result.error });
  }
  res.status(201).json({ ok: true, activity: result.activity });
});

// PATCH /api/erp/day-activities/:id
router.patch('/:id', (req, res) => {
  const result = updateErpDayActivity(req.params.id, req.body || {}, req.erpUser);
  if (!result.ok) {
    return res.status(result.status || 400).json({ error: result.error });
  }
  res.json({ ok: true, activity: result.activity });
});

// DELETE /api/erp/day-activities/:id
router.delete('/:id', (req, res) => {
  const result = deleteErpDayActivity(req.params.id, req.erpUser);
  if (!result.ok) {
    return res.status(result.status || 400).json({ error: result.error });
  }
  res.json({ success: true });
});

module.exports = router;
