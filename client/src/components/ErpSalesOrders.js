import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  fetchErpSalesOrders,
  fetchErpSalesPersons,
  createErpSalesOrder,
  updateErpSalesOrder,
  deleteErpSalesOrder,
  downloadErpSalesOrderExcel
} from '../api';
import {
  createEmptyRow,
  createDefaultRows,
  calcRow,
  calcTradingSummary,
  formatNum,
  parseNum
} from '../utils/tradingOrderCalc';
import './ErpSalesOrders.css';

const SO_STATUSES = ['Pending', 'Confirmed', 'Processing', 'Approved', 'Completed', 'Cancelled'];

const STATUS_CLASS = {
  pending: 'so-st-pending',
  confirmed: 'so-st-confirmed',
  processing: 'so-st-processing',
  approved: 'so-st-completed',
  completed: 'so-st-completed',
  cancelled: 'so-st-cancelled',
};

function createEmptyForm(currentUser) {
  const userName = currentUser ? (currentUser.fullName || currentUser.username || '') : '';
  return {
    salesOrderNo: '',
    orderDate: new Date().toISOString().slice(0, 10),
    salesPerson: userName,
    customerName: '',
    currentExposure: '',
    supplierLpoNo: '',
    paymentTermsCustomer: '',
    localExport: 'Local',
    tradeLicenseVat: '',
    verified: 'Yes',
    pdcInHand: '',
    idPpEid: '',
    status: 'Pending',
    items: createDefaultRows(10),
    remarks: '',
    approvedBy: 'Faisal',
    creditOfficer: 'Chandana',
    creditController: 'Sumaya',
    preparedBy: userName
  };
}

export default function ErpSalesOrders({ token, currentUser }) {
  const [orders, setOrders] = useState([]);
  const [salesPersonsList, setSalesPersonsList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [salesPersonFilter, setSalesPersonFilter] = useState('all');
  const [bannerMsg, setBannerMsg] = useState({ type: '', text: '' });

  const isManager = (currentUser?.role || '').toLowerCase() === 'manager';

  const [showFormModal, setShowFormModal] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(() => createEmptyForm(currentUser));
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const [selectedOrder, setSelectedOrder] = useState(null);

  const loadOrders = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const res = await fetchErpSalesOrders(token);
      if (res && Array.isArray(res.orders)) {
        setOrders(res.orders);
      }
    } catch (err) {
      setBannerMsg({ type: 'error', text: err.message || 'Failed to load sales orders.' });
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    loadOrders();
    if (isManager && token) {
      fetchErpSalesPersons(token)
        .then((res) => {
          if (res && Array.isArray(res.salespersons)) {
            setSalesPersonsList(res.salespersons);
          }
        })
        .catch(() => {});
    }
  }, [loadOrders, isManager, token]);

  const salesPersonOptions = useMemo(() => {
    const map = new Map();
    for (const sp of salesPersonsList) {
      const uname = (sp.username || '').toLowerCase();
      if (!uname) continue;
      map.set(uname, {
        key: uname,
        username: sp.username,
        fullName: sp.fullName || sp.username,
        label: `${sp.fullName || sp.username} (@${sp.username})`
      });
    }
    for (const o of orders) {
      const uname = (o.createdBy || '').trim().toLowerCase();
      const spName = (o.salesPerson || o.createdByName || '').trim();
      const key = uname || spName.toLowerCase();
      if (!key) continue;
      if (!map.has(key)) {
        map.set(key, {
          key,
          username: o.createdBy || '',
          fullName: spName || o.createdBy,
          label: o.createdBy
            ? `${spName || o.createdBy} (@${o.createdBy})`
            : spName
        });
      }
    }
    return [...map.values()].map((opt) => {
      const count = orders.filter((o) => {
        const u = (o.createdBy || '').toLowerCase();
        const s = (o.salesPerson || '').toLowerCase();
        const cn = (o.createdByName || '').toLowerCase();
        return (
          u === opt.key ||
          (opt.username && u === opt.username.toLowerCase()) ||
          (opt.fullName && (s === opt.fullName.toLowerCase() || cn === opt.fullName.toLowerCase()))
        );
      }).length;
      return { ...opt, count };
    });
  }, [salesPersonsList, orders]);

  const ordersMatchingSalesPerson = useMemo(() => {
    if (!isManager || salesPersonFilter === 'all') return orders;
    const selectedOpt = salesPersonOptions.find((o) => o.key === salesPersonFilter);
    return orders.filter((o) => {
      const u = (o.createdBy || '').toLowerCase();
      const s = (o.salesPerson || '').toLowerCase();
      const cn = (o.createdByName || '').toLowerCase();
      if (u === salesPersonFilter || s === salesPersonFilter || cn === salesPersonFilter) return true;
      if (selectedOpt) {
        if (selectedOpt.username && u === selectedOpt.username.toLowerCase()) return true;
        if (selectedOpt.fullName && (s === selectedOpt.fullName.toLowerCase() || cn === selectedOpt.fullName.toLowerCase())) {
          return true;
        }
      }
      return false;
    });
  }, [orders, isManager, salesPersonFilter, salesPersonOptions]);

  const filteredOrders = useMemo(() => {
    return ordersMatchingSalesPerson.filter((o) => {
      if (statusFilter !== 'all' && (o.status || '').toLowerCase() !== statusFilter.toLowerCase()) {
        return false;
      }
      if (!search.trim()) return true;
      const q = search.trim().toLowerCase();
      return (
        (o.salesOrderNo || o.soNumber || '').toLowerCase().includes(q) ||
        (o.customerName || '').toLowerCase().includes(q) ||
        (o.supplierLpoNo || '').toLowerCase().includes(q) ||
        (o.salesPerson || '').toLowerCase().includes(q) ||
        (o.createdBy || '').toLowerCase().includes(q) ||
        (o.tradeLicenseVat || '').toLowerCase().includes(q) ||
        (o.items || []).some(
          (it) =>
            (it.partNo || '').toLowerCase().includes(q) ||
            (it.colours || '').toLowerCase().includes(q) ||
            (it.supplierTerms || '').toLowerCase().includes(q)
        )
      );
    });
  }, [ordersMatchingSalesPerson, statusFilter, search]);

  const summary = useMemo(() => calcTradingSummary(form.items), [form.items]);

  const handleOpenCreate = () => {
    setEditingId(null);
    setForm(createEmptyForm(currentUser));
    setFormError('');
    setShowFormModal(true);
  };

  const handleOpenEdit = (order) => {
    setEditingId(order.id);
    const existingRows = (order.items || []).map((it) => ({
      partNo: it.partNo || '',
      colours: it.colours || '',
      qty: it.qty !== undefined ? it.qty : '',
      salesPrice: it.salesPrice !== undefined ? it.salesPrice : '',
      purchasePrice: it.purchasePrice !== undefined ? it.purchasePrice : '',
      supplierTerms: it.supplierTerms || ''
    }));
    const paddedRows = existingRows.length >= 10
      ? existingRows
      : [...existingRows, ...createDefaultRows(10 - existingRows.length)];

    setForm({
      salesOrderNo: order.salesOrderNo || order.soNumber || '',
      orderDate: order.orderDate || new Date().toISOString().slice(0, 10),
      salesPerson: order.salesPerson || '',
      customerName: order.customerName || '',
      currentExposure: order.currentExposure || '',
      supplierLpoNo: order.supplierLpoNo || '',
      paymentTermsCustomer: order.paymentTermsCustomer || '',
      localExport: order.localExport || 'Local',
      tradeLicenseVat: order.tradeLicenseVat || '',
      verified: order.verified || 'Yes',
      pdcInHand: order.pdcInHand || '',
      idPpEid: order.idPpEid || '',
      status: order.status || 'Pending',
      items: paddedRows,
      remarks: order.remarks || '',
      approvedBy: order.approvedBy || 'Faisal',
      creditOfficer: order.creditOfficer || 'Chandana',
      creditController: order.creditController || 'Sumaya',
      preparedBy: order.preparedBy || ''
    });
    setFormError('');
    setSelectedOrder(null);
    setShowFormModal(true);
  };

  const handleRowChange = (index, field, value) => {
    setForm((prev) => ({
      ...prev,
      items: prev.items.map((row, idx) => (idx === index ? { ...row, [field]: value } : row))
    }));
  };

  const handleAddRow = () => {
    setForm((prev) => ({
      ...prev,
      items: [...prev.items, createEmptyRow()]
    }));
  };

  const handleDeleteRow = (index) => {
    setForm((prev) => ({
      ...prev,
      items: prev.items.filter((_, idx) => idx !== index)
    }));
  };

  const handleFormSubmit = async (e) => {
    e.preventDefault();
    setFormError('');

    if (!form.customerName.trim()) {
      setFormError('Customer name is required.');
      return;
    }

    const filledItems = form.items.filter(
      (r) =>
        String(r.partNo || '').trim() !== '' ||
        parseNum(r.qty) > 0 ||
        parseNum(r.salesPrice) > 0 ||
        parseNum(r.purchasePrice) > 0
    );

    if (filledItems.length === 0) {
      setFormError('Please enter at least one item row (PartNo. or Qty & prices).');
      return;
    }

    setSaving(true);
    try {
      const payload = editingId
        ? { ...form, items: filledItems }
        : { ...form, salesOrderNo: undefined, items: filledItems };
      if (editingId) {
        const res = await updateErpSalesOrder(token, editingId, payload);
        if (res && res.ok && res.order) {
          setOrders((prev) => prev.map((o) => (o.id === editingId ? res.order : o)));
          setShowFormModal(false);
          setBannerMsg({
            type: 'success',
            text: `Sales Order ${res.order.salesOrderNo || res.order.soNumber} updated.`
          });
        }
      } else {
        const res = await createErpSalesOrder(token, payload);
        if (res && res.ok && res.order) {
          setOrders((prev) => [res.order, ...prev]);
          setShowFormModal(false);
          const soNum = res.order.salesOrderNo || res.order.soNumber;
          setBannerMsg({
            type: 'success',
            text: `Sales Order ${soNum} created for ${res.order.customerName}.`,
            order: res.order
          });
          // Automatically download the formatted Excel file once created
          downloadErpSalesOrderExcel(token, res.order.id, soNum).catch(() => {});
        }
      }
    } catch (err) {
      setFormError(err.message || 'Failed to save sales order.');
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (order, newStatus) => {
    try {
      const res = await updateErpSalesOrder(token, order.id, { status: newStatus });
      if (res && res.ok && res.order) {
        setOrders((prev) => prev.map((o) => (o.id === order.id ? res.order : o)));
        if (selectedOrder && selectedOrder.id === order.id) {
          setSelectedOrder(res.order);
        }
        setBannerMsg({
          type: 'success',
          text: `${order.salesOrderNo || order.soNumber} status updated to ${newStatus}.`
        });
      }
    } catch (err) {
      setBannerMsg({ type: 'error', text: err.message || 'Failed to update status.' });
    }
  };

  const handleDeleteOrder = async (order) => {
    const label = order.salesOrderNo || order.soNumber;
    if (!window.confirm(`Delete Sales Order ${label} for ${order.customerName}?`)) return;
    try {
      await deleteErpSalesOrder(token, order.id);
      setOrders((prev) => prev.filter((o) => o.id !== order.id));
      if (selectedOrder && selectedOrder.id === order.id) setSelectedOrder(null);
      setBannerMsg({ type: 'success', text: `Sales Order ${label} deleted.` });
    } catch (err) {
      setBannerMsg({ type: 'error', text: err.message || 'Failed to delete sales order.' });
    }
  };

  const viewSummary = useMemo(() => {
    if (!selectedOrder) return null;
    return calcTradingSummary(selectedOrder.items || []);
  }, [selectedOrder]);

  return (
    <section className="so-module">
      <div className="so-header-bar">
        <div>
          <span className="erp-eyebrow">SALES ORDER</span>
          <h2>Sales Order Dashboard</h2>
          <p>View all created sales orders and generate new customer orders.</p>
        </div>

        <button type="button" className="so-cta-btn" onClick={handleOpenCreate}>
          <i className="fas fa-plus-circle"></i>
          <span>New Sales Order</span>
        </button>
      </div>

      {bannerMsg.text && (
        <div className={`erp-alert ${bannerMsg.type === 'success' ? 'erp-alert-success' : 'erp-alert-error'}`}>
          <i className={`fas fa-${bannerMsg.type === 'success' ? 'check-circle' : 'exclamation-circle'}`}></i>
          <span>{bannerMsg.text}</span>
          {bannerMsg.order && (
            <button
              type="button"
              className="so-banner-dl-btn"
              onClick={() =>
                downloadErpSalesOrderExcel(
                  token,
                  bannerMsg.order.id,
                  bannerMsg.order.salesOrderNo || bannerMsg.order.soNumber
                ).catch((err) => setBannerMsg({ type: 'error', text: err.message }))
              }
            >
              <i className="fas fa-file-excel"></i> Download Excel
            </button>
          )}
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

      {/* Filter & Search Toolbar */}
      <div className="so-toolbar">
        <div className="so-search-wrap">
          <i className="fas fa-search"></i>
          <input
            type="text"
            placeholder="Search SO No., Customer, Supplier LPO, PartNo., Sales Person..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        {isManager && (
          <div className="so-sp-filter-wrap">
            <i className="fas fa-user-tie"></i>
            <select
              className="so-sp-select"
              value={salesPersonFilter}
              onChange={(e) => setSalesPersonFilter(e.target.value)}
              aria-label="Filter by Sales Person"
            >
              <option value="all">All Sales Persons ({orders.length})</option>
              {salesPersonOptions.map((opt) => (
                <option key={opt.key} value={opt.key}>
                  {opt.label} ({opt.count})
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="so-filter-pills">
          <button
            type="button"
            className={`so-pill ${statusFilter === 'all' ? 'active' : ''}`}
            onClick={() => setStatusFilter('all')}
          >
            All ({ordersMatchingSalesPerson.length})
          </button>
          {SO_STATUSES.map((st) => {
            const count = ordersMatchingSalesPerson.filter((o) => o.status === st).length;
            if (count === 0 && statusFilter !== st) return null;
            return (
              <button
                key={st}
                type="button"
                className={`so-pill ${statusFilter === st ? 'active' : ''}`}
                onClick={() => setStatusFilter(st)}
              >
                {st} ({count})
              </button>
            );
          })}
        </div>
      </div>

      {/* Sales Orders Dashboard Table */}
      {loading ? (
        <div className="so-empty-box">
          <p>Loading sales orders...</p>
        </div>
      ) : filteredOrders.length === 0 ? (
        <div className="so-empty-box">
          <i className="fas fa-clipboard-list"></i>
          <h3>No Sales Orders Found</h3>
          <p>
            {orders.length === 0
              ? 'No sales orders have been created yet. Click the button below to create your first order.'
              : 'No sales orders match your current search or status filter.'}
          </p>
          <button type="button" className="so-cta-btn" onClick={handleOpenCreate}>
            <i className="fas fa-plus-circle"></i>
            <span>New Sales Order</span>
          </button>
        </div>
      ) : (
        <div className="erp-table-scroll">
          <table className="erp-users-table so-table">
            <thead>
              <tr>
                <th>Sales OrderNo.</th>
                <th>Customer &amp; Terms</th>
                <th>Supplier LPO / Type</th>
                <th>Qty / Items</th>
                <th>Gross Sales (AED)</th>
                <th>Net Total / GP%</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredOrders.map((order) => {
                const statusClass = STATUS_CLASS[(order.status || 'pending').toLowerCase()] || 'so-st-pending';
                const soLabel = order.salesOrderNo || order.soNumber;
                const itemCount = (order.items || []).length;
                const firstPart = (order.items && order.items[0] && order.items[0].partNo) || '—';
                return (
                  <tr key={order.id}>
                    <td>
                      <button
                        type="button"
                        className="so-num-link"
                        onClick={() => setSelectedOrder(order)}
                      >
                        {soLabel}
                      </button>
                      <span className="erp-table-id">{order.orderDate}</span>
                    </td>
                    <td>
                      <strong>{order.customerName}</strong>
                      <span className="so-subtext">{order.paymentTermsCustomer || '—'}</span>
                      {order.verified && (
                        <span className="so-lpo-tag">Verified: {order.verified}</span>
                      )}
                    </td>
                    <td>
                      <span>{order.supplierLpoNo || '—'}</span>
                      <span className="so-subtext">
                        {order.localExport || 'Local'} &bull; {order.salesPerson || order.createdByName || '—'}
                        {order.createdBy ? ` (@${order.createdBy})` : ''}
                      </span>
                    </td>
                    <td>
                      <strong>{formatNum(order.totalQty, 0)} units</strong>
                      <span className="so-subtext">{firstPart} ({itemCount} {itemCount === 1 ? 'row' : 'rows'})</span>
                    </td>
                    <td>
                      <strong className="so-amount">AED {formatNum(order.grossSalesAed)}</strong>
                      <span className="so-subtext">USD {formatNum(order.totalSalesUsd)}</span>
                    </td>
                    <td>
                      <strong className="so-amount">AED {formatNum(order.netTotal)}</strong>
                      <span className="so-subtext">GP: {formatNum(order.grossProfitPct)}%</span>
                    </td>
                    <td>
                      <select
                        className={`so-status-select ${statusClass}`}
                        value={order.status || 'Pending'}
                        onChange={(e) => handleStatusChange(order, e.target.value)}
                        aria-label={`Status for ${soLabel}`}
                      >
                        {SO_STATUSES.map((st) => (
                          <option key={st} value={st}>{st}</option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <div className="erp-row-actions">
                        <button
                          type="button"
                          className="erp-act-btn"
                          onClick={() => setSelectedOrder(order)}
                          title="View Sales Order"
                        >
                          View
                        </button>
                        <button
                          type="button"
                          className="erp-act-btn"
                          onClick={() => handleOpenEdit(order)}
                          title="Edit Sales Order"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          className="erp-act-btn so-act-excel"
                          onClick={() =>
                            downloadErpSalesOrderExcel(token, order.id, soLabel).catch((err) =>
                              setBannerMsg({ type: 'error', text: err.message })
                            )
                          }
                          title="Download Excel (.xlsx)"
                        >
                          <i className="fas fa-file-excel"></i> Excel
                        </button>
                        <button
                          type="button"
                          className="erp-act-btn erp-act-del"
                          onClick={() => handleDeleteOrder(order)}
                          title="Delete Sales Order"
                        >
                          <i className="fas fa-trash-alt"></i>
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* New / Edit Trading Sales Order Modal */}
      {showFormModal && (
        <div className="so-modal-overlay" onClick={() => setShowFormModal(false)}>
          <div className="so-modal-card so-trading-modal" onClick={(e) => e.stopPropagation()}>
            <div className="so-modal-head">
              <div>
                <span className="erp-eyebrow">SALES ORDER</span>
                <h3>{editingId ? `Edit Sales Order (${form.salesOrderNo})` : 'New Sales Order'}</h3>
              </div>
              <button
                type="button"
                className="so-modal-close"
                onClick={() => setShowFormModal(false)}
                aria-label="Close modal"
              >
                <i className="fas fa-times"></i>
              </button>
            </div>

            <form className="so-modal-body" onSubmit={handleFormSubmit}>
              {formError && (
                <div className="erp-alert erp-alert-error">
                  <i className="fas fa-exclamation-circle"></i>
                  <span>{formError}</span>
                </div>
              )}

              {/* Header Form Grid Matching Excel Sheet */}
              <div className="so-excel-header-grid">
                <div className="erp-field">
                  <label htmlFor="so-cust">Customer name *</label>
                  <input
                    id="so-cust"
                    type="text"
                    placeholder="Enter customer name"
                    value={form.customerName}
                    onChange={(e) => setForm({ ...form, customerName: e.target.value })}
                    required
                  />
                </div>
                <div className="erp-field">
                  <label htmlFor="so-exp">Current Exposure</label>
                  <input
                    id="so-exp"
                    type="text"
                    placeholder="e.g. AED 45,000"
                    value={form.currentExposure}
                    onChange={(e) => setForm({ ...form, currentExposure: e.target.value })}
                  />
                </div>
                <div className="erp-field">
                  <label htmlFor="so-lpo">Supplier LPO NO.</label>
                  <input
                    id="so-lpo"
                    type="text"
                    placeholder="Supplier LPO number"
                    value={form.supplierLpoNo}
                    onChange={(e) => setForm({ ...form, supplierLpoNo: e.target.value })}
                  />
                </div>
                <div className="erp-field">
                  <label htmlFor="so-terms">PAYMENT TERMS CUSTOMER</label>
                  <input
                    id="so-terms"
                    type="text"
                    placeholder="e.g. 30 Days PDC / Cash / TT"
                    value={form.paymentTermsCustomer}
                    onChange={(e) => setForm({ ...form, paymentTermsCustomer: e.target.value })}
                  />
                </div>
                <div className="erp-field">
                  <label htmlFor="so-local-export">Local/Export</label>
                  <select
                    id="so-local-export"
                    value={form.localExport}
                    onChange={(e) => setForm({ ...form, localExport: e.target.value })}
                  >
                    <option value="Local">Local</option>
                    <option value="Export">Export</option>
                  </select>
                </div>
                <div className="erp-field">
                  <label htmlFor="so-tl">TradeLicense/VAT</label>
                  <input
                    id="so-tl"
                    type="text"
                    placeholder="Trade license / TRN"
                    value={form.tradeLicenseVat}
                    onChange={(e) => setForm({ ...form, tradeLicenseVat: e.target.value })}
                  />
                </div>
                <div className="erp-field">
                  <label htmlFor="so-verified">Verified</label>
                  <select
                    id="so-verified"
                    value={form.verified}
                    onChange={(e) => setForm({ ...form, verified: e.target.value })}
                  >
                    <option value="Yes">Yes</option>
                    <option value="No">No</option>
                    <option value="Pending">Pending</option>
                  </select>
                </div>
                <div className="erp-field">
                  <label htmlFor="so-pdc">PDC In Hand</label>
                  <input
                    id="so-pdc"
                    type="text"
                    placeholder="e.g. AED 50,000 or N/A"
                    value={form.pdcInHand}
                    onChange={(e) => setForm({ ...form, pdcInHand: e.target.value })}
                  />
                </div>
                <div className="erp-field">
                  <label htmlFor="so-id">ID-PP/EID</label>
                  <input
                    id="so-id"
                    type="text"
                    placeholder="Passport / Emirates ID"
                    value={form.idPpEid}
                    onChange={(e) => setForm({ ...form, idPpEid: e.target.value })}
                  />
                </div>
                <div className="erp-field">
                  <label htmlFor="so-dated">Dated</label>
                  <input
                    id="so-dated"
                    type="date"
                    value={form.orderDate}
                    onChange={(e) => setForm({ ...form, orderDate: e.target.value })}
                  />
                </div>
                <div className="erp-field">
                  <label htmlFor="so-sp">SALES PERSON</label>
                  <input
                    id="so-sp"
                    type="text"
                    placeholder="Sales person name"
                    value={form.salesPerson}
                    onChange={(e) => setForm({ ...form, salesPerson: e.target.value })}
                  />
                </div>
              </div>

              {/* Item List Table (Default 10 rows, Add Row & Delete Any Row) */}
              <div className="so-items-section">
                <div className="so-items-head">
                  <div>
                    <h4>Item List ({form.items.length} {form.items.length === 1 ? 'row' : 'rows'})</h4>
                    <span className="so-items-hint">Enter USD prices; totals, AED conversions &amp; margins calculate automatically.</span>
                  </div>
                  <button type="button" className="so-add-row-btn" onClick={handleAddRow}>
                    <i className="fas fa-plus"></i> Add Row
                  </button>
                </div>

                <div className="so-sheet-scroll">
                  <table className="so-sheet-table">
                    <thead>
                      <tr>
                        <th style={{ width: 34 }}>#</th>
                        <th style={{ minWidth: 130 }}>PartNo.</th>
                        <th style={{ minWidth: 110 }}>Colours</th>
                        <th style={{ width: 78 }}>Qty</th>
                        <th style={{ width: 95 }}>Sales</th>
                        <th style={{ width: 100 }}>Total</th>
                        <th style={{ width: 95 }}>Purchase</th>
                        <th style={{ width: 100 }}>Total</th>
                        <th style={{ width: 100 }}>Margins</th>
                        <th style={{ minWidth: 185 }}>Supplier Name &amp; payment terms</th>
                        <th style={{ width: 40 }}>Del</th>
                      </tr>
                    </thead>
                    <tbody>
                      {form.items.length === 0 ? (
                        <tr>
                          <td colSpan="11" className="so-sheet-empty">
                            No rows. Click <strong>Add Row</strong> above to insert an item row.
                          </td>
                        </tr>
                      ) : (
                        form.items.map((row, idx) => {
                          const calc = calcRow(row);
                          return (
                            <tr key={idx}>
                              <td className="so-row-num">{idx + 1}</td>
                              <td>
                                <input
                                  type="text"
                                  placeholder="Part No."
                                  value={row.partNo}
                                  onChange={(e) => handleRowChange(idx, 'partNo', e.target.value)}
                                />
                              </td>
                              <td>
                                <input
                                  type="text"
                                  placeholder="Colour"
                                  value={row.colours}
                                  onChange={(e) => handleRowChange(idx, 'colours', e.target.value)}
                                />
                              </td>
                              <td>
                                <input
                                  type="number"
                                  min="0"
                                  step="1"
                                  placeholder="0"
                                  value={row.qty}
                                  onChange={(e) => handleRowChange(idx, 'qty', e.target.value)}
                                />
                              </td>
                              <td>
                                <input
                                  type="text"
                                  inputMode="decimal"
                                  placeholder="0.00"
                                  value={row.salesPrice}
                                  onChange={(e) => handleRowChange(idx, 'salesPrice', e.target.value)}
                                />
                              </td>
                              <td className="so-calc-cell">{formatNum(calc.salesTotal)}</td>
                              <td>
                                <input
                                  type="text"
                                  inputMode="decimal"
                                  placeholder="0.00"
                                  value={row.purchasePrice}
                                  onChange={(e) => handleRowChange(idx, 'purchasePrice', e.target.value)}
                                />
                              </td>
                              <td className="so-calc-cell">{formatNum(calc.purchaseTotal)}</td>
                              <td className={`so-calc-cell ${calc.margins < 0 ? 'so-neg' : 'so-pos'}`}>
                                {formatNum(calc.margins)}
                              </td>
                              <td>
                                <input
                                  type="text"
                                  placeholder="Supplier & terms"
                                  value={row.supplierTerms}
                                  onChange={(e) => handleRowChange(idx, 'supplierTerms', e.target.value)}
                                />
                              </td>
                              <td className="so-del-cell">
                                <button
                                  type="button"
                                  className="so-rem-row-btn"
                                  onClick={() => handleDeleteRow(idx)}
                                  title={`Delete row ${idx + 1}`}
                                  aria-label={`Delete row ${idx + 1}`}
                                >
                                  <i className="fas fa-trash-alt"></i>
                                </button>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                    <tfoot>
                      <tr className="so-subtotal-row">
                        <td colSpan="3" className="so-tot-label">ITEM TOTALS (USD)</td>
                        <td className="so-calc-cell">{formatNum(summary.totalQty, 0)}</td>
                        <td></td>
                        <td className="so-calc-cell">{formatNum(summary.totalSalesUsd)}</td>
                        <td></td>
                        <td className="so-calc-cell">{formatNum(summary.totalPurchaseUsd)}</td>
                        <td className="so-calc-cell">{formatNum(summary.totalMarginsUsd)}</td>
                        <td colSpan="2" className="so-avg-cell">
                          Margin/Qty: <strong>{formatNum(summary.avgMarginPerUnit)}</strong>
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>

              {/* Excel Summary Calculations Block */}
              <div className="so-summary-layout">
                <div className="so-excel-summary-wrap">
                  <table className="so-excel-summary-table">
                    <tbody>
                      <tr className="so-sum-gross">
                        <td><strong>GROSS TOTAL</strong></td>
                        <td className="so-rate-note">Sales × 3.675 / Purchase × 3.674</td>
                        <td className="so-curr">AED</td>
                        <td className="so-val">{formatNum(summary.grossSalesAed)}</td>
                        <td className="so-curr">AED</td>
                        <td className="so-val">{formatNum(summary.grossPurchaseAed)}</td>
                        <td className="so-val so-margin-col">{formatNum(summary.grossMarginAed)}</td>
                      </tr>
                      <tr>
                        <td><strong>Finance Charges</strong></td>
                        <td className="so-rate-note">3% on Margin</td>
                        <td></td>
                        <td></td>
                        <td></td>
                        <td></td>
                        <td className="so-val">{formatNum(summary.financeCharges)}</td>
                      </tr>
                      <tr>
                        <td><strong>Forex revenue</strong></td>
                        <td className="so-rate-note">0.001/$</td>
                        <td></td>
                        <td></td>
                        <td></td>
                        <td></td>
                        <td className="so-val">{formatNum(summary.forexRevenue)}</td>
                      </tr>
                      <tr>
                        <td><strong>Commission</strong></td>
                        <td className="so-rate-note">Qty × $2 (× 3.675 AED)</td>
                        <td className="so-curr">USD</td>
                        <td className="so-val">{formatNum(summary.commissionUsd)}</td>
                        <td></td>
                        <td></td>
                        <td className="so-val">{formatNum(summary.commissionAed)}</td>
                      </tr>
                      <tr>
                        <td><strong>Reserve</strong></td>
                        <td className="so-rate-note">Qty × $5 (× 3.675 AED)</td>
                        <td className="so-curr">USD</td>
                        <td className="so-val">{formatNum(summary.reserveUsd)}</td>
                        <td></td>
                        <td></td>
                        <td className="so-val">{formatNum(summary.reserveAed)}</td>
                      </tr>
                      <tr className="so-sum-net">
                        <td colSpan="6"><strong>Net Total</strong></td>
                        <td className="so-val"><strong>AED {formatNum(summary.netTotal)}</strong></td>
                      </tr>
                      <tr className="so-sum-gp">
                        <td colSpan="6"><strong>GROSS PROFIT</strong></td>
                        <td className="so-val"><strong>{formatNum(summary.grossProfitPct)}%</strong></td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                <div className="so-remarks-approvals">
                  <div className="erp-field">
                    <label htmlFor="so-remarks">Remarks</label>
                    <textarea
                      id="so-remarks"
                      rows="3"
                      placeholder="Enter remarks, delivery instructions, or special conditions..."
                      value={form.remarks}
                      onChange={(e) => setForm({ ...form, remarks: e.target.value })}
                    ></textarea>
                  </div>

                  <div className="so-approvals-grid">
                    <div className="erp-field">
                      <label htmlFor="so-app-by">APPROVED BY</label>
                      <input
                        id="so-app-by"
                        type="text"
                        value={form.approvedBy}
                        onChange={(e) => setForm({ ...form, approvedBy: e.target.value })}
                      />
                    </div>
                    <div className="erp-field">
                      <label htmlFor="so-cred-off">CREDIT OFFICER - VERIFICATION</label>
                      <input
                        id="so-cred-off"
                        type="text"
                        value={form.creditOfficer}
                        onChange={(e) => setForm({ ...form, creditOfficer: e.target.value })}
                      />
                    </div>
                    <div className="erp-field">
                      <label htmlFor="so-cred-ctrl">CREDIT CONTROLLER - APPROVAL</label>
                      <input
                        id="so-cred-ctrl"
                        type="text"
                        value={form.creditController}
                        onChange={(e) => setForm({ ...form, creditController: e.target.value })}
                      />
                    </div>
                    <div className="erp-field">
                      <label htmlFor="so-prep-by">Prepared BY</label>
                      <input
                        id="so-prep-by"
                        type="text"
                        value={form.preparedBy}
                        onChange={(e) => setForm({ ...form, preparedBy: e.target.value })}
                      />
                    </div>
                  </div>
                </div>
              </div>

              <div className="so-modal-foot">
                <button
                  type="button"
                  className="erp-ws-sec-btn"
                  onClick={() => setShowFormModal(false)}
                  disabled={saving}
                >
                  Cancel
                </button>
                <button type="submit" className="so-cta-btn" disabled={saving}>
                  <i className="fas fa-check-circle"></i>
                  <span>{saving ? 'Saving Order...' : (editingId ? 'Save Changes' : 'Create Sales Order')}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Trading Sales Order Spreadsheet View / Print Modal */}
      {selectedOrder && viewSummary && (
        <div className="so-modal-overlay" onClick={() => setSelectedOrder(null)}>
          <div className="so-modal-card so-trading-modal" onClick={(e) => e.stopPropagation()}>
            <div className="so-modal-head">
              <div>
                <span className="erp-eyebrow">SALES ORDER</span>
                <h3>{selectedOrder.salesOrderNo || selectedOrder.soNumber}</h3>
              </div>
              <button
                type="button"
                className="so-modal-close"
                onClick={() => setSelectedOrder(null)}
                aria-label="Close modal"
              >
                <i className="fas fa-times"></i>
              </button>
            </div>

            <div className="so-modal-body">
              <div className="so-print-sheet">
                <div className="so-print-banner">
                  <strong>ADORN &mdash; SALES ORDER</strong>
                  <span>NO: {selectedOrder.salesOrderNo || selectedOrder.soNumber}</span>
                </div>
                <div className="so-view-meta-grid so-trading-meta">
                  <div>
                    <span className="erp-detail-label">1. Sales OrderNo.</span>
                    <strong>{selectedOrder.salesOrderNo || selectedOrder.soNumber}</strong>
                  </div>
                  <div>
                    <span className="erp-detail-label">Dated</span>
                    <strong>{selectedOrder.orderDate || '—'}</strong>
                  </div>
                  <div>
                    <span className="erp-detail-label">SALES PERSON</span>
                    <strong>{selectedOrder.salesPerson || '—'}</strong>
                  </div>
                  <div>
                    <span className="erp-detail-label">2. Customer name</span>
                    <strong>{selectedOrder.customerName || '—'}</strong>
                  </div>
                  <div>
                    <span className="erp-detail-label">3. Current Exposure</span>
                    <strong>{selectedOrder.currentExposure || '—'}</strong>
                  </div>
                  <div>
                    <span className="erp-detail-label">4. Supplier LPO NO.</span>
                    <strong>{selectedOrder.supplierLpoNo || '—'}</strong>
                  </div>
                  <div>
                    <span className="erp-detail-label">5. PAYMENT TERMS CUSTOMER</span>
                    <strong>{selectedOrder.paymentTermsCustomer || '—'}</strong>
                  </div>
                  <div>
                    <span className="erp-detail-label">6. Local/Export</span>
                    <strong>{selectedOrder.localExport || 'Local'}</strong>
                  </div>
                  <div>
                    <span className="erp-detail-label">7. TradeLicense/VAT</span>
                    <strong>{selectedOrder.tradeLicenseVat || '—'}</strong>
                  </div>
                  <div>
                    <span className="erp-detail-label">8. Verified</span>
                    <strong>{selectedOrder.verified || '—'}</strong>
                  </div>
                  <div>
                    <span className="erp-detail-label">9. PDC In Hand</span>
                    <strong>{selectedOrder.pdcInHand || '—'}</strong>
                  </div>
                  <div>
                    <span className="erp-detail-label">10. ID-PP/EID</span>
                    <strong>{selectedOrder.idPpEid || '—'}</strong>
                  </div>
                </div>

                <div className="so-sheet-scroll" style={{ marginTop: 16 }}>
                  <table className="so-sheet-table">
                    <thead>
                      <tr>
                        <th>#</th>
                        <th>PartNo.</th>
                        <th>Colours</th>
                        <th>Qty</th>
                        <th>Sales</th>
                        <th>Total</th>
                        <th>Purchase</th>
                        <th>Total</th>
                        <th>Margins</th>
                        <th>Supplier Name &amp; payment terms</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(selectedOrder.items || []).map((it, i) => {
                        const c = calcRow(it);
                        return (
                          <tr key={i}>
                            <td className="so-row-num">{i + 1}</td>
                            <td><strong>{it.partNo || '—'}</strong></td>
                            <td>{it.colours || '—'}</td>
                            <td className="so-calc-cell">{formatNum(c.qty, 0)}</td>
                            <td className="so-calc-cell">{formatNum(c.salesPrice)}</td>
                            <td className="so-calc-cell">{formatNum(c.salesTotal)}</td>
                            <td className="so-calc-cell">{formatNum(c.purchasePrice)}</td>
                            <td className="so-calc-cell">{formatNum(c.purchaseTotal)}</td>
                            <td className="so-calc-cell">{formatNum(c.margins)}</td>
                            <td>{it.supplierTerms || '—'}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                    <tfoot>
                      <tr className="so-subtotal-row">
                        <td colSpan="3" className="so-tot-label">TOTAL (USD)</td>
                        <td className="so-calc-cell">{formatNum(viewSummary.totalQty, 0)}</td>
                        <td></td>
                        <td className="so-calc-cell">{formatNum(viewSummary.totalSalesUsd)}</td>
                        <td></td>
                        <td className="so-calc-cell">{formatNum(viewSummary.totalPurchaseUsd)}</td>
                        <td className="so-calc-cell">{formatNum(viewSummary.totalMarginsUsd)}</td>
                        <td className="so-avg-cell">Margin/Qty: <strong>{formatNum(viewSummary.avgMarginPerUnit)}</strong></td>
                      </tr>
                    </tfoot>
                  </table>
                </div>

                <div className="so-excel-summary-wrap" style={{ marginTop: 16 }}>
                  <table className="so-excel-summary-table">
                    <tbody>
                      <tr className="so-sum-gross">
                        <td><strong>GROSS TOTAL</strong></td>
                        <td className="so-rate-note">AED Conversion</td>
                        <td className="so-curr">AED</td>
                        <td className="so-val">{formatNum(viewSummary.grossSalesAed)}</td>
                        <td className="so-curr">AED</td>
                        <td className="so-val">{formatNum(viewSummary.grossPurchaseAed)}</td>
                        <td className="so-val so-margin-col">{formatNum(viewSummary.grossMarginAed)}</td>
                      </tr>
                      <tr>
                        <td><strong>Finance Charges</strong></td>
                        <td className="so-rate-note">3% on Margin</td>
                        <td></td><td></td><td></td><td></td>
                        <td className="so-val">{formatNum(viewSummary.financeCharges)}</td>
                      </tr>
                      <tr>
                        <td><strong>Forex revenue</strong></td>
                        <td className="so-rate-note">0.001/$</td>
                        <td></td><td></td><td></td><td></td>
                        <td className="so-val">{formatNum(viewSummary.forexRevenue)}</td>
                      </tr>
                      <tr>
                        <td><strong>Commission</strong></td>
                        <td className="so-rate-note">USD {formatNum(viewSummary.commissionUsd)}</td>
                        <td></td><td></td><td></td><td></td>
                        <td className="so-val">{formatNum(viewSummary.commissionAed)}</td>
                      </tr>
                      <tr>
                        <td><strong>Reserve</strong></td>
                        <td className="so-rate-note">USD {formatNum(viewSummary.reserveUsd)}</td>
                        <td></td><td></td><td></td><td></td>
                        <td className="so-val">{formatNum(viewSummary.reserveAed)}</td>
                      </tr>
                      <tr className="so-sum-net">
                        <td colSpan="6"><strong>Net Total</strong></td>
                        <td className="so-val"><strong>AED {formatNum(viewSummary.netTotal)}</strong></td>
                      </tr>
                      <tr className="so-sum-gp">
                        <td colSpan="6"><strong>GROSS PROFIT</strong></td>
                        <td className="so-val"><strong>{formatNum(viewSummary.grossProfitPct)}%</strong></td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                <div className="so-view-bottom-meta">
                  <div>
                    <span className="erp-detail-label">Remarks</span>
                    <p>{selectedOrder.remarks || '—'}</p>
                  </div>
                  <div className="so-view-signoffs">
                    <div className="so-sign-row">
                      <span className="so-sign-label">APPROVED BY</span>
                      <strong className="so-sign-name">{selectedOrder.approvedBy || 'Faisal'}</strong>
                      <span className="so-sign-slot"></span>
                    </div>
                    <div className="so-sign-row">
                      <span className="so-sign-label">CREDIT OFFICER - VERIFICATION</span>
                      <strong className="so-sign-name">{selectedOrder.creditOfficer || 'Chandana'}</strong>
                      <span className="so-sign-slot"></span>
                    </div>
                    <div className="so-sign-row">
                      <span className="so-sign-label">CREDIT CONTROLLER - APPROVAL</span>
                      <strong className="so-sign-name">{selectedOrder.creditController || 'Sumaya'}</strong>
                      <span className="so-sign-slot"></span>
                    </div>
                    <div className="so-sign-row so-sign-prepared">
                      <span className="so-sign-label">Prepared BY</span>
                      <strong className="so-sign-name">
                        {selectedOrder.preparedBy || selectedOrder.salesPerson || selectedOrder.createdByName || '—'}
                      </strong>
                      <span className="so-sign-slot">
                        {(selectedOrder.preparedBySignature ||
                          (currentUser && selectedOrder.createdBy === currentUser.username && currentUser.signature)) ? (
                          <img
                            src={selectedOrder.preparedBySignature || currentUser.signature}
                            alt="Digital Signature"
                            className="so-prepared-sig-img"
                          />
                        ) : (
                          <span className="so-sig-missing">No signature</span>
                        )}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="so-modal-foot">
                <button
                  type="button"
                  className="erp-ws-sec-btn so-excel-btn"
                  onClick={() =>
                    downloadErpSalesOrderExcel(
                      token,
                      selectedOrder.id,
                      selectedOrder.salesOrderNo || selectedOrder.soNumber
                    ).catch((err) => setBannerMsg({ type: 'error', text: err.message }))
                  }
                >
                  <i className="fas fa-file-excel"></i> Download Excel
                </button>
                <button type="button" className="erp-ws-sec-btn" onClick={() => handleOpenEdit(selectedOrder)}>
                  <i className="fas fa-edit"></i> Edit Order
                </button>
                <button type="button" className="erp-ws-sec-btn so-pdf-btn" onClick={() => window.print()}>
                  <i className="fas fa-file-pdf"></i> Download PDF / Print
                </button>
                <button type="button" className="so-cta-btn" onClick={() => setSelectedOrder(null)}>
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
