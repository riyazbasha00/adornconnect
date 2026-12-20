const fs = require('fs');
const path = require('path');
const { readZipEntries } = require('./exportSalesOrderExcel');

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function unescapeXml(str) {
  return String(str || '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

function getAttr(attrStr, name) {
  const re = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i');
  const m = re.exec(attrStr || '');
  return m ? unescapeXml(m[1] ?? m[2] ?? '') : '';
}

/**
 * Extracts top-level children of `<w:body>` or `<w:tc>` cleanly by tracking matching tag depth
 * for `<w:p>`, `<w:tbl>`, `<w:tr>`, `<w:tc>`, etc.
 */
function extractDirectBlocks(xml, targetTags) {
  const results = [];
  const tagAlt = targetTags.join('|');
  const tokenRe = new RegExp(`<(\\/?)(${tagAlt})\\b([^>]*?)(\\/?)>`, 'gi');
  let depth = 0;
  let activeTag = null;
  let startIdx = -1;
  let m;

  while ((m = tokenRe.exec(xml)) !== null) {
    const isClose = m[1] === '/';
    const tag = m[2];
    const selfClose = m[4] === '/';

    if (depth === 0) {
      if (!isClose) {
        if (selfClose) {
          results.push({ tag, xml: m[0] });
        } else {
          depth = 1;
          activeTag = tag;
          startIdx = m.index;
        }
      }
    } else if (tag === activeTag) {
      if (!isClose && !selfClose) {
        depth++;
      } else if (isClose) {
        depth--;
        if (depth === 0) {
          results.push({ tag, xml: xml.slice(startIdx, m.index + m[0].length) });
          activeTag = null;
          startIdx = -1;
        }
      }
    }
  }
  return results;
}

function parseRelationships(relsXml) {
  const map = new Map();
  if (!relsXml) return map;
  const relRe = /<Relationship\b([^>]*)\/?>/gi;
  let m;
  while ((m = relRe.exec(relsXml)) !== null) {
    const attrs = m[1];
    const id = getAttr(attrs, 'Id');
    const target = getAttr(attrs, 'Target');
    const type = getAttr(attrs, 'Type');
    if (id && target) {
      map.set(id, { target, type });
    }
  }
  return map;
}

function parseParagraphXml(pXml, imageUrlMap, linkUrlMap) {
  // Paragraph properties (<w:pPr>)
  const pPrMatch = /<w:pPr\b[\s\S]*?<\/w:pPr>/i.exec(pXml);
  const pPr = pPrMatch ? pPrMatch[0] : '';

  const styleMatch = /<w:pStyle\b[^>]*w:val="([^"]+)"/i.exec(pPr);
  const styleVal = styleMatch ? styleMatch[1].toLowerCase() : '';
  const isList = /<w:numPr\b/i.test(pPr);

  const jcMatch = /<w:jc\b[^>]*w:val="([^"]+)"/i.exec(pPr);
  const jc = jcMatch ? jcMatch[1].toLowerCase() : '';
  let alignCls = '';
  if (jc === 'center') alignCls = 'rte-align-center';
  else if (jc === 'right') alignCls = 'rte-align-right';
  else if (jc === 'both' || jc === 'justify') alignCls = 'rte-align-justify';

  let tag = 'p';
  if (styleVal === 'title' || styleVal === 'heading1' || styleVal === 'heading 1') tag = 'h1';
  else if (styleVal === 'heading2' || styleVal === 'heading 2' || styleVal === 'subtitle') tag = 'h2';
  else if (styleVal === 'heading3' || styleVal === 'heading 3' || styleVal === 'heading4') tag = 'h3';

  // Extract inline runs & hyperlinks cleanly in document order
  const innerParts = [];
  const itemBlocks = extractDirectBlocks(pXml, ['w:r', 'w:hyperlink']);

  const renderRun = (rXml) => {
    const rPrMatch = /<w:rPr\b[\s\S]*?<\/w:rPr>/i.exec(rXml);
    const rPr = rPrMatch ? rPrMatch[0] : '';
    const isBold = /<w:b\b(?![^>]*w:val="(?:0|false)")/i.test(rPr);
    const isItalic = /<w:i\b(?![^>]*w:val="(?:0|false)")/i.test(rPr);
    const isUnder = /<w:u\b(?![^>]*w:val="none")/i.test(rPr);
    const isStrike = /<w:strike\b(?![^>]*w:val="(?:0|false)")/i.test(rPr);

    let runContent = '';
    const tokenRe = /<w:t\b[^>]*>([\s\S]*?)<\/w:t>|<w:br\b[^>]*\/?>|<w:tab\b[^>]*\/?>|<a:blip\b([^>]*?)\/?>|<v:imagedata\b([^>]*?)\/?>/gi;
    let tok;
    while ((tok = tokenRe.exec(rXml)) !== null) {
      if (tok[1] !== undefined) {
        let text = escapeHtml(unescapeXml(tok[1]));
        if (isStrike) text = `<s>${text}</s>`;
        if (isUnder) text = `<u>${text}</u>`;
        if (isItalic) text = `<em>${text}</em>`;
        if (isBold) text = `<strong>${text}</strong>`;
        runContent += text;
      } else if (/^<w:br\b/i.test(tok[0])) {
        runContent += '<br>';
      } else if (/^<w:tab\b/i.test(tok[0])) {
        runContent += '&emsp;';
      } else {
        const attrStr = tok[2] || tok[3] || '';
        const rId = getAttr(attrStr, 'r:embed') || getAttr(attrStr, 'r:id');
        if (rId && imageUrlMap.has(rId)) {
          const imgSrc = imageUrlMap.get(rId);
          runContent += `<img src="${escapeHtml(imgSrc)}" alt="Document picture" class="rte-img-w100 rte-img-block" />`;
        }
      }
    }
    return runContent;
  };

  for (const blk of itemBlocks) {
    if (blk.tag === 'w:r') {
      innerParts.push(renderRun(blk.xml));
    } else if (blk.tag === 'w:hyperlink') {
      const rId = getAttr(blk.xml, 'r:id');
      const url = rId && linkUrlMap.has(rId) ? linkUrlMap.get(rId) : '';
      const childRuns = extractDirectBlocks(blk.xml, ['w:r']).map((r) => renderRun(r.xml)).join('');
      if (url && /^https?:\/\//i.test(url) && childRuns) {
        innerParts.push(`<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${childRuns}</a>`);
      } else {
        innerParts.push(childRuns);
      }
    }
  }

  const innerHtml = innerParts.join('').trim();
  if (!innerHtml) return null;

  const clsAttr = alignCls ? ` class="${alignCls}"` : '';
  if (isList) {
    return { type: 'li', html: `<li${clsAttr}>${innerHtml}</li>` };
  }
  return { type: tag, html: `<${tag}${clsAttr}>${innerHtml}</${tag}>` };
}

function parseTableXml(tblXml, imageUrlMap, linkUrlMap) {
  const rows = extractDirectBlocks(tblXml, ['w:tr']);
  if (rows.length === 0) return '';

  const rowHtmls = [];
  rows.forEach((row, rIdx) => {
    const isHeaderRow = rIdx === 0 && (/<w:tblHeader\b/i.test(row.xml) || rows.length > 1);
    const cells = extractDirectBlocks(row.xml, ['w:tc']);
    const cellHtmls = cells.map((cell) => {
      const spanMatch = /<w:gridSpan\b[^>]*w:val="(\d+)"/i.exec(cell.xml);
      const colspan = spanMatch && Number(spanMatch[1]) > 1 ? ` colspan="${Number(spanMatch[1])}"` : '';
      const paras = extractDirectBlocks(cell.xml, ['w:p'])
        .map((p) => parseParagraphXml(p.xml, imageUrlMap, linkUrlMap))
        .filter(Boolean)
        .map((p) => p.html.replace(/^<li\b[^>]*>/i, '<p>').replace(/<\/li>$/i, '</p>'))
        .join('');
      const cellTag = isHeaderRow ? 'th' : 'td';
      return `<${cellTag}${colspan}>${paras || '<br>'}</${cellTag}>`;
    });
    rowHtmls.push({ isHeader: isHeaderRow, html: `<tr>${cellHtmls.join('')}</tr>` });
  });

  const headRows = rowHtmls.filter((r) => r.isHeader).map((r) => r.html).join('');
  const bodyRows = rowHtmls.filter((r) => !r.isHeader).map((r) => r.html).join('');

  return `<table class="rte-table">${headRows ? `<thead>${headRows}</thead>` : ''}<tbody>${bodyRows || (!headRows ? '' : '')}</tbody></table>`;
}

/**
 * Parses a `.docx` buffer into clean HTML while extracting all embedded Word images
 * (`word/media/*`) into `uploadsDir` so pictures render identically on the site.
 */
function parseDocxToHtml(docxBuffer, uploadsDir) {
  const entries = readZipEntries(docxBuffer);
  const docEntry = entries.find((e) => e.name === 'word/document.xml');
  if (!docEntry) {
    throw new Error('Invalid .docx file: word/document.xml missing');
  }

  const relsEntry = entries.find((e) => e.name === 'word/_rels/document.xml.rels');
  const relsMap = parseRelationships(relsEntry ? relsEntry.data.toString('utf8') : '');

  if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });

  const imageUrlMap = new Map();
  const linkUrlMap = new Map();
  const savedImagePaths = new Map();
  const allowedImageExts = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp']);
  const stamp = Date.now();
  let imgCounter = 0;

  for (const [rId, rel] of relsMap.entries()) {
    if (/^https?:\/\//i.test(rel.target)) {
      linkUrlMap.set(rId, rel.target);
      continue;
    }
    const normalizedPath = rel.target.startsWith('word/')
      ? rel.target
      : `word/${rel.target.replace(/^\/+/, '')}`;
    const mediaEntry = entries.find((e) => e.name.toLowerCase() === normalizedPath.toLowerCase());
    if (mediaEntry) {
      const ext = path.extname(mediaEntry.name).toLowerCase();
      if (!allowedImageExts.has(ext)) continue;
      if (!savedImagePaths.has(mediaEntry.name)) {
        imgCounter++;
        const safeBase = path.basename(mediaEntry.name, ext).replace(/[^a-zA-Z0-9_-]/g, '');
        const outName = `docx-${stamp}-${imgCounter}-${safeBase}${ext}`;
        fs.writeFileSync(path.join(uploadsDir, outName), mediaEntry.data);
        savedImagePaths.set(mediaEntry.name, `/uploads/${outName}`);
      }
      imageUrlMap.set(rId, savedImagePaths.get(mediaEntry.name));
    }
  }

  const docXml = docEntry.data.toString('utf8');
  const bodyMatch = /<w:body\b[^>]*>([\s\S]*)<\/w:body>/i.exec(docXml);
  const bodyXml = bodyMatch ? bodyMatch[1] : docXml;

  const topBlocks = extractDirectBlocks(bodyXml, ['w:p', 'w:tbl']);
  const htmlOut = [];
  let listBuffer = [];

  const flushList = () => {
    if (listBuffer.length > 0) {
      htmlOut.push(`<ul>${listBuffer.join('')}</ul>`);
      listBuffer = [];
    }
  };

  for (const blk of topBlocks) {
    if (blk.tag === 'w:p') {
      const parsed = parseParagraphXml(blk.xml, imageUrlMap, linkUrlMap);
      if (!parsed) continue;
      if (parsed.type === 'li') {
        listBuffer.push(parsed.html);
      } else {
        flushList();
        htmlOut.push(parsed.html);
      }
    } else if (blk.tag === 'w:tbl') {
      flushList();
      const tblHtml = parseTableXml(blk.xml, imageUrlMap, linkUrlMap);
      if (tblHtml) htmlOut.push(tblHtml);
    }
  }
  flushList();

  return {
    html: htmlOut.join('\n') || '<p><br></p>',
    imageCount: savedImagePaths.size,
  };
}

module.exports = { parseDocxToHtml };
