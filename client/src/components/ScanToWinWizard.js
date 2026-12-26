import React, { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import {
  imgUrl,
  claimResellerOffer,
  fetchCustomerPortalMe,
} from '../api';
import './ScanToWinWizard.css';

const ADORN_LOGO = 'https://adorn.ae/wp-content/uploads/2026/04/Adorn_Logo_Print_RGB-01.jpg';
const CUSTOMER_TOKEN_KEY = 'adorn_customer_token';

const DEFAULT_OFFERS = [
  { id: 'offer-100', spendAed: 100, spendLabel: 'AED 100', title: 'Get 2 × 2-metre Patch Cords', visual: 'patch-2' },
  { id: 'offer-200', spendAed: 200, spendLabel: 'AED 200', title: 'Get 4 Patch Cords OR 1 Packet of 50 RJ45 UTP Connectors', visual: 'patch-rj45' },
  { id: 'offer-500', spendAed: 500, spendLabel: 'AED 500', title: 'Get 2 HDMI Cables', visual: 'hdmi-2' },
  { id: 'offer-2000', spendAed: 2000, spendLabel: 'AED 2,000', title: 'Get ADORN Products Worth AED 100 Free', badgeValue: 'AED 100 Value', visual: 'gift-100' },
  { id: 'offer-5000', spendAed: 5000, spendLabel: 'AED 5,000', title: 'Get ADORN Products Worth AED 200 Free', badgeValue: 'AED 200 Value', visual: 'gift-200' },
];

function OfferVisual({ badgeValue, imageUrl, title }) {
  if (imageUrl) {
    return (
      <div className="stw-offer-vis">
        <img
          src={imgUrl(imageUrl)}
          alt={title || 'Product offer'}
          style={{
            maxHeight: 54,
            maxWidth: 112,
            width: 'auto',
            objectFit: 'contain',
            borderRadius: 8,
            background: '#fff',
            padding: 3,
          }}
        />
      </div>
    );
  }
  return (
    <div className="stw-offer-vis">
      <div className="stw-gift-combo">
        <span className="stw-gift-mini" aria-hidden="true">🎁</span>
        <span className="stw-gift-val">{badgeValue || 'Special Offer'}</span>
      </div>
    </div>
  );
}

function formatDateReadable(iso) {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return iso.slice(0, 10);
  }
}

export default function ScanToWinWizard({ reseller, offers: propOffers, settings, onClose }) {
  const offers = Array.isArray(propOffers) && propOffers.length > 0 ? propOffers : DEFAULT_OFFERS;
  const resellerKey = reseller?.code || reseller?.id || '';
  const expiryDays = Number(settings?.expiryDays) > 0 ? Number(settings.expiryDays) : 30;

  const dialogRef = useRef(null);
  const fullNameRef = useRef(null);
  const emailRef = useRef(null);
  const mobileRef = useRef(null);
  const detailsHeadingRef = useRef(null);

  const [view, setView] = useState('offers'); // 'offers' | 'details' | 'success'
  const [selectedOfferId, setSelectedOfferId] = useState(null);

  // Customer details + marketing consent (unchecked by default)
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [mobileNumber, setMobileNumber] = useState('');
  const [marketingConsent, setMarketingConsent] = useState(false);

  const [fieldErrors, setFieldErrors] = useState({});
  const [submitError, setSubmitError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Generated redemption state
  const [customerToken, setCustomerToken] = useState(() => localStorage.getItem(CUSTOMER_TOKEN_KEY) || '');
  const [claimResult, setClaimResult] = useState(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedCreds, setCopiedCreds] = useState(false);

  const selectedOffer = offers.find((o) => o.id === selectedOfferId) || null;

  // Open native modal <dialog> so focus containment, Esc handling, and inert backdrop work natively
  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    if (!dlg.open && typeof dlg.showModal === 'function') {
      try {
        dlg.showModal();
      } catch {
        // fallback if already open
      }
    }
    const handleCancel = (e) => {
      e.preventDefault();
      if (typeof onClose === 'function') onClose();
    };
    dlg.addEventListener('cancel', handleCancel);
    return () => dlg.removeEventListener('cancel', handleCancel);
  }, [onClose]);

  // Pre-fill customer details if already logged in to Customer Portal
  useEffect(() => {
    const saved = localStorage.getItem(CUSTOMER_TOKEN_KEY);
    if (!saved) return;
    let active = true;
    fetchCustomerPortalMe(saved)
      .then((res) => {
        if (!active || !res?.customer) return;
        setCustomerToken(saved);
        setFullName((prev) => prev || res.customer.fullName || '');
        setEmail((prev) => prev || res.customer.email || '');
        setMobileNumber((prev) => prev || res.customer.whatsappNumber || res.customer.contactNumber || '');
      })
      .catch(() => {
        localStorage.removeItem(CUSTOMER_TOKEN_KEY);
        setCustomerToken('');
      });
    return () => { active = false; };
  }, []);

  const handleOpenDetailsForOffer = (offer) => {
    setSelectedOfferId(offer.id);
    setSubmitError('');
    setFieldErrors({});
    setView('details');
    setTimeout(() => {
      if (detailsHeadingRef.current) detailsHeadingRef.current.focus();
    }, 30);
  };

  const handleSubmitClaim = async (e) => {
    e.preventDefault();
    setSubmitError('');

    const errors = {};
    const nameClean = fullName.trim();
    const emailClean = email.trim();
    const mobileClean = mobileNumber.trim();

    if (!nameClean) errors.fullName = 'Please enter your full name.';
    if (!emailClean || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(emailClean)) {
      errors.email = 'Please enter a valid email address.';
    }
    if (!mobileClean || mobileClean.replace(/\D/g, '').length < 6) {
      errors.mobileNumber = 'Please enter a valid WhatsApp or mobile number.';
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      if (errors.fullName && fullNameRef.current) fullNameRef.current.focus();
      else if (errors.email && emailRef.current) emailRef.current.focus();
      else if (errors.mobileNumber && mobileRef.current) mobileRef.current.focus();
      return;
    }

    if (!selectedOffer) {
      setSubmitError('Please select an offer first.');
      setView('offers');
      return;
    }

    setFieldErrors({});
    setSubmitting(true);
    try {
      const res = await claimResellerOffer(
        resellerKey,
        {
          offerId: selectedOffer.id,
          fullName: nameClean,
          email: emailClean,
          mobileNumber: mobileClean,
          marketingConsent,
        },
        customerToken
      );

      if (res.token) {
        localStorage.setItem(CUSTOMER_TOKEN_KEY, res.token);
        setCustomerToken(res.token);
      }
      setClaimResult(res);
      setCopiedCode(false);
      setCopiedCreds(false);
      setView('success');
    } catch (err) {
      setSubmitError(err.message || 'Could not generate your redemption code. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyCode = () => {
    const code = claimResult?.claim?.code;
    if (!code) return;
    navigator.clipboard?.writeText(code).catch(() => {});
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2500);
  };

  const handleCopyCreds = () => {
    const creds = claimResult?.generatedCredentials;
    if (!creds) return;
    const txt = `ADORN Customer Portal\nUsername: ${creds.username}\nPassword: ${creds.password}\nPortal: ${window.location.origin}/customer-portal`;
    navigator.clipboard?.writeText(txt).catch(() => {});
    setCopiedCreds(true);
    setTimeout(() => setCopiedCreds(false), 2500);
  };

  const activeClaim = claimResult?.claim || null;
  const rawWaDigits = (activeClaim?.customerMobile || mobileNumber || '').replace(/[^\d]/g, '');
  const waCleanDigits = rawWaDigits.startsWith('00')
    ? rawWaDigits.slice(2)
    : rawWaDigits.startsWith('0') && rawWaDigits.length === 10
    ? `971${rawWaDigits.slice(1)}`
    : rawWaDigits;
  const shareText = activeClaim
    ? encodeURIComponent(
        [
          `*ADORN - SCAN & CLAIM OFFER VOUCHER*`,
          ``,
          `*Unique One-Time Redemption Code:* ${activeClaim.code}`,
          `*Authorized Reseller:* ${reseller.name} (${resellerKey})`,
          `*Selected Offer:* ${activeClaim.spendLabel} - ${activeClaim.offerTitle}`,
          `*Customer Name:* ${activeClaim.customerName}`,
          `*Valid Until:* ${formatDateReadable(activeClaim.expiresAt)}`,
          ``,
          `Present this single-use code to the store representative at ${reseller.name} to redeem your offer.`,
        ].join('\n')
      )
    : '';
  const mailSubject = activeClaim
    ? encodeURIComponent(`Your ADORN Scan & Claim Code (${activeClaim.code}) — ${reseller.name}`)
    : '';
  const mailBody = activeClaim
    ? encodeURIComponent(
        `Hello ${activeClaim.customerName},\n\nThank you for scanning at ${reseller.name} (${resellerKey}).\n\nSelected Offer: ${activeClaim.spendLabel} — ${activeClaim.offerTitle}\nUnique Redemption Code: ${activeClaim.code}\nValid Until: ${formatDateReadable(activeClaim.expiresAt)}\n\nPresent this single-use code to the store representative at ${reseller.name} to redeem your offer.\n\nPowered by ADORN (adornconnect.com)`
      )
    : '';

  return (
    <dialog
      ref={dialogRef}
      className="stw-dialog"
      aria-labelledby="sc-main-heading"
    >
      <div className="stw-stage">
        <div className="stw-rack-left" aria-hidden="true"></div>
        <div className="stw-rack-right" aria-hidden="true"></div>
        <div className="stw-horizon" aria-hidden="true"></div>

        <button
          type="button"
          className="stw-close-btn"
          onClick={onClose}
          aria-label="Close Scan & Claim window"
        >
          <i className="fas fa-times" aria-hidden="true"></i> Store Info
        </button>

        <div className="stw-inner">
          {/* Brand Hierarchy: Primary Reseller Logo & Name on Top -> ADORN Supporting Lockup Directly Below */}
          <header className="sc-brand-hierarchy">
            <div className="sc-primary-reseller-card">
              {reseller?.logo ? (
                <img
                  src={imgUrl(reseller.logo)}
                  alt={`${reseller.name} logo`}
                  className="sc-primary-reseller-logo"
                />
              ) : (
                <div className="sc-reseller-monogram" aria-hidden="true">
                  <i className="fas fa-store"></i>
                </div>
              )}
              <div className="sc-primary-reseller-meta">
                <strong className="sc-primary-reseller-name">{reseller?.name}</strong>
                <span className="sc-primary-reseller-id">
                  Authorized Reseller &middot; {resellerKey}
                  {reseller?.city ? ` • ${reseller.city}` : ''}
                </span>
              </div>
            </div>

            <div className="sc-powered-by-adorn">
              <span className="sc-adorn-badge-wrap">
                <img src={ADORN_LOGO} alt="ADORN" className="sc-adorn-support-logo" />
              </span>
              <span className="sc-powered-text">Powered by ADORN</span>
            </div>
          </header>

          {/* Main Campaign Banner: SCAN & CLAIM */}
          <div className="stw-hero-banner">
            <div className="stw-gift-top" aria-hidden="true">
              <span className="stw-confetti c1"></span>
              <span className="stw-gift-box">
                <i className="fas fa-gift"></i>
              </span>
              <span className="stw-confetti c2"></span>
              <span className="stw-confetti c3"></span>
            </div>
            <h1 id="sc-main-heading" className="stw-title-pill">
              <span className="stw-scan-txt">SCAN &amp; </span>
              <span className="stw-win-txt">CLAIM</span>
            </h1>
          </div>

          {/* VIEW 1: OFFERS SELECTION */}
          {view === 'offers' && (
            <div className="stw-step-view">
              <p className="stw-offers-sub">
                Select any eligible ADORN purchase offer at <strong>{reseller?.name}</strong> to get your unique redemption code.
              </p>

              <div className="stw-gold-ribbon-wrap">
                <span className="stw-gold-line" aria-hidden="true"></span>
                <span className="stw-gold-ribbon">Special Offers</span>
                <span className="stw-gold-line" aria-hidden="true"></span>
              </div>

              <div className="stw-offers-list" role="region" aria-label="Available Special Offers">
                {offers.map((offer) => {
                  const isSel = selectedOfferId === offer.id;
                  return (
                    <div
                      key={offer.id}
                      className={`sc-offer-wrapper ${isSel ? 'is-expanded' : ''}`}
                    >
                      <button
                        type="button"
                        className={`stw-offer-row ${isSel ? 'is-selected' : ''}`}
                        aria-pressed={isSel}
                        onClick={() => setSelectedOfferId(offer.id)}
                      >
                        <div className="stw-offer-spend">
                          <small>Spend</small>
                          <strong>{offer.spendLabel}</strong>
                        </div>
                        <div className="stw-offer-desc">
                          <strong>{offer.title}</strong>
                          <span className="stw-sel-tag">
                            {isSel
                              ? '✓ Offer Selected — Click GET OFFER below'
                              : 'Tap to select this offer →'}
                          </span>
                        </div>
                        <OfferVisual
                          badgeValue={offer.badgeValue}
                          imageUrl={offer.imageUrl}
                          title={offer.title}
                        />
                      </button>

                      {isSel && (
                        <div className="sc-get-offer-drawer">
                          <div className="sc-get-offer-info">
                            <span>
                              <i className="fas fa-tag" aria-hidden="true"></i> Redeemable only at <strong>{reseller?.name}</strong> &middot; Valid {expiryDays} days
                            </span>
                          </div>
                          <button
                            type="button"
                            className="sc-get-offer-btn"
                            onClick={() => handleOpenDetailsForOffer(offer)}
                          >
                            GET OFFER <i className="fas fa-arrow-right" aria-hidden="true"></i>
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="sc-offers-footer-links">
                <Link to="/customer-portal" className="stw-ghost-btn" style={{ textDecoration: 'none', textAlign: 'center' }}>
                  <i className="fas fa-ticket-alt" aria-hidden="true"></i> Customer Portal &amp; My Codes
                </Link>
              </div>
            </div>
          )}

          {/* VIEW 2: CUSTOMER DETAILS & MARKETING CONSENT */}
          {view === 'details' && selectedOffer && (
            <div className="stw-white-card stw-form-card">
              <div className="sc-details-header">
                <button
                  type="button"
                  className="sc-back-link"
                  onClick={() => { setView('offers'); setSubmitError(''); }}
                >
                  <i className="fas fa-arrow-left" aria-hidden="true"></i> Change Offer
                </button>
                <span className="sc-selected-pill">
                  Spend {selectedOffer.spendLabel}
                </span>
              </div>

              <h2
                ref={detailsHeadingRef}
                tabIndex={-1}
                className="sc-details-title"
              >
                {selectedOffer.title}
              </h2>
              <p className="sc-details-sub">
                Enter your details below to receive a unique one-time redemption code for <strong>{reseller?.name}</strong>.
              </p>

              {submitError && (
                <div className="stw-alert-err" role="alert">
                  <i className="fas fa-exclamation-circle" aria-hidden="true"></i> {submitError}
                </div>
              )}

              <form onSubmit={handleSubmitClaim} noValidate className="sc-claim-form">
                <div className="sc-field-group">
                  <label htmlFor="claim-fullname" className="sc-field-label">
                    Full Name <span aria-hidden="true" className="sc-req">*</span>
                  </label>
                  <div className={`stw-input-wrap ${fieldErrors.fullName ? 'has-error' : ''}`}>
                    <i className="fas fa-user" aria-hidden="true"></i>
                    <input
                      ref={fullNameRef}
                      id="claim-fullname"
                      name="fullName"
                      type="text"
                      placeholder="e.g. Ahmed Al Mansoori"
                      value={fullName}
                      onChange={(e) => {
                        setFullName(e.target.value);
                        if (fieldErrors.fullName) setFieldErrors((p) => ({ ...p, fullName: '' }));
                      }}
                      autoComplete="name"
                      required
                      aria-invalid={Boolean(fieldErrors.fullName)}
                      aria-describedby={fieldErrors.fullName ? 'err-fullname' : undefined}
                    />
                  </div>
                  {fieldErrors.fullName && (
                    <span id="err-fullname" className="sc-field-err" role="status">
                      {fieldErrors.fullName}
                    </span>
                  )}
                </div>

                <div className="sc-field-group">
                  <label htmlFor="claim-email" className="sc-field-label">
                    Email Address <span aria-hidden="true" className="sc-req">*</span>
                  </label>
                  <div className={`stw-input-wrap ${fieldErrors.email ? 'has-error' : ''}`}>
                    <i className="fas fa-envelope" aria-hidden="true"></i>
                    <input
                      ref={emailRef}
                      id="claim-email"
                      name="email"
                      type="email"
                      placeholder="you@example.com"
                      value={email}
                      onChange={(e) => {
                        setEmail(e.target.value);
                        if (fieldErrors.email) setFieldErrors((p) => ({ ...p, email: '' }));
                      }}
                      autoComplete="email"
                      autoCorrect="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      required
                      aria-invalid={Boolean(fieldErrors.email)}
                      aria-describedby={fieldErrors.email ? 'err-email' : undefined}
                    />
                  </div>
                  {fieldErrors.email && (
                    <span id="err-email" className="sc-field-err" role="status">
                      {fieldErrors.email}
                    </span>
                  )}
                </div>

                <div className="sc-field-group">
                  <label htmlFor="claim-mobile" className="sc-field-label">
                    WhatsApp / Mobile Number <span aria-hidden="true" className="sc-req">*</span>
                  </label>
                  <div className={`stw-input-wrap ${fieldErrors.mobileNumber ? 'has-error' : ''}`}>
                    <i className="fab fa-whatsapp" aria-hidden="true"></i>
                    <input
                      ref={mobileRef}
                      id="claim-mobile"
                      name="mobileNumber"
                      type="tel"
                      placeholder="+971 50 123 4567"
                      value={mobileNumber}
                      onChange={(e) => {
                        setMobileNumber(e.target.value);
                        if (fieldErrors.mobileNumber) setFieldErrors((p) => ({ ...p, mobileNumber: '' }));
                      }}
                      autoComplete="tel"
                      required
                      aria-invalid={Boolean(fieldErrors.mobileNumber)}
                      aria-describedby={fieldErrors.mobileNumber ? 'err-mobile' : 'help-mobile'}
                    />
                  </div>
                  <span id="help-mobile" className="sc-field-hint">
                    Used to deliver your offer redemption code.
                  </span>
                  {fieldErrors.mobileNumber && (
                    <span id="err-mobile" className="sc-field-err" role="status">
                      {fieldErrors.mobileNumber}
                    </span>
                  )}
                </div>

                {/* Optional Marketing Consent (strictly unchecked by default) */}
                <div className="sc-consent-box">
                  <input
                    id="claim-marketing-consent"
                    name="marketingConsent"
                    type="checkbox"
                    checked={marketingConsent}
                    onChange={(e) => setMarketingConsent(e.target.checked)}
                    className="sc-consent-checkbox"
                  />
                  <label htmlFor="claim-marketing-consent" className="sc-consent-label">
                    I would like to receive updates about future ADORN offers, promotions, new products and special announcements via email and WhatsApp.
                  </label>
                </div>

                <button type="submit" className="stw-submit-btn" disabled={submitting}>
                  {submitting ? (
                    <>Generating Your Code...</>
                  ) : (
                    <>
                      GET OFFER CODE <i className="fas fa-ticket-alt" aria-hidden="true"></i>
                    </>
                  )}
                </button>
              </form>
            </div>
          )}

          {/* VIEW 3: UNIQUE REDEMPTION CODE CONFIRMATION */}
          {view === 'success' && activeClaim && (
            <div className="stw-white-card stw-success-card">
              <div className="stw-submitted-pill" style={{ marginBottom: 16 }}>
                <span className="stw-check-circle">
                  <i className="fas fa-check" aria-hidden="true"></i>
                </span>
                <div>
                  <strong>Your Offer Code is Ready!</strong>
                  <span>Show this unique code to the representative at {reseller?.name}.</span>
                </div>
              </div>

              {/* Prominent Unique Code Ticket */}
              <div className="sc-ticket-box">
                <span className="sc-ticket-eyebrow">UNIQUE ONE-TIME REDEMPTION CODE</span>
                <div className="sc-ticket-code-row">
                  <strong className="sc-ticket-code">{activeClaim.code}</strong>
                  <button
                    type="button"
                    className="sc-copy-btn"
                    onClick={handleCopyCode}
                  >
                    <i className={`fas ${copiedCode ? 'fa-check' : 'fa-copy'}`} aria-hidden="true"></i>{' '}
                    {copiedCode ? 'Copied!' : 'Copy Code'}
                  </button>
                </div>
                <div className="sc-ticket-validity">
                  <span>
                    <i className="fas fa-clock" aria-hidden="true"></i>{' '}
                    Valid for <strong>{activeClaim.expiryDays || expiryDays} days</strong> &middot; Expires{' '}
                    <strong>{formatDateReadable(activeClaim.expiresAt)}</strong>
                  </span>
                </div>
              </div>

              <div className="sc-summary-grid">
                <div className="sc-summary-item">
                  <small>Authorized Reseller</small>
                  <strong>{reseller?.name} ({resellerKey})</strong>
                </div>
                <div className="sc-summary-item">
                  <small>Selected Offer</small>
                  <strong>{activeClaim.spendLabel} — {activeClaim.offerTitle}</strong>
                </div>
                <div className="sc-summary-item">
                  <small>Customer Name</small>
                  <strong>{activeClaim.customerName}</strong>
                </div>
                <div className="sc-summary-item">
                  <small>Single-Use Status</small>
                  <strong style={{ color: '#5b21b6' }}>{activeClaim.effectiveStatus || 'Generated'}</strong>
                </div>
              </div>

              <div className="sc-delivery-note" role="status">
                <i className="fas fa-envelope-open-text" aria-hidden="true"></i>
                <span>
                  Notifications triggered for Customer (<strong>{activeClaim.customerEmail}</strong>),{' '}
                  <strong>{reseller?.name}</strong>{reseller?.email ? ` (${reseller.email})` : ''}, and <strong>ADORN</strong>.
                </span>
              </div>

              <div className="sc-share-actions">
                <a
                  href={waCleanDigits ? `https://wa.me/${waCleanDigits}?text=${shareText}` : `https://wa.me/?text=${shareText}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="sc-wa-send-btn"
                >
                  <i className="fab fa-whatsapp" aria-hidden="true"></i> Save / Send on WhatsApp
                </a>
                <a
                  href={`mailto:${encodeURIComponent(activeClaim.customerEmail || '')}?subject=${mailSubject}&body=${mailBody}`}
                  className="sc-email-send-btn"
                >
                  <i className="fas fa-envelope" aria-hidden="true"></i> Email Copy to Me
                </a>
                <button
                  type="button"
                  className="stw-outline-btn"
                  onClick={() => window.print()}
                >
                  <i className="fas fa-print" aria-hidden="true"></i> Print
                </button>
              </div>

              {claimResult?.generatedCredentials && (
                <div className="stw-creds-card" style={{ marginTop: 14, maxWidth: '100%' }}>
                  <div className="stw-creds-top">
                    <span>
                      <i className="fas fa-key" aria-hidden="true"></i> ADORN Customer Portal Login
                    </span>
                    <button type="button" onClick={handleCopyCreds} className="stw-copy-creds-btn">
                      {copiedCreds ? 'Copied!' : 'Copy Credentials'}
                    </button>
                  </div>
                  <div className="stw-creds-vals">
                    <div>
                      <small>Username</small>
                      <strong>{claimResult.generatedCredentials.username}</strong>
                    </div>
                    <div>
                      <small>Password</small>
                      <strong>{claimResult.generatedCredentials.password}</strong>
                    </div>
                  </div>
                  <p className="stw-creds-note">
                    Use these credentials in the Customer Portal to view your codes or manage marketing preferences anytime.
                  </p>
                </div>
              )}

              <div className="sc-success-footer">
                <button
                  type="button"
                  className="stw-select-file-btn"
                  onClick={() => {
                    setClaimResult(null);
                    setSelectedOfferId(null);
                    setView('offers');
                  }}
                >
                  <i className="fas fa-gift" aria-hidden="true"></i> View Offers Again
                </button>
                <Link to="/customer-portal" className="stw-outline-btn" style={{ textDecoration: 'none' }}>
                  <i className="fas fa-user-circle" aria-hidden="true"></i> Customer Portal
                </Link>
              </div>
            </div>
          )}

          <p className="stw-terms-note">
            <i className="fas fa-tag" aria-hidden="true"></i> Terms &amp; Conditions Apply. &nbsp;|&nbsp; Single-use redemption codes are valid exclusively at the participating ADORN reseller where scanned.
          </p>
        </div>
      </div>
    </dialog>
  );
}
