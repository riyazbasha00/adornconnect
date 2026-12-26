import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  createReseller,
  updateReseller,
  deleteReseller,
  uploadImage,
  fetchResellerNetworkInfo,
  fetchAdminOfferClaims,
  redeemOfferClaimCode,
  updateScanClaimSettingsApi,
  fetchAdornNotifications,
  markAdornNotificationReadApi,
  fetchSpecialOffers,
  createSpecialOfferApi,
  updateSpecialOfferApi,
  deleteSpecialOfferApi,
  fetchEmailLogsApi,
  sendTestEmailApi,
  imgUrl,
} from '../api';
import { QRCodeView } from '../utils/qr';

const LOGO = 'https://adorn.ae/wp-content/uploads/2026/04/Adorn_Logo_Print_RGB-01.jpg';
const LIVE_ORIGIN = 'https://adornconnect.com';

const emptyOffer = {
  spendAed: '100',
  spendLabel: 'AED 100',
  title: '',
  badgeValue: '',
  imageUrl: '',
  sortOrder: '',
  active: true,
};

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
  portalUsername: '',
  portalPassword: '',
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

  // Scan & Claim Centralized Admin State
  const [adminSection, setAdminSection] = useState('directory'); // 'directory' | 'tracking' | 'notifications' | 'settings'
  const [claimsLoading, setClaimsLoading] = useState(false);
  const [claimsReport, setClaimsReport] = useState({
    claims: [],
    summary: { total: 0, generated: 0, redeemed: 0, expired: 0, optedIn: 0, uniqueCustomersOptedIn: 0 },
    perReseller: [],
    offers: [],
    settings: { expiryDays: 30, notifyEmail: 'sales@adorn.ae', notifyWebhookUrl: '' },
    notificationsUnread: 0,
  });
  const [claimFilters, setClaimFilters] = useState({
    resellerId: 'ALL',
    status: 'ALL',
    offerId: 'ALL',
    marketingOptIn: 'ALL',
    search: '',
  });
  const [notificationsList, setNotificationsList] = useState([]);
  const [notifUnread, setNotifUnread] = useState(0);
  const [notifLoading, setNotifLoading] = useState(false);
  const [settingsForm, setSettingsForm] = useState({
    expiryDays: 30,
    notifyEmail: 'sales@adorn.ae',
    notifyWebhookUrl: '',
    smtpHost: '',
    smtpPort: 465,
    smtpSecure: true,
    smtpUser: '',
    smtpPass: '',
    smtpPassConfigured: false,
    fromName: 'ADORN',
    fromEmail: 'sales@adorn.ae',
  });
  const [savingSettings, setSavingSettings] = useState(false);

  // Email Logs & SMTP Test State
  const [emailLogs, setEmailLogs] = useState([]);
  const [emailLogsLoading, setEmailLogsLoading] = useState(false);
  const [emailFilterRole, setEmailFilterRole] = useState('ALL');
  const [testEmailTo, setTestEmailTo] = useState('sales@adorn.ae');
  const [sendingTestEmail, setSendingTestEmail] = useState(false);

  // Special Offers CRUD State
  const [offersList, setOffersList] = useState([]);
  const [offersLoading, setOffersLoading] = useState(false);
  const [showOfferModal, setShowOfferModal] = useState(false);
  const [editingOfferId, setEditingOfferId] = useState('');
  const [offerForm, setOfferForm] = useState({ ...emptyOffer });
  const [savingOffer, setSavingOffer] = useState(false);
  const [uploadingOfferImg, setUploadingOfferImg] = useState(false);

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

  const loadClaimsReport = useCallback(async (nextFilters) => {
    setClaimsLoading(true);
    try {
      const res = await fetchAdminOfferClaims(nextFilters);
      if (res && res.ok) {
        setClaimsReport(res);
        setNotifUnread(Number(res.notificationsUnread || 0));
        if (res.settings) {
          setSettingsForm({
            expiryDays: Number(res.settings.expiryDays) || 30,
            notifyEmail: res.settings.notifyEmail || 'sales@adorn.ae',
            notifyWebhookUrl: res.settings.notifyWebhookUrl || '',
            smtpHost: res.settings.smtpHost || '',
            smtpPort: Number(res.settings.smtpPort) || 465,
            smtpSecure: res.settings.smtpSecure !== undefined ? Boolean(res.settings.smtpSecure) : true,
            smtpUser: res.settings.smtpUser || '',
            smtpPass: '',
            smtpPassConfigured: Boolean(res.settings.smtpPassConfigured),
            fromName: res.settings.fromName || 'ADORN',
            fromEmail: res.settings.fromEmail || 'sales@adorn.ae',
          });
          setTestEmailTo((prev) => prev || res.settings.notifyEmail || 'sales@adorn.ae');
        }
      }
    } catch (err) {
      showToast(err.message || 'Failed to load Scan & Claim tracking', 'error');
    } finally {
      setClaimsLoading(false);
    }
  }, [showToast]);

  const loadNotifications = useCallback(async () => {
    setNotifLoading(true);
    try {
      const res = await fetchAdornNotifications();
      if (res && res.ok) {
        setNotificationsList(res.notifications || []);
        setNotifUnread(Number(res.unreadCount || 0));
      }
    } catch (err) {
      showToast(err.message || 'Failed to load notifications', 'error');
    } finally {
      setNotifLoading(false);
    }
  }, [showToast]);

  const loadOffersList = useCallback(async () => {
    setOffersLoading(true);
    try {
      const res = await fetchSpecialOffers(false);
      if (res && res.ok) {
        setOffersList(Array.isArray(res.offers) ? res.offers : []);
      }
    } catch (err) {
      showToast(err.message || 'Failed to load special offers', 'error');
    } finally {
      setOffersLoading(false);
    }
  }, [showToast]);

  const loadEmailLogs = useCallback(async (role = emailFilterRole) => {
    setEmailLogsLoading(true);
    try {
      const res = await fetchEmailLogsApi({ role, limit: 150 });
      if (res && res.ok) {
        setEmailLogs(Array.isArray(res.logs) ? res.logs : []);
      }
    } catch (err) {
      showToast(err.message || 'Failed to load email logs', 'error');
    } finally {
      setEmailLogsLoading(false);
    }
  }, [emailFilterRole, showToast]);

  useEffect(() => {
    loadClaimsReport(claimFilters);
  }, [claimFilters, loadClaimsReport]);

  useEffect(() => {
    loadOffersList();
  }, [loadOffersList]);

  useEffect(() => {
    if (adminSection === 'notifications') {
      loadNotifications();
    } else if (adminSection === 'emails') {
      loadEmailLogs(emailFilterRole);
    }
  }, [adminSection, loadNotifications, loadEmailLogs, emailFilterRole]);

  const openNewOffer = () => {
    const nextOrder = offersList.reduce((m, o) => Math.max(m, Number(o.sortOrder) || 0), 0) + 1;
    setEditingOfferId('');
    setOfferForm({ ...emptyOffer, sortOrder: String(nextOrder) });
    setShowOfferModal(true);
  };

  const openEditOffer = (o) => {
    setEditingOfferId(o.id);
    setOfferForm({
      spendAed: o.spendAed !== undefined ? String(o.spendAed) : '0',
      spendLabel: o.spendLabel || '',
      title: o.title || '',
      badgeValue: o.badgeValue || '',
      imageUrl: o.imageUrl || '',
      sortOrder: o.sortOrder !== undefined ? String(o.sortOrder) : '1',
      active: o.active !== false,
    });
    setShowOfferModal(true);
  };

  const handleOfferImgUpload = async (file) => {
    if (!file) return;
    setUploadingOfferImg(true);
    try {
      const res = await uploadImage(file);
      if (res && res.url) {
        setOfferForm((prev) => ({ ...prev, imageUrl: res.url }));
        showToast('Offer product image uploaded');
      }
    } catch (err) {
      showToast(err.message || 'Image upload failed', 'error');
    } finally {
      setUploadingOfferImg(false);
    }
  };

  const handleSaveOffer = async (e) => {
    e.preventDefault();
    if (!offerForm.title.trim()) {
      showToast('Offer title / description is required', 'error');
      return;
    }
    setSavingOffer(true);
    try {
      const payload = {
        spendAed: Number(offerForm.spendAed) || 0,
        spendLabel: offerForm.spendLabel.trim() || `AED ${(Number(offerForm.spendAed) || 0).toLocaleString('en-US')}`,
        title: offerForm.title.trim(),
        badgeValue: offerForm.badgeValue.trim(),
        imageUrl: offerForm.imageUrl.trim(),
        sortOrder: Number(offerForm.sortOrder) || 1,
        active: Boolean(offerForm.active),
      };
      if (editingOfferId) {
        await updateSpecialOfferApi(editingOfferId, payload);
        showToast('Special offer updated');
      } else {
        await createSpecialOfferApi(payload);
        showToast('Special offer added');
      }
      setShowOfferModal(false);
      await loadOffersList();
      await loadClaimsReport(claimFilters);
    } catch (err) {
      showToast(err.message || 'Failed to save special offer', 'error');
    } finally {
      setSavingOffer(false);
    }
  };

  const handleToggleOfferActive = async (o) => {
    try {
      await updateSpecialOfferApi(o.id, { active: o.active === false });
      showToast(o.active === false ? 'Offer activated' : 'Offer hidden');
      await loadOffersList();
    } catch (err) {
      showToast(err.message || 'Could not update offer status', 'error');
    }
  };

  const handleDeleteOffer = async (o) => {
    if (!window.confirm(`Delete special offer "${o.spendLabel} — ${o.title}"?`)) return;
    try {
      await deleteSpecialOfferApi(o.id);
      showToast('Special offer deleted');
      await loadOffersList();
    } catch (err) {
      showToast(err.message || 'Failed to delete special offer', 'error');
    }
  };

  const handleMoveOffer = async (index, dir) => {
    const swapIdx = index + dir;
    if (swapIdx < 0 || swapIdx >= offersList.length) return;
    const current = offersList[index];
    const target = offersList[swapIdx];
    try {
      await Promise.all([
        updateSpecialOfferApi(current.id, { sortOrder: Number(target.sortOrder) || (swapIdx + 1) }),
        updateSpecialOfferApi(target.id, { sortOrder: Number(current.sortOrder) || (index + 1) }),
      ]);
      await loadOffersList();
    } catch (err) {
      showToast(err.message || 'Reorder failed', 'error');
    }
  };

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
    setForm({ ...emptyReseller, ...r, portalPassword: '' });
    setEditingId(r.id || r.code);
    setShowModal(true);
  };

  const generatePortalCreds = () => {
    const slug = String(form.name || form.code || 'reseller')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '')
      .slice(0, 12) || 'reseller';
    const suggestedUser = form.portalUsername || `${slug}${form.code ? '-' + String(form.code).toLowerCase().replace(/[^a-z0-9]/g, '') : ''}`;
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let tail = '';
    for (let i = 0; i < 6; i++) tail += chars[Math.floor(Math.random() * chars.length)];
    setForm((prev) => ({
      ...prev,
      portalUsername: suggestedUser,
      portalPassword: `RSL-${tail}`,
    }));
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
        portalUsername: (form.portalUsername || '').trim().toLowerCase().replace(/\s+/g, ''),
      };
      if ((form.portalPassword || '').trim()) {
        payload.portalPassword = form.portalPassword.trim();
      }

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

  const openResellerTracking = (r) => {
    const code = r.code || r.id;
    setClaimFilters((prev) => ({ ...prev, resellerId: code }));
    setAdminSection('tracking');
  };

  const handleMarkClaimRedeemedAdmin = async (claim) => {
    if (!claim || claim.effectiveStatus !== 'Generated') return;
    if (!window.confirm(`Mark code ${claim.code} as REDEEMED for ${claim.resellerName}?`)) return;
    try {
      await redeemOfferClaimCode({
        code: claim.code,
        resellerId: claim.resellerId,
        redeemedBy: 'ADORN Admin',
      });
      showToast(`Code ${claim.code} marked Redeemed`);
      await loadClaimsReport(claimFilters);
    } catch (err) {
      showToast(err.message || 'Could not update claim status', 'error');
    }
  };

  const handleSaveScanClaimSettings = async (e) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      const res = await updateScanClaimSettingsApi(settingsForm);
      if (res && res.ok) {
        showToast(`Settings saved (Expiry: ${res.settings.expiryDays} days${res.settings.smtpHost ? ' • SMTP configured' : ''})`);
        await loadClaimsReport(claimFilters);
      }
    } catch (err) {
      showToast(err.message || 'Failed to save settings', 'error');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleSendTestEmail = async () => {
    setSendingTestEmail(true);
    try {
      const res = await sendTestEmailApi(testEmailTo || settingsForm.notifyEmail);
      if (res && res.ok) {
        showToast(`Test email sent cleanly to ${testEmailTo || settingsForm.notifyEmail}!`);
      }
    } catch (err) {
      showToast(err.message || 'Test email failed — verify SMTP credentials and save first', 'error');
    } finally {
      setSendingTestEmail(false);
    }
  };

  const handleMarkNotifRead = async (id) => {
    try {
      const res = await markAdornNotificationReadApi(id);
      if (res && res.ok) {
        setNotifUnread(Number(res.unreadCount || 0));
        await loadNotifications();
      }
    } catch (err) {
      showToast(err.message || 'Failed to update notification', 'error');
    }
  };

  const exportClaimsCsv = () => {
    const rows = claimsReport.claims || [];
    const headers = [
      'Reseller Name',
      'Reseller ID',
      'Customer Name',
      'Email',
      'WhatsApp / Mobile',
      'Selected Offer',
      'Redemption Code',
      'Marketing Opt-In',
      'Generated Date',
      'Expiry Date',
      'Status',
      'Redemption Date',
      'Redeemed By',
    ];
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const csvLines = [
      headers.map(esc).join(','),
      ...rows.map((c) => [
        c.resellerName,
        c.resellerId,
        c.customerName,
        c.customerEmail,
        c.customerMobile,
        `${c.spendLabel} - ${c.offerTitle}`,
        c.code,
        c.marketingOptIn ? 'Yes (Opted In)' : (c.marketingUnsubscribedAt ? 'Unsubscribed' : 'No'),
        c.generatedAt || '',
        c.expiresAt || '',
        c.effectiveStatus,
        c.redeemedAt || '',
        c.redeemedBy || '',
      ].map(esc).join(',')),
    ];
    const blob = new Blob([csvLines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ADORN-Scan-Claim-Report-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast(`Exported ${rows.length} redemption record(s) to CSV`);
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
    <div class="code">Scan QR for Scan &amp; Claim Offers &bull; ID: ${escapeHtml(r.code || r.id)}</div>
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
          <h2 className="tab-title" style={{ marginBottom: 4 }}>Resellers &amp; Scan &amp; Claim Management</h2>
          <p style={{ margin: 0, fontSize: '.84rem', color: 'var(--gray-500)' }}>
            Manage authorized resellers, QR codes, redemption tracking, marketing opt-ins, ADORN notifications, and code expiry rules.
          </p>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <a
            href="/reseller-login"
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn-outline"
            style={{ textDecoration: 'none', fontSize: '.82rem' }}
          >
            <i className="fas fa-key"></i> Reseller Portal Login
          </a>
          <button type="button" className="btn btn-primary" onClick={openNew}>
            <i className="fas fa-plus"></i> Add Reseller
          </button>
        </div>
      </div>

      {/* Section Switcher Bar */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 18, paddingBottom: 12, borderBottom: '1px solid var(--gray-200)' }}>
        <button
          type="button"
          className={`btn ${adminSection === 'directory' ? 'btn-primary' : 'btn-outline'}`}
          style={{ padding: '7px 14px', fontSize: '.82rem' }}
          onClick={() => setAdminSection('directory')}
        >
          <i className="fas fa-store"></i> Reseller Directory ({resellers.length})
        </button>
        <button
          type="button"
          className={`btn ${adminSection === 'tracking' ? 'btn-primary' : 'btn-outline'}`}
          style={{ padding: '7px 14px', fontSize: '.82rem' }}
          onClick={() => setAdminSection('tracking')}
        >
          <i className="fas fa-ticket-alt"></i> Redemption Tracking ({claimsReport.summary?.total || 0})
        </button>
        <button
          type="button"
          className={`btn ${adminSection === 'offers' ? 'btn-primary' : 'btn-outline'}`}
          style={{ padding: '7px 14px', fontSize: '.82rem' }}
          onClick={() => setAdminSection('offers')}
        >
          <i className="fas fa-gift"></i> Special Offers ({offersList.length})
        </button>
        <button
          type="button"
          className={`btn ${adminSection === 'notifications' ? 'btn-primary' : 'btn-outline'}`}
          style={{ padding: '7px 14px', fontSize: '.82rem' }}
          onClick={() => setAdminSection('notifications')}
        >
          <i className="fas fa-bell"></i> ADORN Notifications{' '}
          {notifUnread > 0 && (
            <span style={{
              marginLeft: 4,
              padding: '1px 7px',
              borderRadius: 999,
              background: adminSection === 'notifications' ? '#fde047' : '#dc2626',
              color: adminSection === 'notifications' ? '#1e1b4b' : '#fff',
              fontSize: '.72rem',
              fontWeight: 800,
            }}>
              {notifUnread}
            </span>
          )}
        </button>
        <button
          type="button"
          className={`btn ${adminSection === 'emails' ? 'btn-primary' : 'btn-outline'}`}
          style={{ padding: '7px 14px', fontSize: '.82rem' }}
          onClick={() => setAdminSection('emails')}
        >
          <i className="fas fa-envelope"></i> Email Logs
        </button>
        <button
          type="button"
          className={`btn ${adminSection === 'settings' ? 'btn-primary' : 'btn-outline'}`}
          style={{ padding: '7px 14px', fontSize: '.82rem' }}
          onClick={() => setAdminSection('settings')}
        >
          <i className="fas fa-cog"></i> Expiry &amp; SMTP Settings ({claimsReport.settings?.expiryDays || 30}d)
        </button>
      </div>

      {adminSection === 'directory' && (
        <>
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
                    <div style={{ marginTop: 4 }}>
                      {r.hasPortalLogin ? (
                        <span style={{ fontSize: '.68rem', fontWeight: 700, padding: '2px 7px', borderRadius: 999, background: '#ede9fe', color: '#4c1d95' }}>
                          <i className="fas fa-key" style={{ marginRight: 3 }}></i> @{r.portalUsername}
                        </span>
                      ) : (
                        <span style={{ fontSize: '.68rem', color: '#b45309', fontWeight: 600 }}>
                          No portal login
                        </span>
                      )}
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
                      title="Track Redemption Codes & Marketing Opt-Ins"
                      onClick={() => openResellerTracking(r)}
                      style={{ color: '#059669' }}
                    >
                      <i className="fas fa-ticket-alt"></i>
                    </button>
                    <a
                      href="/reseller-login"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn-sm"
                      title="Open Reseller Login Portal"
                      style={{ color: '#0284c7' }}
                    >
                      <i className="fas fa-shield-alt"></i>
                    </a>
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
                      title="Open Scan & Claim Wizard"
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
        </>
      )}

      {/* REDEMPTION TRACKING DASHBOARD */}
      {adminSection === 'tracking' && (
        <div style={{ display: 'grid', gap: 18 }}>
          {/* Summary KPI Cards */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 12 }}>
            {[
              { label: 'Total Codes Generated', val: claimsReport.summary?.total || 0, color: '#4c1d95', bg: '#f5f3ff' },
              { label: 'Active (Generated)', val: claimsReport.summary?.generated || 0, color: '#047857', bg: '#ecfdf5' },
              { label: 'Total Redeemed', val: claimsReport.summary?.redeemed || 0, color: '#1d4ed8', bg: '#eff6ff' },
              { label: 'Expired Codes', val: claimsReport.summary?.expired || 0, color: '#b91c1c', bg: '#fef2f2' },
              { label: 'Marketing Opt-Ins', val: claimsReport.summary?.optedIn || 0, color: '#7c2d12', bg: '#fff7ed' },
            ].map((kpi) => (
              <div
                key={kpi.label}
                style={{
                  background: kpi.bg,
                  border: '1px solid var(--gray-200)',
                  borderRadius: 12,
                  padding: '14px 16px',
                }}
              >
                <div style={{ fontSize: '.72rem', fontWeight: 700, color: 'var(--gray-600)', textTransform: 'uppercase' }}>
                  {kpi.label}
                </div>
                <div style={{ fontSize: '1.55rem', fontWeight: 900, color: kpi.color, marginTop: 4 }}>
                  {kpi.val}
                </div>
              </div>
            ))}
          </div>

          {/* Per-Reseller Totals Breakdown */}
          {(claimsReport.perReseller || []).length > 0 && (
            <div style={{ background: '#f8fafc', border: '1px solid var(--gray-200)', borderRadius: 12, padding: '14px 16px' }}>
              <strong style={{ display: 'block', fontSize: '.82rem', color: 'var(--gray-700)', marginBottom: 10 }}>
                Summary Per Reseller Store
              </strong>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                {claimsReport.perReseller.map((pr) => (
                  <button
                    key={pr.resellerId}
                    type="button"
                    onClick={() => setClaimFilters((prev) => ({
                      ...prev,
                      resellerId: prev.resellerId === pr.resellerId ? 'ALL' : pr.resellerId,
                    }))}
                    style={{
                      padding: '8px 12px',
                      borderRadius: 10,
                      border: claimFilters.resellerId === pr.resellerId ? '2px solid var(--purple)' : '1px solid var(--gray-200)',
                      background: '#fff',
                      textAlign: 'left',
                      cursor: 'pointer',
                      fontSize: '.76rem',
                    }}
                  >
                    <strong style={{ display: 'block', color: 'var(--gray-900)' }}>{pr.resellerName} ({pr.resellerId})</strong>
                    <span style={{ color: 'var(--gray-600)' }}>
                      {pr.total} Total &bull; {pr.generated} Active &bull; {pr.redeemed} Redeemed &bull; {pr.optedIn} Opt-In
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Filters + CSV Export */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
            <input
              type="search"
              value={claimFilters.search}
              onChange={(e) => setClaimFilters((p) => ({ ...p, search: e.target.value }))}
              placeholder="Search customer, email, mobile, or code..."
              style={{ flex: '1 1 220px', padding: '8px 12px', border: '1px solid var(--gray-200)', borderRadius: 8, fontSize: '.84rem' }}
            />
            <select
              value={claimFilters.resellerId}
              onChange={(e) => setClaimFilters((p) => ({ ...p, resellerId: e.target.value }))}
              style={{ padding: '8px 10px', border: '1px solid var(--gray-200)', borderRadius: 8, fontSize: '.84rem' }}
            >
              <option value="ALL">All Resellers</option>
              {resellers.map((r) => (
                <option key={r.code || r.id} value={r.code || r.id}>{r.name} ({r.code || r.id})</option>
              ))}
            </select>
            <select
              value={claimFilters.offerId}
              onChange={(e) => setClaimFilters((p) => ({ ...p, offerId: e.target.value }))}
              style={{ padding: '8px 10px', border: '1px solid var(--gray-200)', borderRadius: 8, fontSize: '.84rem' }}
            >
              <option value="ALL">All Offers</option>
              {(claimsReport.offers || []).map((o) => (
                <option key={o.id} value={o.id}>{o.spendLabel} — {o.title}</option>
              ))}
            </select>
            <select
              value={claimFilters.status}
              onChange={(e) => setClaimFilters((p) => ({ ...p, status: e.target.value }))}
              style={{ padding: '8px 10px', border: '1px solid var(--gray-200)', borderRadius: 8, fontSize: '.84rem' }}
            >
              <option value="ALL">All Statuses</option>
              <option value="Generated">Generated (Active)</option>
              <option value="Redeemed">Redeemed</option>
              <option value="Expired">Expired</option>
            </select>
            <select
              value={claimFilters.marketingOptIn}
              onChange={(e) => setClaimFilters((p) => ({ ...p, marketingOptIn: e.target.value }))}
              style={{ padding: '8px 10px', border: '1px solid var(--gray-200)', borderRadius: 8, fontSize: '.84rem' }}
            >
              <option value="ALL">All Marketing Consent</option>
              <option value="opted_in">Opted In (Future Updates)</option>
              <option value="unsubscribed">Unsubscribed</option>
              <option value="not_opted_in">Not Opted In</option>
            </select>
            <button
              type="button"
              className="btn btn-outline"
              style={{ padding: '8px 14px', fontSize: '.82rem' }}
              onClick={exportClaimsCsv}
            >
              <i className="fas fa-file-csv"></i> Export CSV
            </button>
          </div>

          <div className="table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th scope="col">Reseller Store</th>
                  <th scope="col">Customer &amp; Contact</th>
                  <th scope="col">Selected Offer</th>
                  <th scope="col">Redemption Code</th>
                  <th scope="col">Marketing Opt-In</th>
                  <th scope="col">Generated / Expiry</th>
                  <th scope="col">Status</th>
                  <th scope="col">Redemption Date</th>
                  <th scope="col">Action</th>
                </tr>
              </thead>
              <tbody>
                {claimsLoading ? (
                  <tr>
                    <td colSpan="9" style={{ textAlign: 'center', padding: 28, color: 'var(--gray-500)' }}>
                      Loading Scan &amp; Claim records...
                    </td>
                  </tr>
                ) : (claimsReport.claims || []).length === 0 ? (
                  <tr>
                    <td colSpan="9" style={{ textAlign: 'center', padding: 32, color: 'var(--gray-400)' }}>
                      No redemption records match your current filters.
                    </td>
                  </tr>
                ) : (
                  (claimsReport.claims || []).map((cl) => (
                    <tr key={cl.id}>
                      <td>
                        <strong>{cl.resellerName}</strong>
                        <div style={{ fontSize: '.72rem', color: 'var(--purple)', fontWeight: 700 }}>{cl.resellerId}</div>
                      </td>
                      <td style={{ fontSize: '.78rem', lineHeight: 1.45 }}>
                        <strong>{cl.customerName}</strong>
                        <div>{cl.customerEmail}</div>
                        <div style={{ color: '#059669', fontWeight: 600 }}>{cl.customerMobile}</div>
                      </td>
                      <td style={{ fontSize: '.78rem' }}>
                        <strong>{cl.spendLabel}</strong>
                        <div style={{ color: 'var(--gray-600)' }}>{cl.offerTitle}</div>
                      </td>
                      <td>
                        <code style={{ color: 'var(--purple)', fontWeight: 800, fontSize: '.84rem' }}>{cl.code}</code>
                      </td>
                      <td>
                        {cl.marketingOptIn ? (
                          <span style={{ padding: '3px 9px', borderRadius: 999, background: '#dcfce7', color: '#166534', fontSize: '.72rem', fontWeight: 700 }}>
                            Opted In
                          </span>
                        ) : cl.marketingUnsubscribedAt ? (
                          <span style={{ padding: '3px 9px', borderRadius: 999, background: '#fef3c7', color: '#92400e', fontSize: '.72rem', fontWeight: 700 }}>
                            Unsubscribed
                          </span>
                        ) : (
                          <span style={{ fontSize: '.74rem', color: 'var(--gray-500)' }}>No</span>
                        )}
                      </td>
                      <td style={{ fontSize: '.75rem', lineHeight: 1.45 }}>
                        <div>Gen: {cl.generatedAt ? new Date(cl.generatedAt).toLocaleDateString() : '—'}</div>
                        <div style={{ color: 'var(--gray-500)' }}>Exp: {cl.expiresAt ? new Date(cl.expiresAt).toLocaleDateString() : '—'}</div>
                      </td>
                      <td>
                        <span
                          style={{
                            padding: '4px 10px',
                            borderRadius: 999,
                            fontSize: '.72rem',
                            fontWeight: 800,
                            background:
                              cl.effectiveStatus === 'Redeemed'
                                ? '#dbeafe'
                                : cl.effectiveStatus === 'Expired'
                                ? '#fee2e2'
                                : '#dcfce7',
                            color:
                              cl.effectiveStatus === 'Redeemed'
                                ? '#1e40af'
                                : cl.effectiveStatus === 'Expired'
                                ? '#991b1b'
                                : '#166534',
                          }}
                        >
                          {cl.effectiveStatus}
                        </span>
                      </td>
                      <td style={{ fontSize: '.76rem' }}>
                        {cl.redeemedAt ? new Date(cl.redeemedAt).toLocaleString() : '—'}
                      </td>
                      <td>
                        {cl.effectiveStatus === 'Generated' ? (
                          <button
                            type="button"
                            className="btn-sm"
                            onClick={() => handleMarkClaimRedeemedAdmin(cl)}
                            style={{ background: '#4c1d95', color: '#fff', fontWeight: 700, padding: '4px 10px' }}
                          >
                            Mark Redeemed
                          </button>
                        ) : (
                          <span style={{ fontSize: '.74rem', color: 'var(--gray-400)' }}>Locked</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ADORN NOTIFICATIONS FEED */}
      {adminSection === 'notifications' && (
        <div style={{ display: 'grid', gap: 14 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
            <p style={{ margin: 0, fontSize: '.84rem', color: 'var(--gray-600)' }}>
              Automatic internal alerts generated each time a customer generates an offer redemption code.
            </p>
            {notifUnread > 0 && (
              <button
                type="button"
                className="btn btn-outline"
                style={{ padding: '6px 14px', fontSize: '.8rem' }}
                onClick={() => handleMarkNotifRead('all')}
              >
                <i className="fas fa-check-double"></i> Mark All as Read
              </button>
            )}
          </div>

          {notifLoading ? (
            <p style={{ color: 'var(--gray-500)' }}>Loading ADORN notifications...</p>
          ) : notificationsList.length === 0 ? (
            <div style={{ padding: 32, textAlign: 'center', background: '#f8fafc', borderRadius: 12, color: 'var(--gray-500)' }}>
              No customer offer notifications yet. Notifications appear here automatically whenever a redemption code is generated.
            </div>
          ) : (
            <div style={{ display: 'grid', gap: 10 }}>
              {notificationsList.map((ntf) => (
                <div
                  key={ntf.id}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'flex-start',
                    flexWrap: 'wrap',
                    gap: 12,
                    padding: '14px 16px',
                    borderRadius: 12,
                    border: ntf.read ? '1px solid var(--gray-200)' : '2px solid #7c3aed',
                    background: ntf.read ? '#fff' : '#faf5ff',
                  }}
                >
                  <div style={{ display: 'grid', gap: 4, fontSize: '.82rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <code style={{ color: 'var(--purple)', fontWeight: 800 }}>{ntf.redemptionCode}</code>
                      <strong>{ntf.resellerName} ({ntf.resellerId})</strong>
                      {!ntf.read && (
                        <span style={{ padding: '2px 8px', borderRadius: 999, background: '#7c3aed', color: '#fff', fontSize: '.68rem', fontWeight: 800 }}>
                          NEW
                        </span>
                      )}
                    </div>
                    <div>
                      <strong>Offer:</strong> {ntf.selectedOffer}
                    </div>
                    <div style={{ color: 'var(--gray-700)' }}>
                      <strong>Customer:</strong> {ntf.customerName} &bull; <strong>Email:</strong> {ntf.customerEmail} &bull;{' '}
                      <strong>WhatsApp:</strong> {ntf.customerMobile}
                    </div>
                    <div style={{ fontSize: '.74rem', color: 'var(--gray-500)' }}>
                      Generated: {ntf.createdAt ? new Date(ntf.createdAt).toLocaleString() : '—'} &bull;{' '}
                      Marketing Consent: {ntf.marketingConsent ? 'Opted In' : 'No'}
                    </div>
                  </div>
                  {!ntf.read && (
                    <button
                      type="button"
                      className="btn-sm"
                      onClick={() => handleMarkNotifRead(ntf.id)}
                      style={{ background: '#ede9fe', color: '#4c1d95', fontWeight: 700, padding: '5px 12px' }}
                    >
                      Mark Read
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* EMAIL NOTIFICATION LOGS */}
      {adminSection === 'emails' && (
        <div style={{ display: 'grid', gap: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
            <div>
              <h3 style={{ margin: '0 0 4px', fontSize: '1.05rem', color: 'var(--gray-900)' }}>
                Email Notification Delivery Logs (Customer, Reseller &amp; ADORN)
              </h3>
              <p style={{ margin: 0, fontSize: '.82rem', color: 'var(--gray-500)' }}>
                Tracks every automated email triggered on offer claims, redemptions, reseller updates, and marketing preferences.
                {!settingsForm.smtpHost && (
                  <strong style={{ color: '#b45309', marginLeft: 6 }}>
                    Configure SMTP credentials under &ldquo;Expiry &amp; SMTP Settings&rdquo; to send live emails.
                  </strong>
                )}
              </p>
            </div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <select
                value={emailFilterRole}
                onChange={(e) => setEmailFilterRole(e.target.value)}
                style={{ padding: '7px 10px', border: '1px solid var(--gray-200)', borderRadius: 8, fontSize: '.82rem' }}
              >
                <option value="ALL">All Recipients</option>
                <option value="Customer">Customer Emails</option>
                <option value="Reseller">Reseller Emails</option>
                <option value="ADORN">ADORN Internal Emails</option>
              </select>
              <button
                type="button"
                className="btn btn-outline"
                style={{ padding: '7px 14px', fontSize: '.82rem' }}
                onClick={() => loadEmailLogs(emailFilterRole)}
              >
                <i className="fas fa-sync-alt"></i> Refresh
              </button>
            </div>
          </div>

          <div className="table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th scope="col">Time</th>
                  <th scope="col">Action</th>
                  <th scope="col">Recipient Role</th>
                  <th scope="col">Reseller Store</th>
                  <th scope="col">To Email</th>
                  <th scope="col">Subject</th>
                  <th scope="col">Delivery Status</th>
                </tr>
              </thead>
              <tbody>
                {emailLogsLoading ? (
                  <tr>
                    <td colSpan="7" style={{ textAlign: 'center', padding: 26, color: 'var(--gray-500)' }}>
                      Loading email logs...
                    </td>
                  </tr>
                ) : emailLogs.length === 0 ? (
                  <tr>
                    <td colSpan="7" style={{ textAlign: 'center', padding: 30, color: 'var(--gray-400)' }}>
                      No email notification events logged yet. Emails are triggered on every offer claim, redemption, reseller update, and consent change.
                    </td>
                  </tr>
                ) : (
                  emailLogs.map((log) => (
                    <tr key={log.id}>
                      <td style={{ fontSize: '.74rem', whiteSpace: 'nowrap' }}>
                        {log.createdAt ? new Date(log.createdAt).toLocaleString() : '—'}
                      </td>
                      <td style={{ fontSize: '.78rem', fontWeight: 700 }}>{log.action}</td>
                      <td>
                        <span style={{
                          padding: '3px 8px',
                          borderRadius: 999,
                          fontSize: '.72rem',
                          fontWeight: 800,
                          background: log.recipientRole === 'Customer' ? '#dbeafe' : log.recipientRole === 'Reseller' ? '#ede9fe' : '#fef3c7',
                          color: log.recipientRole === 'Customer' ? '#1e40af' : log.recipientRole === 'Reseller' ? '#4c1d95' : '#92400e',
                        }}>
                          {log.recipientRole}
                        </span>
                      </td>
                      <td style={{ fontSize: '.76rem' }}>
                        {log.resellerName ? `${log.resellerName} (${log.resellerId})` : '—'}
                      </td>
                      <td style={{ fontSize: '.78rem' }}>{log.to}</td>
                      <td style={{ fontSize: '.78rem', maxWidth: 260 }}>{log.subject}</td>
                      <td>
                        <span style={{
                          padding: '3px 9px',
                          borderRadius: 999,
                          fontSize: '.72rem',
                          fontWeight: 700,
                          background: log.status === 'Sent' ? '#dcfce7' : log.status === 'Failed' ? '#fee2e2' : '#f1f5f9',
                          color: log.status === 'Sent' ? '#166534' : log.status === 'Failed' ? '#991b1b' : '#475569',
                        }}>
                          {log.status}
                        </span>
                        {log.error && (
                          <div style={{ fontSize: '.7rem', color: '#dc2626', marginTop: 3 }}>{log.error}</div>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SCAN & CLAIM EXPIRY & SMTP SETTINGS */}
      {adminSection === 'settings' && (
        <form
          onSubmit={handleSaveScanClaimSettings}
          style={{
            maxWidth: 680,
            background: '#f8fafc',
            border: '1px solid var(--gray-200)',
            borderRadius: 14,
            padding: 22,
            display: 'grid',
            gap: 14,
          }}
        >
          <div>
            <h3 style={{ margin: '0 0 4px', fontSize: '1.05rem', color: 'var(--gray-900)' }}>
              Scan &amp; Claim Validity &amp; SMTP Email Configuration
            </h3>
            <p style={{ margin: 0, fontSize: '.82rem', color: 'var(--gray-500)' }}>
              Configure code expiry duration and outgoing SMTP mail server to send automated emails to the Customer, the Particular Reseller, and ADORN on every action.
            </p>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
            <label style={{ display: 'grid', gap: 5, fontSize: '.82rem', fontWeight: 700, color: 'var(--gray-700)' }}>
              Redemption Code Expiry (Days) *
              <input
                type="number"
                min="1"
                max="3650"
                required
                value={settingsForm.expiryDays}
                onChange={(e) => setSettingsForm({ ...settingsForm, expiryDays: e.target.value })}
                style={{ padding: '9px 12px', border: '1px solid var(--gray-300)', borderRadius: 8, fontSize: '.88rem' }}
              />
            </label>

            <label style={{ display: 'grid', gap: 5, fontSize: '.82rem', fontWeight: 700, color: 'var(--gray-700)' }}>
              ADORN Notification Recipient Email *
              <input
                type="email"
                value={settingsForm.notifyEmail}
                onChange={(e) => setSettingsForm({ ...settingsForm, notifyEmail: e.target.value })}
                placeholder="sales@adorn.ae"
                style={{ padding: '9px 12px', border: '1px solid var(--gray-300)', borderRadius: 8, fontSize: '.88rem' }}
              />
            </label>
          </div>

          <div style={{ borderTop: '1px solid var(--gray-200)', paddingTop: 14, display: 'grid', gap: 12 }}>
            <strong style={{ fontSize: '.88rem', color: '#4c1d95' }}>
              <i className="fas fa-envelope" style={{ marginRight: 6 }}></i> Outgoing SMTP Server (Hostinger / Gmail / Microsoft 365)
            </strong>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12 }}>
              <label style={{ display: 'grid', gap: 5, fontSize: '.8rem', fontWeight: 700, color: 'var(--gray-700)' }}>
                SMTP Host
                <input
                  value={settingsForm.smtpHost}
                  onChange={(e) => setSettingsForm({ ...settingsForm, smtpHost: e.target.value })}
                  placeholder="e.g. smtp.hostinger.com or smtp.gmail.com"
                  style={{ padding: '9px 12px', border: '1px solid var(--gray-300)', borderRadius: 8, fontSize: '.86rem' }}
                />
              </label>

              <label style={{ display: 'grid', gap: 5, fontSize: '.8rem', fontWeight: 700, color: 'var(--gray-700)' }}>
                SMTP Port &amp; Security
                <div style={{ display: 'flex', gap: 8 }}>
                  <input
                    type="number"
                    value={settingsForm.smtpPort}
                    onChange={(e) => setSettingsForm({ ...settingsForm, smtpPort: Number(e.target.value) || 465 })}
                    style={{ width: 90, padding: '9px 10px', border: '1px solid var(--gray-300)', borderRadius: 8, fontSize: '.86rem' }}
                  />
                  <select
                    value={settingsForm.smtpSecure ? 'ssl' : 'starttls'}
                    onChange={(e) => setSettingsForm({
                      ...settingsForm,
                      smtpSecure: e.target.value === 'ssl',
                      smtpPort: e.target.value === 'ssl' ? 465 : 587,
                    })}
                    style={{ flex: 1, padding: '9px 10px', border: '1px solid var(--gray-300)', borderRadius: 8, fontSize: '.84rem' }}
                  >
                    <option value="ssl">SSL/TLS (465)</option>
                    <option value="starttls">STARTTLS (587)</option>
                  </select>
                </div>
              </label>

              <label style={{ display: 'grid', gap: 5, fontSize: '.8rem', fontWeight: 700, color: 'var(--gray-700)' }}>
                SMTP Username (Email)
                <input
                  value={settingsForm.smtpUser}
                  onChange={(e) => setSettingsForm({ ...settingsForm, smtpUser: e.target.value })}
                  placeholder="no-reply@adornconnect.com"
                  autoComplete="off"
                  style={{ padding: '9px 12px', border: '1px solid var(--gray-300)', borderRadius: 8, fontSize: '.86rem' }}
                />
              </label>

              <label style={{ display: 'grid', gap: 5, fontSize: '.8rem', fontWeight: 700, color: 'var(--gray-700)' }}>
                SMTP Password / App Password
                <input
                  type="password"
                  value={settingsForm.smtpPass}
                  onChange={(e) => setSettingsForm({ ...settingsForm, smtpPass: e.target.value })}
                  placeholder={settingsForm.smtpPassConfigured ? 'Saved (leave blank to keep existing)' : 'Enter SMTP password'}
                  autoComplete="new-password"
                  style={{ padding: '9px 12px', border: '1px solid var(--gray-300)', borderRadius: 8, fontSize: '.86rem' }}
                />
              </label>

              <label style={{ display: 'grid', gap: 5, fontSize: '.8rem', fontWeight: 700, color: 'var(--gray-700)' }}>
                Sender Display Name
                <input
                  value={settingsForm.fromName}
                  onChange={(e) => setSettingsForm({ ...settingsForm, fromName: e.target.value })}
                  placeholder="ADORN"
                  style={{ padding: '9px 12px', border: '1px solid var(--gray-300)', borderRadius: 8, fontSize: '.86rem' }}
                />
              </label>

              <label style={{ display: 'grid', gap: 5, fontSize: '.8rem', fontWeight: 700, color: 'var(--gray-700)' }}>
                From Email Address
                <input
                  type="email"
                  value={settingsForm.fromEmail}
                  onChange={(e) => setSettingsForm({ ...settingsForm, fromEmail: e.target.value })}
                  placeholder="sales@adorn.ae"
                  style={{ padding: '9px 12px', border: '1px solid var(--gray-300)', borderRadius: 8, fontSize: '.86rem' }}
                />
              </label>
            </div>
          </div>

          <label style={{ display: 'grid', gap: 5, fontSize: '.8rem', fontWeight: 700, color: 'var(--gray-700)' }}>
            Optional Notification Webhook URL (Slack / Zapier / External Automation)
            <input
              type="url"
              value={settingsForm.notifyWebhookUrl}
              onChange={(e) => setSettingsForm({ ...settingsForm, notifyWebhookUrl: e.target.value })}
              placeholder="https://hooks.example.com/..."
              style={{ padding: '9px 12px', border: '1px solid var(--gray-300)', borderRadius: 8, fontSize: '.86rem' }}
            />
          </label>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', paddingTop: 6 }}>
            <button type="submit" className="btn btn-primary" disabled={savingSettings}>
              {savingSettings ? 'Saving Settings...' : 'Save Settings'}
            </button>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginLeft: 'auto', flexWrap: 'wrap' }}>
              <input
                type="email"
                value={testEmailTo}
                onChange={(e) => setTestEmailTo(e.target.value)}
                placeholder="Test email recipient"
                style={{ padding: '8px 10px', border: '1px solid var(--gray-300)', borderRadius: 8, fontSize: '.82rem' }}
              />
              <button
                type="button"
                className="btn btn-outline"
                disabled={sendingTestEmail}
                onClick={handleSendTestEmail}
                style={{ padding: '8px 14px', fontSize: '.82rem' }}
              >
                <i className="fas fa-paper-plane"></i> {sendingTestEmail ? 'Sending...' : 'Send Test Email'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* SPECIAL OFFERS MANAGER */}
      {adminSection === 'offers' && (
        <div style={{ display: 'grid', gap: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
            <div>
              <h3 style={{ margin: '0 0 4px', fontSize: '1.05rem', color: 'var(--gray-900)' }}>
                Scan &amp; Claim Special Offers List
              </h3>
              <p style={{ margin: 0, fontSize: '.82rem', color: 'var(--gray-500)' }}>
                Manage the purchase-value offers shown when customers scan any reseller QR code or visit the Customer Offer Portal.
              </p>
            </div>
            <button type="button" className="btn btn-primary" onClick={openNewOffer}>
              <i className="fas fa-plus"></i> Add Special Offer
            </button>
          </div>

          <div className="table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th scope="col">Order</th>
                  <th scope="col">Spend Threshold</th>
                  <th scope="col">Offer Title &amp; Details</th>
                  <th scope="col">Badge / Value</th>
                  <th scope="col">Product Image</th>
                  <th scope="col">Status</th>
                  <th scope="col" className="actions-col">Actions</th>
                </tr>
              </thead>
              <tbody>
                {offersLoading ? (
                  <tr>
                    <td colSpan="7" style={{ textAlign: 'center', padding: 26, color: 'var(--gray-500)' }}>
                      Loading special offers...
                    </td>
                  </tr>
                ) : offersList.length === 0 ? (
                  <tr>
                    <td colSpan="7" style={{ textAlign: 'center', padding: 30, color: 'var(--gray-400)' }}>
                      No special offers configured yet. Click &ldquo;Add Special Offer&rdquo; to create your first offer.
                    </td>
                  </tr>
                ) : (
                  offersList.map((o, idx) => (
                    <tr key={o.id}>
                      <td>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                          <strong style={{ minWidth: 20 }}>#{o.sortOrder || idx + 1}</strong>
                          <button
                            type="button"
                            className="btn-sm"
                            disabled={idx === 0}
                            onClick={() => handleMoveOffer(idx, -1)}
                            title="Move Up"
                            style={{ padding: '2px 6px', fontSize: '.7rem' }}
                          >
                            <i className="fas fa-arrow-up"></i>
                          </button>
                          <button
                            type="button"
                            className="btn-sm"
                            disabled={idx === offersList.length - 1}
                            onClick={() => handleMoveOffer(idx, 1)}
                            title="Move Down"
                            style={{ padding: '2px 6px', fontSize: '.7rem' }}
                          >
                            <i className="fas fa-arrow-down"></i>
                          </button>
                        </div>
                      </td>
                      <td>
                        <strong style={{ color: 'var(--purple)' }}>{o.spendLabel}</strong>
                        <div style={{ fontSize: '.72rem', color: 'var(--gray-500)' }}>
                          Numeric: {o.spendAed ?? 0} AED
                        </div>
                      </td>
                      <td>
                        <strong>{o.title}</strong>
                      </td>
                      <td style={{ fontSize: '.78rem' }}>
                        {o.badgeValue ? (
                          <span style={{ padding: '3px 8px', borderRadius: 6, background: '#ede9fe', color: '#4c1d95', fontWeight: 700 }}>
                            {o.badgeValue}
                          </span>
                        ) : (
                          <span style={{ color: 'var(--gray-400)' }}>—</span>
                        )}
                      </td>
                      <td>
                        {o.imageUrl ? (
                          <img
                            src={imgUrl(o.imageUrl)}
                            alt={o.title}
                            style={{ maxHeight: 42, maxWidth: 92, objectFit: 'contain', borderRadius: 6, border: '1px solid var(--gray-200)', background: '#fff', padding: 3 }}
                          />
                        ) : (
                          <span style={{ fontSize: '.74rem', color: 'var(--gray-400)' }}>No image</span>
                        )}
                      </td>
                      <td>
                        <button
                          type="button"
                          className="btn-sm"
                          onClick={() => handleToggleOfferActive(o)}
                          style={{
                            background: o.active === false ? '#fee2e2' : '#dcfce7',
                            color: o.active === false ? '#991b1b' : '#166534',
                            border: 'none',
                            fontWeight: 700,
                            padding: '4px 10px',
                          }}
                        >
                          {o.active === false ? 'Hidden' : 'Active'}
                        </button>
                      </td>
                      <td className="actions-col">
                        <button
                          type="button"
                          className="btn-sm edit"
                          title="Edit Special Offer"
                          onClick={() => openEditOffer(o)}
                        >
                          <i className="fas fa-pen"></i>
                        </button>
                        <button
                          type="button"
                          className="btn-sm delete"
                          title="Delete Special Offer"
                          onClick={() => handleDeleteOffer(o)}
                        >
                          <i className="fas fa-trash"></i>
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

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
                    Reseller Logo (Shown prominently on Scan &amp; Claim &amp; QR Card)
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

                <div className="full" style={{ marginTop: 6, padding: 14, borderRadius: 12, background: '#f5f3ff', border: '1px solid #ddd6fe', display: 'grid', gap: 10 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                    <span style={{ fontSize: '.8rem', fontWeight: 800, color: '#4c1d95' }}>
                      <i className="fas fa-lock" style={{ marginRight: 6 }}></i>
                      Dedicated Reseller Portal Login (Restricted to this Store Only)
                    </span>
                    <button
                      type="button"
                      className="btn btn-outline"
                      style={{ padding: '4px 10px', fontSize: '.74rem' }}
                      onClick={generatePortalCreds}
                    >
                      <i className="fas fa-magic"></i> Auto-Fill Username &amp; Password
                    </button>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 10 }}>
                    <label style={{ margin: 0 }}>
                      Portal Username
                      <input
                        value={form.portalUsername || ''}
                        onChange={(e) => setForm({ ...form, portalUsername: e.target.value.toLowerCase().replace(/\s+/g, '') })}
                        placeholder="e.g. gulftech"
                        autoComplete="off"
                      />
                    </label>
                    <label style={{ margin: 0 }}>
                      {editingId ? 'New Portal Password (leave blank to keep existing)' : 'Portal Password (min 4 chars)'}
                      <input
                        type="text"
                        value={form.portalPassword || ''}
                        onChange={(e) => setForm({ ...form, portalPassword: e.target.value })}
                        placeholder={editingId ? 'Enter new password to reset' : 'e.g. RSL-8X4M2K'}
                        autoComplete="new-password"
                      />
                    </label>
                  </div>
                </div>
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
                ? 'Scan QR to open Scan & Claim offers and generate an instant unique redemption code'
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
                Scan &amp; Claim QR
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
                  Test Scan &amp; Claim Wizard in Browser &rarr;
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

      {/* Add / Edit Special Offer Modal */}
      {showOfferModal && (
        <div className="modal-overlay" onClick={() => setShowOfferModal(false)}>
          <div className="modal modal-wide" onClick={(e) => e.stopPropagation()}>
            <h3>{editingOfferId ? 'Edit Special Offer' : 'Add New Special Offer'}</h3>
            <form onSubmit={handleSaveOffer}>
              <div className="modal-grid">
                <label>
                  Spend Amount (AED) *
                  <input
                    type="number"
                    min="0"
                    step="any"
                    required
                    value={offerForm.spendAed}
                    onChange={(e) => {
                      const val = e.target.value;
                      const num = Number(val);
                      const autoLabel = Number.isFinite(num) ? `AED ${num.toLocaleString('en-US')}` : offerForm.spendLabel;
                      setOfferForm((prev) => ({
                        ...prev,
                        spendAed: val,
                        spendLabel: prev.spendLabel === `AED ${Number(prev.spendAed || 0).toLocaleString('en-US')}` || !prev.spendLabel
                          ? autoLabel
                          : prev.spendLabel,
                      }));
                    }}
                    placeholder="e.g. 500"
                  />
                </label>

                <label>
                  Spend Display Label *
                  <input
                    required
                    value={offerForm.spendLabel}
                    onChange={(e) => setOfferForm({ ...offerForm, spendLabel: e.target.value })}
                    placeholder="e.g. AED 500"
                  />
                </label>

                <label className="full">
                  Offer Title / Reward Description *
                  <input
                    required
                    value={offerForm.title}
                    onChange={(e) => setOfferForm({ ...offerForm, title: e.target.value })}
                    placeholder="e.g. Get 2 HDMI Cables"
                  />
                </label>

                <label>
                  Badge Value (Optional)
                  <input
                    value={offerForm.badgeValue}
                    onChange={(e) => setOfferForm({ ...offerForm, badgeValue: e.target.value })}
                    placeholder="e.g. AED 100 Value or Free Gift"
                  />
                </label>

                <label>
                  Display Order
                  <input
                    type="number"
                    min="1"
                    value={offerForm.sortOrder}
                    onChange={(e) => setOfferForm({ ...offerForm, sortOrder: e.target.value })}
                  />
                </label>

                <label>
                  Status
                  <select
                    value={offerForm.active ? 'active' : 'hidden'}
                    onChange={(e) => setOfferForm({ ...offerForm, active: e.target.value === 'active' })}
                  >
                    <option value="active">Active (Visible to Customers)</option>
                    <option value="hidden">Hidden (Inactive)</option>
                  </select>
                </label>

                <div className="full" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <span style={{ fontSize: '.78rem', fontWeight: 600, color: 'var(--gray-700)' }}>
                    Product Image (Displayed on Offer Card)
                  </span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                    {offerForm.imageUrl && (
                      <img
                        src={imgUrl(offerForm.imageUrl)}
                        alt={offerForm.title || 'Product preview'}
                        style={{ height: 48, width: 64, objectFit: 'contain', borderRadius: 8, border: '1px solid var(--gray-200)', background: '#fff', padding: 3 }}
                      />
                    )}
                    <input
                      value={offerForm.imageUrl}
                      onChange={(e) => setOfferForm({ ...offerForm, imageUrl: e.target.value })}
                      placeholder="Paste product image URL or upload ->"
                      style={{ flex: '1 1 240px', padding: '8px 10px', border: '1.5px solid var(--gray-200)', borderRadius: 6, fontSize: '.82rem' }}
                    />
                    <label className="btn btn-outline" style={{ margin: 0, padding: '7px 14px', fontSize: '.78rem', cursor: 'pointer', flexDirection: 'row', alignItems: 'center' }}>
                      <i className="fas fa-upload"></i> {uploadingOfferImg ? 'Uploading...' : 'Upload Image'}
                      <input
                        type="file"
                        accept="image/*"
                        style={{ display: 'none' }}
                        onChange={(e) => handleOfferImgUpload(e.target.files?.[0])}
                      />
                    </label>
                    {offerForm.imageUrl && (
                      <button
                        type="button"
                        className="btn-sm delete"
                        onClick={() => setOfferForm({ ...offerForm, imageUrl: '' })}
                        title="Remove product image"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                </div>
              </div>
              <div className="modal-actions">
                <button type="button" className="btn btn-outline" onClick={() => setShowOfferModal(false)} disabled={savingOffer}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={savingOffer}>
                  <i className="fas fa-save"></i> {savingOffer ? 'Saving...' : editingOfferId ? 'Update Offer' : 'Save Special Offer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
