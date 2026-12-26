import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  resellerPortalLogin,
  fetchResellerPortalMe,
  verifyResellerPortalCode,
  redeemResellerPortalCode,
  imgUrl,
} from '../api';
import { SEO } from '../components/SEO';
import './ResellerVerify.css';

const RESELLER_TOKEN_KEY = 'adorn_reseller_portal_token';
const ADORN_LOGO = 'https://adorn.ae/wp-content/uploads/2026/04/Adorn_Logo_Print_RGB-01.jpg';

function formatDateTime(iso) {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return String(iso).slice(0, 16);
  }
}

export default function ResellerVerify() {
  const [token, setToken] = useState(() => localStorage.getItem(RESELLER_TOKEN_KEY) || '');
  const [checking, setChecking] = useState(Boolean(localStorage.getItem(RESELLER_TOKEN_KEY)));

  // Login form state
  const [loginUser, setLoginUser] = useState('');
  const [loginPass, setLoginPass] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [loginBusy, setLoginBusy] = useState(false);
  const [loginErr, setLoginErr] = useState('');

  // Authenticated reseller portal data (strictly scoped by signed token)
  const [portal, setPortal] = useState(null);
  const [filters, setFilters] = useState({ status: 'ALL', offerId: 'ALL', search: '' });
  const [claimsLoading, setClaimsLoading] = useState(false);

  // Code verification & redemption
  const [codeInput, setCodeInput] = useState('');
  const [repName, setRepName] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [redeeming, setRedeeming] = useState(false);
  const [lookupError, setLookupError] = useState('');
  const [lookupResult, setLookupResult] = useState(null);
  const [redeemSuccess, setRedeemSuccess] = useState('');

  const loadPortalData = useCallback(async (activeToken, activeFilters) => {
    if (!activeToken) return;
    setClaimsLoading(true);
    try {
      const res = await fetchResellerPortalMe(activeToken, activeFilters);
      if (res && res.ok && res.reseller) {
        setPortal(res);
      } else {
        localStorage.removeItem(RESELLER_TOKEN_KEY);
        setToken('');
        setPortal(null);
      }
    } catch {
      localStorage.removeItem(RESELLER_TOKEN_KEY);
      setToken('');
      setPortal(null);
    } finally {
      setClaimsLoading(false);
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    const saved = localStorage.getItem(RESELLER_TOKEN_KEY);
    if (!saved) {
      setChecking(false);
      return;
    }
    loadPortalData(saved, { status: 'ALL', offerId: 'ALL', search: '' });
  }, [loadPortalData]);

  const applyFilterChange = (patch) => {
    const next = { ...filters, ...patch };
    setFilters(next);
    if (token && portal) {
      loadPortalData(token, next);
    }
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    setLoginErr('');
    if (!loginUser.trim() || !loginPass) {
      setLoginErr('Please enter your Reseller Portal username and password.');
      return;
    }
    setLoginBusy(true);
    try {
      const res = await resellerPortalLogin(loginUser.trim(), loginPass);
      if (res && res.ok && res.token) {
        localStorage.setItem(RESELLER_TOKEN_KEY, res.token);
        setToken(res.token);
        setPortal(res);
        setLoginPass('');
        setLookupResult(null);
        setLookupError('');
        setRedeemSuccess('');
      }
    } catch (err) {
      setLoginErr(err.message || 'Invalid reseller portal credentials.');
    } finally {
      setLoginBusy(false);
    }
  };

  const handleLogout = () => {
    localStorage.removeItem(RESELLER_TOKEN_KEY);
    setToken('');
    setPortal(null);
    setLookupResult(null);
    setLookupError('');
    setRedeemSuccess('');
    setCodeInput('');
  };

  const handleVerifyCode = async (e) => {
    e.preventDefault();
    const targetCode = codeInput.trim().toUpperCase();
    if (!targetCode) {
      setLookupError('Please enter the customer’s unique redemption code.');
      setLookupResult(null);
      return;
    }
    setVerifying(true);
    setLookupError('');
    setRedeemSuccess('');
    try {
      const res = await verifyResellerPortalCode(token, targetCode);
      setLookupResult(res);
    } catch (err) {
      setLookupResult(null);
      setLookupError(err.message || 'Verification failed or restricted.');
    } finally {
      setVerifying(false);
    }
  };

  const handleRedeemClaim = async (targetCode, repLabel) => {
    const cleanCode = String(targetCode || '').trim().toUpperCase();
    if (!cleanCode) return;
    setRedeeming(true);
    setLookupError('');
    setRedeemSuccess('');
    try {
      const res = await redeemResellerPortalCode(token, {
        code: cleanCode,
        redeemedBy: repLabel || repName.trim() || portal?.reseller?.portalUsername || portal?.reseller?.name,
      });
      if (lookupResult?.claim?.code === cleanCode) {
        setLookupResult({
          ...res,
          valid: false,
          effectiveStatus: 'Redeemed',
        });
      }
      setRedeemSuccess(`Offer code ${res.claim.code} confirmed REDEEMED for ${portal?.reseller?.name}.`);
      await loadPortalData(token, filters);
    } catch (err) {
      setLookupError(err.message || 'Could not redeem offer code.');
    } finally {
      setRedeeming(false);
    }
  };

  const activeReseller = portal?.reseller || null;
  const rCode = activeReseller ? (activeReseller.code || activeReseller.id) : '';
  const summary = portal?.summary || { total: 0, generated: 0, redeemed: 0, expired: 0 };
  const verifiedClaim = lookupResult?.claim || null;
  const verifiedStatus = lookupResult?.effectiveStatus || verifiedClaim?.effectiveStatus || '';

  return (
    <div className="rv-page">
      <SEO
        title={activeReseller ? `${activeReseller.name} Partner Portal | ADORN` : 'Reseller Partner Portal Login | ADORN'}
        description="Restricted partner login for ADORN authorized resellers to verify and redeem Scan & Claim offers for their store."
        url="/reseller-login"
      />

      <div className="rv-hero">
        <div className="container">
          <div className="rv-brand-badge">
            <img src={ADORN_LOGO} alt="ADORN" className="rv-adorn-logo" />
            <span>Authorized Reseller Partner Portal</span>
          </div>
          <h1>
            {activeReseller ? `${activeReseller.name} — Partner Portal` : 'Reseller Partner Sign In'}
          </h1>
          <p>
            {activeReseller
              ? `Restricted store portal for ${activeReseller.name} (${rCode}). Verify & redeem codes exclusively for your store.`
              : 'Sign in with your dedicated ADORN reseller credentials. Each store can only access its own portal and offer codes.'}
          </p>
        </div>
      </div>

      <div className="container rv-container">
        {checking ? (
          <div className="rv-card" role="status" style={{ textAlign: 'center', padding: 42 }}>
            <p style={{ margin: 0, color: '#475569', fontWeight: 600 }}>Loading your reseller partner portal...</p>
          </div>
        ) : !activeReseller ? (
          <section className="rv-card rv-login-card" aria-labelledby="rv-login-heading">
            <div className="rv-login-lock" aria-hidden="true">
              <i className="fas fa-store-alt"></i>
            </div>
            <h2 id="rv-login-heading" className="rv-card-title" style={{ justifyContent: 'center', marginBottom: 6 }}>
              Reseller Portal Login
            </h2>
            <p className="rv-login-sub">
              Access is restricted per store. Ask your ADORN administrator if you need your reseller portal username and password.
            </p>

            {loginErr && (
              <div className="rv-alert is-error" role="alert" style={{ marginTop: 0, marginBottom: 16 }}>
                <i className="fas fa-exclamation-triangle" aria-hidden="true"></i>
                <div>
                  <strong>Sign In Failed</strong>
                  <span>{loginErr}</span>
                </div>
              </div>
            )}

            <form onSubmit={handleLogin} className="rv-form" style={{ display: 'grid', gap: 14 }}>
              <div className="rv-field">
                <label htmlFor="rv-login-user">Reseller Portal Username</label>
                <input
                  id="rv-login-user"
                  name="username"
                  type="text"
                  placeholder="e.g. gulftech"
                  value={loginUser}
                  onChange={(e) => setLoginUser(e.target.value)}
                  autoComplete="username"
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  required
                />
              </div>

              <div className="rv-field">
                <label htmlFor="rv-login-pass">Password</label>
                <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                  <input
                    id="rv-login-pass"
                    name="password"
                    type={showPwd ? 'text' : 'password'}
                    placeholder="Enter portal password"
                    value={loginPass}
                    onChange={(e) => setLoginPass(e.target.value)}
                    autoComplete="current-password"
                    required
                    style={{ width: '100%', paddingRight: 44 }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPwd((v) => !v)}
                    aria-label={showPwd ? 'Hide password' : 'Show password'}
                    style={{
                      position: 'absolute',
                      right: 8,
                      background: 'none',
                      border: 'none',
                      color: '#64748b',
                      cursor: 'pointer',
                      padding: 6,
                    }}
                  >
                    <i className={`fas fa-${showPwd ? 'eye-slash' : 'eye'}`} aria-hidden="true"></i>
                  </button>
                </div>
              </div>

              <button type="submit" className="rv-verify-btn" disabled={loginBusy} style={{ justifyContent: 'center', width: '100%' }}>
                {loginBusy ? 'Signing In...' : (
                  <>
                    <i className="fas fa-lock-open" aria-hidden="true"></i> Sign In to My Reseller Portal
                  </>
                )}
              </button>
            </form>

            <div className="rv-login-foot">
              <span>Are you a customer? <Link to="/customer-portal">Open Customer Offer Portal</Link></span>
            </div>
          </section>
        ) : (
          <div className="rv-dashboard-stack">
            {/* Scoped Reseller Identity & KPI Bar */}
            <section className="rv-card rv-store-banner">
              <div className="rv-store-banner-left">
                {activeReseller.logo ? (
                  <img
                    src={imgUrl(activeReseller.logo)}
                    alt={activeReseller.name}
                    className="rv-banner-logo"
                  />
                ) : (
                  <div className="rv-banner-monogram" aria-hidden="true">
                    <i className="fas fa-store"></i>
                  </div>
                )}
                <div>
                  <div className="rv-banner-chips">
                    <span className="rv-store-id">{rCode}</span>
                    <span className="rv-tier-chip">@{activeReseller.portalUsername}</span>
                    <span className="rv-tier-chip">{activeReseller.tier || 'Authorized Reseller'}</span>
                  </div>
                  <h2 style={{ margin: '4px 0 2px', fontSize: '1.25rem', color: '#1e1b4b' }}>
                    {activeReseller.name}
                  </h2>
                  <p style={{ margin: 0, fontSize: '0.82rem', color: '#64748b' }}>
                    Store-restricted portal &middot; Only Scan &amp; Claim codes issued for {activeReseller.name} can be viewed and redeemed here.
                  </p>
                </div>
              </div>

              <div className="rv-banner-actions">
                <Link
                  to={`/reseller/${encodeURIComponent(rCode)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rv-secondary-link"
                >
                  <i className="fas fa-qrcode" aria-hidden="true"></i> My Store QR Page
                </Link>
                <button type="button" className="rv-logout-btn" onClick={handleLogout}>
                  <i className="fas fa-sign-out-alt" aria-hidden="true"></i> Sign Out
                </button>
              </div>
            </section>

            {/* KPIs strictly for this reseller */}
            <div className="rv-kpi-row">
              <div className="rv-kpi">
                <small>Total Store Claims</small>
                <strong>{summary.total}</strong>
              </div>
              <div className="rv-kpi is-active">
                <small>Active (Pending)</small>
                <strong>{summary.generated}</strong>
              </div>
              <div className="rv-kpi is-redeemed">
                <small>Redeemed</small>
                <strong>{summary.redeemed}</strong>
              </div>
              <div className="rv-kpi is-expired">
                <small>Expired</small>
                <strong>{summary.expired}</strong>
              </div>
            </div>

            {/* Verify & Redeem Section (Locked to this store) */}
            <section className="rv-card" aria-labelledby="rv-verify-heading">
              <h2 id="rv-verify-heading" className="rv-card-title">
                <i className="fas fa-shield-alt" aria-hidden="true"></i> Verify &amp; Redeem Code at {activeReseller.name}
              </h2>

              <form onSubmit={handleVerifyCode} className="rv-verify-inline" noValidate>
                <div className="rv-field" style={{ flex: 1 }}>
                  <label htmlFor="rv-code-input">
                    Customer Unique Redemption Code <span className="rv-req" aria-hidden="true">*</span>
                  </label>
                  <input
                    id="rv-code-input"
                    name="code"
                    type="text"
                    placeholder={`e.g. CLM-${rCode.replace(/[^A-Za-z0-9]/g, '')}-XXXXXX`}
                    value={codeInput}
                    onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
                    autoCorrect="off"
                    autoCapitalize="characters"
                    spellCheck={false}
                    required
                  />
                </div>
                <button type="submit" className="rv-verify-btn" disabled={verifying}>
                  {verifying ? 'Checking...' : (
                    <>
                      <i className="fas fa-search" aria-hidden="true"></i> Verify Code
                    </>
                  )}
                </button>
              </form>

              {lookupError && (
                <div className="rv-alert is-error" role="alert">
                  <i className="fas fa-ban" aria-hidden="true"></i>
                  <div>
                    <strong>Verification Restricted / Invalid</strong>
                    <span>{lookupError}</span>
                  </div>
                </div>
              )}

              {redeemSuccess && (
                <div className="rv-alert is-success" role="status">
                  <i className="fas fa-check-circle" aria-hidden="true"></i>
                  <div>
                    <strong>Redemption Confirmed</strong>
                    <span>{redeemSuccess}</span>
                  </div>
                </div>
              )}

              {verifiedClaim && (
                <div className={`rv-result-panel is-${verifiedStatus.toLowerCase()}`}>
                  <div className="rv-result-top">
                    <div className="rv-store-lockup">
                      <div>
                        <span className="rv-store-id">{verifiedClaim.resellerId}</span>
                        <h3>{verifiedClaim.resellerName}</h3>
                      </div>
                    </div>
                    <span className={`rv-status-badge is-${verifiedStatus.toLowerCase()}`}>
                      {verifiedStatus === 'Generated' && <><i className="fas fa-check-circle" aria-hidden="true"></i> Valid &amp; Active</>}
                      {verifiedStatus === 'Redeemed' && <><i className="fas fa-check-double" aria-hidden="true"></i> Redeemed</>}
                      {verifiedStatus === 'Expired' && <><i className="fas fa-hourglass-end" aria-hidden="true"></i> Expired</>}
                    </span>
                  </div>

                  <div className="rv-offer-highlight">
                    <small>Selected ADORN Offer</small>
                    <strong>{verifiedClaim.spendLabel} — {verifiedClaim.offerTitle}</strong>
                    <span className="rv-code-chip">{verifiedClaim.code}</span>
                  </div>

                  <div className="rv-details-grid">
                    <div>
                      <small>Customer Name</small>
                      <strong>{verifiedClaim.customerName}</strong>
                    </div>
                    <div>
                      <small>WhatsApp / Mobile</small>
                      <strong>{verifiedClaim.customerMobile}</strong>
                    </div>
                    <div>
                      <small>Email Address</small>
                      <strong>{verifiedClaim.customerEmail}</strong>
                    </div>
                    <div>
                      <small>Generated Date</small>
                      <strong>{formatDateTime(verifiedClaim.generatedAt)}</strong>
                    </div>
                    <div>
                      <small>Expiry Date</small>
                      <strong>{formatDateTime(verifiedClaim.expiresAt)}</strong>
                    </div>
                    <div>
                      <small>Redemption Date</small>
                      <strong>{verifiedClaim.redeemedAt ? formatDateTime(verifiedClaim.redeemedAt) : 'Pending Confirmation'}</strong>
                    </div>
                  </div>

                  {verifiedStatus === 'Generated' ? (
                    <div className="rv-confirm-box">
                      <div className="rv-field" style={{ flex: 1 }}>
                        <label htmlFor="rv-rep-name">Counter / Staff Name (Optional)</label>
                        <input
                          id="rv-rep-name"
                          type="text"
                          placeholder="e.g. Tariq"
                          value={repName}
                          onChange={(e) => setRepName(e.target.value)}
                        />
                      </div>
                      <button
                        type="button"
                        className="rv-confirm-btn"
                        onClick={() => handleRedeemClaim(verifiedClaim.code)}
                        disabled={redeeming}
                      >
                        {redeeming ? 'Confirming...' : (
                          <>
                            <i className="fas fa-check-double" aria-hidden="true"></i> Confirm &amp; Mark Redeemed
                          </>
                        )}
                      </button>
                    </div>
                  ) : (
                    <div className="rv-locked-note" role="status">
                      {verifiedStatus === 'Redeemed' ? (
                        <>
                          <i className="fas fa-lock" aria-hidden="true"></i> Already redeemed on{' '}
                          <strong>{formatDateTime(verifiedClaim.redeemedAt)}</strong>. Cannot be reused.
                        </>
                      ) : (
                        <>
                          <i className="fas fa-ban" aria-hidden="true"></i> Expired on{' '}
                          <strong>{formatDateTime(verifiedClaim.expiresAt)}</strong>.
                        </>
                      )}
                    </div>
                  )}
                </div>
              )}
            </section>

            {/* Particular Reseller's Own Claims Table */}
            <section className="rv-card" aria-labelledby="rv-history-heading">
              <div className="rv-history-head">
                <div>
                  <h2 id="rv-history-heading" className="rv-card-title" style={{ marginBottom: 4 }}>
                    <i className="fas fa-list-ul" aria-hidden="true"></i> {activeReseller.name} — Customer Offer Claims
                  </h2>
                  <p style={{ margin: 0, fontSize: '0.8rem', color: '#64748b' }}>
                    Showing only customers who scanned your store&apos;s QR code ({(portal.claims || []).length} record(s)).
                  </p>
                </div>

                <div className="rv-history-filters">
                  <input
                    type="search"
                    value={filters.search}
                    onChange={(e) => applyFilterChange({ search: e.target.value })}
                    placeholder="Search code, customer, phone..."
                    aria-label="Search store claims"
                  />
                  <select
                    value={filters.status}
                    onChange={(e) => applyFilterChange({ status: e.target.value })}
                    aria-label="Filter by status"
                  >
                    <option value="ALL">All Statuses</option>
                    <option value="Generated">Active (Generated)</option>
                    <option value="Redeemed">Redeemed</option>
                    <option value="Expired">Expired</option>
                  </select>
                </div>
              </div>

              <div className="rv-table-wrap">
                <table className="rv-table">
                  <thead>
                    <tr>
                      <th scope="col">Code</th>
                      <th scope="col">Customer</th>
                      <th scope="col">Selected Offer</th>
                      <th scope="col">Generated / Expiry</th>
                      <th scope="col">Status</th>
                      <th scope="col">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {claimsLoading ? (
                      <tr>
                        <td colSpan="6" style={{ textAlign: 'center', padding: 24, color: '#64748b' }}>
                          Loading your store&apos;s offer claims...
                        </td>
                      </tr>
                    ) : (portal.claims || []).length === 0 ? (
                      <tr>
                        <td colSpan="6" style={{ textAlign: 'center', padding: 28, color: '#64748b' }}>
                          No offer claims recorded for {activeReseller.name} matching your filter yet.
                        </td>
                      </tr>
                    ) : (
                      (portal.claims || []).map((cl) => (
                        <tr key={cl.id}>
                          <td>
                            <code className="rv-tbl-code">{cl.code}</code>
                          </td>
                          <td>
                            <strong>{cl.customerName}</strong>
                            <small style={{ display: 'block', color: '#475569' }}>{cl.customerMobile}</small>
                            <small style={{ display: 'block', color: '#64748b' }}>{cl.customerEmail}</small>
                          </td>
                          <td>
                            <strong>{cl.spendLabel}</strong>
                            <small style={{ display: 'block', color: '#475569' }}>{cl.offerTitle}</small>
                          </td>
                          <td>
                            <small style={{ display: 'block' }}>Gen: {formatDateTime(cl.generatedAt)}</small>
                            <small style={{ display: 'block', color: '#64748b' }}>Exp: {formatDateTime(cl.expiresAt)}</small>
                          </td>
                          <td>
                            <span className={`rv-status-badge is-${cl.effectiveStatus.toLowerCase()}`}>
                              {cl.effectiveStatus}
                            </span>
                            {cl.redeemedAt && (
                              <small style={{ display: 'block', marginTop: 4, color: '#64748b' }}>
                                {formatDateTime(cl.redeemedAt)}
                              </small>
                            )}
                          </td>
                          <td>
                            {cl.effectiveStatus === 'Generated' ? (
                              <button
                                type="button"
                                className="rv-row-redeem-btn"
                                disabled={redeeming}
                                onClick={() => handleRedeemClaim(cl.code)}
                              >
                                Confirm Redeem
                              </button>
                            ) : (
                              <span style={{ fontSize: '0.76rem', color: '#94a3b8' }}>Locked</span>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
