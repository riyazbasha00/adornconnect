import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  fetchErpDayActivities,
  fetchErpActivitySalesPersons,
  createErpDayActivity,
  updateErpDayActivity,
  deleteErpDayActivity,
} from '../api';
import './ErpDayActivities.css';

const ACTIVITY_TYPES = [
  'Client Visit',
  'Phone Call',
  'Follow-up',
  'Quotation / Proposal',
  'Meeting',
  'Site Survey',
  'Payment Collection',
  'Office / Admin',
  'Other',
];

const PERIODS = [
  { key: 'Morning', label: 'Morning', hint: 'Before 12:00 PM', icon: 'fa-sun', defaultStart: '09:00', defaultEnd: '10:30' },
  { key: 'Afternoon', label: 'Afternoon', hint: '12:00 PM – 4:00 PM', icon: 'fa-cloud-sun', defaultStart: '13:30', defaultEnd: '15:00' },
  { key: 'Evening', label: 'Evening', hint: '4:00 PM onwards', icon: 'fa-moon', defaultStart: '16:30', defaultEnd: '18:00' },
];

const ACTIVITY_STATUSES = ['Completed', 'In Progress', 'Follow-up Needed'];

function inferPeriod(timeStr) {
  const m = String(timeStr || '').match(/^(\d{1,2}):(\d{2})/);
  if (!m) return 'Morning';
  const h = parseInt(m[1], 10);
  if (h < 12) return 'Morning';
  if (h < 16) return 'Afternoon';
  return 'Evening';
}

function formatTime12(timeStr) {
  if (!timeStr) return '';
  const m = String(timeStr).match(/^(\d{1,2}):(\d{2})/);
  if (!m) return timeStr;
  let h = parseInt(m[1], 10);
  const mins = m[2];
  const ampm = h >= 12 ? 'PM' : 'AM';
  h = h % 12 || 12;
  return `${h}:${mins} ${ampm}`;
}

function formatDisplayDate(dateStr) {
  if (!dateStr) return '';
  try {
    return new Date(`${dateStr}T00:00:00`).toLocaleDateString('en-AE', {
      weekday: 'short',
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return dateStr;
  }
}

function getTodayIso() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function createEmptyActivityForm(dateValue, periodKey = 'Morning') {
  const pObj = PERIODS.find((p) => p.key === periodKey) || PERIODS[0];
  return {
    activityDate: dateValue || getTodayIso(),
    period: pObj.key,
    startTime: pObj.defaultStart,
    endTime: pObj.defaultEnd,
    activityType: 'Client Visit',
    customerName: '',
    contactInfo: '',
    location: '',
    description: '',
    outcome: '',
    status: 'Completed',
  };
}

function csvCell(val) {
  const s = String(val ?? '').replace(/\r?\n/g, ' ');
  return `"${s.replace(/"/g, '""')}"`;
}

export default function ErpDayActivities({ token, currentUser }) {
  const today = getTodayIso();
  const roleLower = (currentUser?.role || '').toLowerCase();
  const isSuperAdmin = roleLower === 'super admin' || (currentUser?.username || '').toLowerCase() === 'admin';
  const canViewAll = isSuperAdmin || roleLower === 'manager';

  const [activities, setActivities] = useState([]);
  const [salesPersons, setSalesPersons] = useState([]);
  const [loading, setLoading] = useState(true);
  const [bannerMsg, setBannerMsg] = useState({ type: '', text: '' });

  // Filters
  const [viewMode, setViewMode] = useState('day'); // 'day' | 'all'
  const [selectedDate, setSelectedDate] = useState(today);
  const [periodFilter, setPeriodFilter] = useState('all');
  const [salesPersonFilter, setSalesPersonFilter] = useState('all');
  const [search, setSearch] = useState('');

  // Modal state
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState('');
  const [form, setForm] = useState(() => createEmptyActivityForm(today, 'Morning'));
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const loadActivities = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const res = await fetchErpDayActivities(token);
      if (res && Array.isArray(res.activities)) {
        setActivities(res.activities);
      }
    } catch (err) {
      setBannerMsg({ type: 'error', text: err.message || 'Failed to load daily activities.' });
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    loadActivities();
    if (canViewAll && token) {
      fetchErpActivitySalesPersons(token)
        .then((res) => {
          if (res && Array.isArray(res.salespersons)) {
            setSalesPersons(res.salespersons);
          }
        })
        .catch(() => {});
    }
  }, [loadActivities, canViewAll, token]);

  const filteredActivities = useMemo(() => {
    return activities.filter((a) => {
      if (viewMode === 'day' && selectedDate && a.activityDate !== selectedDate) return false;
      if (periodFilter !== 'all' && (a.period || '').toLowerCase() !== periodFilter.toLowerCase()) return false;
      if (canViewAll && salesPersonFilter !== 'all') {
        const sp = salesPersonFilter.toLowerCase();
        if ((a.createdBy || '').toLowerCase() !== sp && (a.createdByName || '').toLowerCase() !== sp) {
          return false;
        }
      }
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const hay = [
          a.customerName,
          a.activityType,
          a.description,
          a.outcome,
          a.location,
          a.contactInfo,
          a.createdByName,
          a.createdBy,
        ].join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [activities, viewMode, selectedDate, periodFilter, canViewAll, salesPersonFilter, search]);

  const periodCounts = useMemo(() => {
    const counts = { Morning: 0, Afternoon: 0, Evening: 0, total: filteredActivities.length };
    for (const a of filteredActivities) {
      if (counts[a.period] !== undefined) counts[a.period] += 1;
    }
    return counts;
  }, [filteredActivities]);

  const groupedByDate = useMemo(() => {
    const map = new Map();
    for (const a of filteredActivities) {
      const d = a.activityDate || 'Unknown';
      if (!map.has(d)) map.set(d, []);
      map.get(d).push(a);
    }
    return Array.from(map.entries());
  }, [filteredActivities]);

  const openAddModal = (periodKey = 'Morning') => {
    const dateTarget = viewMode === 'day' ? selectedDate : today;
    setEditingId('');
    setForm(createEmptyActivityForm(dateTarget, periodKey));
    setFormError('');
    setShowModal(true);
  };

  const openEditModal = (item) => {
    setEditingId(item.id);
    setForm({
      activityDate: item.activityDate || today,
      period: item.period || 'Morning',
      startTime: item.startTime || '',
      endTime: item.endTime || '',
      activityType: item.activityType || 'Client Visit',
      customerName: item.customerName || '',
      contactInfo: item.contactInfo || '',
      location: item.location || '',
      description: item.description || '',
      outcome: item.outcome || '',
      status: item.status || 'Completed',
    });
    setFormError('');
    setShowModal(true);
  };

  const saveActivity = async (keepOpenNext = false) => {
    setFormError('');
    if (!form.activityDate) {
      setFormError('Activity date is required.');
      return;
    }
    if (!form.description.trim()) {
      setFormError('Please describe the activity or task completed.');
      return;
    }
    if (form.startTime && form.endTime && form.endTime < form.startTime) {
      setFormError('End time cannot be earlier than start time.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        ...form,
        customerName: form.customerName.trim(),
        contactInfo: form.contactInfo.trim(),
        location: form.location.trim(),
        description: form.description.trim(),
        outcome: form.outcome.trim(),
      };

      if (editingId) {
        await updateErpDayActivity(token, editingId, payload);
        setBannerMsg({ type: 'success', text: 'Activity updated.' });
        setShowModal(false);
      } else {
        await createErpDayActivity(token, payload);
        setBannerMsg({ type: 'success', text: `Logged ${form.period} activity for ${form.activityDate}.` });
        if (keepOpenNext) {
          const nextPeriod = form.period === 'Morning' ? 'Afternoon' : form.period === 'Afternoon' ? 'Evening' : 'Evening';
          setForm(createEmptyActivityForm(form.activityDate, nextPeriod));
        } else {
          setShowModal(false);
        }
      }
      await loadActivities();
    } catch (err) {
      setFormError(err.message || 'Failed to save activity.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (item) => {
    if (!window.confirm(`Delete this ${item.period} activity (${item.customerName || item.activityType})?`)) return;
    try {
      await deleteErpDayActivity(token, item.id);
      setBannerMsg({ type: 'success', text: 'Activity removed.' });
      await loadActivities();
    } catch (err) {
      setBannerMsg({ type: 'error', text: err.message || 'Unable to delete activity.' });
    }
  };

  const exportCsv = () => {
    if (filteredActivities.length === 0) return;
    const headers = [
      'Date', 'Period', 'Start Time', 'End Time', 'Salesperson', 'Activity Type',
      'Customer / Company', 'Contact Info', 'Location', 'Activity Details', 'Outcome / Next Step', 'Status'
    ];
    const rows = filteredActivities.map((a) => [
      a.activityDate,
      a.period,
      a.startTime,
      a.endTime,
      a.createdByName || a.createdBy,
      a.activityType,
      a.customerName,
      a.contactInfo,
      a.location,
      a.description,
      a.outcome,
      a.status,
    ].map(csvCell).join(','));

    const csv = [headers.map(csvCell).join(','), ...rows].join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ADORN-Day-Activities-${viewMode === 'day' ? selectedDate : 'All'}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const canModifyEntry = (item) => {
    if (canViewAll) return true;
    return (item.createdBy || '').toLowerCase() === (currentUser?.username || '').toLowerCase();
  };

  const renderActivityCard = (item) => {
    const statusCls = item.status === 'Follow-up Needed'
      ? 'act-st-followup'
      : item.status === 'In Progress'
        ? 'act-st-progress'
        : 'act-st-done';

    return (
      <div key={item.id} className="act-item-card">
        <div className="act-item-top">
          <div className="act-item-badges">
            <span className="act-time-pill">
              <i className="far fa-clock" aria-hidden="true"></i>{' '}
              {item.startTime ? formatTime12(item.startTime) : item.period}
              {item.endTime ? ` – ${formatTime12(item.endTime)}` : ''}
            </span>
            <span className="act-type-pill">{item.activityType || 'Activity'}</span>
            <span className={`act-status-pill ${statusCls}`}>{item.status || 'Completed'}</span>
          </div>

          <div className="act-item-actions">
            {canViewAll && (
              <span className="act-owner-chip" title={`@${item.createdBy}`}>
                <i className="fas fa-user" aria-hidden="true"></i> {item.createdByName || item.createdBy}
              </span>
            )}
            {canModifyEntry(item) && (
              <>
                <button
                  type="button"
                  className="act-icon-btn"
                  title="Edit activity"
                  aria-label="Edit activity"
                  onClick={() => openEditModal(item)}
                >
                  <i className="fas fa-pen"></i>
                </button>
                <button
                  type="button"
                  className="act-icon-btn is-del"
                  title="Delete activity"
                  aria-label="Delete activity"
                  onClick={() => handleDelete(item)}
                >
                  <i className="fas fa-trash"></i>
                </button>
              </>
            )}
          </div>
        </div>

        <div className="act-item-meta">
          {item.customerName && (
            <span>
              <i className="fas fa-building" aria-hidden="true"></i> <strong>{item.customerName}</strong>
            </span>
          )}
          {item.contactInfo && (
            <span>
              <i className="fas fa-phone-alt" aria-hidden="true"></i> {item.contactInfo}
            </span>
          )}
          {item.location && (
            <span>
              <i className="fas fa-map-marker-alt" aria-hidden="true"></i> {item.location}
            </span>
          )}
        </div>

        <p className="act-item-desc">{item.description}</p>

        {item.outcome && (
          <div className="act-item-outcome">
            <strong>Next / Outcome:</strong> {item.outcome}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="so-module act-module">
      <div className="so-header-bar">
        <div>
          <h2>Sales Day Activities (Morning to Evening)</h2>
          <p>
            {canViewAll
              ? 'Review and track daily sales activities from morning to evening across the team, or log your own day.'
              : 'Record your daily client visits, calls, follow-ups, and field tasks from morning to evening.'}
          </p>
        </div>

        <div className="act-top-actions">
          <button
            type="button"
            className="act-export-btn"
            onClick={exportCsv}
            disabled={filteredActivities.length === 0}
          >
            <i className="fas fa-file-csv" aria-hidden="true"></i> Export CSV
          </button>
          <button
            type="button"
            className="so-cta-btn"
            onClick={() => openAddModal('Morning')}
          >
            <i className="fas fa-plus" aria-hidden="true"></i> Log Day Activity
          </button>
        </div>
      </div>

      {bannerMsg.text && (
        <div className={`erp-alert ${bannerMsg.type === 'success' ? 'erp-alert-success' : 'erp-alert-error'}`}>
          <i className={`fas fa-${bannerMsg.type === 'success' ? 'check-circle' : 'exclamation-circle'}`}></i>
          <span>{bannerMsg.text}</span>
          <button
            type="button"
            className="so-alert-close"
            onClick={() => setBannerMsg({ type: '', text: '' })}
            aria-label="Dismiss"
          >
            <i className="fas fa-times"></i>
          </button>
        </div>
      )}

      {/* Summary Strip */}
      <div className="act-summary-grid">
        <div className="act-sum-card is-morning">
          <i className="fas fa-sun" aria-hidden="true"></i>
          <div>
            <strong>{periodCounts.Morning}</strong>
            <span>Morning Logs</span>
          </div>
        </div>
        <div className="act-sum-card is-afternoon">
          <i className="fas fa-cloud-sun" aria-hidden="true"></i>
          <div>
            <strong>{periodCounts.Afternoon}</strong>
            <span>Afternoon Logs</span>
          </div>
        </div>
        <div className="act-sum-card is-evening">
          <i className="fas fa-moon" aria-hidden="true"></i>
          <div>
            <strong>{periodCounts.Evening}</strong>
            <span>Evening Logs</span>
          </div>
        </div>
        <div className="act-sum-card is-total">
          <i className="fas fa-tasks" aria-hidden="true"></i>
          <div>
            <strong>{periodCounts.total}</strong>
            <span>Total Shown</span>
          </div>
        </div>
      </div>

      {/* Filters Toolbar */}
      <div className="act-toolbar">
        <div className="act-date-group">
          <button
            type="button"
            className={`act-mode-btn ${viewMode === 'day' ? 'is-active' : ''}`}
            onClick={() => setViewMode('day')}
          >
            Single Day
          </button>
          <button
            type="button"
            className={`act-mode-btn ${viewMode === 'all' ? 'is-active' : ''}`}
            onClick={() => setViewMode('all')}
          >
            All Dates
          </button>
          {viewMode === 'day' && (
            <>
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                aria-label="Filter by date"
                className="act-date-input"
              />
              {selectedDate !== today && (
                <button
                  type="button"
                  className="act-today-btn"
                  onClick={() => setSelectedDate(today)}
                >
                  Today
                </button>
              )}
            </>
          )}
        </div>

        <div className="act-filter-group">
          <select
            value={periodFilter}
            onChange={(e) => setPeriodFilter(e.target.value)}
            aria-label="Filter by time of day"
          >
            <option value="all">All Sessions (Morning–Evening)</option>
            <option value="Morning">Morning</option>
            <option value="Afternoon">Afternoon</option>
            <option value="Evening">Evening</option>
          </select>

          {canViewAll && (
            <select
              value={salesPersonFilter}
              onChange={(e) => setSalesPersonFilter(e.target.value)}
              aria-label="Filter by salesperson"
            >
              <option value="all">All Salespersons</option>
              {salesPersons.map((sp) => (
                <option key={sp.username} value={sp.username}>
                  {sp.fullName} (@{sp.username})
                </option>
              ))}
            </select>
          )}

          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search customer, task, location..."
            className="act-search-input"
          />
        </div>
      </div>

      {/* Main Content */}
      {loading ? (
        <p className="erp-muted" style={{ padding: '24px 0' }}>Loading daily activities...</p>
      ) : viewMode === 'day' ? (
        <div className="act-day-board">
          <div className="act-day-banner">
            <strong>
              <i className="fas fa-calendar-day" aria-hidden="true"></i> {formatDisplayDate(selectedDate)}
            </strong>
            <span>{filteredActivities.length} {filteredActivities.length === 1 ? 'activity' : 'activities'}</span>
          </div>

          {PERIODS.map((p) => {
            if (periodFilter !== 'all' && periodFilter !== p.key) return null;
            const slotItems = filteredActivities.filter((a) => a.period === p.key);
            return (
              <section key={p.key} className={`act-slot-box is-${p.key.toLowerCase()}`}>
                <header className="act-slot-head">
                  <div className="act-slot-title">
                    <span className="act-slot-icon"><i className={`fas ${p.icon}`} aria-hidden="true"></i></span>
                    <div>
                      <h3>{p.label}</h3>
                      <span>{p.hint}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="act-slot-add-btn"
                    onClick={() => openAddModal(p.key)}
                  >
                    <i className="fas fa-plus" aria-hidden="true"></i> Add {p.label}
                  </button>
                </header>

                {slotItems.length === 0 ? (
                  <p className="act-slot-empty">
                    No {p.label.toLowerCase()} activities logged for {selectedDate}.
                  </p>
                ) : (
                  <div className="act-items-stack">
                    {slotItems.map(renderActivityCard)}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      ) : groupedByDate.length === 0 ? (
        <div className="act-empty-box">
          <i className="fas fa-calendar-check" aria-hidden="true"></i>
          <h3>No Day Activities Found</h3>
          <p>Start logging your morning-to-evening sales work using the &ldquo;Log Day Activity&rdquo; button above.</p>
        </div>
      ) : (
        <div className="act-history-list">
          {groupedByDate.map(([dateKey, dayItems]) => (
            <div key={dateKey} className="act-history-day">
              <div className="act-day-banner">
                <strong>
                  <i className="fas fa-calendar-alt" aria-hidden="true"></i> {formatDisplayDate(dateKey)}
                </strong>
                <span>{dayItems.length} {dayItems.length === 1 ? 'activity' : 'activities'}</span>
              </div>
              <div className="act-items-stack">
                {dayItems.map((item) => (
                  <div key={item.id} className="act-hist-row">
                    <span className={`act-period-chip is-${(item.period || 'morning').toLowerCase()}`}>
                      {item.period}
                    </span>
                    <div className="act-hist-card-wrap">{renderActivityCard(item)}</div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Add / Edit Activity Modal */}
      {showModal && (
        <div className="act-modal-overlay" onClick={() => setShowModal(false)}>
          <div className="act-modal" onClick={(e) => e.stopPropagation()}>
            <div className="act-modal-head">
              <h3>{editingId ? 'Edit Day Activity' : 'Log Day Activity (Morning to Evening)'}</h3>
              <button
                type="button"
                className="act-icon-btn"
                onClick={() => setShowModal(false)}
                aria-label="Close modal"
              >
                <i className="fas fa-times"></i>
              </button>
            </div>

            {formError && (
              <div className="erp-alert erp-alert-error" style={{ marginBottom: 14 }}>
                <i className="fas fa-exclamation-circle"></i>
                <span>{formError}</span>
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                saveActivity(false);
              }}
            >
              <div className="act-form-grid">
                <div className="act-field">
                  <label htmlFor="act-date">Date *</label>
                  <input
                    id="act-date"
                    type="date"
                    required
                    value={form.activityDate}
                    onChange={(e) => setForm({ ...form, activityDate: e.target.value })}
                  />
                </div>

                <div className="act-field">
                  <label htmlFor="act-period">Time of Day</label>
                  <select
                    id="act-period"
                    value={form.period}
                    onChange={(e) => setForm({ ...form, period: e.target.value })}
                  >
                    <option value="Morning">Morning (Before 12 PM)</option>
                    <option value="Afternoon">Afternoon (12 PM – 4 PM)</option>
                    <option value="Evening">Evening (4 PM onwards)</option>
                  </select>
                </div>

                <div className="act-field">
                  <label htmlFor="act-start">From Time</label>
                  <input
                    id="act-start"
                    type="time"
                    value={form.startTime}
                    onChange={(e) => {
                      const val = e.target.value;
                      setForm({
                        ...form,
                        startTime: val,
                        period: val ? inferPeriod(val) : form.period,
                      });
                    }}
                  />
                </div>

                <div className="act-field">
                  <label htmlFor="act-end">To Time</label>
                  <input
                    id="act-end"
                    type="time"
                    value={form.endTime}
                    onChange={(e) => setForm({ ...form, endTime: e.target.value })}
                  />
                </div>

                <div className="act-field">
                  <label htmlFor="act-type">Activity Type</label>
                  <select
                    id="act-type"
                    value={form.activityType}
                    onChange={(e) => setForm({ ...form, activityType: e.target.value })}
                  >
                    {ACTIVITY_TYPES.map((t) => (
                      <option key={t} value={t}>{t}</option>
                    ))}
                  </select>
                </div>

                <div className="act-field">
                  <label htmlFor="act-status">Status</label>
                  <select
                    id="act-status"
                    value={form.status}
                    onChange={(e) => setForm({ ...form, status: e.target.value })}
                  >
                    {ACTIVITY_STATUSES.map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </div>

                <div className="act-field">
                  <label htmlFor="act-customer">Customer / Company Name</label>
                  <input
                    id="act-customer"
                    type="text"
                    placeholder="e.g. Al Futtaim Engineering LLC"
                    value={form.customerName}
                    onChange={(e) => setForm({ ...form, customerName: e.target.value })}
                  />
                </div>

                <div className="act-field">
                  <label htmlFor="act-contact">Contact Person / Phone</label>
                  <input
                    id="act-contact"
                    type="text"
                    placeholder="e.g. Rajesh • +971 50..."
                    value={form.contactInfo}
                    onChange={(e) => setForm({ ...form, contactInfo: e.target.value })}
                  />
                </div>

                <div className="act-field act-full">
                  <label htmlFor="act-location">Location / Mode</label>
                  <input
                    id="act-location"
                    type="text"
                    placeholder="e.g. Business Bay Office / Client Site / Phone Call / Teams"
                    value={form.location}
                    onChange={(e) => setForm({ ...form, location: e.target.value })}
                  />
                </div>

                <div className="act-field act-full">
                  <label htmlFor="act-desc">Activity Details (What was done) *</label>
                  <textarea
                    id="act-desc"
                    rows={3}
                    required
                    placeholder="Describe meetings, calls, site visits, quotations shared, or tasks handled..."
                    value={form.description}
                    onChange={(e) => setForm({ ...form, description: e.target.value })}
                  />
                </div>

                <div className="act-field act-full">
                  <label htmlFor="act-outcome">Outcome / Follow-up Next Step</label>
                  <input
                    id="act-outcome"
                    type="text"
                    placeholder="e.g. Quote requested for 20 boxes Cat6, follow up tomorrow at 11 AM"
                    value={form.outcome}
                    onChange={(e) => setForm({ ...form, outcome: e.target.value })}
                  />
                </div>
              </div>

              <div className="act-modal-actions">
                <button type="button" className="act-cancel-btn" onClick={() => setShowModal(false)} disabled={saving}>
                  Cancel
                </button>
                {!editingId && (
                  <button
                    type="button"
                    className="act-next-btn"
                    disabled={saving}
                    onClick={() => saveActivity(true)}
                  >
                    <i className="fas fa-forward" aria-hidden="true"></i> Save &amp; Add Next
                  </button>
                )}
                <button type="submit" className="so-cta-btn" disabled={saving}>
                  <i className="fas fa-check" aria-hidden="true"></i>{' '}
                  {saving ? 'Saving...' : editingId ? 'Update Activity' : 'Save Activity'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
