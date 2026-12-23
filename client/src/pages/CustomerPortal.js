import React, { useState, useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  customerPortalLogin,
  fetchCustomerPortalMe,
  redeemCustomerPortalPoints,
  imgUrl,
} from '../api';
import { SEO } from '../components/SEO';
import './CustomerPortal.css';

const CUSTOMER_TOKEN_KEY = 'adorn_customer_token';
const ADORN_LOGO = 'https://adorn.ae/wp-content/uploads/2026/04/Adorn_Logo_Print_RGB-01.jpg';

function formatDate(iso) {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleDateString('en-AE', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return String(iso).slice(0, 10);
  }
}

export default function CustomerPortal() {
  const [token, setToken] = useState(() => localStorage.getItem(CUSTOMER_TOKEN_KEY) || '');
  const [checking, setChecking] = useState(Boolean(localStorage.getItem(CUSTOMER_TOKEN_KEY)));

  // Login state
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [loginBusy, setLoginBusy] = useState(false);
  const [loginErr, setLoginErr] = useState('');

  // Portal state
  const [portal, setPortal] = useState(null);
  const [activeTab, setActiveTab] = useState('all'); // 'all' | 'invoices' | 'vouchers' | 'offers'
  const [filterReseller, setFilterReseller] = useState('all');
  const [searchInv, setSearchInv] = useState('');
  const [previewInvoice, setPreviewInvoice] = useState(null);
  const [copiedVoucher, setCopiedVoucher] = useState('');

  // Redeem panel
  const [redeemStoreId, setRedeemStoreId] = useState('');
  const [redeemPts, setRedeemPts] = useState('');
  const [redeemNote, setRedeemNote] = useState('');
  const [redeemBusy, setRedeemBusy] = useState(false);
  const [redeemMsg, setRedeemMsg] = useState({ type: '', text: '' });

  const applyPortalResponse = (res) => {
    setPortal(res);
    const wallets = res?.resellerWallets || [];
    const firstWithPts = wallets.find((w) => w.pointsBalance > 0) || wallets[0];
    setRedeemStoreId((prev) => {
      if (prev && wallets.some((w) => w.resellerId === prev)) return prev;
      return firstWithPts ? firstWithPts.resellerId : '';
    });
  };

  useEffect(() => {
    const saved = localStorage.getItem(CUSTOMER_TOKEN_KEY);
    if (!saved) {
      setChecking(false);
      return;
    }
    let active = true;
    fetchCustomerPortalMe(saved)
      .then((res) => {
        if (!active) return;
        if (res && res.customer) {
          setToken(saved);
          applyPortalResponse(res);
        } else {
          localStorage.removeItem(CUSTOMER_TOKEN_KEY);
          setToken('');
        }
      })
      .catch(() => {
        localStorage.removeItem(CUSTOMER_TOKEN_KEY);
        if (active) setToken('');
      })
      .finally(() => {
        if (active) setChecking(false);
      });
    return () => { active = false; };
  }, []);

  const handleLogin = async (e) => {
    e.preventDefault();
    setLoginErr('');
    if (!username.trim() || !password) {
      setLoginErr('Please enter your ADORN username (or email) and password.');
      return;
    }
    setLoginBusy(true);
    try {
      const res = await customerPortalLogin(username.trim(), password);
      if (res && res.ok && res.token) {
        localStorage.setItem(CUSTOMER_TOKEN_KEY, res.token);
        setToken(res.token);
        applyPortalResponse(res);
        setPassword('');
      }
    } catch (err) {
      setLoginErr(err.message || 'Invalid username or password.');
    } finally {
      setLoginBusy(false);
    }
  };

  const handleLogout = () => {
    localStorage.removeItem(CUSTOMER_TOKEN_KEY);
    setToken('');
    setPortal(null);
    setPreviewInvoice(null);
    setRedeemMsg({ type: '', text: '' });
  };

  const selectedWallet = useMemo(() => {
    if (!portal?.resellerWallets) return null;
    return portal.resellerWallets.find((w) => w.resellerId === redeemStoreId) || null;
  }, [portal, redeemStoreId]);

  const handleRedeem = async (e) => {
    e.preventDefault();
    setRedeemMsg({ type: '', text: '' });
    if (!selectedWallet) {
      setRedeemMsg({ type: 'error', text: 'Select a reseller store first.' });
      return;
    }
    const pts = parseInt(redeemPts, 10);
    if (!pts || pts <= 0) {
      setRedeemMsg({ type: 'error', text: 'Enter valid points to redeem.' });
      return;
    }
    if (pts > selectedWallet.pointsBalance) {
      setRedeemMsg({
        type: 'error',
        text: `Available balance at ${selectedWallet.resellerName} is ${selectedWallet.pointsBalance} pts.`,
      });
      return;
    }

    setRedeemBusy(true);
    try {
      const res = await redeemCustomerPortalPoints(token, {
        resellerId: selectedWallet.resellerId,
        points: pts,
        rewardLabel: redeemNote.trim() || `Redeem ${pts} pts at ${selectedWallet.resellerName}`,
      });
      if (res && res.ok) {
        applyPortalResponse(res);
        setRedeemPts('');
        setRedeemNote('');
        setRedeemMsg({
          type: 'success',
          text: `Voucher ${res.redemption?.voucherCode} created! Present it at ${selectedWallet.resellerName} anytime.`,
        });
      }
    } catch (err) {
      setRedeemMsg({ type: 'error', text: err.message || 'Redemption failed.' });
    } finally {
      setRedeemBusy(false);
    }
  };

  const copyVoucherCode = async (code) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedVoucher(code);
      setTimeout(() => setCopiedVoucher(''), 1800);
    } catch {}
  };

  const filteredInvoices = useMemo(() => {
    const list = portal?.invoices || [];
    return list.filter((inv) => {
      if (filterReseller !== 'all' && inv.resellerId !== filterReseller) return false;
      if (searchInv.trim()) {
        const q = searchInv.trim().toLowerCase();
        const hay = `${inv.invoiceNumber} ${inv.resellerName} ${inv.selectedOfferLabel} ${inv.invoiceFileName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [portal, filterReseller, searchInv]);

  const filteredRedemptions = useMemo(() => {
    const list = portal?.redemptions || [];
    if (filterReseller === 'all') return list;
    return list.filter((r) => r.resellerId === filterReseller);
  }, [portal, filterReseller]);

  const isPdfUrl = (url, name) =>
    String(url || name || '').toLowerCase().includes('.pdf');

  const showWallets = activeTab === 'all';
  const showInvoices = activeTab === 'all' || activeTab === 'invoices';
  const showRedeemVouchers = activeTab === 'all' || activeTab === 'vouchers';
  const showOffers = activeTab === 'offers';

  return (
    <div className="cp-page">
      <SEO
        title="Customer Loyalty Portal — Check Points & Uploaded Invoices | ADORN"
        description="Sign in with your ADORN customer credentials to check loyalty points earned, preview uploaded invoices, and redeem vouchers at your ADORN reseller."
        url="/customer-portal"
      />

      <div className="cp-hero">
        <div className="cp-hero-glow" aria-hidden="true" />
        <div className="container cp-hero-inner">
          <span className="cp-badge">
            <i className="fas fa-crown" aria-hidden="true"></i> ADORN Scan-to-Win &amp; Loyalty
          </span>
          <h1>Customer Loyalty Portal</h1>
          <p>
            Track points earned at every ADORN reseller store, preview previously uploaded invoices, and generate instant redemption vouchers.
          </p>
        </div>
        <div className="cp-hero-wave" aria-hidden="true" />
      </div>

      <div className="container cp-body">
        {checking ? (
          <div className="cp-state-card" role="status">
            <div className="cp-spinner" aria-hidden="true"></div>
            <p>Loading your ADORN loyalty account...</p>
          </div>
        ) : !portal ? (
          <div className="cp-login-shell">
            <div className="cp-login-showcase">
              <div className="cp-showcase-logo">
                <img src={ADORN_LOGO} alt="ADORN" />
              </div>
              <span className="cp-showcase-tag">Scan-to-Win Member Hub</span>
              <h2>Your Rewards &amp; Invoices in One Place</h2>
              <p>
                Log in anytime with the username &amp; password generated after scanning an authorized ADORN reseller QR code.
              </p>

              <ul className="cp-perks-list">
                <li>
                  <span className="cp-perk-ico"><i className="fas fa-coins" aria-hidden="true"></i></span>
                  <div>
                    <strong>Check Store Point Balances</strong>
                    <span>See earned &amp; remaining points per reseller store.</span>
                  </div>
                </li>
                <li>
                  <span className="cp-perk-ico"><i className="fas fa-file-invoice" aria-hidden="true"></i></span>
                  <div>
                    <strong>Preview Uploaded Invoices</strong>
                    <span>Inspect receipts &amp; points credited for past purchases.</span>
                  </div>
                </li>
                <li>
                  <span className="cp-perk-ico"><i className="fas fa-ticket-alt" aria-hidden="true"></i></span>
                  <div>
                    <strong>Redeem Store Vouchers Anytime</strong>
                    <span>Claim rewards exclusively at the store you bought from.</span>
                  </div>
                </li>
              </ul>

              <div className="cp-showcase-foot">
                <i className="fas fa-qrcode" aria-hidden="true"></i>
                <span>
                  New customer? <Link to="/reseller">Verify a reseller code</Link> or scan any reseller QR badge to register.
                </span>
              </div>
            </div>

            <div className="cp-login-panel">
              <div className="cp-login-head">
                <span className="cp-lock-icon" aria-hidden="true">
                  <i className="fas fa-user-shield"></i>
                </span>
                <h2>Customer Sign In</h2>
                <p>Access your ADORN points wallet and uploaded invoices</p>
              </div>

              {loginErr && (
                <div className="cp-alert is-err" role="alert">
                  <i className="fas fa-exclamation-circle" aria-hidden="true"></i> {loginErr}
                </div>
              )}

              <form onSubmit={handleLogin} className="cp-login-form">
                <div className="cp-field">
                  <label htmlFor="cp-user">Username or Email Address</label>
                  <div className="cp-inp-icon-wrap">
                    <i className="far fa-user" aria-hidden="true"></i>
                    <input
                      id="cp-user"
                      type="text"
                      autoComplete="username"
                      placeholder="e.g. ahmed4821 or you@company.com"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      required
                    />
                  </div>
                </div>

                <div className="cp-field">
                  <label htmlFor="cp-pass">Password</label>
                  <div className="cp-pwd-wrap">
                    <i className="fas fa-lock cp-pwd-lock" aria-hidden="true"></i>
                    <input
                      id="cp-pass"
                      type={showPwd ? 'text' : 'password'}
                      autoComplete="current-password"
                      placeholder="e.g. ADR-7K4M9"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                    />
                    <button
                      type="button"
                      className="cp-eye-btn"
                      onClick={() => setShowPwd((v) => !v)}
                      aria-label={showPwd ? 'Hide password' : 'Show password'}
                    >
                      <i className={`fas fa-${showPwd ? 'eye-slash' : 'eye'}`} aria-hidden="true"></i>
                    </button>
                  </div>
                </div>

                <button type="submit" className="cp-primary-btn" disabled={loginBusy}>
                  {loginBusy ? 'Signing In...' : <>Sign In to My Wallet <i className="fas fa-arrow-right" aria-hidden="true"></i></>}
                </button>
              </form>
            </div>
          </div>
        ) : (
          <div className="cp-dashboard">
            {/* VIP Member Pass Banner */}
            <section className="cp-vip-banner">
              <div className="cp-vip-left">
                <div className="cp-avatar" aria-hidden="true">
                  {(portal.customer.fullName || 'C').charAt(0).toUpperCase()}
                </div>
                <div>
                  <div className="cp-vip-chips">
                    <span className="cp-uname">@{portal.customer.username}</span>
                    <span className="cp-member-pill"><i className="fas fa-star" aria-hidden="true"></i> ADORN Member</span>
                  </div>
                  <h2>Welcome back, {portal.customer.fullName}</h2>
                  <div className="cp-user-meta">
                    <span><i className="fas fa-phone-alt" aria-hidden="true"></i> {portal.customer.contactNumber}</span>
                    <span><i className="fas fa-envelope" aria-hidden="true"></i> {portal.customer.email}</span>
                  </div>
                </div>
              </div>

              <div className="cp-stats-row">
                <div className="cp-stat is-bal">
                  <small>Available Points</small>
                  <strong>{portal.totalPointsBalance} <span>Pts</span></strong>
                </div>
                <div className="cp-stat is-earned">
                  <small>Total Earned</small>
                  <strong>+{portal.totalEarnedPoints}</strong>
                </div>
                <div className="cp-stat is-used">
                  <small>Total Redeemed</small>
                  <strong>{portal.totalRedeemedPoints}</strong>
                </div>
                <button type="button" className="cp-logout-btn" onClick={handleLogout}>
                  <i className="fas fa-sign-out-alt" aria-hidden="true"></i> Sign Out
                </button>
              </div>
            </section>

            {/* Segmented Tab Bar & Reseller Filter */}
            <div className="cp-controls-bar">
              <div className="cp-tabs" role="tablist" aria-label="Customer portal views">
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'all'}
                  className={`cp-tab-btn ${activeTab === 'all' ? 'is-active' : ''}`}
                  onClick={() => setActiveTab('all')}
                >
                  <i className="fas fa-th-large" aria-hidden="true"></i> Overview
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'invoices'}
                  className={`cp-tab-btn ${activeTab === 'invoices' ? 'is-active' : ''}`}
                  onClick={() => setActiveTab('invoices')}
                >
                  <i className="fas fa-file-invoice-dollar" aria-hidden="true"></i> Uploaded Invoices
                  <span className="cp-tab-count">{(portal.invoices || []).length}</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'vouchers'}
                  className={`cp-tab-btn ${activeTab === 'vouchers' ? 'is-active' : ''}`}
                  onClick={() => setActiveTab('vouchers')}
                >
                  <i className="fas fa-ticket-alt" aria-hidden="true"></i> Redeem &amp; Vouchers
                  <span className="cp-tab-count">{(portal.redemptions || []).length}</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'offers'}
                  className={`cp-tab-btn ${activeTab === 'offers' ? 'is-active' : ''}`}
                  onClick={() => setActiveTab('offers')}
                >
                  <i className="fas fa-gift" aria-hidden="true"></i> Special Offers
                </button>
              </div>

              {activeTab !== 'offers' && (
                <div className="cp-filter-bar">
                  <select
                    value={filterReseller}
                    onChange={(e) => setFilterReseller(e.target.value)}
                    aria-label="Filter by reseller store"
                  >
                    <option value="all">All Reseller Stores</option>
                    {(portal.resellerWallets || []).map((w) => (
                      <option key={w.resellerId} value={w.resellerId}>
                        {w.resellerName} ({w.resellerId})
                      </option>
                    ))}
                  </select>
                  <input
                    type="search"
                    value={searchInv}
                    onChange={(e) => setSearchInv(e.target.value)}
                    placeholder="Search invoice #, offer, store..."
                  />
                </div>
              )}
            </div>

            {/* Store-Scoped Reseller Wallets */}
            {showWallets && (
              <section className="cp-section">
                <div className="cp-sec-head">
                  <div>
                    <h3><i className="fas fa-store" aria-hidden="true"></i> Reseller Store Wallets</h3>
                    <p>Points earned from a reseller store can be redeemed exclusively at that same store anytime.</p>
                  </div>
                </div>

                <div className="cp-wallets-grid">
                  {(portal.resellerWallets || []).map((w) => {
                    const earnedPct = w.totalEarned > 0 ? Math.min(100, Math.round((w.pointsBalance / w.totalEarned) * 100)) : 0;
                    return (
                      <div key={w.resellerId} className={`cp-wallet-card ${redeemStoreId === w.resellerId ? 'is-selected' : ''}`}>
                        <div className="cp-wallet-top">
                          <div className="cp-wallet-brand">
                            {w.resellerLogo ? (
                              <img src={imgUrl(w.resellerLogo)} alt={w.resellerName} className="cp-w-logo" />
                            ) : (
                              <span className="cp-w-shield" aria-hidden="true"><i className="fas fa-store"></i></span>
                            )}
                            <div>
                              <strong>{w.resellerName}</strong>
                              <small>{w.resellerId}{w.resellerCity ? ` • ${w.resellerCity}` : ''}</small>
                            </div>
                          </div>
                          <span className="cp-w-pts">{w.pointsBalance} Pts</span>
                        </div>

                        <div className="cp-w-progress" aria-hidden="true">
                          <div style={{ width: `${earnedPct}%` }} />
                        </div>

                        <div className="cp-wallet-nums">
                          <span>Earned: <strong>+{w.totalEarned}</strong></span>
                          <span>Redeemed: <strong>{w.totalRedeemed}</strong></span>
                          <span>Invoices: <strong>{w.invoiceCount}</strong></span>
                        </div>

                        <div className="cp-wallet-btns">
                          <button
                            type="button"
                            className="cp-btn-sm is-primary"
                            onClick={() => {
                              setRedeemStoreId(w.resellerId);
                              setActiveTab('vouchers');
                            }}
                            disabled={w.pointsBalance <= 0}
                          >
                            Redeem Points
                          </button>
                          <Link to={`/reseller/${encodeURIComponent(w.resellerId)}`} className="cp-btn-sm">
                            Upload Invoice &rarr;
                          </Link>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Uploaded Invoices History + Preview */}
            {showInvoices && (
              <section className="cp-section">
                <div className="cp-sec-head">
                  <div>
                    <h3><i className="fas fa-file-invoice-dollar" aria-hidden="true"></i> Previously Uploaded Invoices ({filteredInvoices.length})</h3>
                    <p>Review purchase history, points earned, and preview uploaded invoice images or PDFs.</p>
                  </div>
                </div>

                {filteredInvoices.length === 0 ? (
                  <div className="cp-empty">
                    <i className="fas fa-file-upload" aria-hidden="true"></i>
                    <p>No uploaded invoices found for the current filter.</p>
                    {portal.resellerWallets?.[0] && (
                      <Link
                        to={`/reseller/${encodeURIComponent(portal.resellerWallets[0].resellerId)}`}
                        className="cp-btn-sm is-primary"
                        style={{ display: 'inline-flex', width: 'auto', flex: 'none', padding: '9px 18px' }}
                      >
                        Upload Your First Invoice &rarr;
                      </Link>
                    )}
                  </div>
                ) : (
                  <div className="cp-invoices-grid">
                    {filteredInvoices.map((inv) => {
                      const pdf = isPdfUrl(inv.invoiceUrl, inv.invoiceFileName);
                      return (
                        <article key={inv.id} className="cp-inv-card">
                          <button
                            type="button"
                            className="cp-inv-thumb-btn"
                            onClick={() => setPreviewInvoice(inv)}
                            aria-label={`Preview invoice ${inv.invoiceNumber || inv.id}`}
                          >
                            {pdf ? (
                              <div className="cp-inv-pdf-thumb">
                                <i className="fas fa-file-pdf" aria-hidden="true"></i>
                                <span>PDF Invoice</span>
                              </div>
                            ) : (
                              <img
                                src={imgUrl(inv.invoiceUrl)}
                                alt={`Invoice ${inv.invoiceNumber || inv.id}`}
                              />
                            )}
                            <span className="cp-thumb-hover">
                              <i className="fas fa-search-plus" aria-hidden="true"></i> Preview
                            </span>
                          </button>

                          <div className="cp-inv-card-body">
                            <div className="cp-inv-top-row">
                              <span className="cp-inv-store">{inv.resellerName}</span>
                              <span className="cp-pts-badge">+{inv.pointsEarned} pts</span>
                            </div>

                            <div className="cp-inv-num-row">
                              <strong>Invoice #{inv.invoiceNumber || 'N/A'}</strong>
                              <span className="cp-inv-amt">AED {inv.purchaseAmount}</span>
                            </div>

                            <p className="cp-inv-offer">{inv.selectedOfferLabel || 'Standard ADORN Purchase'}</p>

                            <div className="cp-inv-foot">
                              <small><i className="far fa-calendar-alt" aria-hidden="true"></i> {formatDate(inv.created_at)}</small>
                              <button
                                type="button"
                                className="cp-preview-btn"
                                onClick={() => setPreviewInvoice(inv)}
                              >
                                <i className="fas fa-eye" aria-hidden="true"></i> Preview
                              </button>
                            </div>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>
            )}

            {/* Redeem Points + Vouchers */}
            {showRedeemVouchers && (
              <section id="cp-redeem-section" className="cp-section cp-redeem-grid">
                <div className="cp-panel-box">
                  <h3><i className="fas fa-ticket-alt" aria-hidden="true"></i> Redeem Earned Points</h3>
                  <p>Select your reseller store and convert points into an instant store voucher.</p>

                  {redeemMsg.text && (
                    <div className={`cp-alert ${redeemMsg.type === 'error' ? 'is-err' : 'is-ok'}`} role="status">
                      {redeemMsg.text}
                    </div>
                  )}

                  <form onSubmit={handleRedeem} className="cp-redeem-form">
                    <label>
                      Reseller Store
                      <select
                        value={redeemStoreId}
                        onChange={(e) => setRedeemStoreId(e.target.value)}
                      >
                        {(portal.resellerWallets || []).map((w) => (
                          <option key={w.resellerId} value={w.resellerId}>
                            {w.resellerName} — {w.pointsBalance} pts available
                          </option>
                        ))}
                      </select>
                    </label>

                    {selectedWallet && selectedWallet.pointsBalance > 0 && (
                      <div className="cp-quick-pts">
                        {[10, 25, 50, 100].filter((p) => p <= selectedWallet.pointsBalance).map((p) => (
                          <button
                            key={p}
                            type="button"
                            onClick={() => setRedeemPts(String(p))}
                            className={String(p) === redeemPts ? 'is-on' : ''}
                          >
                            {p} Pts
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={() => setRedeemPts(String(selectedWallet.pointsBalance))}
                          className={String(selectedWallet.pointsBalance) === redeemPts ? 'is-on' : ''}
                        >
                          All ({selectedWallet.pointsBalance} Pts)
                        </button>
                      </div>
                    )}

                    <label>
                      Points to Redeem
                      <input
                        type="number"
                        min="1"
                        max={Math.max(1, selectedWallet?.pointsBalance || 0)}
                        placeholder="Enter points"
                        value={redeemPts}
                        onChange={(e) => setRedeemPts(e.target.value)}
                        disabled={!selectedWallet || selectedWallet.pointsBalance <= 0}
                      />
                    </label>

                    <label>
                      Reward / Discount Note (Optional)
                      <input
                        type="text"
                        placeholder="e.g. Discount on Cat6 cable order"
                        value={redeemNote}
                        onChange={(e) => setRedeemNote(e.target.value)}
                        disabled={!selectedWallet || selectedWallet.pointsBalance <= 0}
                      />
                    </label>

                    <button
                      type="submit"
                      className="cp-primary-btn"
                      disabled={redeemBusy || !selectedWallet || selectedWallet.pointsBalance <= 0}
                    >
                      {redeemBusy ? 'Processing...' : 'Redeem & Generate Voucher'}
                    </button>
                  </form>
                </div>

                <div className="cp-panel-box">
                  <h3><i className="fas fa-history" aria-hidden="true"></i> Store Vouchers ({filteredRedemptions.length})</h3>
                  <p>Present any Active Voucher code at the matching reseller store anytime.</p>

                  {filteredRedemptions.length === 0 ? (
                    <div className="cp-empty">
                      <i className="fas fa-ticket-alt" aria-hidden="true"></i>
                      <p>No points redeemed yet.</p>
                    </div>
                  ) : (
                    <div className="cp-vouchers-list">
                      {filteredRedemptions.map((rdm) => (
                        <div key={rdm.id} className="cp-voucher-ticket">
                          <div className="cp-ticket-left">
                            <div className="cp-ticket-code-row">
                              <code className="cp-v-code">{rdm.voucherCode}</code>
                              <button
                                type="button"
                                className="cp-copy-v-btn"
                                onClick={() => copyVoucherCode(rdm.voucherCode)}
                                aria-label={`Copy voucher ${rdm.voucherCode}`}
                              >
                                {copiedVoucher === rdm.voucherCode ? 'Copied' : 'Copy'}
                              </button>
                            </div>
                            <strong>{rdm.resellerName}</strong>
                            <span>{rdm.rewardLabel}</span>
                          </div>
                          <div className="cp-ticket-cut" aria-hidden="true" />
                          <div className="cp-v-right">
                            <span className="cp-v-pts">-{rdm.pointsRedeemed} pts</span>
                            <span className={`cp-v-st ${rdm.status === 'Redeemed at Store' ? 'is-used' : 'is-active'}`}>
                              {rdm.status}
                            </span>
                            <small>{formatDate(rdm.created_at)}</small>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </section>
            )}

            {/* Special Offers Tab */}
            {showOffers && (
              <section className="cp-section">
                <div className="cp-sec-head">
                  <div>
                    <h3><i className="fas fa-gift" aria-hidden="true"></i> Exclusive ADORN Purchase Offers</h3>
                    <p>Select your reseller store, upload your purchase invoice, and earn Loyalty Points on every spend tier.</p>
                  </div>
                </div>

                <div className="cp-offers-grid">
                  {(portal.offers || []).map((offer) => (
                    <div key={offer.id} className="cp-offer-tier-card">
                      <div className="cp-offer-tier-head">
                        <small>Spend</small>
                        <strong>{offer.spendLabel}</strong>
                      </div>
                      <div className="cp-offer-tier-body">
                        <strong>{offer.title}</strong>
                        <span className="cp-pts-badge">Earn +{offer.pointsBonus} Loyalty Pts</span>
                      </div>
                      {portal.resellerWallets?.[0] && (
                        <Link
                          to={`/reseller/${encodeURIComponent(portal.resellerWallets[0].resellerId)}`}
                          className="cp-btn-sm is-primary"
                          style={{ flex: 'none', padding: '9px 14px' }}
                        >
                          Upload Invoice &rarr;
                        </Link>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}
      </div>

      {/* Invoice Preview Modal */}
      {previewInvoice && (
        <div className="cp-modal-overlay" onClick={() => setPreviewInvoice(null)}>
          <div className="cp-modal" role="dialog" aria-modal="true" aria-labelledby="cp-inv-modal-title" onClick={(e) => e.stopPropagation()}>
            <div className="cp-modal-head">
              <div>
                <span className="cp-modal-eyebrow">
                  {previewInvoice.resellerName} • Invoice #{previewInvoice.invoiceNumber || 'N/A'}
                </span>
                <h3 id="cp-inv-modal-title">Uploaded Invoice Preview</h3>
              </div>
              <button
                type="button"
                className="cp-close-btn"
                onClick={() => setPreviewInvoice(null)}
                aria-label="Close invoice preview"
              >
                <i className="fas fa-times" aria-hidden="true"></i>
              </button>
            </div>

            <div className="cp-modal-meta">
              <span><strong>Amount:</strong> AED {previewInvoice.purchaseAmount}</span>
              <span><strong>Earned:</strong> +{previewInvoice.pointsEarned} pts</span>
              <span><strong>Date:</strong> {formatDate(previewInvoice.created_at)}</span>
              <span><strong>File:</strong> {previewInvoice.invoiceFileName || 'Invoice'}</span>
            </div>

            <div className="cp-preview-frame">
              {isPdfUrl(previewInvoice.invoiceUrl, previewInvoice.invoiceFileName) ? (
                <iframe
                  title={`Invoice ${previewInvoice.invoiceNumber || previewInvoice.id}`}
                  src={imgUrl(previewInvoice.invoiceUrl)}
                />
              ) : (
                <img
                  src={imgUrl(previewInvoice.invoiceUrl)}
                  alt={`Invoice ${previewInvoice.invoiceNumber || previewInvoice.id}`}
                />
              )}
            </div>

            <div className="cp-modal-actions">
              <a
                href={imgUrl(previewInvoice.invoiceUrl)}
                target="_blank"
                rel="noopener noreferrer"
                className="cp-btn-sm is-primary"
              >
                <i className="fas fa-external-link-alt" aria-hidden="true"></i> Open / Download File
              </a>
              <button type="button" className="cp-btn-sm" onClick={() => setPreviewInvoice(null)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
