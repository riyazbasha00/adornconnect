const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

// Standard CRC32 table for pure-Node PNG encoding
const CRC_TABLE = (() => {
  const tbl = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    tbl[i] = c >>> 0;
  }
  return tbl;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

/**
 * Converts pdfjs image data (GRAYSCALE_1BPP=1, RGB_24BPP=2, RGBA_32BPP=3)
 * into a compressed PNG buffer, downsampling large photos to maxWidth=960px.
 */
function encodePdfImageToPng(imgObj, maxWidth = 960) {
  const { width: srcW, height: srcH, data: srcData, kind } = imgObj || {};
  if (!srcW || !srcH || !srcData || !srcData.length) return null;

  let dstW = srcW;
  let dstH = srcH;
  if (srcW > maxWidth) {
    const ratio = maxWidth / srcW;
    dstW = maxWidth;
    dstH = Math.max(1, Math.round(srcH * ratio));
  }

  // Convert source into RGBA scanlines (or RGB when opaque)
  const useAlpha = kind === 3;
  const channels = useAlpha ? 4 : 3;
  const rowStride = 1 + dstW * channels;
  const raw = Buffer.alloc(dstH * rowStride);

  for (let y = 0; y < dstH; y++) {
    const sy = Math.min(srcH - 1, Math.floor((y * srcH) / dstH));
    const rowOut = y * rowStride;
    raw[rowOut] = 0; // filter type 0 (None)

    for (let x = 0; x < dstW; x++) {
      const sx = Math.min(srcW - 1, Math.floor((x * srcW) / dstW));
      const dstIdx = rowOut + 1 + x * channels;

      if (kind === 3) {
        const sIdx = (sy * srcW + sx) * 4;
        raw[dstIdx] = srcData[sIdx];
        raw[dstIdx + 1] = srcData[sIdx + 1];
        raw[dstIdx + 2] = srcData[sIdx + 2];
        raw[dstIdx + 3] = srcData[sIdx + 3];
      } else if (kind === 2) {
        const sIdx = (sy * srcW + sx) * 3;
        raw[dstIdx] = srcData[sIdx];
        raw[dstIdx + 1] = srcData[sIdx + 1];
        raw[dstIdx + 2] = srcData[sIdx + 2];
      } else if (kind === 1) {
        // 1-bit monochrome packed bitmap
        const bitPos = sy * srcW + sx;
        const byteVal = srcData[bitPos >> 3] || 0;
        const bit = (byteVal >> (7 - (bitPos & 7))) & 1;
        const v = bit ? 255 : 0;
        raw[dstIdx] = v;
        raw[dstIdx + 1] = v;
        raw[dstIdx + 2] = v;
      } else {
        const sIdx = sy * srcW + sx;
        const v = srcData[sIdx] ?? 0;
        raw[dstIdx] = v;
        raw[dstIdx + 1] = v;
        raw[dstIdx + 2] = v;
      }
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(dstW, 0);
  ihdr.writeUInt32BE(dstH, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = useAlpha ? 6 : 2; // color type RGBA or RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const idat = zlib.deflateSync(raw, { level: 6 });
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([sig, pngChunk('IHDR', ihdr), pngChunk('IDAT', idat), pngChunk('IEND', Buffer.alloc(0))]);
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function mulMat(m1, m2) {
  return [
    m1[0] * m2[0] + m1[2] * m2[1],
    m1[1] * m2[0] + m1[3] * m2[1],
    m1[0] * m2[2] + m1[2] * m2[3],
    m1[1] * m2[2] + m1[3] * m2[3],
    m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
    m1[1] * m2[4] + m1[3] * m2[5] + m1[5],
  ];
}

function getPdfObjectAsync(store, id) {
  return new Promise((resolve) => {
    try {
      if (store.has(id)) {
        return resolve(store.get(id));
      }
      store.get(id, (obj) => resolve(obj || null));
    } catch {
      resolve(null);
    }
  });
}

function clusterSpansIntoCells(textItems, pageHeight) {
  // Clean and filter out page numbers & zero-width artifacts
  const spans = [];
  for (const it of textItems) {
    const str = (it.str || '').replace(/\u00a0/g, ' ');
    if (!str.trim()) continue;
    const x = it.transform[4];
    const y = it.transform[5];
    const h = Math.max(it.height || 0, Math.abs(it.transform[3]) || 0, 10);
    const w = Math.max(it.width || 0, str.length * h * 0.45);
    // Filter slide/page footer numbers at bottom corners
    if (y < 42 && /^\d{1,3}$/.test(str.trim())) continue;
    spans.push({ str: str.trimEnd(), x, y, h, w, fontName: it.fontName || '' });
  }

  // Group into horizontal line fragments splitting when X gap > 28pt (preserves columns!)
  spans.sort((a, b) => (Math.abs(b.y - a.y) > 4 ? b.y - a.y : a.x - b.x));

  const lines = [];
  for (const sp of spans) {
    let placed = false;
    for (let i = lines.length - 1; i >= 0; i--) {
      const ln = lines[i];
      if (Math.abs(ln.y - sp.y) <= Math.max(4, Math.min(ln.h, sp.h) * 0.4)) {
        const gap = sp.x - ln.xEnd;
        if (gap >= -8 && gap <= 28) {
          ln.text += (gap > 2 && !ln.text.endsWith(' ') && !sp.str.startsWith(' ') ? ' ' : '') + sp.str.trimStart();
          ln.xEnd = Math.max(ln.xEnd, sp.x + sp.w);
          ln.h = Math.max(ln.h, sp.h);
          placed = true;
          break;
        }
      } else if (ln.y - sp.y > 12) {
        break;
      }
    }
    if (!placed) {
      lines.push({
        text: sp.str.trim(),
        x: sp.x,
        xEnd: sp.x + sp.w,
        y: sp.y,
        h: sp.h,
        fontName: sp.fontName,
      });
    }
  }
  return lines.filter((l) => l.text.length > 0);
}

function buildParagraphsFromColumnLines(colLines) {
  if (!colLines || colLines.length === 0) return '';
  const sorted = [...colLines].sort((a, b) => b.y - a.y);

  // Merge consecutive lines into heading/paragraph units
  const blocks = [];
  let cur = null;

  const flush = () => {
    if (!cur) return;
    const text = cur.lines.join(' ').replace(/\s+/g, ' ').trim();
    if (!text) { cur = null; return; }

    // Format numbered labels like "01 Assess Today:" or bold lead-in labels like "Education:"
    if (/^\d{2}$/.test(text)) {
      blocks.push(`<span class="rte-stage-num">${escapeHtml(text)}</span>`);
    } else if (cur.h >= 34) {
      blocks.push(`<h2 class="rte-hero-h">${escapeHtml(text)}</h2>`);
    } else if (cur.h >= 24) {
      blocks.push(`<h2>${escapeHtml(text)}</h2>`);
    } else if (cur.h >= 19) {
      blocks.push(`<h3 class="rte-pull-quote">${escapeHtml(text)}</h3>`);
    } else if (/^[A-Za-z0-9\s&/-]{2,34}:\s/.test(text)) {
      const colonIdx = text.indexOf(':');
      const lead = text.slice(0, colonIdx + 1);
      const rest = text.slice(colonIdx + 1);
      blocks.push(`<p><strong>${escapeHtml(lead)}</strong>${escapeHtml(rest)}</p>`);
    } else if (/^[•\-]\s+/.test(text)) {
      blocks.push(`<p>&bull; ${escapeHtml(text.replace(/^[•\-]\s+/, ''))}</p>`);
    } else {
      blocks.push(`<p>${escapeHtml(text)}</p>`);
    }
    cur = null;
  };

  for (const ln of sorted) {
    if (!cur) {
      cur = { y: ln.y, lastY: ln.y, h: ln.h, lines: [ln.text] };
      continue;
    }
    const dy = cur.lastY - ln.y;
    const sameFontSize = Math.abs(cur.h - ln.h) <= 2.5;
    const maxLineStep = Math.max(cur.h * 1.65, 22);
    const isStandaloneNum = /^\d{2}$/.test(ln.text) || /^\d{2}$/.test(cur.lines[0]);
    const isNewHeadingOrLead = /^[A-Za-z0-9\s&/-]{2,34}:\s/.test(ln.text);

    if (sameFontSize && dy <= maxLineStep && !isStandaloneNum && !isNewHeadingOrLead) {
      cur.lines.push(ln.text);
      cur.lastY = ln.y;
    } else {
      flush();
      cur = { y: ln.y, lastY: ln.y, h: ln.h, lines: [ln.text] };
    }
  }
  flush();
  return blocks.join('\n');
}

function splitLinesByXColumns(lines) {
  if (!lines || lines.length === 0) return [];
  // Bucket X starts cleanly (tolerating minor indentation <= 36pt)
  const sortedByX = [...lines].sort((a, b) => a.x - b.x);
  const clusters = [];
  for (const ln of sortedByX) {
    const match = clusters.find((c) => Math.abs(c.anchorX - ln.x) <= 50);
    if (match) {
      match.lines.push(ln);
    } else {
      clusters.push({ anchorX: ln.x, lines: [ln] });
    }
  }
  // Ensure clusters are genuinely separate horizontal columns (overlapping Y ranges, non-overlapping X)
  if (clusters.length >= 2 && clusters.length <= 4) {
    const hasVerticalOverlap = clusters.some((cA, idx) =>
      clusters.slice(idx + 1).some((cB) => {
        const minYA = Math.min(...cA.lines.map((l) => l.y));
        const maxYA = Math.max(...cA.lines.map((l) => l.y));
        const minYB = Math.min(...cB.lines.map((l) => l.y));
        const maxYB = Math.max(...cB.lines.map((l) => l.y));
        return Math.min(maxYA, maxYB) - Math.max(minYA, minYB) >= -10;
      })
    );
    if (hasVerticalOverlap) {
      clusters.sort((a, b) => a.anchorX - b.anchorX);
      return clusters;
    }
  }
  return [{ anchorX: sortedByX[0].x, lines }];
}

function isDarkColorArgs(rgb) {
  if (!Array.isArray(rgb) || rgb.length < 3) return false;
  const lum = (0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]) / 255;
  return lum < 0.28;
}

function isLightColorArgs(rgb) {
  if (!Array.isArray(rgb) || rgb.length < 3) return false;
  const lum = (0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]) / 255;
  return lum > 0.78;
}

function ensurePdfRuntimePolyfills() {
  if (typeof Promise.withResolvers !== 'function') {
    Promise.withResolvers = function withResolvers() {
      let resolve;
      let reject;
      const promise = new Promise((res, rej) => {
        resolve = res;
        reject = rej;
      });
      return { promise, resolve, reject };
    };
  }

  if (typeof process !== 'undefined' && typeof process.getBuiltinModule !== 'function') {
    process.getBuiltinModule = function getBuiltinModule(id) {
      try {
        return require(id.startsWith('node:') ? id : `node:${id}`);
      } catch {
        return require(id);
      }
    };
  }

  if (typeof URL !== 'undefined' && typeof URL.parse !== 'function') {
    URL.parse = function parseUrl(input, base) {
      try {
        return new URL(input, base);
      } catch {
        return null;
      }
    };
  }

  if (typeof Array.prototype.toSpliced !== 'function') {
    Object.defineProperty(Array.prototype, 'toSpliced', {
      configurable: true,
      writable: true,
      value: function toSpliced(start, deleteCount, ...items) {
        const copy = this.slice();
        copy.splice(start, deleteCount, ...items);
        return copy;
      },
    });
  }
}

/**
 * Parses a `.pdf` buffer into structured webpage HTML sections + extracted PNG pictures
 * saved into `uploadsDir`, reproducing multi-column cards, headings, and imagery cleanly
 * as native webpage content (without embedding a PDF iframe).
 */
async function parsePdfToHtml(pdfBuffer, uploadsDir) {
  ensurePdfRuntimePolyfills();
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const data = new Uint8Array(pdfBuffer);
  const doc = await pdfjs.getDocument({ data, verbosity: 0 }).promise;

  if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });
  const stamp = Date.now();
  let imgCounter = 0;
  let coverImage = '';
  let detectedTitle = '';
  let detectedSubtitle = '';
  let detectedEdition = '';

  const sectionHtmls = [];

  for (let pNum = 1; pNum <= doc.numPages; pNum++) {
    const page = await doc.getPage(pNum);
    const vp = page.getViewport({ scale: 1 });
    const [textContent, ops] = await Promise.all([page.getTextContent(), page.getOperatorList()]);

    const lines = clusterSpansIntoCells(textContent.items, vp.height);

    // Detect page-level images via CTM + dark/light text polarity
    let ctm = [1, 0, 0, 1, 0, 0];
    const matStack = [];
    const placedImages = [];
    let lightTextOps = 0;
    let totalTextFillOps = 0;
    let lastFillRgb = null;

    for (let i = 0; i < ops.fnArray.length; i++) {
      const fn = ops.fnArray[i];
      const args = ops.argsArray[i];
      if (fn === pdfjs.OPS.save) matStack.push([...ctm]);
      else if (fn === pdfjs.OPS.restore) ctm = matStack.pop() || [1, 0, 0, 1, 0, 0];
      else if (fn === pdfjs.OPS.transform) ctm = mulMat(ctm, args);
      else if (fn === pdfjs.OPS.setFillRGBColor) lastFillRgb = args;
      else if (fn === pdfjs.OPS.showText || fn === pdfjs.OPS.showSpacedText) {
        if (lastFillRgb) {
          totalTextFillOps++;
          if (isLightColorArgs(lastFillRgb)) lightTextOps++;
        }
      } else if (fn === pdfjs.OPS.paintImageXObject || fn === pdfjs.OPS.paintInlineImageXObject) {
        const arg = args[0];
        placedImages.push({
          id: typeof arg === 'string' ? arg : null,
          inlineObj: typeof arg === 'object' ? arg : null,
          x: ctm[4],
          y: ctm[5],
          w: Math.abs(ctm[0]),
          h: Math.abs(ctm[3]),
        });
      }
    }

    const isDarkSlide = totalTextFillOps > 0 && lightTextOps / totalTextFillOps > 0.55;

    // Extract non-decorative images to PNG files
    const fgImages = [];
    for (const pi of placedImages) {
      if (pi.w < 70 && pi.h < 70) continue; // skip tiny header/corner logos
      const rawObj = pi.inlineObj || (pi.id ? await getPdfObjectAsync(page.objs, pi.id) : null);
      if (!rawObj) continue;

      const isFullBg = pi.w >= vp.width * 0.85 && pi.h >= vp.height * 0.85;
      const pngBuf = encodePdfImageToPng(rawObj);
      if (!pngBuf) continue;

      imgCounter++;
      const outName = `pdf-${stamp}-p${pNum}-${imgCounter}.png`;
      fs.writeFileSync(path.join(uploadsDir, outName), pngBuf);
      const url = `/uploads/${outName}`;

      if (isFullBg) {
        if (!coverImage && pNum <= 3) coverImage = url;
        continue; // don't inject full-page slide background texture inline
      }
      fgImages.push({ ...pi, url });
    }

    // Detect metadata on early pages
    const fullPageText = lines.map((l) => l.text).join(' ');
    if (!detectedEdition) {
      const edMatch = /\bEdition\s*0*(\d+)\b/i.exec(fullPageText);
      if (edMatch) detectedEdition = `Edition ${String(edMatch[1]).padStart(3, '0')}`;
    }

    // Skip Slide 1 if it's purely a top slide navigation bar ("ADORN Industry Insights Edition 001 Article About")
    if (pNum === 1 && fgImages.length === 0 && lines.length <= 5 && /\bArticle\b/i.test(fullPageText)) {
      continue;
    }

    // Capture Title & Subtitle from Cover Slide (e.g. Page 2) without duplicating raw slide boilerplate
    if (pNum === 2 && !detectedTitle) {
      const bigTitleLines = lines.filter((l) => l.h >= 30).sort((a, b) => b.y - a.y);
      if (bigTitleLines.length > 0) {
        detectedTitle = bigTitleLines.map((l) => l.text).join(' ').replace(/\s+/g, ' ').trim();
        const subLines = lines.filter((l) => l.h >= 12 && l.h < 30 && l.y < bigTitleLines[bigTitleLines.length - 1].y);
        if (subLines.length > 0) {
          detectedSubtitle = subLines.map((l) => l.text).join(' ').replace(/\s+/g, ' ').trim();
        }
        continue; // Title & Subtitle sit in the Insights article header already!
      }
    }

    // Skip trailing plain sign-off cover card if no body
    if (pNum === doc.numPages && fgImages.length === 0 && lines.length <= 2 && /ADORN Industry Insights/i.test(fullPageText)) {
      continue;
    }

    // Build section HTML cleanly respecting page geometry
    const parts = [];

    // Check side-by-side split (text in one horizontal half, single image in opposite half)
    const canSplitSideBySide =
      fgImages.length === 1 &&
      lines.length > 0 &&
      fgImages[0].w < vp.width * 0.65 &&
      (
        (fgImages[0].x >= vp.width * 0.45 && Math.max(...lines.map((l) => l.x)) < vp.width * 0.5) ||
        (fgImages[0].x + fgImages[0].w <= vp.width * 0.58 && Math.min(...lines.map((l) => l.x)) >= vp.width * 0.45)
      );

    if (canSplitSideBySide) {
      const img = fgImages[0];
      const imgOnLeft = img.x < vp.width * 0.25;
      const textHtml = buildParagraphsFromColumnLines(lines);
      const imgHtml = `<p><img src="${escapeHtml(img.url)}" alt="Article figure" class="rte-img-w100 rte-img-block" /></p>`;
      parts.push(
        `<div class="rte-cols-2">${
          imgOnLeft
            ? `<div class="rte-col">${imgHtml}</div><div class="rte-col">${textHtml}</div>`
            : `<div class="rte-col">${textHtml}</div><div class="rte-col">${imgHtml}</div>`
        }</div>`
      );
    } else {
      // Interleave vertical bands of text & images from top (high Y) to bottom (low Y)
      const items = [
        ...lines.map((l) => ({ kind: 'line', yTop: l.y + l.h, yBottom: l.y, data: l })),
        ...fgImages.map((im) => ({ kind: 'img', yTop: im.y + im.h, yBottom: im.y, data: im })),
      ].sort((a, b) => b.yTop - a.yTop);

      // Group items into Y-bands (elements whose vertical intervals overlap belong to the same band)
      const bands = [];
      for (const item of items) {
        const lastBand = bands[bands.length - 1];
        if (lastBand && item.yTop >= lastBand.yBottom - 14) {
          lastBand.items.push(item);
          lastBand.yBottom = Math.min(lastBand.yBottom, item.yBottom);
        } else {
          bands.push({ yTop: item.yTop, yBottom: item.yBottom, items: [item] });
        }
      }

      for (let bIdx = 0; bIdx < bands.length; bIdx++) {
        const band = bands[bIdx];
        const bandImgs = band.items.filter((i) => i.kind === 'img').map((i) => i.data).sort((a, b) => a.x - b.x);
        const bandLines = band.items.filter((i) => i.kind === 'line').map((i) => i.data);

        // Pair N horizontal images directly with N aligned text columns immediately below!
        if (bandImgs.length >= 2 && bandImgs.length <= 4 && bandLines.length === 0 && bands[bIdx + 1]) {
          const nextBand = bands[bIdx + 1];
          const nextImgs = nextBand.items.filter((i) => i.kind === 'img');
          const nextLines = nextBand.items.filter((i) => i.kind === 'line').map((i) => i.data);
          const nextCols = splitLinesByXColumns(nextLines);
          if (nextImgs.length === 0 && nextCols.length === bandImgs.length) {
            const colsHtml = bandImgs.map((im, cIdx) => {
              const colTextHtml = buildParagraphsFromColumnLines(nextCols[cIdx].lines);
              return `<div class="rte-col"><p><img src="${escapeHtml(im.url)}" alt="Section illustration" class="rte-img-w100 rte-img-block" /></p>${colTextHtml}</div>`;
            }).join('');
            parts.push(`<div class="rte-cols-${bandImgs.length}">${colsHtml}</div>`);
            bIdx++; // consumed nextBand cleanly
            continue;
          }
        }

        // Mixed band with 1 large image on left + 2 stacked images on right (like Page 11)
        if (bandImgs.length >= 2 && bandLines.length === 0) {
          const colCount = Math.min(4, bandImgs.length);
          const rowCols = bandImgs.slice(0, colCount).map((im) => (
            `<div class="rte-col"><p><img src="${escapeHtml(im.url)}" alt="Section photo" class="rte-img-w100 rte-img-block" /></p></div>`
          )).join('');
          parts.push(`<div class="rte-cols-${colCount}">${rowCols}</div>`);
          if (bandImgs.length > colCount) {
            for (const extra of bandImgs.slice(colCount)) {
              parts.push(`<p><img src="${escapeHtml(extra.url)}" alt="Section photo" class="rte-img-w100 rte-img-block" /></p>`);
            }
          }
          continue;
        }

        if (bandImgs.length === 1 && bandLines.length === 0) {
          parts.push(`<p><img src="${escapeHtml(bandImgs[0].url)}" alt="Article photo" class="rte-img-w100 rte-img-block" /></p>`);
          continue;
        }

        // Text band (1, 2, or 3 columns)
        const textCols = splitLinesByXColumns(bandLines);
        if (textCols.length >= 2 && textCols.length <= 4) {
          const colsHtml = textCols.map((c) => `<div class="rte-col">${buildParagraphsFromColumnLines(c.lines)}</div>`).join('');
          parts.push(`<div class="rte-cols-${textCols.length}">${colsHtml}</div>`);
        } else {
          parts.push(buildParagraphsFromColumnLines(bandLines));
        }

        if (bandImgs.length > 0) {
          for (const im of bandImgs) {
            parts.push(`<p><img src="${escapeHtml(im.url)}" alt="Article photo" class="rte-img-w100 rte-img-block" /></p>`);
          }
        }
      }
    }

    const sectionBody = parts.filter(Boolean).join('\n').trim();
    if (sectionBody) {
      const cls = isDarkSlide ? 'rte-pdf-section rte-section-dark' : 'rte-pdf-section';
      sectionHtmls.push(`<div class="${cls}">\n${sectionBody}\n</div>`);
    }
  }

  return {
    html: sectionHtmls.join('\n') || '<p><br></p>',
    imageCount: imgCounter,
    coverImage,
    title: detectedTitle,
    subtitle: detectedSubtitle,
    edition: detectedEdition,
  };
}

module.exports = { parsePdfToHtml };
