import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { fetchInsights, fetchInsightComments, submitInsightComment, imgUrl } from '../api';
import { safeSetHTML } from '../utils/htmlSanitizer';
import { SEO } from '../components/SEO';
import './Insights.css';

function SafeHtmlContent({ html }) {
  const hostRef = useRef(null);

  useEffect(() => {
    if (hostRef.current) {
      safeSetHTML(hostRef.current, html);
    }
  }, [html]);

  return <div ref={hostRef} className="ins-rich-html" />;
}

function ArticleShareBar({ article }) {
  const [copyState, setCopyState] = useState('idle'); // 'idle' | 'copied' | 'failed'
  const [liveStatus, setLiveStatus] = useState('');
  const timerRef = useRef(null);
  const lastMsgRef = useRef('');

  useEffect(() => {
    setCopyState('idle');
    setLiveStatus('');
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [article?.id]);

  if (!article) return null;

  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://adornconnect.com';
  const shareUrl = `${origin}/insights?edition=${encodeURIComponent(article.slug || article.id)}`;
  const shareTitle = `${article.edition}: ${article.title} — ADORN Insights`;
  const shareSummary = article.subtitle ? `${shareTitle} — ${article.subtitle}` : shareTitle;

  const socialLinks = [
    {
      name: 'LinkedIn',
      icon: 'fab fa-linkedin-in',
      cls: 'share-li',
      href: `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(shareUrl)}`,
    },
    {
      name: 'WhatsApp',
      icon: 'fab fa-whatsapp',
      cls: 'share-wa',
      href: `https://wa.me/?text=${encodeURIComponent(`${shareSummary}\n${shareUrl}`)}`,
    },
    {
      name: 'X',
      icon: 'fab fa-x-twitter',
      fallbackIcon: 'fas fa-share-square',
      cls: 'share-x',
      href: `https://twitter.com/intent/tweet?text=${encodeURIComponent(shareTitle)}&url=${encodeURIComponent(shareUrl)}`,
    },
    {
      name: 'Facebook',
      icon: 'fab fa-facebook-f',
      cls: 'share-fb',
      href: `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}`,
    },
    {
      name: 'Email',
      icon: 'fas fa-envelope',
      cls: 'share-mail',
      href: `mailto:?subject=${encodeURIComponent(shareTitle)}&body=${encodeURIComponent(`${shareSummary}\n\n${shareUrl}`)}`,
    },
  ];

  const handleCopyLink = async () => {
    if (timerRef.current) clearTimeout(timerRef.current);
    setCopyState('idle');
    setLiveStatus('');

    let ok = false;
    try {
      await navigator.clipboard.writeText(shareUrl);
      ok = true;
    } catch {
      ok = false;
    }

    let msg = ok ? 'Copied' : 'Copy failed';
    if (msg === lastMsgRef.current) msg += '\u00A0';
    lastMsgRef.current = msg;

    setCopyState(ok ? 'copied' : 'failed');
    requestAnimationFrame(() => setLiveStatus(msg));

    timerRef.current = setTimeout(() => {
      setCopyState('idle');
      setLiveStatus('');
    }, 2200);
  };

  const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  const handleNativeShare = async () => {
    try {
      await navigator.share({
        title: shareTitle,
        text: article.subtitle || shareTitle,
        url: shareUrl,
      });
    } catch {
      // User dismissed native share sheet
    }
  };

  return (
    <div className="ins-share-bar" role="region" aria-label="Share this article">
      <span className="ins-share-label">
        <i className="fas fa-share-alt" aria-hidden="true"></i> Share Article:
      </span>
      <div className="ins-share-actions">
        {socialLinks.map((s) => (
          <a
            key={s.name}
            href={s.href}
            target={s.name === 'Email' ? undefined : '_blank'}
            rel={s.name === 'Email' ? undefined : 'noopener noreferrer'}
            className={`ins-share-btn ${s.cls}`}
            aria-label={`Share on ${s.name}`}
          >
            <i className={s.icon} aria-hidden="true"></i>
            <span>{s.name}</span>
          </a>
        ))}

        <span className="ins-copy-wrap">
          <button
            type="button"
            className="ins-share-btn share-copy"
            data-copied={copyState === 'copied' ? '' : undefined}
            data-failed={copyState === 'failed' ? '' : undefined}
            onClick={handleCopyLink}
            aria-label="Copy article link"
          >
            <i className={`fas ${copyState === 'copied' ? 'fa-check' : 'fa-link'}`} aria-hidden="true"></i>
            <span>{copyState === 'copied' ? 'Copied' : 'Copy Link'}</span>
          </button>
          <span
            className={`ins-copy-tip ${liveStatus ? 'is-visible' : ''} ${copyState === 'failed' ? 'is-error' : ''}`}
            role="status"
          >
            {liveStatus}
          </span>
        </span>

        {canNativeShare && (
          <button
            type="button"
            className="ins-share-btn share-native"
            onClick={handleNativeShare}
            aria-label="More share options"
          >
            <i className="fas fa-external-link-alt" aria-hidden="true"></i>
            <span>More</span>
          </button>
        )}
      </div>
    </div>
  );
}

function renderInlineBold(text) {
  const parts = String(text).split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return <strong key={idx}>{part.slice(2, -2)}</strong>;
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function renderFormattedContent(raw) {
  const lines = String(raw || '').replace(/\r\n/g, '\n').split('\n');
  const blocks = [];
  let listItems = [];
  let keyCounter = 0;

  const flushList = () => {
    if (listItems.length > 0) {
      blocks.push(
        <ul key={`ul-${keyCounter++}`} className="ins-art-list">
          {listItems.map((li, i) => (
            <li key={i}>{renderInlineBold(li)}</li>
          ))}
        </ul>
      );
      listItems = [];
    }
  };

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      flushList();
      continue;
    }
    if (trimmed.startsWith('### ')) {
      flushList();
      blocks.push(
        <h3 key={`h3-${keyCounter++}`} className="ins-art-h3">
          {renderInlineBold(trimmed.slice(4))}
        </h3>
      );
    } else if (trimmed.startsWith('## ')) {
      flushList();
      blocks.push(
        <h2 key={`h2-${keyCounter++}`} className="ins-art-h2">
          {renderInlineBold(trimmed.slice(3))}
        </h2>
      );
    } else if (/^([-*•])\s+/.test(trimmed)) {
      listItems.push(trimmed.replace(/^([-*•])\s+/, ''));
    } else {
      flushList();
      blocks.push(
        <p key={`p-${keyCounter++}`} className="ins-art-p">
          {renderInlineBold(trimmed)}
        </p>
      );
    }
  }
  flushList();
  return blocks;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function formatFeedbackDate(iso) {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleDateString('en-AE', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return String(iso).slice(0, 10);
  }
}

function EditionFeedbackBox({ article, onCommentAdded }) {
  const [comments, setComments] = useState(Array.isArray(article?.comments) ? article.comments : []);
  const [loadingComments, setLoadingComments] = useState(false);

  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [comment, setComment] = useState('');
  const [website, setWebsite] = useState('');
  const [touched, setTouched] = useState({ email: false, comment: false });
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [statusMsg, setStatusMsg] = useState({ type: '', text: '' });

  const emailRef = useRef(null);
  const commentRef = useRef(null);

  useEffect(() => {
    if (!article?.id) return;
    let active = true;
    setComments(Array.isArray(article.comments) ? article.comments : []);
    setEmail('');
    setName('');
    setComment('');
    setWebsite('');
    setTouched({ email: false, comment: false });
    setErrors({});
    setStatusMsg({ type: '', text: '' });
    setLoadingComments(true);

    fetchInsightComments(article.id)
      .then((res) => {
        if (active && res && Array.isArray(res.comments)) {
          setComments(res.comments);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingComments(false);
      });

    return () => {
      active = false;
    };
  }, [article?.id]);

  if (!article) return null;

  const validateEmail = (val) => {
    const clean = String(val || '').trim();
    if (!clean) return 'Please enter your email address.';
    if (!EMAIL_RE.test(clean)) return 'Please enter a valid email address (e.g. name@company.com).';
    return '';
  };

  const validateComment = (val) => {
    const clean = String(val || '').trim();
    if (clean.length < 3) return 'Please enter at least 3 characters of feedback.';
    if (clean.length > 1500) return 'Feedback must be 1500 characters or fewer.';
    return '';
  };

  const handleEmailChange = (e) => {
    const val = e.target.value;
    setEmail(val);
    if (errors.email && !validateEmail(val)) {
      setErrors((prev) => ({ ...prev, email: '' }));
    }
    if (statusMsg.text) setStatusMsg({ type: '', text: '' });
  };

  const handleEmailBlur = () => {
    setTouched((prev) => ({ ...prev, email: true }));
    if (email.trim() || touched.email) {
      const err = validateEmail(email);
      setErrors((prev) => ({ ...prev, email: err }));
    }
  };

  const handleCommentChange = (e) => {
    const val = e.target.value;
    setComment(val);
    if (errors.comment && !validateComment(val)) {
      setErrors((prev) => ({ ...prev, comment: '' }));
    }
    if (statusMsg.text) setStatusMsg({ type: '', text: '' });
  };

  const handleCommentBlur = () => {
    setTouched((prev) => ({ ...prev, comment: true }));
    if (comment.trim() || touched.comment) {
      const err = validateComment(comment);
      setErrors((prev) => ({ ...prev, comment: err }));
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const emailErr = validateEmail(email);
    const commentErr = validateComment(comment);

    if (emailErr || commentErr) {
      setTouched({ email: true, comment: true });
      setErrors({ email: emailErr, comment: commentErr });
      setStatusMsg({ type: '', text: '' });
      if (emailErr && emailRef.current) {
        emailRef.current.focus();
      } else if (commentErr && commentRef.current) {
        commentRef.current.focus();
      }
      return;
    }

    setSubmitting(true);
    setErrors({});
    setStatusMsg({ type: '', text: '' });

    try {
      const res = await submitInsightComment(article.id, {
        email: email.trim(),
        name: name.trim(),
        comment: comment.trim(),
        website,
      });

      if (res && res.comment) {
        setComments((prev) => [res.comment, ...prev]);
        if (onCommentAdded) onCommentAdded(article.id, res.comment);
      }

      setEmail('');
      setName('');
      setComment('');
      setWebsite('');
      setTouched({ email: false, comment: false });
      setStatusMsg({
        type: 'success',
        text: `Thank you! Your feedback for ${article.edition} has been posted.`,
      });
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text: err.message || 'Unable to post feedback. Please try again.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="ins-feedback-section" aria-labelledby="ins-feedback-heading">
      <div className="ins-fb-head">
        <div>
          <span className="ins-fb-eyebrow">{article.edition} Discussion</span>
          <h2 id="ins-feedback-heading">
            Reader Feedback &amp; Comments
            <span className="ins-fb-count">{comments.length}</span>
          </h2>
        </div>
        <p className="ins-fb-sub">
          Share your thoughts, technical questions, or feedback on this edition.
        </p>
      </div>

      <form
        className="ins-feedback-form"
        method="POST"
        action={`/api/insights/${encodeURIComponent(article.id)}/comments`}
        aria-labelledby="ins-feedback-heading"
        onSubmit={handleSubmit}
        noValidate
      >
        <div className="ins-fb-row">
          <div className="ins-fb-field">
            <label htmlFor="ins-fb-email">
              Email ID <span className="ins-req-star" aria-hidden="true">*</span>
            </label>
            <input
              ref={emailRef}
              id="ins-fb-email"
              name="email"
              type="email"
              required
              autoComplete="email"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              enterKeyHint="next"
              placeholder="you@company.com"
              value={email}
              onChange={handleEmailChange}
              onBlur={handleEmailBlur}
              aria-invalid={Boolean(errors.email)}
              aria-describedby={errors.email ? 'ins-fb-email-err ins-fb-email-help' : 'ins-fb-email-help'}
            />
            {errors.email && (
              <span id="ins-fb-email-err" className="ins-fb-error" role="alert">
                <i className="fas fa-exclamation-circle" aria-hidden="true"></i> {errors.email}
              </span>
            )}
            <span id="ins-fb-email-help" className="ins-fb-hint">
              Required for verification. Shown masked beside your comment.
            </span>
          </div>

          <div className="ins-fb-field">
            <label htmlFor="ins-fb-name">
              Your Name <span className="ins-opt-tag">(Optional)</span>
            </label>
            <input
              id="ins-fb-name"
              name="name"
              type="text"
              maxLength={80}
              autoComplete="name"
              enterKeyHint="next"
              placeholder="e.g. Ahmed Al Mansoori"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <span className="ins-fb-hint">Displayed publicly as the author of your note.</span>
          </div>
        </div>

        <div className="ins-fb-field">
          <label htmlFor="ins-fb-comment">
            Your Feedback / Comment <span className="ins-req-star" aria-hidden="true">*</span>
          </label>
          <textarea
            ref={commentRef}
            id="ins-fb-comment"
            name="comment"
            rows={4}
            required
            minLength={3}
            maxLength={1500}
            enterKeyHint="done"
            placeholder={`Write your feedback or question about ${article.edition}...`}
            value={comment}
            onChange={handleCommentChange}
            onBlur={handleCommentBlur}
            aria-invalid={Boolean(errors.comment)}
            aria-describedby={errors.comment ? 'ins-fb-comment-err ins-fb-comment-help' : 'ins-fb-comment-help'}
          />
          {errors.comment && (
            <span id="ins-fb-comment-err" className="ins-fb-error" role="alert">
              <i className="fas fa-exclamation-circle" aria-hidden="true"></i> {errors.comment}
            </span>
          )}
          <div className="ins-fb-textarea-meta">
            <span id="ins-fb-comment-help" className="ins-fb-hint">
              Minimum 3 characters. Plain text only.
            </span>
            <span className="ins-fb-char-count">{comment.length} / 1500</span>
          </div>
        </div>

        <div className="ins-fb-hp" aria-hidden="true">
          <label htmlFor="ins-fb-website">Website</label>
          <input
            id="ins-fb-website"
            name="website"
            type="text"
            tabIndex={-1}
            autoComplete="off"
            value={website}
            onChange={(e) => setWebsite(e.target.value)}
          />
        </div>

        <div className="ins-fb-actions">
          <button type="submit" className="ins-fb-submit" disabled={submitting}>
            <i className={`fas ${submitting ? 'fa-spinner fa-spin' : 'fa-paper-plane'}`} aria-hidden="true"></i>{' '}
            {submitting ? 'Posting Feedback...' : 'Submit Feedback'}
          </button>
        </div>

        <div className="ins-fb-status-wrap" role="status" aria-live="polite">
          {statusMsg.text && (
            <p className={`ins-fb-status ${statusMsg.type === 'error' ? 'is-error' : 'is-success'}`}>
              <i
                className={`fas ${statusMsg.type === 'error' ? 'fa-exclamation-triangle' : 'fa-check-circle'}`}
                aria-hidden="true"
              ></i>{' '}
              {statusMsg.text}
            </p>
          )}
        </div>
      </form>

      <div className="ins-comments-wrap">
        {loadingComments && comments.length === 0 ? (
          <p className="ins-comments-empty">Loading reader feedback...</p>
        ) : comments.length === 0 ? (
          <p className="ins-comments-empty">
            No reader comments for {article.edition} yet. Be the first to share your feedback above!
          </p>
        ) : (
          <ul className="ins-comments-list" aria-label={`Comments for ${article.edition}`}>
            {comments.map((c) => (
              <li key={c.id} className="ins-comment-item">
                <div className="ins-comment-top">
                  <div className="ins-comment-author">
                    <span className="ins-comment-avatar" aria-hidden="true">
                      {(c.name || 'R').charAt(0).toUpperCase()}
                    </span>
                    <div>
                      <strong>{c.name || 'Reader'}</strong>
                      {c.maskedEmail && <span className="ins-comment-email">{c.maskedEmail}</span>}
                    </div>
                  </div>
                  {c.created_at && (
                    <time className="ins-comment-date" dateTime={c.created_at}>
                      {formatFeedbackDate(c.created_at)}
                    </time>
                  )}
                </div>
                <p className="ins-comment-text">{c.comment}</p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

export default function Insights() {
  const [articles, setArticles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [searchParams] = useSearchParams();

  const requestedEdition = searchParams.get('edition') || '';

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetchInsights(false)
      .then((list) => {
        if (!active) return;
        setArticles(Array.isArray(list) ? list : []);
        setError('');
      })
      .catch((err) => {
        if (!active) return;
        setArticles([]);
        setError(err.message || 'Unable to load ADORN Insights articles.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const activeIndex = useMemo(() => {
    if (articles.length === 0) return -1;
    if (!requestedEdition) return 0;
    const target = requestedEdition.toLowerCase();
    const idx = articles.findIndex(
      (a) =>
        String(a.id || '').toLowerCase() === target ||
        String(a.slug || '').toLowerCase() === target ||
        String(a.edition || '').toLowerCase().replace(/\s+/g, '-') === target
    );
    return idx >= 0 ? idx : 0;
  }, [articles, requestedEdition]);

  const activeArticle = activeIndex >= 0 ? articles[activeIndex] : null;
  const prevArticle = activeIndex > 0 ? articles[activeIndex - 1] : null;
  const nextArticle = activeIndex >= 0 && activeIndex < articles.length - 1 ? articles[activeIndex + 1] : null;

  const handleCommentAdded = (articleId, newComment) => {
    setArticles((prev) =>
      prev.map((art) => {
        if (art.id !== articleId) return art;
        const existing = Array.isArray(art.comments) ? art.comments : [];
        if (existing.some((c) => c.id === newComment.id)) return art;
        return {
          ...art,
          comments: [newComment, ...existing],
          commentCount: (Number(art.commentCount) || existing.length) + 1,
        };
      })
    );
  };

  return (
    <div className="insights-page">
      <SEO
        title={activeArticle ? `${activeArticle.edition}: ${activeArticle.title} — ADORN Insights` : 'ADORN Insights — Technical Articles & Editions'}
        description={activeArticle ? (activeArticle.subtitle || activeArticle.title) : 'Technical articles, editions, and engineering bulletins from ADORN.'}
        url={activeArticle ? `/insights?edition=${encodeURIComponent(activeArticle.slug || activeArticle.id)}` : '/insights'}
      />

      <div className="ins-top-strip">
        <div className="container ins-top-strip-inner">
          <div className="ins-top-brand">
            <span className="ins-badge">
              <i className="fas fa-newspaper" aria-hidden="true"></i> ADORN INSIGHTS
            </span>
            <p className="ins-top-sub">Engineering Bulletins, Technical Editions &amp; Industry Perspectives</p>
          </div>
          {articles.length > 0 && (
            <span className="ins-count-pill">
              {articles.length} {articles.length === 1 ? 'Edition Published' : 'Editions Published'}
            </span>
          )}
        </div>
      </div>

      <div className="container ins-body">
        {loading ? (
          <div className="ins-state-card" role="status">
            <div className="ins-spinner" aria-hidden="true"></div>
            <p>Loading ADORN Insights editions...</p>
          </div>
        ) : error ? (
          <div className="ins-state-card ins-state-error" role="alert">
            <i className="fas fa-exclamation-triangle" aria-hidden="true"></i>
            <h1>ADORN Insights</h1>
            <p>{error}</p>
          </div>
        ) : articles.length === 0 ? (
          <div className="ins-empty-shell">
            <aside className="ins-sidebar">
              <div className="ins-sidebar-card">
                <div className="ins-sidebar-head">Editions</div>
                <p className="ins-sidebar-empty">No editions yet</p>
              </div>
            </aside>
            <section className="ins-main-content" aria-label="Article Content">
              <div className="ins-state-card">
                <i className="fas fa-book-open" aria-hidden="true"></i>
                <h1>ADORN Insights</h1>
                <p>No editions have been published yet. New articles posted from the Admin panel will appear here starting with Edition 001.</p>
              </div>
            </section>
          </div>
        ) : (
          <div className="ins-layout-grid">
            <aside className="ins-sidebar">
              <div className="ins-sidebar-card">
                <div className="ins-sidebar-head">
                  <span>Editions Menu</span>
                  <span className="ins-sidebar-total">{articles.length}</span>
                </div>
                <nav aria-label="Insights Editions">
                  <ul className="ins-edition-list">
                    {articles.map((art, i) => {
                      const isCurrent = i === activeIndex;
                      const keyParam = art.slug || art.id;
                      return (
                        <li key={art.id}>
                          <Link
                            to={`/insights?edition=${encodeURIComponent(keyParam)}`}
                            className={`ins-edition-link ${isCurrent ? 'is-active' : ''}`}
                            aria-current={isCurrent ? 'page' : undefined}
                          >
                            <span className="ins-ed-code">{art.edition}</span>
                            <span className="ins-ed-title">{art.title}</span>
                            <span className="ins-ed-meta-row">
                              <span>{art.category || 'Technical Insights'}</span>
                              {art.publishedDate && <span>{art.publishedDate}</span>}
                            </span>
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                </nav>
              </div>
            </aside>

            <section className="ins-main-content" aria-label="Selected Article">
              {activeArticle && (
                <article className="ins-article-card">
                  <header className="ins-article-header">
                    <div className="ins-article-badges">
                      <span className="ins-ed-pill">{activeArticle.edition}</span>
                      <span className="ins-cat-pill">{activeArticle.category || 'Technical Insights'}</span>
                    </div>

                    <h1>{activeArticle.title}</h1>

                    {activeArticle.subtitle && (
                      <p className="ins-article-lead">{activeArticle.subtitle}</p>
                    )}

                    <div className="ins-article-meta">
                      <span>
                        <i className="fas fa-user-edit" aria-hidden="true"></i>{' '}
                        {activeArticle.author || 'ADORN Engineering Team'}
                      </span>
                      {activeArticle.publishedDate && (
                        <span>
                          <i className="fas fa-calendar-alt" aria-hidden="true"></i>{' '}
                          {activeArticle.publishedDate}
                        </span>
                      )}
                    </div>

                    <ArticleShareBar article={activeArticle} />
                  </header>

                  {activeArticle.coverImage && (
                    <figure className="ins-article-cover">
                      <img
                        src={imgUrl(activeArticle.coverImage)}
                        alt={activeArticle.title}
                      />
                    </figure>
                  )}

                  <div className="ins-article-body">
                    {/<[a-z][\s\S]*>/i.test(String(activeArticle.content || ''))
                      ? <SafeHtmlContent html={activeArticle.content} />
                      : renderFormattedContent(activeArticle.content)}
                  </div>

                  <div className="ins-bottom-share">
                    <ArticleShareBar article={activeArticle} />
                  </div>

                  {activeArticle.attachmentUrl && (
                    <div className="ins-article-attachment">
                      <div className="ins-att-info">
                        <i className="fas fa-file-pdf" aria-hidden="true"></i>
                        <div>
                          <strong>Edition Document Attachment</strong>
                          <span>{activeArticle.attachmentName || `${activeArticle.edition}.pdf`}</span>
                        </div>
                      </div>
                      <a
                        href={imgUrl(activeArticle.attachmentUrl)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="ins-att-btn"
                      >
                        <i className="fas fa-download" aria-hidden="true"></i> Open / Download
                      </a>
                    </div>
                  )}

                  <EditionFeedbackBox
                    article={activeArticle}
                    onCommentAdded={handleCommentAdded}
                  />

                  {(prevArticle || nextArticle) && (
                    <nav className="ins-article-pager" aria-label="Edition pagination">
                      <div>
                        {prevArticle && (
                          <Link
                            to={`/insights?edition=${encodeURIComponent(prevArticle.slug || prevArticle.id)}`}
                            className="ins-pager-link"
                          >
                            <span className="ins-pager-dir">&larr; Previous Edition</span>
                            <strong>{prevArticle.edition}: {prevArticle.title}</strong>
                          </Link>
                        )}
                      </div>
                      <div style={{ textAlign: 'right' }}>
                        {nextArticle && (
                          <Link
                            to={`/insights?edition=${encodeURIComponent(nextArticle.slug || nextArticle.id)}`}
                            className="ins-pager-link is-next"
                          >
                            <span className="ins-pager-dir">Next Edition &rarr;</span>
                            <strong>{nextArticle.edition}: {nextArticle.title}</strong>
                          </Link>
                        )}
                      </div>
                    </nav>
                  )}
                </article>
              )}
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
