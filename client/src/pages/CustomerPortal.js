import React, { useState, useEffect, useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  customerPortalLogin,
  fetchCustomerPortalMe,
  updateCustomerMarketingConsent,
  unsubscribeCustomerMarketing,
  imgUrl,
} from '../api';
import { SEO } from '../components/SEO';
import './CustomerPortal.css';

const CUSTOMER_TOKEN_KEY = 'adorn_customer_token';
const ADORN_LOGO = 'https://adorn.ae/wp-content/uploads/2026/04/Adorn_Logo_Print_RGB-01.jpg';

function formatDate(iso) {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleDateString('en-GB', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return String(iso).slice(0, 10);
  }
}

export default function CustomerPortal() {
  const [searchParams] = useSearchParams();
  const unsubTokenParam = searchParams.get('unsubscribe') || '';

  const [token, setToken] = useState(() => localStorage.getItem(CUSTOMER_TOKEN_KEY) || '');
  const [checking, setChecking] = useState(Boolean(localStorage.getItem(CUSTOMER_TOKEN_KEY)));

  // Login state
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [loginBusy, setLoginBusy] = useState(false);
  const [loginErr, setLoginErr] = useState('');

  // Public one-click Unsubscribe state (via URL token or email lookup)
  const [unsubEmail, setUnsubEmail] = useState('');
  const [unsubBusy, setUnsubBusy] = useState(false);
  const [unsubFeedback, setUnsubFeedback] = useState({ type: '', text: '' });

  // Portal state
  const [portal, setPortal] = useState(null);
  const [activeTab, setActiveTab] = useState('all'); // 'all' | 'codes' | 'preferences' | 'offers'
  const [filterReseller, setFilterReseller] = useState('all');
  const [searchCode, setSearchCode] = useState('');
  const [copiedCode, setCopiedCode] = useState('');
  const [consentBusy, setConsentBusy] = useState(false);
  const [consentMsg, setConsentMsg] = useState({ type: '', text: '' });

  // Handle ?unsubscribe=<token> link automatically
  useEffect(() => {
    if (!unsubTokenParam) return;
    setUnsubBusy(true);
    unsubscribeCustomerMarketing({ unsubscribeToken: unsubTokenParam })
      .then((res) => {
        setUnsubFeedback({
          type: 'success',
          text: res.message || 'You have been unsubscribed from future ADORN promotional communications.',
        });
      })
      .catch((err) => {
        setUnsubFeedback({
          type: 'error',
          text: err.message || 'Unsubscribe link could not be verified.',
        });
      })
      .finally(() => setUnsubBusy(false));
  }, [unsubTokenParam]);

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
          setPortal(res);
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
        setPortal(res);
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
    setConsentMsg({ type: '', text: '' });
  };

  const handleToggleConsent = async (optedIn) => {
    setConsentBusy(true);
    setConsentMsg({ type: '', text: '' });
    try {
      const res = await updateCustomerMarketingConsent(token, optedIn);
      setPortal(res);
      setConsentMsg({
        type: 'success',
        text: optedIn
          ? 'Subscribed to future ADORN promotional updates via email and WhatsApp.'
          : 'You have unsubscribed from future ADORN promotional updates.',
      });
    } catch (err) {
      setConsentMsg({ type: 'error', text: err.message || 'Could not update preference.' });
    } finally {
      setConsentBusy(false);
    }
  };

  const handlePublicUnsubscribe = async (e) => {
    e.preventDefault();
    const em = unsubEmail.trim();
    if (!em) {
      setUnsubFeedback({ type: 'error', text: 'Please enter your email address.' });
      return;
    }
    setUnsubBusy(true);
    setUnsubFeedback({ type: '', text: '' });
    try {
      const res = await unsubscribeCustomerMarketing({ email: em });
      setUnsubFeedback({
        type: 'success',
        text: res.message || `Unsubscribed ${em} from future ADORN offers and promotions.`,
      });
      setUnsubEmail('');
    } catch (err) {
      setUnsubFeedback({ type: 'error', text: err.message || 'No matching email record found.' });
    } finally {
      setUnsubBusy(false);
    }
  };

  const copyOfferCode = async (code) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(code);
      setTimeout(() => setCopiedCode(''), 1800);
    } catch {}
  };

  const allClaims = useMemo(() => portal?.claims || [], [portal]);
  const activeCount = useMemo(() => allClaims.filter((c) => c.effectiveStatus === 'Generated').length, [allClaims]);
  const redeemedCount = useMemo(() => allClaims.filter((c) => c.effectiveStatus === 'Redeemed').length, [allClaims]);

  const filteredClaims = useMemo(() => {
    return allClaims.filter((cl) => {
      if (filterReseller !== 'all' && cl.resellerId !== filterReseller) return false;
      if (searchCode.trim()) {
        const q = searchCode.trim().toLowerCase();
        const hay = `${cl.code} ${cl.resellerName} ${cl.offerTitle} ${cl.spendLabel}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allClaims, filterReseller, searchCode]);

  const showStores = activeTab === 'all';
  const showCodes = activeTab === 'all' || activeTab === 'codes';
  const showPrefs = activeTab === 'all' || activeTab === 'preferences';
  const showOffers = activeTab === 'offers';

  return (
    <div className="cp-page">
      <SEO
        title="Scan & Claim Customer Portal — My Offer Codes & Preferences | ADORN"
        description="Sign in to your ADORN Scan & Claim portal to view active redemption codes, expiry dates, and manage your marketing preferences."
        url="/customer-portal"
      />

      <div className="cp-hero">
        <div className="cp-hero-glow" aria-hidden="true" />
        <div className="container cp-hero-inner">
          <span className="cp-badge">
            <i className="fas fa-gift" aria-hidden="true"></i> ADORN Scan &amp; Claim Portal
          </span>
          <h1>Customer Offer Portal</h1>
          <p>
            Access your single-use Scan &amp; Claim redemption codes, check code validity dates, and manage promotional preferences anytime.
          </p>
        </div>
        <div className="cp-hero-wave" aria-hidden="true" />
      </div>

      <div className="container cp-body">
        {unsubFeedback.text && (
          <div className={`cp-alert ${unsubFeedback.type === 'error' ? 'is-err' : 'is-ok'}`} role="status" style={{ marginBottom: 18 }}>
            <i className={`fas ${unsubFeedback.type === 'error' ? 'fa-exclamation-circle' : 'fa-check-circle'}`} aria-hidden="true"></i>{' '}
            {unsubFeedback.text}
          </div>
        )}

        {checking ? (
          <div className="cp-state-card" role="status">
            <div className="cp-spinner" aria-hidden="true"></div>
            <p>Loading your ADORN Scan &amp; Claim account...</p>
          </div>
        ) : !portal ? (
          <div className="cp-login-shell">
            <div className="cp-login-showcase">
              <div className="cp-showcase-logo">
                <img src={ADORN_LOGO} alt="ADORN" />
              </div>
              <span className="cp-showcase-tag">ADORN Scan &amp; Claim Hub</span>
              <h2>Your Offer Redemption Codes in One Place</h2>
              <p>
                Log in anytime with the username &amp; password generated when claiming an offer via an authorized ADORN reseller QR code.
              </p>

              <ul className="cp-perks-list">
                <li>
                  <span className="cp-perk-ico"><i className="fas fa-ticket-alt" aria-hidden="true"></i></span>
                  <div>
                    <strong>View Unique Offer Codes</strong>
                    <span>Retrieve active single-use codes with expiry dates and store mapping.</span>
                  </div>
                </li>
                <li>
                  <span className="cp-perk-ico"><i className="fas fa-store" aria-hidden="true"></i></span>
                  <div>
                    <strong>Reseller-Specific Validation</strong>
                    <span>Redeem codes directly at the authorized store counter.</span>
                  </div>
                </li>
                <li>
                  <span className="cp-perk-ico"><i className="fas fa-bell-slash" aria-hidden="true"></i></span>
                  <div>
                    <strong>Control Promotional Updates</strong>
                    <span>Opt in or unsubscribe from future ADORN updates anytime.</span>
                  </div>
                </li>
              </ul>

              <div className="cp-showcase-foot">
                <i className="fas fa-qrcode" aria-hidden="true"></i>
                <span>
                  Have a reseller QR? <Link to="/reseller">Browse or verify an authorized reseller</Link> &middot;{' '}
                  Reseller staff? <Link to="/reseller-login">Reseller Partner Login</Link>
                </span>
              </div>
            </div>

            <div className="cp-login-panel">
              <div className="cp-login-head">
                <span className="cp-lock-icon" aria-hidden="true">
                  <i className="fas fa-user-shield"></i>
                </span>
                <h2>Customer Sign In</h2>
                <p>Access your claimed offer codes &amp; communication settings</p>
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
                      placeholder="Username or email"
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
                  {loginBusy ? 'Signing In...' : <>Sign In to My Codes <i className="fas fa-arrow-right" aria-hidden="true"></i></>}
                </button>
              </form>

              <hr style={{ margin: '22px 0 16px', border: 'none', borderTop: '1px solid #e2e8f0' }} />

              <form onSubmit={handlePublicUnsubscribe} style={{ display: 'grid', gap: 8 }}>
                <label htmlFor="cp-unsub-email" style={{ fontSize: '0.78rem', fontWeight: 700, color: '#475569' }}>
                  Quick Unsubscribe from Future Marketing Updates
                </label>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <input
                    id="cp-unsub-email"
                    type="email"
                    placeholder="Enter your email address"
                    value={unsubEmail}
                    onChange={(e) => setUnsubEmail(e.target.value)}
                    style={{
                      flex: 1,
                      minWidth: 180,
                      padding: '8px 12px',
                      borderRadius: 10,
                      border: '1.5px solid #cbd5e1',
                      font: 'inherit',
                      fontSize: '0.86rem',
                    }}
                  />
                  <button
                    type="submit"
                    className="cp-unsub-btn"
                    disabled={unsubBusy}
                  >
                    {unsubBusy ? 'Updating...' : 'Unsubscribe'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        ) : (
          <div className="cp-dashboard">
            {/* Member Pass Banner */}
            <section className="cp-vip-banner">
              <div className="cp-vip-left">
                <div className="cp-avatar" aria-hidden="true">
                  {(portal.customer.fullName || 'C').charAt(0).toUpperCase()}
                </div>
                <div>
                  <div className="cp-vip-chips">
                    <span className="cp-uname">@{portal.customer.username}</span>
                    <span className="cp-member-pill"><i className="fas fa-star" aria-hidden="true"></i> Scan &amp; Claim Member</span>
                  </div>
                  <h2>Welcome back, {portal.customer.fullName}</h2>
                  <div className="cp-user-meta">
                    <span><i className="fas fa-phone-alt" aria-hidden="true"></i> {portal.customer.whatsappNumber || portal.customer.contactNumber}</span>
                    <span><i className="fas fa-envelope" aria-hidden="true"></i> {portal.customer.email}</span>
                  </div>
                </div>
              </div>

              <div className="cp-stats-row">
                <div className="cp-stat is-bal">
                  <small>Active Codes</small>
                  <strong>{activeCount}</strong>
                </div>
                <div className="cp-stat is-earned">
                  <small>Redeemed</small>
                  <strong>{redeemedCount}</strong>
                </div>
                <div className="cp-stat is-used">
                  <small>Total Claimed</small>
                  <strong>{allClaims.length}</strong>
                </div>
                <button type="button" className="cp-logout-btn" onClick={handleLogout}>
                  <i className="fas fa-sign-out-alt" aria-hidden="true"></i> Sign Out
                </button>
              </div>
            </section>

            {/* Compact Tab Bar */}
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
                  aria-selected={activeTab === 'codes'}
                  className={`cp-tab-btn ${activeTab === 'codes' ? 'is-active' : ''}`}
                  onClick={() => setActiveTab('codes')}
                >
                  <i className="fas fa-ticket-alt" aria-hidden="true"></i> My Offer Codes
                  <span className="cp-tab-count">{allClaims.length}</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'preferences'}
                  className={`cp-tab-btn ${activeTab === 'preferences' ? 'is-active' : ''}`}
                  onClick={() => setActiveTab('preferences')}
                >
                  <i className="fas fa-sliders-h" aria-hidden="true"></i> Preferences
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

              {(activeTab === 'all' || activeTab === 'codes') && (
                <div className="cp-filter-bar">
                  <select
                    value={filterReseller}
                    onChange={(e) => setFilterReseller(e.target.value)}
                    aria-label="Filter by reseller store"
                  >
                    <option value="all">All Reseller Stores</option>
                    {(portal.resellerStores || []).map((w) => (
                      <option key={w.resellerId} value={w.resellerId}>
                        {w.resellerName} ({w.resellerId})
                      </option>
                    ))}
                  </select>
                  <input
                    type="search"
                    value={searchCode}
                    onChange={(e) => setSearchCode(e.target.value)}
                    placeholder="Search code or offer..."
                    aria-label="Search offer codes"
                  />
                </div>
              )}
            </div>

            {/* Reseller Stores Summary */}
            {showStores && (portal.resellerStores || []).length > 0 && (
              <section className="cp-section-card" aria-labelledby="cp-stores-h">
                <div className="cp-sec-head">
                  <h2 id="cp-stores-h"><i className="fas fa-store" aria-hidden="true"></i> Authorized Stores Where You Claimed Offers</h2>
                </div>
                <div className="cp-wallet-grid">
                  {(portal.resellerStores || []).map((st) => (
                    <article key={st.resellerId} className="cp-wallet-card">
                      <div className="cp-wcard-top">
                        <div className="cp-wcard-brand">
                          {st.resellerLogo ? (
                            <img src={imgUrl(st.resellerLogo)} alt={st.resellerName} />
                          ) : (
                            <span className="cp-wcard-ico"><i className="fas fa-store" aria-hidden="true"></i></span>
                          )}
                          <div>
                            <strong>{st.resellerName}</strong>
                            <small>{st.resellerId}{st.resellerCity ? ` • ${st.resellerCity}` : ''}</small>
                          </div>
                        </div>
                        <span className="cp-status-pill is-active">{st.activeClaims} Active</span>
                      </div>
                      <div className="cp-wcard-foot">
                        <span>{st.totalClaims} Claimed &middot; {st.redeemedClaims} Redeemed</span>
                        <Link to={`/reseller/${encodeURIComponent(st.resellerId)}`} className="cp-mini-link">
                          Visit Store Offers &rarr;
                        </Link>
                      </div>
                    </article>
                  ))}
                </div>
              </section>
            )}

            {/* Offer Redemption Codes Table */}
            {showCodes && (
              <section className="cp-section-card" aria-labelledby="cp-codes-h">
                <div className="cp-sec-head">
                  <h2 id="cp-codes-h"><i className="fas fa-ticket-alt" aria-hidden="true"></i> My Scan &amp; Claim Offer Codes</h2>
                  <span>{filteredClaims.length} code(s)</span>
                </div>

                {filteredClaims.length === 0 ? (
                  <div className="cp-empty">
                    <i className="fas fa-ticket-alt" aria-hidden="true"></i>
                    <p>No offer redemption codes found yet.</p>
                    <Link to="/reseller" className="cp-primary-btn" style={{ textDecoration: 'none', width: 'auto' }}>
                      Explore Authorized Resellers
                    </Link>
                  </div>
                ) : (
                  <div className="cp-table-wrap">
                    <table className="cp-table">
                      <thead>
                        <tr>
                          <th scope="col">Redemption Code</th>
                          <th scope="col">Reseller Store</th>
                          <th scope="col">Selected Offer</th>
                          <th scope="col">Generated Date</th>
                          <th scope="col">Valid Until</th>
                          <th scope="col">Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredClaims.map((cl) => (
                          <tr key={cl.id}>
                            <td>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                                <strong style={{ fontFamily: 'monospace', color: '#4c1d95', fontSize: '0.92rem' }}>
                                  {cl.code}
                                </strong>
                                <button
                                  type="button"
                                  className="cp-copy-btn"
                                  onClick={() => copyOfferCode(cl.code)}
                                >
                                  {copiedCode === cl.code ? 'Copied!' : 'Copy'}
                                </button>
                              </div>
                            </td>
                            <td>
                              <strong>{cl.resellerName}</strong>
                              <small style={{ display: 'block', color: '#64748b' }}>{cl.resellerId}</small>
                            </td>
                            <td>
                              <strong>{cl.spendLabel}</strong>
                              <small style={{ display: 'block', color: '#475569' }}>{cl.offerTitle}</small>
                            </td>
                            <td>{formatDate(cl.generatedAt)}</td>
                            <td>{formatDate(cl.expiresAt)}</td>
                            <td>
                              <span
                                className={`cp-status-pill ${
                                  cl.effectiveStatus === 'Redeemed'
                                    ? 'is-used'
                                    : cl.effectiveStatus === 'Expired'
                                    ? 'is-expired'
                                    : 'is-active'
                                }`}
                              >
                                {cl.effectiveStatus}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            )}

            {/* Marketing Consent & Unsubscribe Control */}
            {showPrefs && (
              <section className="cp-section-card" aria-labelledby="cp-prefs-h">
                <div className="cp-sec-head">
                  <h2 id="cp-prefs-h"><i className="fas fa-bell" aria-hidden="true"></i> Promotional Communication Preferences</h2>
                  <span className={`cp-status-pill ${portal.customer.marketingConsent ? 'is-active' : 'is-used'}`}>
                    {portal.customer.marketingConsent ? 'Opted In' : 'Not Subscribed'}
                  </span>
                </div>

                {consentMsg.text && (
                  <div className={`cp-alert ${consentMsg.type === 'error' ? 'is-err' : 'is-ok'}`} role="status">
                    {consentMsg.text}
                  </div>
                )}

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 16 }}>
                  <div style={{ maxWidth: 580 }}>
                    <strong style={{ display: 'block', color: '#1e1b4b', marginBottom: 4 }}>
                      Future ADORN Offers, Promotions &amp; New Products (Email &amp; WhatsApp)
                    </strong>
                    <p style={{ margin: 0, fontSize: '0.86rem', color: '#475569', lineHeight: 1.5 }}>
                      {portal.customer.marketingConsent
                        ? `You opted in on ${formatDate(portal.customer.marketingConsentAt)}. You can unsubscribe at any time below.`
                        : portal.customer.marketingUnsubscribedAt
                        ? `You unsubscribed on ${formatDate(portal.customer.marketingUnsubscribedAt)}. You will not receive future promotional updates unless you opt in again.`
                        : 'You are currently not subscribed to promotional updates from ADORN.'}
                    </p>
                  </div>

                  {portal.customer.marketingConsent ? (
                    <button
                      type="button"
                      className="cp-logout-btn"
                      style={{ background: '#fee2e2', color: '#991b1b', borderColor: '#fecaca' }}
                      disabled={consentBusy}
                      onClick={() => handleToggleConsent(false)}
                    >
                      <i className="fas fa-bell-slash" aria-hidden="true"></i>{' '}
                      {consentBusy ? 'Updating...' : 'Unsubscribe from Updates'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="cp-primary-btn"
                      style={{ width: 'auto' }}
                      disabled={consentBusy}
                      onClick={() => handleToggleConsent(true)}
                    >
                      <i className="fas fa-bell" aria-hidden="true"></i>{' '}
                      {consentBusy ? 'Updating...' : 'Opt In to Future Updates'}
                    </button>
                  )}
                </div>
              </section>
            )}

            {/* Special Offers Overview */}
            {showOffers && (
              <section className="cp-section-card" aria-labelledby="cp-offers-h">
                <div className="cp-sec-head">
                  <h2 id="cp-offers-h"><i className="fas fa-gift" aria-hidden="true"></i> ADORN Scan &amp; Claim Special Offers</h2>
                  <span>Valid across participating ADORN resellers</span>
                </div>
                <div className="cp-offers-grid">
                  {(portal.offers || []).map((o) => (
                    <div key={o.id} className="cp-offer-tile" style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 14, flexWrap: 'wrap' }}>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, flex: 1 }}>
                        <span className="cp-offer-spend">Spend {o.spendLabel}</span>
                        <strong>{o.title}</strong>
                        <small style={{ color: '#6d28d9', fontWeight: 700 }}>
                          Scan your reseller&apos;s QR code &rarr; Click GET OFFER
                        </small>
                      </div>
                      {o.imageUrl && (
                        <img
                          src={imgUrl(o.imageUrl)}
                          alt={o.title}
                          style={{ maxHeight: 58, maxWidth: 110, objectFit: 'contain', borderRadius: 8, background: '#fff', padding: 4, border: '1px solid #ddd6fe' }}
                        />
                      )}
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
