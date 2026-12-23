import React, { useState, useRef, useEffect } from 'react';
import {
  createReseller,
  updateReseller,
  deleteReseller,
  uploadImage,
  fetchResellerLoyaltyAdmin,
  updateResellerRedemptionStatus,
  fetchResellerNetworkInfo,
  imgUrl,
} from '../api';
import { QRCodeView } from '../utils/qr';

const LOGO = 'https://adorn.ae/wp-content/uploads/2026/04/Adorn_Logo_Print_RGB-01.jpg';
const LIVE_ORIGIN = 'https://adornconnect.com';

const emptyReseller = {
  id: '',
  code: '',
  name: '',
  contactPerson: '',
  contactNumber: '',
  mobileNumber: '',
  email: '',
  address: '',
  city: '',
  logo: '',
  tier: 'Authorized Reseller',
  status: 'Active',
};

const RESELLER_TIERS = [
  'Authorized Reseller',
  'Preferred Reseller',
  'Elite Reseller',
  'Authorized Distributor',
];

function getOriginIsLocal() {
  if (typeof window === 'undefined') return false;
  const h = window.location.hostname || '';
  return h === 'localhost' || h === '127.0.0.1';
}

function getResellerProfileUrl(reseller, customOrigin = '') {
  const origin = customOrigin || (typeof window !== 'undefined' ? window.location.origin : LIVE_ORIGIN);
  return `${origin}/reseller/${encodeURIComponent(reseller.code || reseller.id)}`;
}

function buildVCardText(r) {
  const lines = [
    'BEGIN:VCARD',
    'VERSION:3.0',
    `FN:${r.name || ''}`,
    `ORG:${r.name || ''}`,
  ];
  if (r.contactNumber) lines.push(`TEL;TYPE=WORK,VOICE:${r.contactNumber}`);
  if (r.mobileNumber) lines.push(`TEL;TYPE=CELL:${r.mobileNumber}`);
  if (r.email) lines.push(`EMAIL:${r.email}`);
  if (r.address) lines.push(`ADR;TYPE=WORK:;;${r.address.replace(/\r?\n/g, ', ')};${r.city || ''}`);
  lines.push('END:VCARD');
  return lines.join('\n');
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export default function AdminResellersTab({ resellers = [], loadData, showToast }) {
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState('all');
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState('');
  const [form, setForm] = useState({ ...emptyReseller });
  const [saving, setSaving] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);

  const [qrModalReseller, setQrModalReseller] = useState(null);
  const [qrMode, setQrMode] = useState('profile'); // 'profile' | 'vcard'
  const [qrHostMode, setQrHostMode] = useState(getOriginIsLocal() ? 'lan' : 'current'); // 'lan' | 'live' | 'current'
  const [lanIp, setLanIp] = useState('');
  const [copiedId, setCopiedId] = useState('');
  const qrCaptureRef = useRef(null);

  const [loyaltyModal, setLoyaltyModal] = useState(null); // { reseller, customers, invoices, redemptions }
  const [loadingLoyalty, setLoadingLoyalty] = useState(false);

  const isLocalHost = getOriginIsLocal();
  const currentOrigin = typeof window !== 'undefined' ? window.location.origin : LIVE_ORIGIN;
  const currentPort = typeof window !== 'undefined' && window.location.port ? `:${window.location.port}` : '';
  const lanOrigin = lanIp ? `http://${lanIp}${currentPort}` : currentOrigin;
  const resolvedQrOrigin = isLocalHost
    ? (qrHostMode === 'live' ? LIVE_ORIGIN : qrHostMode === 'lan' ? lanOrigin : currentOrigin)
    : currentOrigin;

  useEffect(() => {
    if (!isLocalHost) return;
    fetchResellerNetworkInfo()
      .then((res) => {
        if (res && res.lanIp) setLanIp(res.lanIp);
      })
      .catch(() => {});
  }, [isLocalHost]);

  const filtered = resellers.filter((r) => {
    const matchStatus = filterStatus === 'all' || (r.status || 'Active').toLowerCase() === filterStatus;
    if (!matchStatus) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      (r.code && r.code.toLowerCase().includes(q)) ||
      (r.name && r.name.toLowerCase().includes(q)) ||
      (r.contactPerson && r.contactPerson.toLowerCase().includes(q)) ||
      (r.contactNumber && r.contactNumber.toLowerCase().includes(q)) ||
      (r.mobileNumber && r.mobileNumber.toLowerCase().includes(q)) ||
      (r.email && r.email.toLowerCase().includes(q)) ||
      (r.address && r.address.toLowerCase().includes(q)) ||
      (r.city && r.city.toLowerCase().includes(q))
    );
  });

  const openNew = () => {
    setForm({ ...emptyReseller });
    setEditingId('');
    setShowModal(true);
  };

  const openEdit = (r) => {
    setForm({ ...emptyReseller, ...r });
    setEditingId(r.id || r.code);
    setShowModal(true);
  };

  const handleLogoUpload = async (file) => {
    if (!file) return;
    setUploadingLogo(true);
    try {
      const res = await uploadImage(file);
      if (res && res.url) {
        setForm((prev) => ({ ...prev, logo: res.url }));
        showToast('Reseller logo uploaded');
      }
    } catch (err) {
      showToast(err.message || 'Logo upload failed', 'error');
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleSave = async (e) => {
    if (e) e.preventDefault();
    if (!form.name.trim()) {
      showToast('Reseller name is required', 'error');
      return;
    }
    if (form.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(form.email.trim())) {
      showToast('Please enter a valid email address', 'error');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        contactPerson: form.contactPerson.trim(),
        contactNumber: form.contactNumber.trim(),
        mobileNumber: form.mobileNumber.trim(),
        email: form.email.trim(),
        address: form.address.trim(),
        city: form.city.trim(),
        logo: form.logo.trim(),
        tier: form.tier || 'Authorized Reseller',
        status: form.status === 'Inactive' ? 'Inactive' : 'Active',
      };

      if (editingId) {
        await updateReseller(editingId, payload);
        showToast(`${payload.name} updated`);
      } else {
        const res = await createReseller(payload);
        showToast(`${payload.name} created (${res?.reseller?.code || 'QR ready'})`);
        if (res?.reseller) {
          setQrModalReseller(res.reseller);
          setQrMode('profile');
        }
      }

      setShowModal(false);
      await loadData();
    } catch (err) {
      showToast(err.message || 'Failed to save reseller', 'error');
    } finally {
      setSaving(false);
    }
  };

  const toggleStatus = async (r) => {
    const nextStatus = r.status === 'Inactive' ? 'Active' : 'Inactive';
    try {
      await updateReseller(r.id || r.code, { status: nextStatus });
      showToast(`${r.name} marked as ${nextStatus}`);
      await loadData();
    } catch (err) {
      showToast(err.message || 'Failed to update status', 'error');
    }
  };

  const handleDelete = async (r) => {
    if (!window.confirm(`Delete reseller "${r.name}" (${r.code})?`)) return;
    try {
      await deleteReseller(r.id || r.code);
      showToast('Reseller deleted');
      if (qrModalReseller && qrModalReseller.id === r.id) setQrModalReseller(null);
      await loadData();
    } catch (err) {
      showToast(err.message || 'Failed to delete reseller', 'error');
    }
  };

  const openLoyaltyModal = async (r) => {
    setLoyaltyModal({ reseller: r, customers: [], invoices: [], redemptions: [] });
    setLoadingLoyalty(true);
    try {
      const res = await fetchResellerLoyaltyAdmin(r.code || r.id);
      if (res && res.ok) {
        setLoyaltyModal({
          reseller: res.reseller || r,
          customers: res.customers || [],
          invoices: res.invoices || [],
          redemptions: res.redemptions || [],
        });
      }
    } catch (err) {
      showToast(err.message || 'Failed to load reseller loyalty data', 'error');
    } finally {
      setLoadingLoyalty(false);
    }
  };

  const toggleRedemptionUsed = async (rdm) => {
    if (!loyaltyModal?.reseller) return;
    const nextStatus = rdm.status === 'Redeemed at Store' ? 'Active Voucher' : 'Redeemed at Store';
    try {
      const res = await updateResellerRedemptionStatus(
        loyaltyModal.reseller.code || loyaltyModal.reseller.id,
        rdm.id,
        nextStatus
      );
      if (res && res.redemption) {
        setLoyaltyModal((prev) => ({
          ...prev,
          redemptions: prev.redemptions.map((x) => (x.id === rdm.id ? res.redemption : x)),
        }));
        showToast(`Voucher ${rdm.voucherCode} marked as ${nextStatus}`);
      }
    } catch (err) {
      showToast(err.message || 'Failed to update voucher status', 'error');
    }
  };

  const copyLink = async (r) => {
    const url = getResellerProfileUrl(r, resolvedQrOrigin);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(r.id);
      showToast('Reseller verification link copied');
      setTimeout(() => setCopiedId(''), 2000);
    } catch {
      showToast('Unable to copy link', 'error');
    }
  };

  const downloadQrPng = () => {
    if (!qrModalReseller || !qrCaptureRef.current) return;
    const svg = qrCaptureRef.current.querySelector('svg');
    if (!svg) {
      const img = qrCaptureRef.current.querySelector('img');
      if (img && img.src) {
        window.open(img.src, '_blank', 'noopener,noreferrer');
      }
      return;
    }

    const serializer = new XMLSerializer();
    const svgStr = serializer.serializeToString(svg);
    const svgBlob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);
    const image = new Image();

    image.onload = () => {
      const padding = 36;
      const qrSize = 360;
      const captionH = 82;
      const canvas = document.createElement('canvas');
      canvas.width = qrSize + padding * 2;
      canvas.height = qrSize + padding * 2 + captionH;
      const ctx = canvas.getContext('2d');

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 4;
      ctx.strokeRect(8, 8, canvas.width - 16, canvas.height - 16);

      ctx.drawImage(image, padding, padding, qrSize, qrSize);

      ctx.fillStyle = '#322160';
      ctx.font = 'bold 20px Arial, sans-serif';
      ctx.textAlign = 'center';
      const titleText = String(qrModalReseller.name || '').slice(0, 34);
      ctx.fillText(titleText, canvas.width / 2, qrSize + padding + 32);

      ctx.fillStyle = '#64748b';
      ctx.font = 'bold 14px Arial, sans-serif';
      ctx.fillText(
        `ADORN Authorized Reseller • ${qrModalReseller.code || qrModalReseller.id}`,
        canvas.width / 2,
        qrSize + padding + 58
      );

      URL.revokeObjectURL(url);
      const pngUrl = canvas.toDataURL('image/png');
      const a = document.createElement('a');
      const safeName = String(qrModalReseller.name || qrModalReseller.code || 'reseller')
        .replace(/[^a-zA-Z0-9_-]+/g, '-')
        .replace(/^-|-$/g, '');
      a.href = pngUrl;
      a.download = `ADORN-Reseller-${safeName}-QR.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      showToast('QR code PNG downloaded');
    };

    image.src = url;
  };

  const printQrBadge = () => {
    if (!qrModalReseller || !qrCaptureRef.current) return;
    const qrMarkup = qrCaptureRef.current.innerHTML;
    const win = window.open('', '_blank', 'width=720,height=840');
    if (!win) {
      showToast('Please allow pop-ups to print the QR badge', 'error');
      return;
    }

    const r = qrModalReseller;
    const profileUrl = getResellerProfileUrl(r, resolvedQrOrigin);
    const rLogoSrc = r.logo ? imgUrl(r.logo) : '';
    win.document.write(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>ADORN Authorized Reseller — ${escapeHtml(r.name)}</title>
  <style>
    body{font-family:Arial,sans-serif;margin:0;padding:36px;background:#f8fafc;color:#0f172a;display:flex;justify-content:center}
    .card{background:#fff;border:2px solid #322160;border-radius:16px;padding:32px;max-width:520px;width:100%;text-align:center;box-shadow:0 8px 24px rgba(15,23,42,.08)}
    .logos{display:flex;align-items:center;justify-content:space-between;gap:14px;margin-bottom:14px}
    .logo{height:38px;object-fit:contain}
    .badge{display:inline-block;padding:5px 14px;border-radius:999px;background:#ede9fe;color:#4c1d95;font-size:12px;font-weight:800;letter-spacing:.6px;text-transform:uppercase;margin-bottom:10px}
    h1{font-size:24px;margin:4px 0 6px;color:#0f172a}
    .code{font-size:13px;font-weight:700;color:#6d3bff;margin-bottom:20px}
    .qr{display:inline-block;padding:16px;border:1px solid #cbd5e1;border-radius:12px;background:#fff;margin-bottom:18px}
    .qr svg,.qr img{width:200px;height:200px;display:block}
    .details{text-align:left;background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:14px 18px;font-size:13px;line-height:1.6}
    .details div{margin-bottom:6px}
    .details div:last-child{margin-bottom:0}
    .url{margin-top:14px;font-size:11px;color:#64748b;word-break:break-all}
    @media print{body{background:#fff;padding:0}.card{box-shadow:none}}
  </style>
</head>
<body>
  <div class="card">
    <div class="logos">
      <img src="${LOGO}" alt="ADORN" class="logo" />
      ${rLogoSrc ? `<img src="${escapeHtml(rLogoSrc)}" alt="${escapeHtml(r.name)}" class="logo" />` : ''}
    </div>
    <div><span class="badge">${escapeHtml(r.tier || 'Authorized Reseller')}</span></div>
    <h1>${escapeHtml(r.name)}</h1>
    <div class="code">Scan QR for Scan-to-Win Offers &bull; ID: ${escapeHtml(r.code || r.id)}</div>
    <div class="qr">${qrMarkup}</div>
    <div class="details">
      ${r.contactPerson ? `<div><strong>Contact Person:</strong> ${escapeHtml(r.contactPerson)}</div>` : ''}
      ${r.contactNumber ? `<div><strong>Contact Number:</strong> ${escapeHtml(r.contactNumber)}</div>` : ''}
      ${r.mobileNumber ? `<div><strong>Mobile Number:</strong> ${escapeHtml(r.mobileNumber)}</div>` : ''}
      ${r.email ? `<div><strong>Email:</strong> ${escapeHtml(r.email)}</div>` : ''}
      ${r.address ? `<div><strong>Address:</strong> ${escapeHtml(r.address)}${r.city ? `, ${escapeHtml(r.city)}` : ''}</div>` : ''}
    </div>
    <div class="url">Scan QR to open wizard: ${escapeHtml(profileUrl)}</div>
  </div>
  <script>window.onload=function(){window.print();};</script>
</body>
</html>`);
    win.document.close();
  };

  return (
    <div className="tab-content">
      <div className="tab-header">
        <div>
          <h2 className="tab-title" style={{ marginBottom: 4 }}>Authorized Resellers &amp; QR Codes</h2>
          <p style={{ margin: 0, fontSize: '.84rem', color: 'var(--gray-500)' }}>
            Manage ADORN resellers with logo, contact details, email, mobile number, address, QR code, and Scan-to-Win customer loyalty.
          </p>
        </div>
        <button type="button" className="btn btn-primary" onClick={openNew}>
          <i className="fas fa-plus"></i> Add Reseller
        </button>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginBottom: 18 }}>
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search reseller name, code, phone, email, address..."
          style={{
            flex: '1 1 260px',
            maxWidth: 380,
            padding: '8px 12px',
            border: '1px solid var(--gray-200)',
            borderRadius: 8,
            fontSize: '.85rem',
          }}
        />
        <select
          value={filterStatus}
          onChange={(e) => setFilterStatus(e.target.value)}
          style={{ padding: '8px 12px', border: '1px solid var(--gray-200)', borderRadius: 8, fontSize: '.85rem' }}
        >
          <option value="all">All Status ({resellers.length})</option>
          <option value="active">Active ({resellers.filter((r) => (r.status || 'Active') === 'Active').length})</option>
          <option value="inactive">Inactive ({resellers.filter((r) => r.status === 'Inactive').length})</option>
        </select>
      </div>

      <div className="table-wrap">
        <table className="admin-table">
          <thead>
            <tr>
              <th>Code</th>
              <th>Reseller Name &amp; Logo</th>
              <th>Contact &amp; Mobile</th>
              <th>Email ID</th>
              <th>Address</th>
              <th>QR Code</th>
              <th>Status</th>
              <th className="actions-col">Actions</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((r) => {
              const profileUrl = getResellerProfileUrl(r, resolvedQrOrigin);
              return (
                <tr key={r.id || r.code}>
                  <td>
                    <code style={{ color: 'var(--purple)', fontWeight: 700 }}>{r.code || r.id}</code>
                    <div style={{ fontSize: '.68rem', color: 'var(--gray-500)', marginTop: 3 }}>
                      {r.tier || 'Authorized Reseller'}
                    </div>
                  </td>
                  <td>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      {r.logo && (
                        <img
                          src={imgUrl(r.logo)}
                          alt={r.name}
                          style={{
                            width: 36,
                            height: 36,
                            objectFit: 'contain',
                            borderRadius: 6,
                            border: '1px solid var(--gray-200)',
                            background: '#fff',
                            padding: 2,
                            flexShrink: 0,
                          }}
                        />
                      )}
                      <div>
                        <strong>{r.name}</strong>
                        {r.contactPerson && (
                          <div style={{ fontSize: '.74rem', color: 'var(--gray-500)', marginTop: 2 }}>
                            Attn: {r.contactPerson}
                          </div>
                        )}
                      </div>
                    </div>
                  </td>
                  <td style={{ fontSize: '.78rem', lineHeight: 1.5 }}>
                    {r.contactNumber && (
                      <div>
                        <i className="fas fa-phone-alt" style={{ color: 'var(--gray-400)', marginRight: 5 }}></i>
                        {r.contactNumber}
                      </div>
                    )}
                    {r.mobileNumber && (
                      <div>
                        <i className="fas fa-mobile-alt" style={{ color: 'var(--purple)', marginRight: 6 }}></i>
                        {r.mobileNumber}
                      </div>
                    )}
                    {!r.contactNumber && !r.mobileNumber && <span style={{ color: 'var(--gray-400)' }}>—</span>}
                  </td>
                  <td style={{ fontSize: '.78rem' }}>
                    {r.email ? (
                      <a href={`mailto:${r.email}`} style={{ color: 'var(--purple)' }}>
                        {r.email}
                      </a>
                    ) : (
                      <span style={{ color: 'var(--gray-400)' }}>—</span>
                    )}
                  </td>
                  <td style={{ fontSize: '.78rem', maxWidth: 220, lineHeight: 1.45, color: 'var(--gray-700)' }}>
                    {r.address ? (
                      <>
                        {r.address}
                        {r.city ? `, ${r.city}` : ''}
                      </>
                    ) : (
                      <span style={{ color: 'var(--gray-400)' }}>—</span>
                    )}
                  </td>
                  <td>
                    <button
                      type="button"
                      onClick={() => { setQrModalReseller(r); setQrMode('profile'); }}
                      title="Click to enlarge, download PNG, or print QR"
                      style={{
                        border: '1px solid var(--gray-200)',
                        background: '#fff',
                        borderRadius: 6,
                        padding: 4,
                        cursor: 'pointer',
                        display: 'inline-flex',
                      }}
                    >
                      <QRCodeView value={profileUrl} size={46} color="#322160" />
                    </button>
                  </td>
                  <td>
                    <button
                      type="button"
                      className="btn-sm"
                      onClick={() => toggleStatus(r)}
                      title="Click to toggle Active / Inactive"
                      style={{
                        background: r.status === 'Inactive' ? '#fee2e2' : '#dcfce7',
                        color: r.status === 'Inactive' ? '#991b1b' : '#166534',
                        border: 'none',
                        fontWeight: 700,
                        padding: '4px 10px',
                      }}
                    >
                      {r.status || 'Active'}
                    </button>
                  </td>
                  <td className="actions-col">
                    <button
                      type="button"
                      className="btn-sm"
                      title="View Customers, Invoices & Loyalty Points"
                      onClick={() => openLoyaltyModal(r)}
                      style={{ color: '#059669' }}
                    >
                      <i className="fas fa-award"></i>
                    </button>
                    <button
                      type="button"
                      className="btn-sm"
                      title="View / Download QR Code"
                      onClick={() => { setQrModalReseller(r); setQrMode('profile'); }}
                      style={{ color: '#322160' }}
                    >
                      <i className="fas fa-qrcode"></i>
                    </button>
                    <a
                      href={`/reseller/${encodeURIComponent(r.code || r.id)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn-sm"
                      title="Open Scan-to-Win Wizard"
                    >
                      <i className="fas fa-external-link-alt"></i>
                    </a>
                    <button
                      type="button"
                      className="btn-sm edit"
                      title="Edit Reseller"
                      onClick={() => openEdit(r)}
                    >
                      <i className="fas fa-pen"></i>
                    </button>
                    <button
                      type="button"
                      className="btn-sm delete"
                      title="Delete Reseller"
                      onClick={() => handleDelete(r)}
                    >
                      <i className="fas fa-trash"></i>
                    </button>
                  </td>
                </tr>
              );
            })}
            {filtered.length === 0 && (
              <tr>
                <td colSpan="8" style={{ textAlign: 'center', padding: 36, color: 'var(--gray-400)' }}>
                  <i className="fas fa-store" style={{ fontSize: '2rem', marginBottom: 8, display: 'block', color: 'var(--gray-300)' }}></i>
                  No resellers found.{' '}
                  <button
                    type="button"
                    onClick={openNew}
                    style={{ background: 'none', border: 'none', color: 'var(--purple)', fontWeight: 700, cursor: 'pointer' }}
                  >
                    Create first reseller &rarr;
                  </button>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Add / Edit Reseller Modal */}
      {showModal && (
        <div className="modal-overlay" onClick={() => setShowModal(false)}>
          <div className="modal modal-wide" onClick={(e) => e.stopPropagation()}>
            <h3>{editingId ? `Edit Reseller (${form.code || editingId})` : 'Add New Reseller'}</h3>
            <form onSubmit={handleSave}>
              <div className="modal-grid">
                <label className="full">
                  Reseller Name *
                  <input
                    required
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder="e.g. TechSecure"
                  />
                </label>

                <div className="full" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <span style={{ fontSize: '.78rem', fontWeight: 600, color: 'var(--gray-700)' }}>
                    Reseller Logo (Shown on Scan-to-Win Wizard &amp; QR Card)
                  </span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                    <input
                      value={form.logo}
                      onChange={(e) => setForm({ ...form, logo: e.target.value })}
                      placeholder="Paste Logo URL or upload image ->"
                      style={{ flex: '1 1 240px', padding: '8px 10px', border: '1.5px solid var(--gray-200)', borderRadius: 6, fontSize: '.82rem' }}
                    />
                    <label className="btn btn-outline" style={{ margin: 0, padding: '7px 14px', fontSize: '.78rem', cursor: 'pointer', flexDirection: 'row', alignItems: 'center' }}>
                      <i className={`fas ${uploadingLogo ? 'fa-spinner fa-spin' : 'fa-upload'}`}></i>
                      <span>{uploadingLogo ? 'Uploading...' : 'Upload Logo'}</span>
                      <input
                        type="file"
                        accept="image/*"
                        hidden
                        disabled={uploadingLogo}
                        onChange={(e) => {
                          if (e.target.files?.[0]) handleLogoUpload(e.target.files[0]);
                          e.target.value = '';
                        }}
                      />
                    </label>
                    {form.logo && (
                      <img
                        src={imgUrl(form.logo)}
                        alt="Logo preview"
                        style={{ height: 38, maxWidth: 110, objectFit: 'contain', border: '1px solid var(--gray-200)', borderRadius: 6, padding: 3, background: '#fff' }}
                      />
                    )}
                  </div>
                </div>

                <label>
                  Contact Number
                  <input
                    type="tel"
                    value={form.contactNumber}
                    onChange={(e) => setForm({ ...form, contactNumber: e.target.value })}
                    placeholder="e.g. +971 4 123 4567"
                  />
                </label>
                <label>
                  Mobile Number
                  <input
                    type="tel"
                    value={form.mobileNumber}
                    onChange={(e) => setForm({ ...form, mobileNumber: e.target.value })}
                    placeholder="e.g. +971 50 123 4567"
                  />
                </label>
                <label>
                  Email ID
                  <input
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    placeholder="sales@techsecure.ae"
                  />
                </label>
                <label>
                  Contact Person
                  <input
                    value={form.contactPerson}
                    onChange={(e) => setForm({ ...form, contactPerson: e.target.value })}
                    placeholder="Optional contact person name"
                  />
                </label>
                <label>
                  City / Region
                  <input
                    value={form.city}
                    onChange={(e) => setForm({ ...form, city: e.target.value })}
                    placeholder="e.g. Dubai, UAE"
                  />
                </label>
                <label>
                  Reseller Tier
                  <select
                    value={form.tier}
                    onChange={(e) => setForm({ ...form, tier: e.target.value })}
                  >
                    {RESELLER_TIERS.map((t) => (
                      <option key={t} value={t}>{t}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Status
                  <select
                    value={form.status}
                    onChange={(e) => setForm({ ...form, status: e.target.value })}
                  >
                    <option value="Active">Active</option>
                    <option value="Inactive">Inactive</option>
                  </select>
                </label>
                <label className="full">
                  Address
                  <textarea
                    rows={3}
                    value={form.address}
                    onChange={(e) => setForm({ ...form, address: e.target.value })}
                    placeholder="Office / Warehouse / Shop address"
                  />
                </label>
              </div>
              <div className="modal-actions">
                <button type="button" className="btn btn-outline" onClick={() => setShowModal(false)} disabled={saving}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  <i className="fas fa-qrcode"></i> {saving ? 'Saving...' : editingId ? 'Update Reseller' : 'Save & Generate QR'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reseller QR Modal */}
      {qrModalReseller && (
        <div className="modal-overlay" onClick={() => setQrModalReseller(null)}>
          <div className="modal" style={{ maxWidth: 460, textAlign: 'center' }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <span style={{ fontSize: '.74rem', fontWeight: 800, color: 'var(--purple)', textTransform: 'uppercase' }}>
                {qrModalReseller.code || qrModalReseller.id} • {qrModalReseller.tier || 'Authorized Reseller'}
              </span>
              <button
                type="button"
                className="btn-sm"
                onClick={() => setQrModalReseller(null)}
                aria-label="Close QR modal"
              >
                <i className="fas fa-times"></i>
              </button>
            </div>

            {qrModalReseller.logo && (
              <img
                src={imgUrl(qrModalReseller.logo)}
                alt={qrModalReseller.name}
                style={{ maxHeight: 42, maxWidth: 150, objectFit: 'contain', marginBottom: 6 }}
              />
            )}
            <h3 style={{ margin: '0 0 6px', fontSize: '1.15rem' }}>{qrModalReseller.name}</h3>
            <p style={{ margin: '0 0 14px', fontSize: '.78rem', color: 'var(--gray-500)' }}>
              {qrMode === 'profile'
                ? 'Scan QR to launch Scan-to-Win Wizard, register, view offers & earn points'
                : 'Scan QR to save reseller vCard contact directly to phone'}
            </p>

            <div style={{ display: 'inline-flex', gap: 6, marginBottom: 12, background: '#f1f5f9', padding: 4, borderRadius: 8 }}>
              <button
                type="button"
                className="btn-sm"
                onClick={() => setQrMode('profile')}
                style={{
                  background: qrMode === 'profile' ? '#fff' : 'transparent',
                  color: qrMode === 'profile' ? 'var(--purple)' : 'var(--gray-600)',
                  fontWeight: 700,
                  boxShadow: qrMode === 'profile' ? '0 1px 3px rgba(0,0,0,.08)' : 'none',
                }}
              >
                Scan-to-Win &amp; Verify QR
              </button>
              <button
                type="button"
                className="btn-sm"
                onClick={() => setQrMode('vcard')}
                style={{
                  background: qrMode === 'vcard' ? '#fff' : 'transparent',
                  color: qrMode === 'vcard' ? 'var(--purple)' : 'var(--gray-600)',
                  fontWeight: 700,
                  boxShadow: qrMode === 'vcard' ? '0 1px 3px rgba(0,0,0,.08)' : 'none',
                }}
              >
                Direct Contact vCard QR
              </button>
            </div>

            {qrMode === 'profile' && isLocalHost && (
              <div style={{ marginBottom: 12 }}>
                <div style={{ fontSize: '.7rem', fontWeight: 700, color: 'var(--gray-500)', marginBottom: 4 }}>
                  QR Scan Target ({qrHostMode === 'lan' ? 'Phone on Same Wi-Fi' : qrHostMode === 'live' ? 'Live Website' : 'This PC Browser'})
                </div>
                <div style={{ display: 'inline-flex', gap: 4, flexWrap: 'wrap', justifyContent: 'center', background: '#ede9fe', padding: 3, borderRadius: 8 }}>
                  {lanIp && (
                    <button
                      type="button"
                      className="btn-sm"
                      onClick={() => setQrHostMode('lan')}
                      style={{
                        background: qrHostMode === 'lan' ? '#5b21b6' : 'transparent',
                        color: qrHostMode === 'lan' ? '#fff' : '#4c1d95',
                        fontWeight: 700,
                        fontSize: '.72rem',
                      }}
                    >
                      Phone Wi-Fi ({lanIp})
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn-sm"
                    onClick={() => setQrHostMode('live')}
                    style={{
                      background: qrHostMode === 'live' ? '#5b21b6' : 'transparent',
                      color: qrHostMode === 'live' ? '#fff' : '#4c1d95',
                      fontWeight: 700,
                      fontSize: '.72rem',
                    }}
                  >
                    Live (adornconnect.com)
                  </button>
                  <button
                    type="button"
                    className="btn-sm"
                    onClick={() => setQrHostMode('current')}
                    style={{
                      background: qrHostMode === 'current' ? '#5b21b6' : 'transparent',
                      color: qrHostMode === 'current' ? '#fff' : '#4c1d95',
                      fontWeight: 700,
                      fontSize: '.72rem',
                    }}
                  >
                    Localhost
                  </button>
                </div>
              </div>
            )}

            <div
              ref={qrCaptureRef}
              style={{
                display: 'inline-block',
                padding: 12,
                background: '#fff',
                border: '1px solid var(--gray-200)',
                borderRadius: 12,
                marginBottom: 10,
              }}
            >
              <QRCodeView
                value={qrMode === 'profile' ? getResellerProfileUrl(qrModalReseller, resolvedQrOrigin) : buildVCardText(qrModalReseller)}
                size={220}
                color="#322160"
              />
            </div>

            {qrMode === 'profile' && (
              <div style={{ marginBottom: 12, fontSize: '.74rem' }}>
                <div style={{ color: 'var(--gray-500)', wordBreak: 'break-all', marginBottom: 4 }}>
                  <code>{getResellerProfileUrl(qrModalReseller, resolvedQrOrigin)}</code>
                </div>
                <a
                  href={getResellerProfileUrl(qrModalReseller, resolvedQrOrigin)}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ color: 'var(--purple)', fontWeight: 700 }}
                >
                  Test Scan-to-Win Wizard in Browser &rarr;
                </a>
              </div>
            )}

            <div style={{ textAlign: 'left', background: '#f8fafc', border: '1px solid var(--gray-200)', borderRadius: 10, padding: '12px 14px', fontSize: '.78rem', lineHeight: 1.55, marginBottom: 16 }}>
              {qrModalReseller.contactNumber && <div><strong>Contact:</strong> {qrModalReseller.contactNumber}</div>}
              {qrModalReseller.mobileNumber && <div><strong>Mobile:</strong> {qrModalReseller.mobileNumber}</div>}
              {qrModalReseller.email && <div><strong>Email:</strong> {qrModalReseller.email}</div>}
              {qrModalReseller.address && (
                <div>
                  <strong>Address:</strong> {qrModalReseller.address}
                  {qrModalReseller.city ? `, ${qrModalReseller.city}` : ''}
                </div>
              )}
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'center' }}>
              <button type="button" className="btn btn-primary" style={{ padding: '8px 14px', fontSize: '.8rem' }} onClick={downloadQrPng}>
                <i className="fas fa-download"></i> Download PNG
              </button>
              <button type="button" className="btn btn-outline" style={{ padding: '8px 14px', fontSize: '.8rem' }} onClick={printQrBadge}>
                <i className="fas fa-print"></i> Print Badge
              </button>
              <button type="button" className="btn btn-outline" style={{ padding: '8px 14px', fontSize: '.8rem' }} onClick={() => copyLink(qrModalReseller)}>
                <i className={`fas ${copiedId === qrModalReseller.id ? 'fa-check' : 'fa-link'}`}></i>{' '}
                {copiedId === qrModalReseller.id ? 'Copied' : 'Copy Link'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Customers, Invoices & Loyalty Redemptions Modal */}
      {loyaltyModal && (
        <div className="modal-overlay" onClick={() => setLoyaltyModal(null)}>
          <div className="modal" style={{ maxWidth: 780 }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <div>
                <span style={{ fontSize: '.74rem', fontWeight: 800, color: 'var(--purple)', textTransform: 'uppercase' }}>
                  {loyaltyModal.reseller.code} • Customer Loyalty &amp; Invoices
                </span>
                <h3 style={{ margin: '2px 0 0', fontSize: '1.15rem' }}>{loyaltyModal.reseller.name}</h3>
              </div>
              <button
                type="button"
                className="btn-sm"
                onClick={() => setLoyaltyModal(null)}
                aria-label="Close loyalty modal"
              >
                <i className="fas fa-times"></i>
              </button>
            </div>

            {loadingLoyalty ? (
              <p style={{ color: 'var(--gray-500)', padding: 20 }}>Loading registered customers and loyalty activity...</p>
            ) : (
              <div style={{ display: 'grid', gap: 18, maxHeight: '66vh', overflowY: 'auto', paddingRight: 4 }}>
                <div>
                  <h4 style={{ margin: '0 0 8px', fontSize: '.9rem' }}>
                    Registered Customers ({loyaltyModal.customers.length})
                  </h4>
                  {loyaltyModal.customers.length === 0 ? (
                    <p style={{ margin: 0, fontSize: '.82rem', color: 'var(--gray-500)' }}>
                      No customers registered through this reseller QR yet.
                    </p>
                  ) : (
                    <table className="admin-table">
                      <thead>
                        <tr>
                          <th>Name</th>
                          <th>Username</th>
                          <th>Contact</th>
                          <th>Email</th>
                          <th>Points</th>
                        </tr>
                      </thead>
                      <tbody>
                        {loyaltyModal.customers.map((c) => (
                          <tr key={c.id}>
                            <td><strong>{c.fullName}</strong></td>
                            <td><code>@{c.username}</code></td>
                            <td>{c.contactNumber}</td>
                            <td>{c.email}</td>
                            <td><strong style={{ color: '#059669' }}>{c.pointsBalance} pts</strong></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>

                <div>
                  <h4 style={{ margin: '0 0 8px', fontSize: '.9rem' }}>
                    Uploaded Invoices ({loyaltyModal.invoices.length})
                  </h4>
                  {loyaltyModal.invoices.length === 0 ? (
                    <p style={{ margin: 0, fontSize: '.82rem', color: 'var(--gray-500)' }}>No invoices uploaded yet.</p>
                  ) : (
                    <table className="admin-table">
                      <thead>
                        <tr>
                          <th>Customer</th>
                          <th>Invoice #</th>
                          <th>Amount</th>
                          <th>Earned</th>
                          <th>File</th>
                        </tr>
                      </thead>
                      <tbody>
                        {loyaltyModal.invoices.map((inv) => (
                          <tr key={inv.id}>
                            <td><strong>{inv.customerName}</strong> <small>@{inv.customerUsername}</small></td>
                            <td>{inv.invoiceNumber}</td>
                            <td>AED {inv.purchaseAmount}</td>
                            <td><strong style={{ color: '#059669' }}>+{inv.pointsEarned} pts</strong></td>
                            <td>
                              <a href={imgUrl(inv.invoiceUrl)} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--purple)', fontWeight: 700 }}>
                                View Invoice
                              </a>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>

                <div>
                  <h4 style={{ margin: '0 0 8px', fontSize: '.9rem' }}>
                    Redemption Vouchers ({loyaltyModal.redemptions.length})
                  </h4>
                  {loyaltyModal.redemptions.length === 0 ? (
                    <p style={{ margin: 0, fontSize: '.82rem', color: 'var(--gray-500)' }}>No points redeemed yet.</p>
                  ) : (
                    <table className="admin-table">
                      <thead>
                        <tr>
                          <th>Voucher Code</th>
                          <th>Customer</th>
                          <th>Points</th>
                          <th>Note</th>
                          <th>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {loyaltyModal.redemptions.map((rdm) => (
                          <tr key={rdm.id}>
                            <td><code style={{ color: 'var(--purple)', fontWeight: 700 }}>{rdm.voucherCode}</code></td>
                            <td>{rdm.customerName}</td>
                            <td><strong>{rdm.pointsRedeemed} pts</strong></td>
                            <td>{rdm.rewardLabel}</td>
                            <td>
                              <button
                                type="button"
                                className="btn-sm"
                                onClick={() => toggleRedemptionUsed(rdm)}
                                style={{
                                  background: rdm.status === 'Redeemed at Store' ? '#e2e8f0' : '#dcfce7',
                                  color: rdm.status === 'Redeemed at Store' ? '#475569' : '#166534',
                                  fontWeight: 700,
                                  padding: '4px 9px',
                                }}
                              >
                                {rdm.status}
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>
            )}

            <div className="modal-actions" style={{ marginTop: 16 }}>
              <button type="button" className="btn btn-outline" onClick={() => setLoyaltyModal(null)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
