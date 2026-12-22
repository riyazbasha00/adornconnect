const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const {
  getInsights,
  getInsight,
  addInsight,
  updateInsight,
  deleteInsight,
  getNextInsightEdition,
  getInsightComments,
  addInsightComment,
  deleteInsightComment,
} = require('../db');
const { parseDocxToHtml } = require('../utils/parseDocxToHtml');
const { parsePdfToHtml } = require('../utils/parsePdfToHtml');
const { sanitizeArticleHtml } = require('../utils/sanitizeHtml');

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024 },
});

function plainTextToHtml(text) {
  const esc = (s) =>
    String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  const lines = String(text || '').replace(/\r\n/g, '\n').split('\n');
  const out = [];
  let inList = false;
  for (const raw of lines) {
    const t = raw.trim();
    if (!t) {
      if (inList) { out.push('</ul>'); inList = false; }
      continue;
    }
    if (t.startsWith('## ')) {
      if (inList) { out.push('</ul>'); inList = false; }
      out.push(`<h2>${esc(t.slice(3))}</h2>`);
    } else if (/^[-*•]\s+/.test(t)) {
      if (!inList) { out.push('<ul>'); inList = true; }
      out.push(`<li>${esc(t.replace(/^[-*•]\s+/, ''))}</li>`);
    } else {
      if (inList) { out.push('</ul>'); inList = false; }
      out.push(`<p>${esc(t)}</p>`);
    }
  }
  if (inList) out.push('</ul>');
  return out.join('\n') || '<p><br></p>';
}

// POST /api/insights/import-file (.pdf, .docx, .html, .htm, .txt, .md)
router.post('/import-file', upload.single('file'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No file uploaded.' });

  const origName = req.file.originalname || 'document';
  const ext = path.extname(origName).toLowerCase();

  try {
    if (ext === '.pdf') {
      const uploadsDir = path.join(__dirname, '..', '..', 'uploads');
      const parsed = await parsePdfToHtml(req.file.buffer, uploadsDir);
      return res.json({
        ok: true,
        type: 'pdf',
        html: sanitizeArticleHtml(parsed.html),
        imageCount: parsed.imageCount,
        coverImage: parsed.coverImage || '',
        title: parsed.title || '',
        subtitle: parsed.subtitle || '',
        edition: parsed.edition || '',
        name: origName,
      });
    }

    if (ext === '.docx') {
      const uploadsDir = path.join(__dirname, '..', '..', 'uploads');
      const parsed = parseDocxToHtml(req.file.buffer, uploadsDir);
      return res.json({
        ok: true,
        type: 'docx',
        html: sanitizeArticleHtml(parsed.html),
        imageCount: parsed.imageCount,
        name: origName,
      });
    }

    if (ext === '.html' || ext === '.htm') {
      const rawHtml = req.file.buffer.toString('utf8');
      const bodyMatch = /<body\b[^>]*>([\s\S]*)<\/body>/i.exec(rawHtml);
      const html = sanitizeArticleHtml(bodyMatch ? bodyMatch[1] : rawHtml);
      return res.json({ ok: true, type: 'html', html, name: origName });
    }

    if (ext === '.txt' || ext === '.md') {
      const html = plainTextToHtml(req.file.buffer.toString('utf8'));
      return res.json({ ok: true, type: 'text', html, name: origName });
    }

    return res.status(400).json({
      error: 'Unsupported file format. Upload .pdf (exact layout), .docx (Word with images & formatting), .html, or .txt.',
    });
  } catch (err) {
    return res.status(400).json({ error: err.message || 'Failed to import file.' });
  }
});

// GET /api/insights
router.get('/', (req, res) => {
  const includeDrafts = req.query.all === '1' || req.query.all === 'true';
  res.json(getInsights({ includeDrafts }));
});

// GET /api/insights/next-edition
router.get('/next-edition', (req, res) => {
  res.json(getNextInsightEdition());
});

// GET /api/insights/:id
router.get('/:id', (req, res) => {
  const article = getInsight(req.params.id);
  if (!article) return res.status(404).json({ error: 'Article not found' });
  res.json(article);
});

// POST /api/insights
router.post('/', (req, res) => {
  const result = addInsight(req.body || {});
  if (!result.ok) return res.status(400).json({ error: result.error });
  res.status(201).json({ ok: true, article: result.article });
});

// PUT /api/insights/:id
router.put('/:id', (req, res) => {
  const result = updateInsight(req.params.id, req.body || {});
  if (!result.ok) return res.status(404).json({ error: result.error });
  res.json({ ok: true, article: result.article });
});

// DELETE /api/insights/:id
router.delete('/:id', (req, res) => {
  const ok = deleteInsight(req.params.id);
  if (!ok) return res.status(404).json({ error: 'Article not found' });
  res.json({ success: true });
});

// GET /api/insights/:id/comments
router.get('/:id/comments', (req, res) => {
  const includeEmail = req.query.admin === '1' || req.query.admin === 'true';
  const comments = getInsightComments(req.params.id, { includeEmail });
  if (comments === null) return res.status(404).json({ error: 'Article not found' });
  res.json({ ok: true, comments });
});

// POST /api/insights/:id/comments
router.post('/:id/comments', (req, res) => {
  const body = req.body || {};
  if (String(body.website || '').trim()) {
    return res.status(400).json({ error: 'Unable to submit feedback.' });
  }
  const result = addInsightComment(req.params.id, body);
  if (!result.ok) {
    return res.status(result.status || 400).json({ error: result.error });
  }
  res.status(201).json({
    ok: true,
    comment: result.comment,
    commentCount: result.commentCount,
  });
});

// DELETE /api/insights/:id/comments/:commentId
router.delete('/:id/comments/:commentId', (req, res) => {
  const ok = deleteInsightComment(req.params.id, req.params.commentId);
  if (!ok) return res.status(404).json({ error: 'Comment not found' });
  res.json({ success: true });
});

module.exports = router;
