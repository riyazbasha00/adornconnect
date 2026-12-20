const ALLOWED_ELEMENTS = [
  'p', 'br', 'b', 'strong', 'i', 'em', 'u', 's', 'del', 'sub', 'sup',
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'ul', 'ol', 'li', 'blockquote', 'pre', 'code', 'hr',
  'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td', 'caption',
  'a', 'img', 'figure', 'figcaption', 'span', 'div',
];

const ALLOWED_ATTRIBUTES = [
  'href', 'title', 'target', 'rel',
  'src', 'alt', 'width', 'height',
  'colspan', 'rowspan', 'class',
];

let domPurifyPromise;

function loadDOMPurify() {
  domPurifyPromise ??= import('dompurify').then((mod) => mod.default ?? mod);
  return domPurifyPromise;
}

function isDangerousUri(val) {
  const clean = String(val || '').trim().toLowerCase().replace(/[\s\u0000-\u001f]+/g, '');
  if (!clean) return false;
  if (clean.startsWith('javascript:') || clean.startsWith('vbscript:')) return true;
  if (clean.startsWith('data:') && !/^data:image\/(png|jpeg|jpg|gif|webp);base64,/i.test(clean)) {
    return true;
  }
  return false;
}

function postSanitizeMedia(root) {
  if (!root) return;
  root.querySelectorAll('a[href]').forEach((a) => {
    const href = a.getAttribute('href') || '';
    if (isDangerousUri(href)) {
      a.removeAttribute('href');
    } else if (/^https?:\/\//i.test(href)) {
      a.setAttribute('target', '_blank');
      a.setAttribute('rel', 'noopener noreferrer');
    }
  });
  root.querySelectorAll('img[src]').forEach((img) => {
    const src = img.getAttribute('src') || '';
    if (isDangerousUri(src) || src.toLowerCase().startsWith('file:')) {
      img.remove();
    }
  });
}

/**
 * Safely renders untrusted HTML into `el` using native Element.prototype.setHTML
 * when available, falling back to dynamically imported DOMPurify on Safari / older browsers.
 */
export async function safeSetHTML(el, html) {
  if (!el) return;
  const input = String(html || '');

  if ('setHTML' in Element.prototype) {
    el.setHTML(input, {
      sanitizer: {
        elements: ALLOWED_ELEMENTS,
        attributes: ALLOWED_ATTRIBUTES,
      },
    });
    postSanitizeMedia(el);
  } else {
    const DOMPurify = await loadDOMPurify();
    el.innerHTML = DOMPurify.sanitize(input, {
      ALLOWED_TAGS: [...ALLOWED_ELEMENTS, '#text'],
      ALLOWED_ATTR: ALLOWED_ATTRIBUTES,
      ALLOW_ARIA_ATTR: false,
      ALLOW_DATA_ATTR: false,
      KEEP_CONTENT: false,
    });
    postSanitizeMedia(el);
  }
}

/**
 * Parses HTML inside an inert DOM container, strips Word XML bloat and maps common
 * Word/PDF inline CSS formatting into clean semantic tags & CSS utility classes.
 */
export function cleanPastedWordOrPdfHtml(rawHtml) {
  const withoutConditionals = String(rawHtml || '')
    .replace(/<!--\[if[\s\S]*?<!\[endif\]-->/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<\/?(o|w|v|m|st1):[^>]*>/gi, '');

  const parser = new DOMParser();
  const doc = parser.parseFromString(withoutConditionals, 'text/html');

  // Remove non-content elements completely
  doc.querySelectorAll('script, style, meta, link, title, xml, head, iframe, object, embed').forEach((n) => n.remove());

  // Normalize Word <p class="MsoListParagraph..."> into semantic paragraphs/lists where safe,
  // and map key inline formatting styles to semantic tags or .rte-* classes
  doc.body.querySelectorAll('*').forEach((node) => {
    const style = (node.getAttribute('style') || '').toLowerCase();
    const tag = node.tagName.toLowerCase();

    if (style) {
      if (/text-align\s*:\s*center/.test(style)) node.classList.add('rte-align-center');
      else if (/text-align\s*:\s*right/.test(style)) node.classList.add('rte-align-right');
      else if (/text-align\s*:\s*justify/.test(style)) node.classList.add('rte-align-justify');

      if (tag === 'span' || tag === 'p' || tag === 'td' || tag === 'th') {
        const isBold = /font-weight\s*:\s*(bold|[6-9]00)/.test(style);
        const isItalic = /font-style\s*:\s*italic/.test(style);
        const isUnder = /text-decoration[^:]*:\s*underline/.test(style);
        if (isBold && !['strong', 'b', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'th'].includes(tag)) {
          node.classList.add('rte-bold');
        }
        if (isItalic && tag !== 'em' && tag !== 'i') {
          node.classList.add('rte-italic');
        }
        if (isUnder && tag !== 'u') {
          node.classList.add('rte-underline');
        }
      }
      node.removeAttribute('style');
    }

    // Strip Word Mso* classes while retaining our rte-* classes
    const keptClasses = Array.from(node.classList).filter((c) => c.startsWith('rte-'));
    if (keptClasses.length > 0) {
      node.className = keptClasses.join(' ');
    } else {
      node.removeAttribute('class');
    }

    if (tag === 'table') {
      node.classList.add('rte-table');
      node.removeAttribute('width');
    }

    // Remove event handlers and office attributes
    for (const attr of Array.from(node.attributes)) {
      const name = attr.name.toLowerCase();
      if (name.startsWith('on') || name.startsWith('mso') || name === 'lang') {
        node.removeAttribute(attr.name);
      }
    }
  });

  // Unwrap empty meaningless <font> tags while preserving text/children
  doc.body.querySelectorAll('font').forEach((fontEl) => {
    const span = doc.createElement('span');
    while (fontEl.firstChild) span.appendChild(fontEl.firstChild);
    fontEl.replaceWith(span);
  });

  return doc.body.innerHTML;
}

/**
 * Extracts PNG/JPEG binary images embedded inside Word's `text/rtf` clipboard data (`\pngblip` / `\jpegblip`)
 * so local `file:///.../clip_image001.png` Word tags can be auto-uploaded to `/uploads/`.
 */
export function extractImagesFromRtf(rtfText) {
  const images = [];
  if (!rtfText || !rtfText.includes('\\pict')) return images;

  let searchFrom = 0;
  while (true) {
    const idx = rtfText.indexOf('{\\pict', searchFrom);
    if (idx === -1) break;

    let depth = 0;
    let end = -1;
    let lastNestedClose = idx;
    for (let i = idx; i < rtfText.length; i++) {
      const ch = rtfText[i];
      if (ch === '{') {
        depth++;
      } else if (ch === '}') {
        depth--;
        if (depth === 0) {
          end = i;
          break;
        }
        lastNestedClose = i;
      }
    }
    if (end === -1) break;
    searchFrom = end + 1;

    const block = rtfText.slice(idx, end + 1);
    const isPng = /\\pngblip\b/i.test(block);
    const isJpeg = /\\jpegblip\b/i.test(block);
    if (!isPng && !isJpeg) continue;

    // Hex bytes sit after the last nested group (`lastNestedClose`) and control words
    const tail = rtfText.slice(lastNestedClose + 1, end);
    const hexMatch = /([0-9a-fA-F\r\n\s]{32,})$/.exec(tail);
    if (!hexMatch) continue;
    const hexStr = hexMatch[1].replace(/[^0-9a-fA-F]/g, '');
    if (hexStr.length < 32) continue;

    const byteCount = Math.floor(hexStr.length / 2);
    const bytes = new Uint8Array(byteCount);
    for (let i = 0; i < byteCount; i++) {
      bytes[i] = parseInt(hexStr.substr(i * 2, 2), 16);
    }
    const mime = isPng ? 'image/png' : 'image/jpeg';
    const ext = isPng ? 'png' : 'jpg';
    images.push(new File([bytes], `word-pasted-${images.length + 1}.${ext}`, { type: mime }));
  }
  return images;
}

/**
 * Converts a `data:image/...;base64,...` URI to a File object for uploading via /api/upload.
 */
export function dataUrlToFile(dataUrl, filenamePrefix = 'pasted-image') {
  const match = /^data:(image\/(?:png|jpeg|jpg|gif|webp));base64,([A-Za-z0-9+/=]+)$/i.exec(String(dataUrl || '').trim());
  if (!match) return null;
  const mime = match[1].toLowerCase();
  const ext = mime === 'image/jpeg' || mime === 'image/jpg' ? 'jpg' : mime.split('/')[1];
  const binStr = atob(match[2]);
  const bytes = new Uint8Array(binStr.length);
  for (let i = 0; i < binStr.length; i++) {
    bytes[i] = binStr.charCodeAt(i);
  }
  return new File([bytes], `${filenamePrefix}.${ext}`, { type: mime });
}
