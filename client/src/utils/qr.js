import React from 'react';
import QRCode from 'qrcode';

/**
 * Generates an array of rows with boolean values (true = dark, false = light)
 * using the standard ISO-18004 qrcode library.
 */
export function generateQRMatrix(text) {
  const input = String(text || '');
  if (!input) return null;
  try {
    const qr = QRCode.create(input, { errorCorrectionLevel: 'M' });
    const count = qr.modules.size;
    const data = qr.modules.data;
    const matrix = [];
    for (let r = 0; r < count; r++) {
      const row = [];
      for (let c = 0; c < count; c++) {
        row.push(Boolean(data[r * count + c]));
      }
      matrix.push(row);
    }
    return matrix;
  } catch (err) {
    console.warn('QR code generator error:', err);
    return null;
  }
}

/**
 * React Component to render a scan-ready SVG QR Code with a 4-module quiet zone.
 */
export function QRCodeView({ value, size = 160, color = '#322160', bgColor = '#ffffff', className = '' }) {
  const matrix = React.useMemo(() => {
    return generateQRMatrix(value);
  }, [value]);

  if (!matrix || !matrix.length) {
    const fallbackUrl = `https://api.qrserver.com/v1/create-qr-code/?size=${size}x${size}&data=${encodeURIComponent(value || '')}`;
    return (
      <img
        src={fallbackUrl}
        alt="QR Code"
        width={size}
        height={size}
        className={className}
        style={{ display: 'block', borderRadius: 4 }}
      />
    );
  }

  const moduleCount = matrix.length;
  const quiet = 4;
  const total = moduleCount + quiet * 2;

  return (
    <svg
      viewBox={`0 0 ${total} ${total}`}
      width={size}
      height={size}
      className={className}
      style={{ display: 'block', background: bgColor, borderRadius: 4 }}
      shapeRendering="crispEdges"
      role="img"
      aria-label={`QR code for ${value}`}
    >
      <rect width={total} height={total} fill={bgColor} />
      {matrix.map((row, r) =>
        row.map((isDark, c) => {
          if (!isDark) return null;
          return (
            <rect
              key={`${r}-${c}`}
              x={c + quiet}
              y={r + quiet}
              width={1.04}
              height={1.04}
              fill={color}
            />
          );
        })
      )}
    </svg>
  );
}

export default QRCodeView;
