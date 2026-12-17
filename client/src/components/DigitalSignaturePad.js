import React, { useRef, useState, useEffect } from 'react';
import { saveErpSignature } from '../api';

export default function DigitalSignaturePad({ token, user, onUserUpdated }) {
  const canvasRef = useRef(null);
  const drawingRef = useRef(false);
  const [hasInk, setHasInk] = useState(false);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState({ type: '', text: '' });

  const clearCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    setHasInk(false);
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#111827';
  }, []);

  const getCoords = (e) => {
    const canvas = canvasRef.current;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY
    };
  };

  const handlePointerDown = (e) => {
    e.preventDefault();
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture(e.pointerId);
    const ctx = canvas.getContext('2d');
    const { x, y } = getCoords(e);
    ctx.beginPath();
    ctx.moveTo(x, y);
    drawingRef.current = true;
    setHasInk(true);
    setStatus({ type: '', text: '' });
  };

  const handlePointerMove = (e) => {
    if (!drawingRef.current) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const { x, y } = getCoords(e);
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const handlePointerUp = (e) => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    try {
      canvasRef.current.releasePointerCapture(e.pointerId);
    } catch {}
  };

  const handleUploadImage = (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    setStatus({ type: '', text: '' });

    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        ctx.clearRect(0, 0, canvas.width, canvas.height);

        const pad = 8;
        const maxW = canvas.width - pad * 2;
        const maxH = canvas.height - pad * 2;
        const ratio = Math.min(maxW / img.width, maxH / img.height, 1);
        const drawW = img.width * ratio;
        const drawH = img.height * ratio;
        const dx = (canvas.width - drawW) / 2;
        const dy = (canvas.height - drawH) / 2;

        ctx.drawImage(img, dx, dy, drawW, drawH);
        setHasInk(true);
      };
      img.onerror = () => {
        setStatus({ type: 'error', text: 'Could not read image file.' });
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleSave = async () => {
    if (!hasInk) {
      setStatus({ type: 'error', text: 'Please draw or upload your signature before saving.' });
      return;
    }
    setSaving(true);
    setStatus({ type: '', text: '' });
    try {
      const dataUrl = canvasRef.current.toDataURL('image/png');
      const res = await saveErpSignature(token, dataUrl);
      if (res && res.ok && res.user) {
        onUserUpdated(res.user);
        setStatus({ type: 'success', text: res.message || 'Digital signature saved to your account.' });
      }
    } catch (err) {
      setStatus({ type: 'error', text: err.message || 'Failed to save signature.' });
    } finally {
      setSaving(false);
    }
  };

  const handleRemove = async () => {
    setSaving(true);
    setStatus({ type: '', text: '' });
    try {
      const res = await saveErpSignature(token, '');
      if (res && res.ok && res.user) {
        onUserUpdated(res.user);
        clearCanvas();
        setStatus({ type: 'success', text: res.message || 'Digital signature removed.' });
      }
    } catch (err) {
      setStatus({ type: 'error', text: err.message || 'Failed to remove signature.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="erp-sig-section">
      <div className="erp-sig-head">
        <div>
          <span className="erp-eyebrow">DIGITAL SIGNATURE</span>
          <h3>Account Digital Signature</h3>
          <p>
            Draw or upload your signature below. It appears next to <strong>Prepared BY</strong> ({user.fullName || user.username}) in downloaded Sales Order Excel and PDF files.
          </p>
        </div>
      </div>

      {status.text && (
        <div className={`erp-alert ${status.type === 'success' ? 'erp-alert-success' : 'erp-alert-error'}`}>
          <i className={`fas fa-${status.type === 'success' ? 'check-circle' : 'exclamation-circle'}`}></i>
          <span>{status.text}</span>
        </div>
      )}

      <div className="erp-sig-grid">
        <div className="erp-sig-pad-wrap">
          <div className="erp-sig-pad-bar">
            <span>Sign inside box or upload PNG/JPG</span>
            <div className="erp-sig-pad-tools">
              <label className="erp-sig-upload-btn">
                <i className="fas fa-upload"></i> Upload Image
                <input type="file" accept="image/png,image/jpeg,image/webp" onChange={handleUploadImage} hidden />
              </label>
              <button type="button" className="erp-sig-clear-btn" onClick={clearCanvas}>
                <i className="fas fa-eraser"></i> Clear
              </button>
            </div>
          </div>

          <canvas
            ref={canvasRef}
            width={420}
            height={140}
            className="erp-sig-canvas"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
          />

          <div className="erp-sig-actions">
            <button
              type="button"
              className="erp-login-btn erp-sig-save-btn"
              onClick={handleSave}
              disabled={saving}
            >
              <i className="fas fa-signature"></i>
              <span>{saving ? 'Saving...' : 'Save Digital Signature'}</span>
            </button>
          </div>
        </div>

        <div className="erp-sig-preview-box">
          <span className="erp-detail-label">Saved Signature on File</span>
          {user && user.signature ? (
            <>
              <div className="erp-sig-saved-frame">
                <img src={user.signature} alt={`${user.fullName || user.username} signature`} />
              </div>
              <div className="erp-sig-saved-meta">
                <span>Prepared BY: <strong>{user.fullName || user.username}</strong></span>
                <button
                  type="button"
                  className="erp-act-btn erp-act-del"
                  onClick={handleRemove}
                  disabled={saving}
                >
                  <i className="fas fa-trash-alt"></i> Remove
                </button>
              </div>
            </>
          ) : (
            <div className="erp-sig-empty">
              <i className="fas fa-pen-nib"></i>
              <p>No digital signature saved yet.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
