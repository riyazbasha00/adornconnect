import React, { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import {
  imgUrl,
  registerResellerCustomer,
  loginResellerCustomer,
  fetchResellerCustomerWallet,
  uploadResellerCustomerInvoice,
  redeemResellerCustomerPoints,
} from '../api';
import './ScanToWinWizard.css';

const ADORN_LOGO = 'https://adorn.ae/wp-content/uploads/2026/04/Adorn_Logo_Print_RGB-01.jpg';
const CUSTOMER_TOKEN_KEY = 'adorn_customer_token';

const DEFAULT_OFFERS = [
  { id: 'offer-100', spendAed: 100, spendLabel: 'AED 100', title: 'Get 2 × 2-metre Patch Cords', pointsBonus: 10, visual: 'patch-2' },
  { id: 'offer-200', spendAed: 200, spendLabel: 'AED 200', title: 'Get 4 Patch Cords OR 1 Packet of 50 RJ45 UTP Connectors', pointsBonus: 20, visual: 'patch-rj45' },
  { id: 'offer-500', spendAed: 500, spendLabel: 'AED 500', title: 'Get 2 HDMI Cables', pointsBonus: 50, visual: 'hdmi-2' },
  { id: 'offer-2000', spendAed: 2000, spendLabel: 'AED 2,000', title: 'Get ADORN Products Worth AED 100 Free', badgeValue: 'AED 100 Value', pointsBonus: 200, visual: 'gift-100' },
  { id: 'offer-5000', spendAed: 5000, spendLabel: 'AED 5,000', title: 'Get ADORN Products Worth AED 200 Free', badgeValue: 'AED 200 Value', pointsBonus: 500, visual: 'gift-200' },
];

function OfferVisual({ visual, badgeValue }) {
  if (visual === 'patch-2') {
    return (
      <div className="stw-offer-vis">
        <svg viewBox="0 0 110 46" className="stw-cable-svg" aria-hidden="true">
          <g stroke="#64748b" strokeWidth="3.2" fill="none">
            <circle cx="28" cy="23" r="15" />
            <circle cx="28" cy="23" r="11" stroke="#94a3b8" strokeWidth="2" />
            <circle cx="80" cy="23" r="15" />
            <circle cx="80" cy="23" r="11" stroke="#94a3b8" strokeWidth="2" />
          </g>
          <rect x="20" y="34" width="16" height="7" rx="2" fill="#cbd5e1" stroke="#475569" strokeWidth="1" />
          <rect x="72" y="34" width="16" height="7" rx="2" fill="#cbd5e1" stroke="#475569" strokeWidth="1" />
        </svg>
      </div>
    );
  }
  if (visual === 'patch-rj45') {
    return (
      <div className="stw-offer-vis">
        <div className="stw-vis-combo">
          <span className="stw-mini-tag"><i className="fas fa-ethernet" aria-hidden="true"></i> 4× Cords</span>
          <span className="stw-or-dot">OR</span>
          <span className="stw-packet-pill">50 Pcs RJ45</span>
        </div>
      </div>
    );
  }
  if (visual === 'hdmi-2') {
    return (
      <div className="stw-offer-vis">
        <svg viewBox="0 0 110 46" className="stw-cable-svg" aria-hidden="true">
          <g stroke="#1e293b" strokeWidth="3.8" fill="none">
            <circle cx="28" cy="22" r="15" />
            <circle cx="80" cy="22" r="15" />
          </g>
          <rect x="19" y="33" width="18" height="8" rx="2" fill="#0f172a" />
          <rect x="23" y="39" width="10" height="3" fill="#eab308" />
          <rect x="71" y="33" width="18" height="8" rx="2" fill="#0f172a" />
          <rect x="75" y="39" width="10" height="3" fill="#eab308" />
        </svg>
      </div>
    );
  }
  return (
    <div className="stw-offer-vis">
      <div className="stw-gift-combo">
        <span className="stw-gift-mini" aria-hidden="true">🎁</span>
        <span className="stw-gift-val">{badgeValue || 'Free Gift'}</span>
      </div>
    </div>
  );
}

export default function ScanToWinWizard({ reseller, offers: propOffers, onClose }) {
  const offers = Array.isArray(propOffers) && propOffers.length > 0 ? propOffers : DEFAULT_OFFERS;
  const resellerKey = reseller?.code || reseller?.id || '';

  const [step, setStep] = useState(1); // 1=Details, 2=Offers, 3=Upload Invoice, 4=Earn & Redeem
  const [authMode, setAuthMode] = useState('register'); // 'register' | 'login'

  // Registration form
  const [fullName, setFullName] = useState('');
  const [contactNumber, setContactNumber] = useState('');
  const [email, setEmail] = useState('');

  // Returning customer login form
  const [loginUser, setLoginUser] = useState('');
  const [loginPass, setLoginPass] = useState('');

  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState('');

  // Authenticated customer session
  const [customerToken, setCustomerToken] = useState(() => localStorage.getItem(CUSTOMER_TOKEN_KEY) || '');
  const [customer, setCustomer] = useState(null);
  const [generatedCreds, setGeneratedCreds] = useState(null);
  const [copiedCreds, setCopiedCreds] = useState(false);

  // Selected offer + Invoice upload state
  const [selectedOffer, setSelectedOffer] = useState(offers[0]);
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [purchaseAmount, setPurchaseAmount] = useState(String(offers[0]?.spendAed || 100));
  const [invoiceFile, setInvoiceFile] = useState(null);
  const [dragActive, setDragActive] = useState(false);
  const [uploadingInv, setUploadingInv] = useState(false);
  const [invoiceError, setInvoiceError] = useState('');
  const [invoiceSuccess, setInvoiceSuccess] = useState('');
  const fileInputRef = useRef(null);

  // Wallet & Redeem state
  const [pointsBalance, setPointsBalance] = useState(0);
  const [invoices, setInvoices] = useState([]);
  const [redemptions, setRedemptions] = useState([]);
  const [redeemPts, setRedeemPts] = useState('');
  const [redeemNote, setRedeemNote] = useState('');
  const [redeemBusy, setRedeemBusy] = useState(false);
  const [redeemMsg, setRedeemMsg] = useState({ type: '', text: '' });

  // Restore existing customer session if present
  useEffect(() => {
    const saved = localStorage.getItem(CUSTOMER_TOKEN_KEY);
    if (!saved || !resellerKey) return;
    let active = true;
    fetchResellerCustomerWallet(resellerKey, saved)
      .then((res) => {
        if (!active || !res || !res.customer) return;
        setCustomerToken(saved);
        setCustomer(res.customer);
        setPointsBalance(Number(res.pointsBalance || 0));
        setInvoices(Array.isArray(res.invoices) ? res.invoices : []);
        setRedemptions(Array.isArray(res.redemptions) ? res.redemptions : []);
        // If returning customer already has points or invoices, jump to step 2/4 cleanly; default step 2 so they can view offers/upload/redeem!
        setStep((Number(res.pointsBalance || 0) > 0 || (res.invoices || []).length > 0) ? 4 : 2);
      })
      .catch(() => {
        localStorage.removeItem(CUSTOMER_TOKEN_KEY);
        if (active) setCustomerToken('');
      });
    return () => { active = false; };
  }, [resellerKey]);

  const handleRegisterSubmit = async (e) => {
    e.preventDefault();
    setAuthError('');
    if (!fullName.trim() || !contactNumber.trim() || !email.trim()) {
      setAuthError('Please fill in Full Name, Contact Number, and Email Address.');
      return;
    }

    setAuthBusy(true);
    try {
      const res = await registerResellerCustomer(resellerKey, {
        fullName: fullName.trim(),
        contactNumber: contactNumber.trim(),
        email: email.trim(),
      });
      if (res && res.ok && res.token) {
        localStorage.setItem(CUSTOMER_TOKEN_KEY, res.token);
        setCustomerToken(res.token);
        setCustomer(res.customer);
        setGeneratedCreds(res.generatedCredentials || null);
        setPointsBalance(Number(res.customer?.pointsBalance || 0));
        setInvoices([]);
        setRedemptions([]);
        setStep(2);
      }
    } catch (err) {
      setAuthError(err.message || 'Unable to submit entry.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLoginSubmit = async (e) => {
    e.preventDefault();
    setAuthError('');
    if (!loginUser.trim() || !loginPass) {
      setAuthError('Please enter your ADORN username/email and password.');
      return;
    }

    setAuthBusy(true);
    try {
      const res = await loginResellerCustomer(resellerKey, loginUser.trim(), loginPass);
      if (res && res.ok && res.token) {
        localStorage.setItem(CUSTOMER_TOKEN_KEY, res.token);
        setCustomerToken(res.token);
        setCustomer(res.customer);
        setGeneratedCreds(null);
        setPointsBalance(Number(res.pointsBalance || 0));
        setInvoices(Array.isArray(res.invoices) ? res.invoices : []);
        setRedemptions(Array.isArray(res.redemptions) ? res.redemptions : []);
        setStep(Number(res.pointsBalance || 0) > 0 || (res.invoices || []).length > 0 ? 4 : 2);
      }
    } catch (err) {
      setAuthError(err.message || 'Invalid username or password.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSelectOffer = (offer) => {
    setSelectedOffer(offer);
    setPurchaseAmount(String(offer.spendAed));
  };

  const handleFilePick = (file) => {
    setInvoiceError('');
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setInvoiceError('File exceeds 5 MB limit. Please upload a smaller JPG, PNG, or PDF.');
      return;
    }
    const ext = (file.name || '').split('.').pop().toLowerCase();
    if (!['jpg', 'jpeg', 'png', 'pdf'].includes(ext)) {
      setInvoiceError('Unsupported file type. Please upload JPG, PNG, or PDF.');
      return;
    }
    setInvoiceFile(file);
  };

  const handleUploadInvoice = async (e) => {
    e.preventDefault();
    setInvoiceError('');
    setInvoiceSuccess('');
    if (!invoiceFile) {
      setInvoiceError('Please select or drag & drop your purchase invoice (JPG / PNG / PDF).');
      return;
    }

    setUploadingInv(true);
    try {
      const fd = new FormData();
      fd.append('file', invoiceFile);
      fd.append('selectedOfferId', selectedOffer?.id || '');
      fd.append('invoiceNumber', invoiceNumber.trim());
      fd.append('purchaseAmount', purchaseAmount || String(selectedOffer?.spendAed || 100));

      const res = await uploadResellerCustomerInvoice(resellerKey, customerToken, fd);
      if (res && res.ok) {
        setPointsBalance(Number(res.pointsBalance || 0));
        if (res.invoice) {
          setInvoices((prev) => [res.invoice, ...prev]);
        }
        setInvoiceSuccess(
          `Invoice uploaded! You earned +${res.invoice?.pointsEarned || 0} Loyalty Points redeemable at ${reseller.name}.`
        );
        setInvoiceFile(null);
        setInvoiceNumber('');
        setStep(4);
      }
    } catch (err) {
      setInvoiceError(err.message || 'Invoice upload failed.');
    } finally {
      setUploadingInv(false);
    }
  };

  const handleRedeem = async (e) => {
    e.preventDefault();
    setRedeemMsg({ type: '', text: '' });
    const pts = parseInt(redeemPts, 10);
    if (!pts || pts <= 0) {
      setRedeemMsg({ type: 'error', text: 'Enter how many points you want to redeem.' });
      return;
    }
    if (pts > pointsBalance) {
      setRedeemMsg({ type: 'error', text: `Available balance at ${reseller.name} is ${pointsBalance} pts.` });
      return;
    }

    setRedeemBusy(true);
    try {
      const res = await redeemResellerCustomerPoints(resellerKey, customerToken, {
        points: pts,
        rewardLabel: redeemNote.trim() || `Redeem ${pts} pts at ${reseller.name}`,
      });
      if (res && res.ok) {
        setPointsBalance(Number(res.pointsBalance || 0));
        if (res.redemption) setRedemptions((prev) => [res.redemption, ...prev]);
        setRedeemPts('');
        setRedeemNote('');
        setRedeemMsg({
          type: 'success',
          text: `Voucher ${res.redemption?.voucherCode} generated! Show this code at ${reseller.name} anytime to claim your reward.`,
        });
      }
    } catch (err) {
      setRedeemMsg({ type: 'error', text: err.message || 'Redemption failed.' });
    } finally {
      setRedeemBusy(false);
    }
  };

  const handleCustomerLogout = () => {
    localStorage.removeItem(CUSTOMER_TOKEN_KEY);
    setCustomerToken('');
    setCustomer(null);
    setGeneratedCreds(null);
    setPointsBalance(0);
    setInvoices([]);
    setRedemptions([]);
    setStep(1);
    setAuthMode('register');
  };

  const copyCredentials = async () => {
    if (!generatedCreds) return;
    const text = `ADORN Loyalty Login\nStore: ${reseller.name}\nUsername: ${generatedCreds.username}\nPassword: ${generatedCreds.password}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedCreds(true);
      setTimeout(() => setCopiedCreds(false), 2000);
    } catch {}
  };

  const estimatedPts = Math.max(10, Math.round((Number(purchaseAmount) || Number(selectedOffer?.spendAed) || 100) / 10));

  return (
    <div className="stw-overlay" role="dialog" aria-modal="true" aria-labelledby="stw-banner-heading">
      <div className="stw-stage">
        <div className="stw-rack-left" aria-hidden="true" />
        <div className="stw-rack-right" aria-hidden="true" />
        <div className="stw-horizon" aria-hidden="true" />

        {onClose && (
          <button
            type="button"
            className="stw-close-btn"
            onClick={onClose}
            aria-label="Close wizard and view reseller details"
            title="View Reseller Contact Details"
          >
            <i className="fas fa-times" aria-hidden="true"></i> Reseller Info
          </button>
        )}

        <div className="stw-inner">
          {/* Top Brand Row: ADORN (left) & Reseller Logo + Name (right) */}
          <header className="stw-brand-row">
            <div className="stw-adorn-brand">
              <img src={ADORN_LOGO} alt="ADORN" className="stw-adorn-logo" />
            </div>

            <div className="stw-reseller-brand">
              {reseller?.logo ? (
                <img
                  src={imgUrl(reseller.logo)}
                  alt={reseller.name}
                  className="stw-reseller-logo-img"
                />
              ) : (
                <span className="stw-reseller-shield" aria-hidden="true">
                  <i className="fas fa-shield-alt"></i>
                </span>
              )}
              <span className="stw-reseller-title">{(reseller?.name || 'AUTHORIZED RESELLER').toUpperCase()}</span>
            </div>
          </header>

          {/* SCAN TO WIN Banner */}
          <div className="stw-hero-banner">
            <div className="stw-gift-top" aria-hidden="true">
              <span className="stw-confetti c1"></span>
              <span className="stw-confetti c2"></span>
              <div className="stw-gift-box">
                <i className="fas fa-gift"></i>
              </div>
              <span className="stw-confetti c3"></span>
            </div>
            <h1 id="stw-banner-heading" className="stw-title-pill">
              <span className="stw-scan-txt">SCAN TO</span>{' '}
              <span className="stw-win-txt">WIN</span>
            </h1>
          </div>

          {/* ═══════════════════════════════════════════
              STEP 1: ENTER DETAILS (OR SIGN IN)
          ═══════════════════════════════════════════ */}
          {step === 1 && (
            <div className="stw-step1-wrap">
              <p className="stw-lead-text">
                {authMode === 'register'
                  ? 'Enter your details for a chance to win an exciting prize from ADORN.'
                  : `Sign in with your ADORN credentials to earn & redeem points at ${reseller.name}.`}
              </p>

              <div className="stw-white-card stw-form-card">
                {authError && (
                  <div className="stw-alert-err" role="alert">
                    <i className="fas fa-exclamation-circle" aria-hidden="true"></i> {authError}
                  </div>
                )}

                {authMode === 'register' ? (
                  <form onSubmit={handleRegisterSubmit} className="stw-entry-form">
                    <div className="stw-input-wrap">
                      <i className="far fa-user" aria-hidden="true"></i>
                      <input
                        type="text"
                        aria-label="Full Name"
                        placeholder="Full Name"
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        required
                      />
                    </div>
                    <div className="stw-input-wrap">
                      <i className="fas fa-phone-alt" aria-hidden="true"></i>
                      <input
                        type="tel"
                        aria-label="Contact Number"
                        placeholder="Contact Number"
                        value={contactNumber}
                        onChange={(e) => setContactNumber(e.target.value)}
                        required
                      />
                    </div>
                    <div className="stw-input-wrap">
                      <i className="far fa-envelope" aria-hidden="true"></i>
                      <input
                        type="email"
                        aria-label="Email Address"
                        placeholder="Email Address"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        required
                      />
                    </div>

                    <button type="submit" className="stw-submit-btn" disabled={authBusy}>
                      {authBusy ? 'Submitting...' : <>Submit Entry <i className="fas fa-arrow-right" aria-hidden="true"></i></>}
                    </button>
                  </form>
                ) : (
                  <form onSubmit={handleLoginSubmit} className="stw-entry-form">
                    <div className="stw-input-wrap">
                      <i className="far fa-user" aria-hidden="true"></i>
                      <input
                        type="text"
                        aria-label="ADORN Username or Email"
                        placeholder="Username or Email"
                        value={loginUser}
                        onChange={(e) => setLoginUser(e.target.value)}
                        required
                      />
                    </div>
                    <div className="stw-input-wrap">
                      <i className="fas fa-lock" aria-hidden="true"></i>
                      <input
                        type="password"
                        aria-label="Password"
                        placeholder="Password"
                        value={loginPass}
                        onChange={(e) => setLoginPass(e.target.value)}
                        required
                      />
                    </div>
                    <button type="submit" className="stw-submit-btn" disabled={authBusy}>
                      {authBusy ? 'Signing In...' : <>Sign In to Wallet <i className="fas fa-arrow-right" aria-hidden="true"></i></>}
                    </button>
                  </form>
                )}

                <div className="stw-auth-switch">
                  {authMode === 'register' ? (
                    <button type="button" onClick={() => { setAuthMode('login'); setAuthError(''); }}>
                      Already have an ADORN login? <strong>Sign In &amp; Redeem Points</strong>
                    </button>
                  ) : (
                    <button type="button" onClick={() => { setAuthMode('register'); setAuthError(''); }}>
                      New customer? <strong>Register &amp; Enter Lucky Draw</strong>
                    </button>
                  )}
                </div>
              </div>

              <div className="stw-bottom-features">
                <div className="stw-feat-item">
                  <i className="fas fa-gift" aria-hidden="true"></i>
                  <span>Participate<br />in the lucky draw</span>
                </div>
                <div className="stw-feat-sep" aria-hidden="true" />
                <div className="stw-feat-item">
                  <i className="far fa-star" aria-hidden="true"></i>
                  <span>Exciting<br />prize to be won</span>
                </div>
                <div className="stw-feat-sep" aria-hidden="true" />
                <div className="stw-feat-item">
                  <i className="fas fa-award" aria-hidden="true"></i>
                  <span>From<br />ADORN &amp; {reseller.name}</span>
                </div>
              </div>
            </div>
          )}

          {/* ═══════════════════════════════════════════
              STEP 2: SUBMITTED + CREDENTIALS + SPECIAL OFFERS
          ═══════════════════════════════════════════ */}
          {step === 2 && (
            <div className="stw-step2-wrap">
              <div className="stw-submitted-pill">
                <span className="stw-check-circle"><i className="fas fa-check" aria-hidden="true"></i></span>
                <div>
                  <strong>{generatedCreds ? 'Your Entry is Submitted!' : `Welcome back, ${customer?.fullName || ''}!`}</strong>
                  <span>{generatedCreds ? 'Thank you for participating.' : `Connected with ${reseller.name}`}</span>
                </div>
              </div>

              {generatedCreds && (
                <div className="stw-creds-card">
                  <div className="stw-creds-top">
                    <span><i className="fas fa-key" aria-hidden="true"></i> Your Generated ADORN Login</span>
                    <button type="button" onClick={copyCredentials} className="stw-copy-creds-btn">
                      <i className={`fas ${copiedCreds ? 'fa-check' : 'fa-copy'}`} aria-hidden="true"></i>{' '}
                      {copiedCreds ? 'Copied!' : 'Copy'}
                    </button>
                  </div>
                  <div className="stw-creds-vals">
                    <div><small>Username</small><strong>{generatedCreds.username}</strong></div>
                    <div><small>Password</small><strong>{generatedCreds.password}</strong></div>
                  </div>
                  <p className="stw-creds-note">
                    Save these credentials to sign in later and redeem your loyalty points at <strong>{reseller.name}</strong> anytime.
                  </p>
                </div>
              )}

              <p className="stw-offers-sub">
                Now, enjoy these exclusive offers on your <strong>ADORN</strong> purchases!
              </p>

              <div className="stw-gold-ribbon-wrap">
                <span className="stw-gold-line" aria-hidden="true" />
                <span className="stw-gold-ribbon">Special Offers</span>
                <span className="stw-gold-line" aria-hidden="true" />
              </div>

              <div className="stw-offers-list" role="radiogroup" aria-label="Select a special offer">
                {offers.map((offer) => {
                  const isSel = selectedOffer?.id === offer.id;
                  return (
                    <button
                      key={offer.id}
                      type="button"
                      className={`stw-offer-row ${isSel ? 'is-selected' : ''}`}
                      onClick={() => handleSelectOffer(offer)}
                    >
                      <div className="stw-offer-spend">
                        <small>Spend</small>
                        <strong>{offer.spendLabel}</strong>
                      </div>
                      <div className="stw-offer-desc">
                        <strong>{offer.title}</strong>
                        {isSel && <span className="stw-sel-tag"><i className="fas fa-check-circle"></i> Selected Offer</span>}
                      </div>
                      <OfferVisual visual={offer.visual} badgeValue={offer.badgeValue} />
                    </button>
                  );
                })}
              </div>

              <div className="stw-step2-actions">
                <button type="button" className="stw-submit-btn" onClick={() => setStep(3)}>
                  Upload Purchase Invoice &amp; Earn Points <i className="fas fa-arrow-right" aria-hidden="true"></i>
                </button>
                <button type="button" className="stw-ghost-btn" onClick={() => setStep(4)}>
                  View My Loyalty Wallet ({pointsBalance} pts)
                </button>
              </div>

              <p className="stw-terms-note">
                <i className="fas fa-tag" aria-hidden="true"></i> Terms &amp; Conditions Apply. &nbsp;|&nbsp; Offers are valid only on purchases of ADORN products.
              </p>
            </div>
          )}

          {/* ═══════════════════════════════════════════
              STEPS 3 & 4: BIG WHITE WIZARD CONTAINER (IMAGE 3)
          ═══════════════════════════════════════════ */}
          {(step === 3 || step === 4) && (
            <div className="stw-step3-wrap">
              <div className="stw-white-wizard-card">
                {/* 4-Step Progress Bar */}
                <nav className="stw-stepper" aria-label="Wizard Progress">
                  <button type="button" className="stw-step-item is-done" onClick={() => setStep(2)}>
                    <span className="stw-step-num"><i className="fas fa-check"></i></span>
                    <span>Enter Details</span>
                  </button>
                  <button type="button" className="stw-step-item is-done" onClick={() => setStep(2)}>
                    <span className="stw-step-num"><i className="fas fa-check"></i></span>
                    <span>View Offers</span>
                  </button>
                  <button
                    type="button"
                    className={`stw-step-item ${step === 3 ? 'is-current' : 'is-done'}`}
                    onClick={() => setStep(3)}
                  >
                    <span className="stw-step-num">{step === 4 ? <i className="fas fa-check"></i> : '3'}</span>
                    <span>Upload Invoice</span>
                  </button>
                  <button
                    type="button"
                    className={`stw-step-item ${step === 4 ? 'is-current' : ''}`}
                    onClick={() => setStep(4)}
                  >
                    <span className="stw-step-num">4</span>
                    <span>Earn &amp; Redeem</span>
                  </button>
                </nav>

                {step === 3 ? (
                  <>
                    <div className="stw-upload-hero">
                      <div className="stw-inv-illus" aria-hidden="true">
                        <div className="stw-clipboard">
                          <div className="stw-clip-top"></div>
                          <span>INVOICE</span>
                          <div className="stw-clip-lines">
                            <i></i><i></i><i></i>
                          </div>
                          <div className="stw-up-badge"><i className="fas fa-arrow-up"></i></div>
                        </div>
                      </div>

                      <div className="stw-upload-copy">
                        <h2>Upload Your Purchase Invoice</h2>
                        <p>
                          Upload the invoice for your ADORN product purchase to earn Loyalty Points and redeem them at <strong>{reseller.name}</strong>.
                        </p>
                        {selectedOffer && (
                          <div className="stw-chosen-offer-chip">
                            <i className="fas fa-gift" aria-hidden="true"></i>
                            Chosen Offer: <strong>{selectedOffer.spendLabel} — {selectedOffer.title}</strong>
                          </div>
                        )}
                      </div>
                    </div>

                    {invoiceError && (
                      <div className="stw-alert-err" role="alert">
                        <i className="fas fa-exclamation-circle" aria-hidden="true"></i> {invoiceError}
                      </div>
                    )}

                    <form onSubmit={handleUploadInvoice}>
                      <div className="stw-inv-fields-row">
                        <label>
                          Invoice Number
                          <input
                            type="text"
                            placeholder="e.g. INV-2026-0041"
                            value={invoiceNumber}
                            onChange={(e) => setInvoiceNumber(e.target.value)}
                          />
                        </label>
                        <label>
                          Purchase Amount (AED)
                          <input
                            type="number"
                            min="1"
                            step="any"
                            placeholder="e.g. 500"
                            value={purchaseAmount}
                            onChange={(e) => setPurchaseAmount(e.target.value)}
                          />
                        </label>
                        <div className="stw-pts-preview">
                          <small>Points You&apos;ll Earn</small>
                          <strong>+{estimatedPts} Pts</strong>
                        </div>
                      </div>

                      <div
                        className={`stw-dropzone ${dragActive ? 'is-drag' : ''} ${invoiceFile ? 'has-file' : ''}`}
                        onDragOver={(e) => { e.preventDefault(); setDragActive(true); }}
                        onDragLeave={() => setDragActive(false)}
                        onDrop={(e) => {
                          e.preventDefault();
                          setDragActive(false);
                          if (e.dataTransfer.files?.[0]) handleFilePick(e.dataTransfer.files[0]);
                        }}
                      >
                        <i className="fas fa-cloud-upload-alt stw-dz-icon" aria-hidden="true"></i>
                        {invoiceFile ? (
                          <div className="stw-file-chosen">
                            <strong><i className="fas fa-file-invoice"></i> {invoiceFile.name}</strong>
                            <span>({(invoiceFile.size / 1024).toFixed(0)} KB)</span>
                          </div>
                        ) : (
                          <p className="stw-dz-text">
                            <strong>Drag &amp; Drop your invoice here</strong><br />or
                          </p>
                        )}
                        <input
                          ref={fileInputRef}
                          type="file"
                          accept=".jpg,.jpeg,.png,.pdf"
                          hidden
                          onChange={(e) => handleFilePick(e.target.files?.[0])}
                        />
                        <button
                          type="button"
                          className="stw-select-file-btn"
                          onClick={() => fileInputRef.current?.click()}
                        >
                          {invoiceFile ? 'Change File' : 'Select File'}
                        </button>
                        <small className="stw-dz-hint">JPG / PNG / PDF (Max. 5 MB)</small>
                      </div>

                      <button type="submit" className="stw-submit-btn stw-inv-submit" disabled={uploadingInv}>
                        {uploadingInv
                          ? 'Uploading & Crediting Points...'
                          : <>Upload Invoice &amp; Earn +{estimatedPts} Points <i className="fas fa-arrow-right" aria-hidden="true"></i></>}
                      </button>
                    </form>

                    <div className="stw-three-steps-strip">
                      <div>
                        <i className="fas fa-shopping-cart" aria-hidden="true"></i>
                        <strong>Purchase<br />ADORN Products</strong>
                      </div>
                      <span className="stw-strip-div" aria-hidden="true" />
                      <div>
                        <i className="fas fa-coins" aria-hidden="true"></i>
                        <strong>Earn<br />Loyalty Points</strong>
                      </div>
                      <span className="stw-strip-div" aria-hidden="true" />
                      <div>
                        <i className="fas fa-store" aria-hidden="true"></i>
                        <strong>Redeem at the<br />Same Store ({reseller.name})</strong>
                      </div>
                    </div>

                    <div className="stw-store-rule-pill">
                      <i className="fas fa-info-circle" aria-hidden="true"></i>
                      Points can be redeemed only at the store where the purchase was made ({reseller.name}).
                    </div>
                  </>
                ) : (
                  /* STEP 4: EARN & REDEEM POINTS AT THIS PARTICULAR RESELLER */
                  <div className="stw-wallet-panel">
                    {invoiceSuccess && (
                      <div className="stw-alert-ok" role="status">
                        <i className="fas fa-check-circle" aria-hidden="true"></i> {invoiceSuccess}
                      </div>
                    )}

                    <div className="stw-wallet-header">
                      <div>
                        <span className="stw-wallet-eyebrow">
                          <i className="fas fa-store" aria-hidden="true"></i> {reseller.name} Loyalty Wallet
                        </span>
                        <h2>{customer?.fullName || 'Customer'} <small>@{customer?.username}</small></h2>
                      </div>

                      <div className="stw-balance-box">
                        <small>Redeemable Balance</small>
                        <strong>{pointsBalance} <span>Pts</span></strong>
                      </div>
                    </div>

                    {redeemMsg.text && (
                      <div className={redeemMsg.type === 'error' ? 'stw-alert-err' : 'stw-alert-ok'} role="status">
                        <i className={`fas ${redeemMsg.type === 'error' ? 'fa-exclamation-circle' : 'fa-ticket-alt'}`}></i>{' '}
                        {redeemMsg.text}
                      </div>
                    )}

                    <form className="stw-redeem-box" onSubmit={handleRedeem}>
                      <h3><i className="fas fa-gift" aria-hidden="true"></i> Redeem Points at {reseller.name}</h3>
                      <p>Use your earned points anytime with <strong>{reseller.name}</strong> ({reseller.code || reseller.id}).</p>

                      {pointsBalance > 0 && (
                        <div className="stw-quick-pts">
                          {[10, 25, 50, 100].filter((p) => p <= pointsBalance).map((p) => (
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
                            onClick={() => setRedeemPts(String(pointsBalance))}
                            className={String(pointsBalance) === redeemPts ? 'is-on' : ''}
                          >
                            All ({pointsBalance} Pts)
                          </button>
                        </div>
                      )}

                      <div className="stw-redeem-row">
                        <input
                          type="number"
                          min="1"
                          max={Math.max(1, pointsBalance)}
                          placeholder="Points to redeem"
                          value={redeemPts}
                          onChange={(e) => setRedeemPts(e.target.value)}
                          disabled={pointsBalance <= 0}
                        />
                        <input
                          type="text"
                          placeholder="Reward / discount note (optional)"
                          value={redeemNote}
                          onChange={(e) => setRedeemNote(e.target.value)}
                          disabled={pointsBalance <= 0}
                        />
                        <button type="submit" className="stw-select-file-btn" disabled={redeemBusy || pointsBalance <= 0}>
                          {redeemBusy ? 'Redeeming...' : 'Redeem Points'}
                        </button>
                      </div>
                    </form>

                    <div className="stw-wallet-actions">
                      <button type="button" className="stw-select-file-btn" onClick={() => { setInvoiceSuccess(''); setStep(3); }}>
                        <i className="fas fa-plus"></i> Upload Another Invoice
                      </button>
                      <button type="button" className="stw-outline-btn" onClick={() => setStep(2)}>
                        View Special Offers
                      </button>
                      <Link to="/customer-portal" className="stw-outline-btn" style={{ textDecoration: 'none' }}>
                        <i className="fas fa-user-circle"></i> Full Customer Portal
                      </Link>
                      <button type="button" className="stw-outline-btn" onClick={handleCustomerLogout}>
                        Sign Out
                      </button>
                    </div>

                    {redemptions.length > 0 && (
                      <div className="stw-hist-sec">
                        <h4>Redemption Vouchers (Show at {reseller.name})</h4>
                        <div className="stw-hist-list">
                          {redemptions.map((rdm) => (
                            <div key={rdm.id} className="stw-hist-item">
                              <div>
                                <strong className="stw-voucher-code">{rdm.voucherCode}</strong>
                                <span>{rdm.rewardLabel}</span>
                              </div>
                              <div className="stw-hist-right">
                                <span className="stw-pts-minus">-{rdm.pointsRedeemed} pts</span>
                                <small>{rdm.status}</small>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {invoices.length > 0 && (
                      <div className="stw-hist-sec">
                        <h4>Uploaded Invoices</h4>
                        <div className="stw-hist-list">
                          {invoices.map((inv) => (
                            <div key={inv.id} className="stw-hist-item">
                              <div>
                                <strong>Invoice #{inv.invoiceNumber || 'N/A'} (AED {inv.purchaseAmount})</strong>
                                <span>{inv.selectedOfferLabel}</span>
                                {inv.invoiceUrl && (
                                  <div style={{ marginTop: 4 }}>
                                    <a
                                      href={imgUrl(inv.invoiceUrl)}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      style={{ color: '#5b21b6', fontWeight: 700, fontSize: '.74rem' }}
                                    >
                                      Preview Invoice &rarr;
                                    </a>
                                  </div>
                                )}
                              </div>
                              <div className="stw-hist-right">
                                <span className="stw-pts-plus">+{inv.pointsEarned} pts</span>
                                <small>{inv.created_at ? inv.created_at.slice(0, 10) : ''}</small>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              <p className="stw-terms-note">
                <i className="fas fa-tag" aria-hidden="true"></i> Terms &amp; Conditions Apply. &nbsp;|&nbsp; Offers are valid only on purchases of ADORN products.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
