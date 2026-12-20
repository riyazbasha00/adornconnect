/**
 * Defence-in-depth server-side HTML cleaner/sanitizer for stored Insights article content.
 * Preserves semantic formatting, tables, lists, links, and uploaded/data images while
 * stripping script/object/iframe/event-handler/javascript: XSS vectors and Word XML noise.
 */
function sanitizeArticleHtml(raw) {
  let html = String(raw || '');
  if (!html.trim()) return '';

  // Strip Word conditional comments & XML processing instructions
  html = html.replace(/<!--\[if[\s\S]*?<!\[endif\]-->/gi, '');
  html = html.replace(/<!--[\s\S]*?-->/g, '');
  html = html.replace(/<\?xml[^>]*>/gi, '');

  // Strip dangerous blocks completely with contents
  html = html.replace(/<(script|style|iframe|object|embed|applet|form|svg|math|meta|link|base)\b[^>]*>[\s\S]*?<\/\1>/gi, '');
  html = html.replace(/<(script|style|iframe|object|embed|applet|meta|link|base)\b[^>]*\/?>/gi, '');

  // Strip Word VML/Office namespace tags while preserving inner content if any
  html = html.replace(/<\/?(o|w|v|m|st1):[^>]*>/gi, '');

  // Strip inline event handlers (on*) and srcdoc
  html = html.replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
  html = html.replace(/\s+srcdoc\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');

  // Neutralize javascript: / vbscript: / unsafe data: URIs in href/src
  html = html.replace(/\s+(href|src)\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/gi, (match, attr, full, dVal, sVal, uVal) => {
    const val = (dVal ?? sVal ?? uVal ?? '').trim();
    const lower = val.toLowerCase().replace(/[\s\u0000-\u001f]+/g, '');
    if (lower.startsWith('javascript:') || lower.startsWith('vbscript:')) {
      return '';
    }
    if (attr.toLowerCase() === 'src' && lower.startsWith('data:') && !/^data:image\/(png|jpeg|jpg|gif|webp);base64,/i.test(val)) {
      return '';
    }
    return ` ${attr}="${val.replace(/"/g, '&quot;')}"`;
  });

  return html.trim();
}

module.exports = { sanitizeArticleHtml };
