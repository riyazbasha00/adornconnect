import React, { useState, useEffect, useMemo } from 'react';
import { fetchErpSettings, updateErpSettings } from '../api';

const DEFAULT_SETTINGS = {
  soNumberPrefix: 'SO-',
  soYearFormat: 'YYYY',
  soSeparator: '-',
  soSeqDigits: 4,
  soNextSequence: 1
};

function computeLocalPreview(settings) {
  const prefix = String(settings.soNumberPrefix || 'SO-');
  const yearFmt = String(settings.soYearFormat || 'YYYY').toUpperCase();
  const sep = settings.soSeparator !== undefined ? String(settings.soSeparator) : '-';
  const digits = Math.min(8, Math.max(2, parseInt(settings.soSeqDigits, 10) || 4));
  const seq = Math.max(1, parseInt(settings.soNextSequence, 10) || 1);
  const fullYear = String(new Date().getFullYear());

  let base = prefix;
  if (yearFmt === 'NONE') {
    if (sep && !prefix.endsWith(sep) && !prefix.endsWith('-') && !prefix.endsWith('/')) {
      base = prefix + sep;
    }
  } else {
    const yearStr = yearFmt === 'YY' ? fullYear.slice(-2) : fullYear;
    base = prefix + yearStr + sep;
  }
  return base + String(seq).padStart(digits, '0');
}

export default function ErpSoFormatSettings({ token }) {
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [serverPreview, setServerPreview] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState({ type: '', text: '' });

  useEffect(() => {
    if (!token) return;
    setLoading(true);
    fetchErpSettings(token)
      .then((res) => {
        if (res && res.settings) {
          setSettings({ ...DEFAULT_SETTINGS, ...res.settings });
          if (res.preview) setServerPreview(res.preview);
        }
      })
      .catch((err) => {
        setStatus({ type: 'error', text: err.message || 'Failed to load configuration.' });
      })
      .finally(() => setLoading(false));
  }, [token]);

  const liveSample = useMemo(() => computeLocalPreview(settings), [settings]);

  const handleSave = async (e) => {
    e.preventDefault();
    setStatus({ type: '', text: '' });
    if (!String(settings.soNumberPrefix || '').trim()) {
      setStatus({ type: 'error', text: 'Prefix is required.' });
      return;
    }

    setSaving(true);
    try {
      const res = await updateErpSettings(token, settings);
      if (res && res.ok && res.settings) {
        setSettings(res.settings);
        if (res.preview) setServerPreview(res.preview);
        setStatus({
          type: 'success',
          text: `Format saved! Next newly created Sales Order will be: ${res.preview}`
        });
      }
    } catch (err) {
      setStatus({ type: 'error', text: err.message || 'Failed to save configuration.' });
    } finally {
      setSaving(false);
    }
  };

  const handleReset = () => {
    setSettings({ ...DEFAULT_SETTINGS });
    setStatus({ type: '', text: '' });
  };

  return (
    <section className="erp-admin-panel">
      <div className="erp-panel-head">
        <div>
          <span className="erp-eyebrow">SYSTEM CONFIGURATION</span>
          <h2>Sales Order Number Format</h2>
          <p>
            Configure the automatic Sales Order number format applied to all newly created Sales Orders.
          </p>
        </div>
        <div className="erp-so-preview-badge">
          <span>Format Sample</span>
          <strong>{liveSample}</strong>
        </div>
      </div>

      {status.text && (
        <div className={`erp-alert ${status.type === 'success' ? 'erp-alert-success' : 'erp-alert-error'}`}>
          <i className={`fas fa-${status.type === 'success' ? 'check-circle' : 'exclamation-circle'}`}></i>
          <span>{status.text}</span>
        </div>
      )}

      {loading ? (
        <p className="erp-muted">Loading configuration...</p>
      ) : (
        <form className="erp-create-user-form" onSubmit={handleSave}>
          <div className="erp-format-grid">
            <div className="erp-field">
              <label htmlFor="fmt-prefix">Prefix *</label>
              <input
                id="fmt-prefix"
                type="text"
                maxLength={24}
                placeholder="e.g. SO- or ADORN-"
                value={settings.soNumberPrefix}
                onChange={(e) => setSettings({ ...settings, soNumberPrefix: e.target.value })}
                disabled={saving}
                required
              />
            </div>

            <div className="erp-field">
              <label htmlFor="fmt-year">Year Format</label>
              <select
                id="fmt-year"
                value={settings.soYearFormat}
                onChange={(e) => setSettings({ ...settings, soYearFormat: e.target.value })}
                disabled={saving}
              >
                <option value="YYYY">4-Digit Year ({new Date().getFullYear()})</option>
                <option value="YY">2-Digit Year ({String(new Date().getFullYear()).slice(-2)})</option>
                <option value="NONE">No Year</option>
              </select>
            </div>

            <div className="erp-field">
              <label htmlFor="fmt-sep">Separator</label>
              <select
                id="fmt-sep"
                value={settings.soSeparator}
                onChange={(e) => setSettings({ ...settings, soSeparator: e.target.value })}
                disabled={saving}
              >
                <option value="-">Dash (-)</option>
                <option value="/">Slash (/)</option>
                <option value="">None</option>
              </select>
            </div>

            <div className="erp-field">
              <label htmlFor="fmt-digits">Sequence Digits (Padding)</label>
              <select
                id="fmt-digits"
                value={settings.soSeqDigits}
                onChange={(e) => setSettings({ ...settings, soSeqDigits: Number(e.target.value) })}
                disabled={saving}
              >
                <option value={3}>3 Digits (001)</option>
                <option value={4}>4 Digits (0001)</option>
                <option value={5}>5 Digits (00001)</option>
                <option value={6}>6 Digits (000001)</option>
              </select>
            </div>

            <div className="erp-field">
              <label htmlFor="fmt-seq">Starting / Min Sequence #</label>
              <input
                id="fmt-seq"
                type="number"
                min="1"
                step="1"
                value={settings.soNextSequence}
                onChange={(e) => setSettings({ ...settings, soNextSequence: Math.max(1, parseInt(e.target.value, 10) || 1) })}
                disabled={saving}
              />
            </div>
          </div>

          <div className="erp-format-live-bar">
            <div>
              <span className="erp-detail-label">Current Saved Next Order #</span>
              <strong className="erp-mono" style={{ fontSize: '1rem' }}>
                {serverPreview || liveSample}
              </strong>
            </div>
            <div className="erp-format-actions">
              <button type="button" className="erp-ws-sec-btn" onClick={handleReset} disabled={saving}>
                Reset Default
              </button>
              <button type="submit" className="erp-login-btn erp-create-btn" disabled={saving}>
                <i className="fas fa-save"></i>
                <span>{saving ? 'Saving...' : 'Save Format'}</span>
              </button>
            </div>
          </div>
        </form>
      )}
    </section>
  );
}
