import React, { useState } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import './Header.css';

const LOGO = 'https://adorn.ae/wp-content/uploads/2026/04/Adorn_Logo_Print_RGB-01.jpg';

const NAV_ITEMS = [
  { label: 'Home', to: '/' },
  { label: 'Portfolio', to: '/portfolio' },
  { label: 'AMC Services', to: '/amc-services' },
  { label: 'Adorn Academy', to: '/academy' },
  { label: 'Resources', to: '/resources' },
  { label: 'Partner Network', to: '/partner-network' },
  { label: 'Products', to: '/products' },
  { label: 'Where to buy', to: '/where-to-buy' },
  { label: 'Projects', to: '/projects' },
  { label: 'Support', to: '/support' },
];

export default function Header() {
  const [query, setQuery] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const [showMobileSearch, setShowMobileSearch] = useState(false);
  const [mobileQuery, setMobileQuery] = useState('');
  const navigate = useNavigate();
  const location = useLocation();
  const isInsightsPage = location.pathname === '/insights' || location.pathname.startsWith('/insights/');

  const handleSearch = (e) => {
    e.preventDefault();
    if (query.trim()) navigate('/products?q=' + encodeURIComponent(query.trim()));
  };

  return (
    <>
      <div className="top-bar">
        <div className="container top-bar-inner">
          <div className="tb-left">
            <a href="tel:+97143381499" className="tb-contact-link"><i className="fas fa-phone"></i> +971 4 338 1499</a>
            <span className="tb-sep" aria-hidden="true">|</span>
            <a href="mailto:info@adornconnect.com" className="tb-contact-link"><i className="fas fa-envelope"></i> info@adornconnect.com</a>
          </div>
          <div className="tb-right">
            <Link to="/reseller-login" className="tb-verify-link" style={{ color: '#fde047', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
              <i className="fas fa-store-alt"></i> Reseller Login
            </Link>
            <Link to="/customer-portal" className="tb-verify-link" style={{ color: '#e9d5ff', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
              <i className="fas fa-gift"></i> Customer Login
            </Link>
            <Link to="/verify" className="tb-verify-link" style={{ color: '#ff9a3d', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
              <i className="fas fa-award"></i> Verify Certificate
            </Link>
          </div>
        </div>
      </div>

      <header className="header">
        <div className="container header-inner">
          <Link to="/" className="logo">
            <img src={LOGO} alt="ADORN — Structured Cabling & Security Solutions Dubai" width="140" height="40" />
          </Link>
          <form className="search-bar" onSubmit={handleSearch}>
            <input
              type="text"
              placeholder="Search products..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <button type="submit"><i className="fas fa-search"></i></button>
          </form>
          <Link
            to="/insights"
            className={`header-insights-cta${isInsightsPage ? ' is-active' : ''}`}
            aria-current={isInsightsPage ? 'page' : undefined}
          >
            <svg
              className="insights-sparkles"
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              aria-hidden="true"
            >
              <path
                d="M17 6L12 1M11 12H4M15 17L10 21"
                stroke="#fb7185"
                strokeWidth="2.4"
                strokeLinecap="round"
              />
            </svg>
            <span className="insights-icon-wrap" aria-hidden="true">
              <svg width="24" height="22" viewBox="0 0 26 22" fill="none">
                <path
                  d="M13 5.2C10.8 3.6 7.5 3.1 4 3.5C3.1 3.6 2.5 4.3 2.5 5.2V16.8C2.5 17.6 3.2 18.2 4 18.1C7.3 17.7 10.6 18.1 13 19.6M13 5.2C15.2 3.6 18.5 3.1 22 3.5C22.9 3.6 23.5 4.3 23.5 5.2V16.8C23.5 17.6 22.8 18.2 22 18.1C18.7 17.7 15.4 18.1 13 19.6M13 5.2V19.6"
                  stroke="currentColor"
                  strokeWidth="1.9"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <path
                  d="M5.8 7.5C7.6 7.3 9.4 7.6 10.6 8.3M5.8 11.2C7.6 11 9.4 11.3 10.6 12M20.2 7.5C18.4 7.3 16.6 7.6 15.4 8.3M20.2 11.2C18.4 11 16.6 11.3 15.4 12"
                  stroke="currentColor"
                  strokeWidth="1.4"
                  strokeLinecap="round"
                />
              </svg>
            </span>
            <span className="insights-cta-text">
              <span className="insights-cta-brand">ADORN</span>{' '}
              <span className="insights-cta-sub">Insights</span>
            </span>
          </Link>
          <div className="header-actions">
            <button className="mobile-search-btn" onClick={() => setShowMobileSearch(true)}>
              <i className="fas fa-search"></i>
            </button>
            <button className="hamburger" onClick={() => setMenuOpen(!menuOpen)}>
              <i className={`fas fa-${menuOpen ? 'times' : 'bars'}`}></i>
            </button>
          </div>
        </div>
      </header>

      {showMobileSearch && (
        <div className="mobile-search-overlay" onClick={() => { setShowMobileSearch(false); setMobileQuery(''); }}>
          <div className="mobile-search-box" onClick={e => e.stopPropagation()}>
            <form onSubmit={e => { e.preventDefault(); if (mobileQuery.trim()) { navigate('/products?q=' + encodeURIComponent(mobileQuery.trim())); setShowMobileSearch(false); setMobileQuery(''); } }}>
              <input autoFocus type="text" placeholder="Search products..." value={mobileQuery} onChange={e => setMobileQuery(e.target.value)} />
              <button type="submit"><i className="fas fa-search"></i></button>
            </form>
            <button className="mobile-search-close" onClick={() => { setShowMobileSearch(false); setMobileQuery(''); }}><i className="fas fa-times"></i></button>
          </div>
        </div>
      )}

      <nav className={`cat-nav ${menuOpen ? 'open' : ''}`}>
        <div className="container cat-nav-inner">
          {NAV_ITEMS.map(item => (
            <Link
              key={item.to}
              to={item.to}
              className="cat-link"
              onClick={() => setMenuOpen(false)}
            >
              {item.label}
            </Link>
          ))}
        </div>
      </nav>
    </>
  );
}
