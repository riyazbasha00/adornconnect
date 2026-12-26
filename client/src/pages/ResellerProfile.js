import React, { useState, useEffect } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { fetchReseller, imgUrl } from '../api';
import { QRCodeView } from '../utils/qr';
import ScanToWinWizard from '../components/ScanToWinWizard';
import { SEO } from '../components/SEO';
import './ResellerProfile.css';

const LOGO = 'https://adorn.ae/wp-content/uploads/2026/04/Adorn_Logo_Print_RGB-01.jpg';

function downloadVCard(reseller) {
  const lines = [
    'BEGIN:VCARD',
    'VERSION:3.0',
    `FN:${reseller.name || ''}`,
    `ORG:${reseller.name || ''} (${reseller.tier || 'ADORN Authorized Reseller'})`,
  ];
  if (reseller.contactNumber) lines.push(`TEL;TYPE=WORK,VOICE:${reseller.contactNumber}`);
  if (reseller.mobileNumber) lines.push(`TEL;TYPE=CELL:${reseller.mobileNumber}`);
  if (reseller.email) lines.push(`EMAIL:${reseller.email}`);
  if (reseller.address) {
    lines.push(`ADR;TYPE=WORK:;;${reseller.address.replace(/\r?\n/g, ', ')};${reseller.city || ''}`);
  }
  lines.push(`NOTE:ADORN Authorized Reseller ID: ${reseller.code || reseller.id}`);
  lines.push('END:VCARD');

  const blob = new Blob([lines.join('\r\n')], { type: 'text/vcard;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const safe = String(reseller.name || reseller.code || 'reseller')
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-|-$/g, '');
  a.href = url;
  a.download = `${safe}.vcf`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function ResellerProfile() {
  const { id } = useParams();
  const navigate = useNavigate();

  const [lookupInput, setLookupInput] = useState(id || '');
  const [reseller, setReseller] = useState(null);
  const [offers, setOffers] = useState([]);
  const [settings, setSettings] = useState(null);
  const [showWizard, setShowWizard] = useState(false);
  const [loading, setLoading] = useState(Boolean(id));
  const [error, setError] = useState('');

  useEffect(() => {
    setLookupInput(id || '');
    if (!id) {
      setReseller(null);
      setOffers([]);
      setSettings(null);
      setShowWizard(false);
      setLoading(false);
      setError('');
      return;
    }

    let active = true;
    setLoading(true);
    setError('');
    fetchReseller(id)
      .then((res) => {
        if (!active) return;
        if (res && res.found && res.reseller) {
          setReseller(res.reseller);
          setOffers(Array.isArray(res.offers) ? res.offers : []);
          setSettings(res.settings || null);
          setShowWizard(true);
        } else {
          setReseller(null);
          setOffers([]);
          setSettings(null);
          setShowWizard(false);
          setError('Authorized reseller not found.');
        }
      })
      .catch((err) => {
        if (!active) return;
        setReseller(null);
        setOffers([]);
        setSettings(null);
        setShowWizard(false);
        setError(err.message || 'Authorized reseller not found.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [id]);

  const handleLookup = (e) => {
    e.preventDefault();
    const clean = lookupInput.trim();
    if (!clean) return;
    navigate(`/reseller/${encodeURIComponent(clean)}`);
  };

  const profileUrl = typeof window !== 'undefined'
    ? `${window.location.origin}/reseller/${encodeURIComponent(reseller?.code || id || '')}`
    : `https://adornconnect.com/reseller/${encodeURIComponent(reseller?.code || id || '')}`;

  const isActive = reseller && (reseller.status || 'Active') !== 'Inactive';
  const waNumber = reseller?.mobileNumber ? reseller.mobileNumber.replace(/[^\d]/g, '') : '';

  return (
    <div className="reseller-page">
      <SEO
        title={reseller ? `${reseller.name} — ADORN Scan & Claim Offers` : 'Verify ADORN Authorized Reseller'}
        description={reseller ? `Scan & Claim Special Offers with ${reseller.name} — Official ADORN Authorized Reseller.` : 'Verify an authorized ADORN reseller by ID or QR code.'}
        url={id ? `/reseller/${encodeURIComponent(id)}` : '/reseller'}
      />

      {reseller && showWizard && (
        <ScanToWinWizard
          reseller={reseller}
          offers={offers}
          settings={settings}
          onClose={() => setShowWizard(false)}
        />
      )}

      <div className="rsl-hero">
        <div className="container">
          <span className="rsl-badge">
            <i className="fas fa-store" aria-hidden="true"></i> Partner Verification
          </span>
          <h1>ADORN Authorized Reseller</h1>
          <p>Verify reseller credentials, explore special offers, and claim instant offer codes</p>

          <form className="rsl-lookup-form" onSubmit={handleLookup}>
            <label htmlFor="rsl-code-input" className="rsl-sr-only">
              Enter Reseller Code
            </label>
            <input
              id="rsl-code-input"
              type="text"
              value={lookupInput}
              onChange={(e) => setLookupInput(e.target.value)}
              placeholder="Enter Reseller Code (e.g. RSL-001)"
            />
            <button type="submit">
              <i className="fas fa-search" aria-hidden="true"></i> Verify
            </button>
          </form>
        </div>
      </div>

      <div className="container rsl-body">
        {loading ? (
          <div className="rsl-state-card" role="status">
            <div className="rsl-spinner" aria-hidden="true"></div>
            <p>Loading reseller credentials...</p>
          </div>
        ) : error ? (
          <div className="rsl-state-card is-error" role="alert">
            <i className="fas fa-exclamation-triangle" aria-hidden="true"></i>
            <h2>Reseller Not Found</h2>
            <p>{error}</p>
            <Link to="/where-to-buy" className="rsl-back-btn">
              View Distribution Hubs &rarr;
            </Link>
          </div>
        ) : !reseller ? (
          <div className="rsl-state-card">
            <i className="fas fa-qrcode" aria-hidden="true"></i>
            <h2>Scan a Reseller QR Code or Enter Code Above</h2>
            <p>
              Enter a valid ADORN reseller code (such as <code>RSL-001</code>) or scan an authorized reseller&apos;s QR badge to open Scan &amp; Claim offers and receive your unique single-use redemption code.
            </p>
          </div>
        ) : (
          <article className="rsl-profile-card">
            <div className="rsl-card-top">
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 6 }}>
                {reseller.logo ? (
                  <img
                    src={imgUrl(reseller.logo)}
                    alt={`${reseller.name} logo`}
                    style={{ maxHeight: 54, maxWidth: 180, objectFit: 'contain' }}
                  />
                ) : (
                  <strong style={{ fontSize: '1.15rem', color: '#1e1b4b' }}>{reseller.name}</strong>
                )}
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <img src={LOGO} alt="ADORN" style={{ height: 20, width: 'auto' }} />
                  <span style={{ fontSize: '0.74rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                    Powered by ADORN
                  </span>
                </div>
              </div>
              <div className={`rsl-status-pill ${isActive ? 'is-active' : 'is-inactive'}`}>
                <i className={`fas ${isActive ? 'fa-check-circle' : 'fa-ban'}`} aria-hidden="true"></i>
                {isActive ? 'Verified Active Reseller' : 'Inactive Reseller'}
              </div>
            </div>

            <div className="rsl-card-grid">
              <div className="rsl-info-col">
                <div className="rsl-tags">
                  <span className="rsl-code-pill">{reseller.code || reseller.id}</span>
                  <span className="rsl-tier-pill">{reseller.tier || 'Authorized Reseller'}</span>
                </div>

                <h2>{reseller.name}</h2>

                {reseller.contactPerson && (
                  <p className="rsl-contact-person">
                    <i className="fas fa-user-tie" aria-hidden="true"></i> Contact Person:{' '}
                    <strong>{reseller.contactPerson}</strong>
                  </p>
                )}

                <div className="rsl-details-list">
                  {reseller.contactNumber && (
                    <div className="rsl-detail-item">
                      <span className="rsl-icon"><i className="fas fa-phone-alt" aria-hidden="true"></i></span>
                      <div>
                        <strong>Contact Number</strong>
                        <a href={`tel:${reseller.contactNumber.replace(/\s+/g, '')}`}>{reseller.contactNumber}</a>
                      </div>
                    </div>
                  )}

                  {reseller.mobileNumber && (
                    <div className="rsl-detail-item">
                      <span className="rsl-icon"><i className="fas fa-mobile-alt" aria-hidden="true"></i></span>
                      <div>
                        <strong>Mobile Number</strong>
                        <div className="rsl-mobile-links">
                          <a href={`tel:${reseller.mobileNumber.replace(/\s+/g, '')}`}>{reseller.mobileNumber}</a>
                          {waNumber && (
                            <a
                              href={`https://wa.me/${waNumber}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="rsl-wa-chip"
                            >
                              <i className="fab fa-whatsapp" aria-hidden="true"></i> WhatsApp
                            </a>
                          )}
                        </div>
                      </div>
                    </div>
                  )}

                  {reseller.email && (
                    <div className="rsl-detail-item">
                      <span className="rsl-icon"><i className="fas fa-envelope" aria-hidden="true"></i></span>
                      <div>
                        <strong>Email Address</strong>
                        <a href={`mailto:${reseller.email}`}>{reseller.email}</a>
                      </div>
                    </div>
                  )}

                  {(reseller.address || reseller.city) && (
                    <div className="rsl-detail-item">
                      <span className="rsl-icon"><i className="fas fa-map-marker-alt" aria-hidden="true"></i></span>
                      <div>
                        <strong>Address</strong>
                        <span>
                          {reseller.address}
                          {reseller.address && reseller.city ? ', ' : ''}
                          {reseller.city}
                        </span>
                      </div>
                    </div>
                  )}
                </div>

                <div className="rsl-card-actions">
                  <button
                    type="button"
                    className="rsl-vcf-btn"
                    style={{ background: 'linear-gradient(135deg, #6d28d9, #4c1d95)' }}
                    onClick={() => setShowWizard(true)}
                  >
                    <i className="fas fa-gift" aria-hidden="true"></i> Scan &amp; Claim Special Offers
                  </button>
                  <button type="button" className="rsl-products-btn" onClick={() => downloadVCard(reseller)}>
                    <i className="fas fa-address-card" aria-hidden="true" style={{ marginRight: 6 }}></i> Save Contact (.vcf)
                  </button>
                  <Link to="/products" className="rsl-products-btn">
                    Browse ADORN Products &rarr;
                  </Link>
                </div>
              </div>

              <div className="rsl-qr-col">
                <div className="rsl-qr-frame">
                  <QRCodeView value={profileUrl} size={172} color="#322160" />
                </div>
                <div className="rsl-qr-caption">
                  <i className="fas fa-qrcode" aria-hidden="true"></i> Official Reseller QR
                </div>
                <div className="rsl-qr-sub">ID: {reseller.code || reseller.id}</div>
              </div>
            </div>
          </article>
        )}
      </div>
    </div>
  );
}
