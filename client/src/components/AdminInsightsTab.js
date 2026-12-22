import React, { useState } from 'react';
import {
  fetchNextInsightEdition,
  createInsight,
  updateInsight,
  deleteInsight,
  uploadImage,
  uploadDocument,
  importInsightFile,
  fetchInsightComments,
  deleteInsightComment,
  imgUrl,
} from '../api';
import RichTextEditor from './RichTextEditor';

const emptyInsight = {
  id: '',
  edition: 'Edition 001',
  editionNumber: 1,
  title: '',
  subtitle: '',
  category: 'Technical Insights',
  author: 'ADORN Engineering Team',
  publishedDate: new Date().toISOString().slice(0, 10),
  coverImage: '',
  attachmentUrl: '',
  attachmentName: '',
  displayMode: 'editor',
  content: '',
  status: 'Published',
};

const INSIGHT_CATEGORIES = [
  'Structured Cabling',
  'Fiber Optics',
  'PoE & Networking',
  'CCTV & Surveillance',
  'ELV & Access Control',
  'UAE Standards & Compliance',
  'Technical Insights',
];

export default function AdminInsightsTab({ insights = [], loadData, showToast }) {
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState('all');
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState('');
  const [form, setForm] = useState({ ...emptyInsight });
  const [saving, setSaving] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [importingFile, setImportingFile] = useState(false);
  const [editorSessionKey, setEditorSessionKey] = useState(0);
  const [feedbackArticle, setFeedbackArticle] = useState(null);
  const [feedbackList, setFeedbackList] = useState([]);
  const [loadingFeedback, setLoadingFeedback] = useState(false);

  const openFeedbackModal = async (article) => {
    setFeedbackArticle(article);
    setFeedbackList(Array.isArray(article.comments) ? article.comments : []);
    setLoadingFeedback(true);
    try {
      const res = await fetchInsightComments(article.id, true);
      if (res && Array.isArray(res.comments)) {
        setFeedbackList(res.comments);
      }
    } catch (err) {
      showToast(err.message || 'Failed to load feedback', 'error');
    } finally {
      setLoadingFeedback(false);
    }
  };

  const handleDeleteFeedback = async (commentId) => {
    if (!feedbackArticle || !window.confirm('Delete this reader feedback?')) return;
    try {
      await deleteInsightComment(feedbackArticle.id, commentId);
      setFeedbackList((prev) => prev.filter((c) => c.id !== commentId));
      showToast('Feedback deleted');
      await loadData();
    } catch (err) {
      showToast(err.message || 'Failed to delete feedback', 'error');
    }
  };

  const filtered = insights.filter((a) => {
    const matchStatus = filterStatus === 'all' || (a.status || 'Published').toLowerCase() === filterStatus;
    if (!matchStatus) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      (a.edition && a.edition.toLowerCase().includes(q)) ||
      (a.title && a.title.toLowerCase().includes(q)) ||
      (a.category && a.category.toLowerCase().includes(q)) ||
      (a.subtitle && a.subtitle.toLowerCase().includes(q))
    );
  });

  const openNew = async () => {
    let next = { edition: 'Edition 001', editionNumber: 1 };
    try {
      const res = await fetchNextInsightEdition();
      if (res && res.edition) next = res;
    } catch {
      const maxNum = insights.reduce((m, item) => Math.max(m, Number(item.editionNumber) || 0), 0) + 1;
      next = {
        editionNumber: maxNum,
        edition: `Edition ${String(maxNum).padStart(3, '0')}`,
      };
    }

    setForm({
      ...emptyInsight,
      edition: next.edition,
      editionNumber: next.editionNumber,
      publishedDate: new Date().toISOString().slice(0, 10),
    });
    setEditingId('');
    setEditorSessionKey((k) => k + 1);
    setShowModal(true);
  };

  const openEdit = (article) => {
    setForm({
      ...emptyInsight,
      ...article,
    });
    setEditingId(article.id);
    setEditorSessionKey((k) => k + 1);
    setShowModal(true);
  };

  const handleCoverUpload = async (file) => {
    if (!file) return;
    setUploadingCover(true);
    try {
      const res = await uploadImage(file);
      if (res && res.url) {
        setForm((prev) => ({ ...prev, coverImage: res.url }));
        showToast('Cover image uploaded');
      }
    } catch (err) {
      showToast(err.message || 'Image upload failed', 'error');
    } finally {
      setUploadingCover(false);
    }
  };

  const cleanTitleFromFile = (name) =>
    String(name || '')
      .replace(/\.[^/.]+$/, '')
      .replace(/[-_]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

  const handleDocUpload = async (file) => {
    if (!file) return;
    setUploadingDoc(true);
    try {
      const res = await uploadDocument(file);
      if (res && res.url) {
        setForm((prev) => ({
          ...prev,
          attachmentUrl: res.url,
          attachmentName: res.originalName || res.name || file.name,
        }));
        showToast('Optional attachment uploaded');
      }
    } catch (err) {
      showToast(err.message || 'Document upload failed', 'error');
    } finally {
      setUploadingDoc(false);
    }
  };

  const handleContentFileImport = async (file) => {
    if (!file) return;
    setImportingFile(true);
    try {
      const res = await importInsightFile(file);
      if (res && res.html) {
        setForm((prev) => ({
          ...prev,
          edition: prev.edition && prev.edition !== 'Edition 001' ? prev.edition : (res.edition || prev.edition),
          title: prev.title.trim() ? prev.title : (res.title || cleanTitleFromFile(file.name)),
          subtitle: prev.subtitle.trim() ? prev.subtitle : (res.subtitle || ''),
          coverImage: prev.coverImage ? prev.coverImage : (res.coverImage || ''),
          displayMode: 'editor',
          content: res.html,
        }));
        setEditorSessionKey((k) => k + 1);
        const imgNote = res.imageCount ? ` (${res.imageCount} image${res.imageCount > 1 ? 's' : ''} extracted)` : '';
        showToast(`Imported webpage content from ${file.name}${imgNote}`);
      }
    } catch (err) {
      showToast(err.message || 'Failed to import file', 'error');
    } finally {
      setImportingFile(false);
    }
  };

  const hasVisibleContent = (raw) => {
    const str = String(raw || '');
    if (/<img\b/i.test(str) || /<table\b/i.test(str)) return true;
    const stripped = str.replace(/<[^>]*>/g, '').replace(/&nbsp;/gi, ' ').trim();
    return stripped.length > 0;
  };

  const saveArticle = async () => {
    if (!form.title.trim()) {
      showToast('Article title is required', 'error');
      return;
    }
    if (!hasVisibleContent(form.content)) {
      showToast('Article content is required (type content or import a PDF / Word file)', 'error');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        edition: form.edition.trim(),
        editionNumber: Number(form.editionNumber) || undefined,
        title: form.title.trim(),
        subtitle: form.subtitle.trim(),
        category: form.category.trim() || 'Technical Insights',
        author: form.author.trim() || 'ADORN Engineering Team',
        publishedDate: form.publishedDate,
        coverImage: form.coverImage.trim(),
        attachmentUrl: form.attachmentUrl.trim(),
        attachmentName: form.attachmentName.trim(),
        displayMode: 'editor',
        content: form.content,
        status: form.status,
      };

      if (editingId) {
        await updateInsight(editingId, payload);
        showToast(`${payload.edition || 'Article'} updated`);
      } else {
        await createInsight(payload);
        showToast(`${payload.edition || 'Article'} published`);
      }
      setShowModal(false);
      await loadData();
    } catch (err) {
      showToast(err.message || 'Failed to save article', 'error');
    } finally {
      setSaving(false);
    }
  };

  const toggleStatus = async (article) => {
    const nextStatus = article.status === 'Draft' ? 'Published' : 'Draft';
    try {
      await updateInsight(article.id, { status: nextStatus });
      showToast(`${article.edition} marked as ${nextStatus}`);
      await loadData();
    } catch (err) {
      showToast(err.message || 'Failed to update status', 'error');
    }
  };

  const handleDelete = async (article) => {
    if (!window.confirm(`Delete "${article.edition}: ${article.title}"?`)) return;
    try {
      await deleteInsight(article.id);
      showToast('Article deleted');
      await loadData();
    } catch (err) {
      showToast(err.message || 'Delete failed', 'error');
    }
  };

  return (
    <div className="tab-content">
      <div className="tab-header">
        <div>
          <h2 className="tab-title" style={{ marginBottom: 4 }}>ADORN Insights Articles</h2>
          <p style={{ margin: 0, fontSize: '.84rem', color: 'var(--gray-500)' }}>
            Published articles appear in the left sidebar on{' '}
            <a href="/insights" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--purple)', fontWeight: 600 }}>
              /insights
            </a>{' '}
            as Edition 001, Edition 002, and so on.
          </p>
        </div>
        <button className="btn btn-primary" onClick={openNew}>
          <i className="fas fa-plus"></i> Post New Edition
        </button>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginBottom: 18 }}>
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search edition, title, category..."
          style={{ flex: '1 1 240px', maxWidth: 360, padding: '8px 12px', border: '1px solid var(--gray-200)', borderRadius: 8, fontSize: '.85rem' }}
        />
        <select
          value={filterStatus}
          onChange={(e) => setFilterStatus(e.target.value)}
          style={{ padding: '8px 12px', border: '1px solid var(--gray-200)', borderRadius: 8, fontSize: '.85rem' }}
        >
          <option value="all">All Status ({insights.length})</option>
          <option value="published">Published ({insights.filter((a) => (a.status || 'Published') === 'Published').length})</option>
          <option value="draft">Draft ({insights.filter((a) => a.status === 'Draft').length})</option>
        </select>
      </div>

      <div className="table-wrap">
        <table className="admin-table">
          <thead>
            <tr>
              <th>Edition</th>
              <th>Article Title</th>
              <th>Category</th>
              <th>Date</th>
              <th>Feedback</th>
              <th>Status</th>
              <th className="actions-col">Actions</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((a) => (
              <tr key={a.id}>
                <td>
                  <strong style={{ color: 'var(--purple)', whiteSpace: 'nowrap' }}>{a.edition}</strong>
                </td>
                <td>
                  <strong>{a.title}</strong>
                  {a.subtitle && (
                    <div style={{ fontSize: '.75rem', color: 'var(--gray-500)', marginTop: 2 }}>
                      {a.subtitle}
                    </div>
                  )}
                </td>
                <td>
                  <span style={{ fontSize: '.8rem', color: 'var(--gray-700)' }}>{a.category || 'Technical Insights'}</span>
                </td>
                <td>
                  <span style={{ fontSize: '.78rem', color: 'var(--gray-600)', whiteSpace: 'nowrap' }}>
                    {a.publishedDate || (a.created_at ? a.created_at.slice(0, 10) : '—')}
                  </span>
                </td>
                <td>
                  <button
                    type="button"
                    className="btn-sm"
                    onClick={() => openFeedbackModal(a)}
                    title="View reader comments & email IDs"
                    style={{
                      background: (a.commentCount || 0) > 0 ? '#ede9fe' : '#f1f5f9',
                      color: (a.commentCount || 0) > 0 ? '#5b21b6' : '#64748b',
                      border: 'none',
                      fontWeight: 700,
                      padding: '4px 10px',
                    }}
                  >
                    <i className="fas fa-comments"></i> {a.commentCount || (Array.isArray(a.comments) ? a.comments.length : 0)}
                  </button>
                </td>
                <td>
                  <button
                    type="button"
                    className="btn-sm"
                    onClick={() => toggleStatus(a)}
                    title="Click to toggle Published / Draft"
                    style={{
                      background: a.status === 'Draft' ? '#fef3c7' : '#dcfce7',
                      color: a.status === 'Draft' ? '#92400e' : '#166534',
                      border: 'none',
                      fontWeight: 700,
                      padding: '4px 10px',
                    }}
                  >
                    {a.status || 'Published'}
                  </button>
                </td>
                <td className="actions-col">
                  <a
                    href={`/insights?edition=${encodeURIComponent(a.slug || a.id)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn-sm"
                    title="View Article on Insights Page"
                  >
                    <i className="fas fa-external-link-alt"></i>
                  </a>
                  <button className="btn-sm" title="Edit Article" onClick={() => openEdit(a)}>
                    <i className="fas fa-pen"></i>
                  </button>
                  <button className="btn-sm delete" title="Delete Article" onClick={() => handleDelete(a)}>
                    <i className="fas fa-trash"></i>
                  </button>
                </td>
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr>
                <td colSpan="7" style={{ textAlign: 'center', padding: 36, color: 'var(--gray-400)' }}>
                  <i className="fas fa-newspaper" style={{ fontSize: '2rem', marginBottom: 8, display: 'block', color: 'var(--gray-300)' }}></i>
                  No insights articles found.{' '}
                  <button
                    type="button"
                    onClick={openNew}
                    style={{ background: 'none', border: 'none', color: 'var(--purple)', fontWeight: 700, cursor: 'pointer' }}
                  >
                    Post Edition 001 &rarr;
                  </button>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {showModal && (
        <div className="modal-overlay" onClick={() => setShowModal(false)}>
          <div className="modal" style={{ maxWidth: 760 }} onClick={(e) => e.stopPropagation()}>
            <h3>{editingId ? `Edit ${form.edition}` : 'Post New Insights Edition'}</h3>

            <div className="modal-grid">
              <label>
                Edition Label *
                <input
                  value={form.edition}
                  onChange={(e) => {
                    const val = e.target.value;
                    const m = val.match(/(\d+)/);
                    setForm({
                      ...form,
                      edition: val,
                      editionNumber: m ? parseInt(m[1], 10) : form.editionNumber,
                    });
                  }}
                  placeholder="Edition 001"
                />
              </label>

              <label>
                Display Order #
                <input
                  type="number"
                  min="1"
                  value={form.editionNumber}
                  onChange={(e) => setForm({ ...form, editionNumber: Number(e.target.value) || 1 })}
                />
              </label>

              <label className="full">
                Article Title *
                <input
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="e.g. Copper Backbone Design & PoE++ Readiness"
                />
              </label>

              <label className="full">
                Subtitle / Summary
                <input
                  value={form.subtitle}
                  onChange={(e) => setForm({ ...form, subtitle: e.target.value })}
                  placeholder="Brief 1-sentence summary shown below the article heading"
                />
              </label>

              <label>
                Category
                <input
                  list="insightCategoriesList"
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}
                  placeholder="Structured Cabling"
                />
                <datalist id="insightCategoriesList">
                  {INSIGHT_CATEGORIES.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </label>

              <label>
                Author
                <input
                  value={form.author}
                  onChange={(e) => setForm({ ...form, author: e.target.value })}
                  placeholder="ADORN Engineering Team"
                />
              </label>

              <label>
                Publish Date
                <input
                  type="date"
                  value={form.publishedDate}
                  onChange={(e) => setForm({ ...form, publishedDate: e.target.value })}
                />
              </label>

              <label>
                Status
                <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                  <option value="Published">Published (Visible on /insights)</option>
                  <option value="Draft">Draft (Hidden)</option>
                </select>
              </label>

              <label>
                Cover Image (Optional)
                <input
                  type="file"
                  accept="image/*"
                  disabled={uploadingCover}
                  onChange={(e) => e.target.files[0] && handleCoverUpload(e.target.files[0])}
                />
                {form.coverImage && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 6 }}>
                    <img src={imgUrl(form.coverImage)} alt="Cover preview" style={{ width: 48, height: 32, objectFit: 'cover', borderRadius: 4 }} />
                    <button
                      type="button"
                      className="btn-sm delete"
                      onClick={() => setForm({ ...form, coverImage: '' })}
                    >
                      Remove
                    </button>
                  </div>
                )}
              </label>

              <label>
                PDF / Attachment (Optional)
                <input
                  type="file"
                  accept=".pdf,.doc,.docx"
                  disabled={uploadingDoc}
                  onChange={(e) => e.target.files[0] && handleDocUpload(e.target.files[0])}
                />
                {form.attachmentUrl && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 6, fontSize: '.76rem' }}>
                    <span style={{ color: 'var(--purple)', fontWeight: 600 }}>{form.attachmentName || 'Attached file'}</span>
                    <button
                      type="button"
                      className="btn-sm delete"
                      onClick={() => setForm({ ...form, attachmentUrl: '', attachmentName: '', displayMode: 'editor' })}
                    >
                      Remove
                    </button>
                  </div>
                )}
              </label>

              <div className="full" style={{ padding: '12px 14px', background: '#f8fafc', border: '1px dashed #cbd5e1', borderRadius: 10 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                  <div>
                    <strong style={{ fontSize: '.84rem', color: '#0f172a', display: 'block' }}>
                      <i className="fas fa-file-import" style={{ color: 'var(--purple)', marginRight: 6 }}></i>
                      Import Content from PDF or Word (.pdf / .docx)
                    </strong>
                    <span style={{ fontSize: '.75rem', color: 'var(--gray-500)' }}>
                      Extracts headings, paragraphs, 2/3/4-column layouts, tables &amp; pictures directly from your PDF or Word file into webpage article content.
                    </span>
                  </div>
                  <label className="btn btn-outline" style={{ margin: 0, cursor: 'pointer', padding: '7px 14px', fontSize: '.8rem', whiteSpace: 'nowrap' }}>
                    <i className={`fas ${importingFile ? 'fa-spinner fa-spin' : 'fa-upload'}`}></i>{' '}
                    {importingFile ? 'Extracting Content...' : 'Upload PDF / Word File'}
                    <input
                      type="file"
                      accept=".pdf,.docx,.html,.htm,.txt,.md"
                      disabled={importingFile}
                      hidden
                      onChange={(e) => {
                        if (e.target.files[0]) handleContentFileImport(e.target.files[0]);
                        e.target.value = '';
                      }}
                    />
                  </label>
                </div>
              </div>

              <div className="full">
                <div style={{ marginBottom: 6 }}>
                  <span style={{ fontWeight: 600, fontSize: '.82rem', color: '#374151' }}>
                    Article Content *
                  </span>
                </div>
                <RichTextEditor
                  editorKey={`${editingId || 'new'}-${editorSessionKey}`}
                  value={form.content}
                  onChange={(html) => setForm((prev) => ({ ...prev, content: html }))}
                  onError={(msg) => showToast(msg, 'error')}
                />
              </div>
            </div>

            <div className="modal-actions">
              <button className="btn btn-outline" onClick={() => setShowModal(false)} disabled={saving}>
                Cancel
              </button>
              <button className="btn btn-primary" onClick={saveArticle} disabled={saving}>
                <i className="fas fa-check"></i> {saving ? 'Saving...' : editingId ? 'Update Article' : 'Publish Edition'}
              </button>
            </div>
          </div>
        </div>
      )}

      {feedbackArticle && (
        <div className="modal-overlay" onClick={() => setFeedbackArticle(null)}>
          <div className="modal" style={{ maxWidth: 680 }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <div>
                <span style={{ fontSize: '.74rem', fontWeight: 800, color: 'var(--purple)', textTransform: 'uppercase' }}>
                  {feedbackArticle.edition} Reader Feedback
                </span>
                <h3 style={{ margin: '2px 0 0', fontSize: '1.1rem', color: '#0f172a' }}>
                  {feedbackArticle.title}
                </h3>
              </div>
              <button
                type="button"
                className="btn-sm"
                onClick={() => setFeedbackArticle(null)}
                aria-label="Close feedback modal"
              >
                <i className="fas fa-times"></i>
              </button>
            </div>

            {loadingFeedback ? (
              <p style={{ color: 'var(--gray-500)', padding: '20px 0' }}>Loading reader feedback...</p>
            ) : feedbackList.length === 0 ? (
              <p style={{ color: 'var(--gray-500)', padding: '24px', textAlign: 'center', background: '#f8fafc', borderRadius: 10 }}>
                No feedback or comments submitted for {feedbackArticle.edition} yet.
              </p>
            ) : (
              <div style={{ display: 'grid', gap: 10, maxHeight: '58vh', overflowY: 'auto', paddingRight: 4 }}>
                {feedbackList.map((c) => (
                  <div
                    key={c.id}
                    style={{
                      padding: '12px 14px',
                      border: '1px solid var(--gray-200)',
                      borderRadius: 10,
                      background: '#f8fafc',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10, marginBottom: 6 }}>
                      <div>
                        <strong style={{ fontSize: '.88rem', color: '#0f172a' }}>{c.name || 'Reader'}</strong>
                        <div style={{ fontSize: '.8rem', color: 'var(--purple)', fontWeight: 600 }}>
                          {c.email || c.maskedEmail || '—'}
                        </div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span style={{ fontSize: '.75rem', color: 'var(--gray-500)' }}>
                          {c.created_at ? c.created_at.slice(0, 10) : ''}
                        </span>
                        <button
                          type="button"
                          className="btn-sm delete"
                          title="Delete comment"
                          onClick={() => handleDeleteFeedback(c.id)}
                        >
                          <i className="fas fa-trash"></i>
                        </button>
                      </div>
                    </div>
                    <p style={{ margin: 0, fontSize: '.86rem', color: '#334155', whiteSpace: 'pre-wrap' }}>
                      {c.comment}
                    </p>
                  </div>
                ))}
              </div>
            )}

            <div className="modal-actions" style={{ marginTop: 16 }}>
              <button type="button" className="btn btn-outline" onClick={() => setFeedbackArticle(null)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
