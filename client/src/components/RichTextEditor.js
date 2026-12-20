import React, { useRef, useState, useEffect, useCallback } from 'react';
import { uploadImage, imgUrl } from '../api';
import {
  safeSetHTML,
  cleanPastedWordOrPdfHtml,
  extractImagesFromRtf,
  dataUrlToFile,
} from '../utils/htmlSanitizer';
import './RichTextEditor.css';

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function normalizeInitialContent(val) {
  const s = String(val || '').trim();
  if (!s) return '<p><br></p>';
  if (/<[a-z][\s\S]*>/i.test(s)) return s;
  const lines = s.replace(/\r\n/g, '\n').split('\n');
  const out = [];
  let inList = false;
  for (const line of lines) {
    const t = line.trim();
    if (!t) {
      if (inList) { out.push('</ul>'); inList = false; }
      continue;
    }
    if (t.startsWith('## ')) {
      if (inList) { out.push('</ul>'); inList = false; }
      out.push(`<h2>${escapeHtml(t.slice(3))}</h2>`);
    } else if (t.startsWith('### ')) {
      if (inList) { out.push('</ul>'); inList = false; }
      out.push(`<h3>${escapeHtml(t.slice(4))}</h3>`);
    } else if (/^[-*•]\s+/.test(t)) {
      if (!inList) { out.push('<ul>'); inList = true; }
      out.push(`<li>${escapeHtml(t.replace(/^[-*•]\s+/, ''))}</li>`);
    } else {
      if (inList) { out.push('</ul>'); inList = false; }
      out.push(`<p>${escapeHtml(t)}</p>`);
    }
  }
  if (inList) out.push('</ul>');
  return out.join('') || '<p><br></p>';
}

function describeBlockNode(node) {
  if (!node || node.nodeType !== 1) return 'Text';
  const tag = node.tagName.toLowerCase();
  if (tag === 'h1' || tag === 'h2' || tag === 'h3' || tag === 'h4') return `Heading (${tag.toUpperCase()})`;
  if (tag === 'table') return 'Table';
  if (tag === 'ul' || tag === 'ol') return 'List';
  if (tag === 'blockquote') return 'Quote';
  if (node.classList?.contains('rte-cols-4')) return '4-Column Block';
  if (node.classList?.contains('rte-cols-3')) return '3-Column Block';
  if (node.classList?.contains('rte-cols-2')) return '2-Column Block';
  if (node.classList?.contains('rte-section-block')) return 'Heading + Paragraph';
  if (tag === 'img' || (node.querySelector && node.querySelector('img') && !(node.textContent || '').trim())) {
    return 'Picture';
  }
  if (node.querySelector && node.querySelector('img')) return 'Text + Picture';
  return 'Paragraph';
}

function serializeElementToBlocks(container) {
  if (!container) return [];
  const blocks = [];
  let idx = 0;
  for (const child of Array.from(container.childNodes)) {
    if (child.nodeType === 3) {
      const txt = child.textContent.trim();
      if (txt) {
        blocks.push({ id: `blk-${Date.now()}-${idx++}`, html: `<p>${escapeHtml(txt)}</p>`, label: 'Paragraph' });
      }
    } else if (child.nodeType === 1) {
      const html = child.outerHTML;
      const hasMedia = child.tagName === 'IMG' || !!child.querySelector('img, table, hr');
      const hasText = (child.textContent || '').trim().length > 0;
      if (hasMedia || hasText) {
        blocks.push({ id: `blk-${Date.now()}-${idx++}`, html, label: describeBlockNode(child) });
      }
    }
  }
  return blocks;
}

function SafeBlockPreview({ html }) {
  const ref = useRef(null);
  useEffect(() => {
    if (ref.current) {
      safeSetHTML(ref.current, html);
    }
  }, [html]);
  return <div ref={ref} className="rte-arrange-preview" />;
}

function moveDomNodeBefore(parent, node, referenceNode) {
  if (!parent || !node) return;
  if ('moveBefore' in Element.prototype && typeof parent.moveBefore === 'function') {
    try {
      parent.moveBefore(node, referenceNode || null);
      return;
    } catch {
      // Fallback if moveBefore rejects detached/edge node
    }
  }
  if (referenceNode) {
    referenceNode.before(node);
  } else {
    parent.append(node);
  }
}

export default function RichTextEditor({ value, editorKey, onChange, onError }) {
  const editorRef = useRef(null);
  const fileInputRef = useRef(null);
  const savedRangeRef = useRef(null);
  const latestValueRef = useRef(value);
  latestValueRef.current = value;

  const selectedImgRef = useRef(null);
  const draggedImgRef = useRef(null);
  const arrangeListRef = useRef(null);
  const liveTimerRef = useRef(null);
  const dragStateRef = useRef(null);
  const autoScrollRafRef = useRef(null);
  const upBtnRefs = useRef({});
  const downBtnRefs = useRef({});

  const [uploadingCount, setUploadingCount] = useState(0);
  const [pasteNotice, setPasteNotice] = useState('');
  const [showLinkBox, setShowLinkBox] = useState(false);
  const [linkUrl, setLinkUrl] = useState('https://');
  const [selectedImgState, setSelectedImgState] = useState(null);
  const [surfaceDropLine, setSurfaceDropLine] = useState(null);
  const [isArrangeMode, setIsArrangeMode] = useState(false);
  const [blocks, setBlocks] = useState([]);
  const [draggingBlockId, setDraggingBlockId] = useState(null);
  const [liveMsg, setLiveMsg] = useState('');

  const announce = useCallback((msg) => {
    if (liveTimerRef.current) clearTimeout(liveTimerRef.current);
    setLiveMsg('');
    liveTimerRef.current = setTimeout(() => {
      setLiveMsg(msg);
    }, 500);
  }, []);

  const syncSelectedImgState = useCallback((img) => {
    if (!img || !editorRef.current?.contains(img)) {
      selectedImgRef.current = null;
      setSelectedImgState(null);
      return;
    }
    editorRef.current.querySelectorAll('img.rte-img-selected').forEach((n) => {
      if (n !== img) n.classList.remove('rte-img-selected');
    });
    img.classList.add('rte-img-selected');
    selectedImgRef.current = img;

    const cls = img.classList;
    const width = cls.contains('rte-img-w25')
      ? 'w25'
      : cls.contains('rte-img-w50')
      ? 'w50'
      : cls.contains('rte-img-w75')
      ? 'w75'
      : 'w100';
    const align = cls.contains('rte-img-left')
      ? 'left'
      : cls.contains('rte-img-right')
      ? 'right'
      : cls.contains('rte-img-center')
      ? 'center'
      : 'block';
    setSelectedImgState({ width, align });
  }, []);

  const emitChange = useCallback(() => {
    const el = editorRef.current;
    if (!el) return;
    // Clone or clean transient selection marker out of emitted HTML cleanly
    const clone = el.cloneNode(true);
    clone.querySelectorAll('img.rte-img-selected').forEach((img) => img.classList.remove('rte-img-selected'));
    clone.querySelectorAll('img[draggable]').forEach((img) => img.removeAttribute('draggable'));
    onChange(clone.innerHTML);
  }, [onChange]);

  const decorateImagesInEditor = useCallback(() => {
    const el = editorRef.current;
    if (!el) return;
    el.querySelectorAll('img').forEach((img) => {
      img.setAttribute('draggable', 'true');
    });
  }, []);

  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    setIsArrangeMode(false);
    setSelectedImgState(null);
    selectedImgRef.current = null;
    setPasteNotice('');
    const normalized = normalizeInitialContent(latestValueRef.current);
    safeSetHTML(el, normalized).then(() => {
      decorateImagesInEditor();
    });
  }, [editorKey, decorateImagesInEditor]);

  useEffect(() => {
    return () => {
      if (liveTimerRef.current) clearTimeout(liveTimerRef.current);
      if (autoScrollRafRef.current) cancelAnimationFrame(autoScrollRafRef.current);
    };
  }, []);

  const saveSelection = () => {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;
    const range = sel.getRangeAt(0);
    if (editorRef.current && editorRef.current.contains(range.commonAncestorContainer)) {
      savedRangeRef.current = range.cloneRange();
    }
  };

  const restoreSelection = () => {
    const el = editorRef.current;
    if (!el) return;
    el.focus();
    const sel = window.getSelection();
    if (!sel) return;
    if (savedRangeRef.current) {
      sel.removeAllRanges();
      sel.addRange(savedRangeRef.current);
    } else {
      const range = document.createRange();
      range.selectNodeContents(el);
      range.collapse(false);
      sel.removeAllRanges();
      sel.addRange(range);
    }
  };

  const exec = (cmd, arg = null) => {
    if (isArrangeMode) return;
    restoreSelection();
    document.execCommand(cmd, false, arg);
    saveSelection();
    decorateImagesInEditor();
    emitChange();
  };

  const insertSanitizedFragmentAtSelection = async (htmlString) => {
    const el = editorRef.current;
    if (!el) return;
    restoreSelection();

    const temp = document.createElement('div');
    await safeSetHTML(temp, htmlString);

    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) {
      while (temp.firstChild) el.appendChild(temp.firstChild);
      decorateImagesInEditor();
      emitChange();
      return;
    }

    const range = sel.getRangeAt(0);
    range.deleteContents();

    const frag = document.createDocumentFragment();
    let lastNode = null;
    while (temp.firstChild) {
      lastNode = frag.appendChild(temp.firstChild);
    }
    range.insertNode(frag);

    if (lastNode) {
      const after = document.createRange();
      after.setStartAfter(lastNode);
      after.collapse(true);
      sel.removeAllRanges();
      sel.addRange(after);
      savedRangeRef.current = after.cloneRange();
    }
    decorateImagesInEditor();
    emitChange();
  };

  const computeSurfaceDropSlot = (clientY, targetEl = null) => {
    const editor = editorRef.current;
    if (!editor) return null;

    const colTarget = targetEl?.closest?.('.rte-col');
    const container = colTarget && editor.contains(colTarget) ? colTarget : editor;
    const editorRect = editor.getBoundingClientRect();
    const children = Array.from(container.children);

    if (children.length === 0) {
      const cRect = container.getBoundingClientRect();
      return { parentContainer: container, refNode: null, top: Math.max(4, cRect.top - editorRect.top + 8) };
    }

    for (const child of children) {
      const r = child.getBoundingClientRect();
      const mid = r.top + r.height / 2;
      if (clientY < mid) {
        return { parentContainer: container, refNode: child, top: Math.max(4, r.top - editorRect.top) };
      }
    }
    const lastRect = children[children.length - 1].getBoundingClientRect();
    return {
      parentContainer: container,
      refNode: null,
      top: Math.min(editor.clientHeight - 4, Math.max(4, lastRect.bottom - editorRect.top)),
    };
  };

  const uploadAndInsertImages = async (files, dropSlot = null) => {
    if (!files || files.length === 0) return;
    setUploadingCount((c) => c + files.length);
    try {
      const imgsHtml = [];
      for (const file of files) {
        const res = await uploadImage(file);
        if (res && res.url) {
          imgsHtml.push(`<p><img src="${escapeHtml(imgUrl(res.url))}" alt="Article illustration" class="rte-img-w100 rte-img-block" /></p>`);
        }
      }
      if (imgsHtml.length > 0) {
        if (dropSlot && editorRef.current) {
          const targetParent = dropSlot.parentContainer && editorRef.current.contains(dropSlot.parentContainer)
            ? dropSlot.parentContainer
            : editorRef.current;
          const temp = document.createElement('div');
          await safeSetHTML(temp, imgsHtml.join(''));
          const frag = document.createDocumentFragment();
          while (temp.firstChild) frag.appendChild(temp.firstChild);
          if (dropSlot.refNode && targetParent.contains(dropSlot.refNode)) {
            dropSlot.refNode.before(frag);
          } else {
            targetParent.append(frag);
          }
          decorateImagesInEditor();
          emitChange();
        } else {
          await insertSanitizedFragmentAtSelection(imgsHtml.join(''));
        }
      }
    } catch (err) {
      if (onError) onError(err.message || 'Image upload failed');
    } finally {
      setUploadingCount((c) => Math.max(0, c - files.length));
    }
  };

  const handlePaste = async (e) => {
    const cd = e.clipboardData;
    if (!cd) return;

    e.preventDefault();
    saveSelection();
    setPasteNotice('');

    const htmlData = cd.getData('text/html');
    const textData = cd.getData('text/plain');
    const rtfData = cd.getData('text/rtf');

    const fileList = Array.from(cd.files || []).filter((f) => f.type.startsWith('image/'));
    if (fileList.length === 0 && cd.items) {
      for (const item of Array.from(cd.items)) {
        if (item.kind === 'file' && item.type.startsWith('image/')) {
          const f = item.getAsFile();
          if (f) fileList.push(f);
        }
      }
    }

    if (!htmlData && fileList.length > 0) {
      await uploadAndInsertImages(fileList);
      return;
    }

    if (htmlData && htmlData.trim()) {
      const cleaned = cleanPastedWordOrPdfHtml(htmlData);
      const doc = new DOMParser().parseFromString(cleaned, 'text/html');
      const imgs = Array.from(doc.body.querySelectorAll('img'));

      let rtfImages = null;
      let rtfCursor = 0;
      let fileCursor = 0;
      let skippedLocalCount = 0;

      const imgsNeedingUpload = imgs.filter((img) => {
        const src = img.getAttribute('src') || '';
        return src.startsWith('data:image/') || src.toLowerCase().startsWith('file:');
      });

      if (imgsNeedingUpload.length > 0) {
        setUploadingCount((c) => c + imgsNeedingUpload.length);
      }

      try {
        for (const img of imgs) {
          const src = (img.getAttribute('src') || '').trim();
          if (src.startsWith('data:image/')) {
            const file = dataUrlToFile(src, 'article-img');
            if (file) {
              try {
                const res = await uploadImage(file);
                if (res && res.url) img.setAttribute('src', imgUrl(res.url));
              } catch {
                // Keep valid inline base64 data URI if upload fails
              }
            }
          } else if (src.toLowerCase().startsWith('file:')) {
            let replacementFile = null;
            if (fileCursor < fileList.length) {
              replacementFile = fileList[fileCursor++];
            } else {
              if (rtfImages === null) rtfImages = extractImagesFromRtf(rtfData);
              if (rtfCursor < rtfImages.length) {
                replacementFile = rtfImages[rtfCursor++];
              }
            }

            if (replacementFile) {
              try {
                const res = await uploadImage(replacementFile);
                if (res && res.url) {
                  img.setAttribute('src', imgUrl(res.url));
                  if (!img.getAttribute('alt')) img.setAttribute('alt', 'Article figure');
                } else {
                  img.remove();
                  skippedLocalCount++;
                }
              } catch {
                img.remove();
                skippedLocalCount++;
              }
            } else {
              img.remove();
              skippedLocalCount++;
            }
          }
        }
      } finally {
        if (imgsNeedingUpload.length > 0) {
          setUploadingCount((c) => Math.max(0, c - imgsNeedingUpload.length));
        }
      }

      if (skippedLocalCount > 0) {
        setPasteNotice(
          `${skippedLocalCount} Word local file:// picture(s) could not be read automatically due to browser security. Copy/paste that picture individually or click Picture above.`
        );
      }

      await insertSanitizedFragmentAtSelection(doc.body.innerHTML);
      return;
    }

    if (textData) {
      const normalized = textData.replace(/\r\n/g, '\n');
      const paragraphs = normalized
        .split(/\n{2,}/)
        .map((para) => {
          const inner = escapeHtml(para.trim()).replace(/\n/g, '<br>');
          return inner ? `<p>${inner}</p>` : '';
        })
        .filter(Boolean);
      await insertSanitizedFragmentAtSelection(paragraphs.join('') || escapeHtml(normalized));
    }
  };

  // Dragging images inside the editor or dropping files onto the editor
  const handleSurfaceDragStart = (e) => {
    const img = e.target?.closest?.('img');
    if (!img || !editorRef.current?.contains(img)) return;
    draggedImgRef.current = img;
    syncSelectedImgState(img);
    e.dataTransfer.effectAllowed = 'move';
    try {
      e.dataTransfer.setData('text/x-rte-image', 'internal');
    } catch {
      // Some browsers restrict custom data types
    }
  };

  const handleSurfaceDragOver = (e) => {
    const hasFiles = e.dataTransfer?.types && Array.from(e.dataTransfer.types).includes('Files');
    if (!hasFiles && !draggedImgRef.current) return;
    e.preventDefault();
    if (e.dataTransfer) {
      e.dataTransfer.dropEffect = draggedImgRef.current ? 'move' : 'copy';
    }
    const slot = computeSurfaceDropSlot(e.clientY, e.target);
    if (slot) setSurfaceDropLine(slot.top);
  };

  const handleSurfaceDragLeave = (e) => {
    if (!editorRef.current?.contains(e.relatedTarget)) {
      setSurfaceDropLine(null);
    }
  };

  const handleSurfaceDrop = async (e) => {
    setSurfaceDropLine(null);
    const slot = computeSurfaceDropSlot(e.clientY, e.target);

    // 1. Repositioning an existing picture inside the editor
    if (draggedImgRef.current && editorRef.current?.contains(draggedImgRef.current)) {
      e.preventDefault();
      const img = draggedImgRef.current;
      draggedImgRef.current = null;
      const targetParent = slot?.parentContainer && editorRef.current.contains(slot.parentContainer)
        ? slot.parentContainer
        : editorRef.current;
      const parentBlock = img.closest('p, figure') || img;
      const isDirectSoloParagraph =
        parentBlock !== img &&
        parentBlock.tagName === 'P' &&
        (parentBlock.textContent || '').trim() === '' &&
        parentBlock.parentElement === targetParent;

      const nodeToMove = isDirectSoloParagraph ? parentBlock : (() => {
        const wrapper = document.createElement('p');
        wrapper.appendChild(img);
        return wrapper;
      })();

      if (slot && slot.refNode && slot.refNode !== nodeToMove) {
        moveDomNodeBefore(targetParent, nodeToMove, slot.refNode);
      } else if (!slot?.refNode) {
        moveDomNodeBefore(targetParent, nodeToMove, null);
      }
      decorateImagesInEditor();
      syncSelectedImgState(img);
      emitChange();
      return;
    }

    // 2. Uploading dropped image files from computer at the dropped position
    const files = Array.from(e.dataTransfer?.files || []).filter((f) => f.type.startsWith('image/'));
    if (files.length === 0) return;
    e.preventDefault();
    await uploadAndInsertImages(files, slot);
  };

  const handleSurfaceDragEnd = () => {
    draggedImgRef.current = null;
    setSurfaceDropLine(null);
  };

  const updateSelectedImageClass = (prefix, valueSuffix, groupClasses) => {
    const img = selectedImgRef.current;
    if (!img) return;
    groupClasses.forEach((c) => img.classList.remove(c));
    img.classList.add(`${prefix}${valueSuffix}`);
    if (
      prefix === 'rte-img-' &&
      (valueSuffix === 'left' || valueSuffix === 'right') &&
      !['rte-img-w25', 'rte-img-w50', 'rte-img-w75'].some((w) => img.classList.contains(w))
    ) {
      img.classList.remove('rte-img-w100');
      img.classList.add('rte-img-w50');
    }
    syncSelectedImgState(img);
    emitChange();
  };

  const setImageWidth = (wKey) =>
    updateSelectedImageClass('rte-img-', wKey, ['rte-img-w25', 'rte-img-w50', 'rte-img-w75', 'rte-img-w100']);

  const setImageAlign = (aKey) =>
    updateSelectedImageClass('rte-img-', aKey, ['rte-img-left', 'rte-img-center', 'rte-img-right', 'rte-img-block']);

  const moveSelectedImageBlock = (dir) => {
    const img = selectedImgRef.current;
    const container = editorRef.current;
    if (!img || !container) return;
    let block = img;
    while (block.parentElement && block.parentElement !== container) {
      block = block.parentElement;
    }
    if (block.parentElement !== container) return;
    if (dir < 0 && block.previousElementSibling) {
      moveDomNodeBefore(container, block, block.previousElementSibling);
    } else if (dir > 0 && block.nextElementSibling) {
      moveDomNodeBefore(container, block.nextElementSibling, block);
    }
    syncSelectedImgState(img);
    emitChange();
  };

  const removeSelectedImage = () => {
    const img = selectedImgRef.current;
    if (!img) return;
    const parent = img.parentElement;
    img.remove();
    if (parent && parent !== editorRef.current && parent.tagName === 'P' && (parent.textContent || '').trim() === '' && !parent.querySelector('img')) {
      parent.remove();
    }
    selectedImgRef.current = null;
    setSelectedImgState(null);
    emitChange();
  };

  // Toggle Visual Block Arrange mode
  const enterArrangeMode = () => {
    const parsed = serializeElementToBlocks(editorRef.current);
    setBlocks(parsed);
    selectedImgRef.current = null;
    setSelectedImgState(null);
    setIsArrangeMode(true);
  };

  const commitBlocksToEditor = useCallback(async (nextBlocks) => {
    const html = nextBlocks.map((b) => b.html).join('');
    onChange(html);
    if (editorRef.current) {
      await safeSetHTML(editorRef.current, html || '<p><br></p>');
      decorateImagesInEditor();
    }
  }, [onChange, decorateImagesInEditor]);

  const exitArrangeMode = async () => {
    await commitBlocksToEditor(blocks);
    setIsArrangeMode(false);
  };

  const moveBlockByIndex = async (index, delta, triggerType) => {
    const targetIndex = index + delta;
    if (targetIndex < 0 || targetIndex >= blocks.length) return;
    const next = [...blocks];
    const [moved] = next.splice(index, 1);
    next.splice(targetIndex, 0, moved);
    setBlocks(next);
    await commitBlocksToEditor(next);
    announce(`Moved ${moved.label} to position ${targetIndex + 1} of ${next.length}`);

    requestAnimationFrame(() => {
      if (triggerType === 'up') {
        if (targetIndex === 0) downBtnRefs.current[moved.id]?.focus();
        else upBtnRefs.current[moved.id]?.focus();
      } else if (triggerType === 'down') {
        if (targetIndex === next.length - 1) upBtnRefs.current[moved.id]?.focus();
        else downBtnRefs.current[moved.id]?.focus();
      }
    });
  };

  const duplicateBlock = async (index) => {
    const next = [...blocks];
    const src = next[index];
    const copy = { ...src, id: `blk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}` };
    next.splice(index + 1, 0, copy);
    setBlocks(next);
    await commitBlocksToEditor(next);
    announce(`Duplicated ${src.label} at position ${index + 2}`);
  };

  const deleteBlock = async (index) => {
    const next = blocks.filter((_, i) => i !== index);
    setBlocks(next);
    await commitBlocksToEditor(next);
    announce(`Removed block ${index + 1}`);
  };

  // Pointer drag-and-drop reordering in Arrange Mode (per drag-and-drop guidance)
  const stopAutoScroll = () => {
    if (autoScrollRafRef.current) {
      cancelAnimationFrame(autoScrollRafRef.current);
      autoScrollRafRef.current = null;
    }
  };

  const clearArrangeDropMarker = (listEl) => {
    if (!listEl) return;
    listEl.removeAttribute('data-drop');
    listEl.style.removeProperty('--drop-x');
    listEl.style.removeProperty('--drop-y');
    listEl.style.removeProperty('--drop-w');
    listEl.style.removeProperty('--drop-h');
  };

  const updateDropMarker = (listEl, srcIdx, pointerClientY) => {
    if (!listEl) return srcIdx;
    const items = Array.from(listEl.children);
    const listRect = listEl.getBoundingClientRect();
    const clampedClientY = Math.min(Math.max(pointerClientY, listRect.top), listRect.bottom);
    const pointerInList = clampedClientY - listRect.top - listEl.clientTop + listEl.scrollTop;

    let insertIdx = items.length;
    for (let i = 0; i < items.length; i++) {
      const el = items[i];
      const mid = el.offsetTop + el.offsetHeight / 2;
      if (pointerInList < mid) {
        insertIdx = i;
        break;
      }
    }

    if (insertIdx === srcIdx || insertIdx === srcIdx + 1) {
      clearArrangeDropMarker(listEl);
      return srcIdx;
    }

    let markerY;
    if (insertIdx === 0) {
      const firstRect = items[0].getBoundingClientRect();
      markerY = firstRect.top - 4;
    } else if (insertIdx === items.length) {
      const lastRect = items[items.length - 1].getBoundingClientRect();
      markerY = lastRect.bottom + 4;
    } else {
      const prevRect = items[insertIdx - 1].getBoundingClientRect();
      const nextRect = items[insertIdx].getBoundingClientRect();
      markerY = (prevRect.bottom + nextRect.top) / 2;
    }

    listEl.setAttribute('data-drop', 'true');
    listEl.style.setProperty('--drop-x', `${listRect.left + 8}px`);
    listEl.style.setProperty('--drop-y', `${markerY}px`);
    listEl.style.setProperty('--drop-w', `${Math.max(120, listRect.width - 16)}px`);
    listEl.style.setProperty('--drop-h', '3px');
    return insertIdx;
  };

  const handleArrangeHandlePointerDown = (e, block, index) => {
    if (e.button !== 0) return;
    const listEl = arrangeListRef.current;
    const itemEl = e.currentTarget.closest('.rte-arrange-item');
    if (!listEl || !itemEl) return;

    e.preventDefault();
    const handle = e.currentTarget;
    handle.setPointerCapture(e.pointerId);

    dragStateRef.current = {
      pointerId: e.pointerId,
      blockId: block.id,
      srcIdx: index,
      targetIdx: index,
      startY: e.clientY,
      lastClientY: e.clientY,
      startScrollTop: listEl.scrollTop,
      itemEl,
      handle,
    };

    setDraggingBlockId(block.id);
    listEl.classList.add('is-dragging');
    itemEl.classList.add('is-lifted');

    let lastTime = performance.now();
    const stepScroll = (now) => {
      const ds = dragStateRef.current;
      if (!ds) return;
      const dt = Math.min(32, now - lastTime) / 1000;
      lastTime = now;
      const rect = listEl.getBoundingClientRect();
      const zone = Math.min(rect.height / 3, Math.max(44, ds.itemEl.offsetHeight));
      let speed = 0;
      if (ds.lastClientY < rect.top + zone) {
        const dist = rect.top + zone - ds.lastClientY;
        speed = -Math.min(600, 140 + dist * 4);
      } else if (ds.lastClientY > rect.bottom - zone) {
        const dist = ds.lastClientY - (rect.bottom - zone);
        speed = Math.min(600, 140 + dist * 4);
      }
      if (speed !== 0) {
        listEl.scrollTop += speed * dt;
        const dy = ds.lastClientY - ds.startY + (listEl.scrollTop - ds.startScrollTop);
        ds.itemEl.style.translate = `0 ${dy}px`;
        ds.targetIdx = updateDropMarker(listEl, ds.srcIdx, ds.lastClientY);
      }
      autoScrollRafRef.current = requestAnimationFrame(stepScroll);
    };
    autoScrollRafRef.current = requestAnimationFrame(stepScroll);
  };

  useEffect(() => {
    if (!isArrangeMode) return;

    const cleanup = () => {
      const ds = dragStateRef.current;
      stopAutoScroll();
      if (ds) {
        ds.itemEl.style.translate = '';
        ds.itemEl.classList.remove('is-lifted');
      }
      if (arrangeListRef.current) {
        arrangeListRef.current.classList.remove('is-dragging');
        clearArrangeDropMarker(arrangeListRef.current);
      }
      setDraggingBlockId(null);
      dragStateRef.current = null;
    };

    const onPointerMove = (e) => {
      const ds = dragStateRef.current;
      if (!ds || e.pointerId !== ds.pointerId) return;
      ds.lastClientY = e.clientY;
      const listEl = arrangeListRef.current;
      if (!listEl) return;
      const dy = e.clientY - ds.startY + (listEl.scrollTop - ds.startScrollTop);
      ds.itemEl.style.translate = `0 ${dy}px`;
      ds.targetIdx = updateDropMarker(listEl, ds.srcIdx, e.clientY);
    };

    const onPointerUp = async (e) => {
      const ds = dragStateRef.current;
      if (!ds || e.pointerId !== ds.pointerId) return;
      const { srcIdx, targetIdx, blockId } = ds;
      cleanup();

      if (targetIdx !== srcIdx) {
        const finalIdx = targetIdx > srcIdx ? targetIdx - 1 : targetIdx;
        if (finalIdx !== srcIdx) {
          setBlocks((prev) => {
            const next = [...prev];
            const [moved] = next.splice(srcIdx, 1);
            next.splice(finalIdx, 0, moved);
            commitBlocksToEditor(next);
            announce(`Moved ${moved.label} to position ${finalIdx + 1} of ${next.length}`);
            return next;
          });
          requestAnimationFrame(() => {
            const el = arrangeListRef.current?.querySelector(`[data-block-id="${blockId}"]`);
            el?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
          });
        }
      }
    };

    const onKeyDown = (e) => {
      if (e.key === 'Escape' && dragStateRef.current) {
        e.preventDefault();
        cleanup();
        announce('Reorder cancelled');
      }
    };

    document.addEventListener('pointermove', onPointerMove);
    document.addEventListener('pointerup', onPointerUp);
    document.addEventListener('pointercancel', cleanup);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointermove', onPointerMove);
      document.removeEventListener('pointerup', onPointerUp);
      document.removeEventListener('pointercancel', cleanup);
      document.removeEventListener('keydown', onKeyDown);
      cleanup();
    };
  }, [isArrangeMode, commitBlocksToEditor, announce]);

  const insertTable = async () => {
    const tableHtml = `
      <table class="rte-table">
        <thead>
          <tr><th>Column 1</th><th>Column 2</th><th>Column 3</th></tr>
        </thead>
        <tbody>
          <tr><td>Data 1</td><td>Data 2</td><td>Data 3</td></tr>
          <tr><td>Data 4</td><td>Data 5</td><td>Data 6</td></tr>
        </tbody>
      </table><p><br></p>`;
    await insertSanitizedFragmentAtSelection(tableHtml);
  };

  const insertColumnBlock = async (count) => {
    const cols = Array.from({ length: count }, (_, idx) => (
      `<div class="rte-col"><h3>Column ${idx + 1} Heading</h3><p>Write text or drop a picture here.</p></div>`
    )).join('');
    const colHtml = `<div class="rte-cols-${count}">${cols}</div><p><br></p>`;
    await insertSanitizedFragmentAtSelection(colHtml);
  };

  const insertHeadingAndParagraph = async () => {
    const secHtml = `
      <div class="rte-section-block">
        <h2>Section Heading</h2>
        <p>Write your paragraph content here, or paste formatted text and pictures from Word or PDF.</p>
      </div><p><br></p>`;
    await insertSanitizedFragmentAtSelection(secHtml);
  };

  const applyLink = () => {
    const url = linkUrl.trim();
    if (url && (/^https?:\/\//i.test(url) || url.startsWith('/'))) {
      exec('createLink', url);
    }
    setShowLinkBox(false);
    setLinkUrl('https://');
  };

  return (
    <div className="rte-wrap">
      <div className="rte-toolbar" role="toolbar" aria-label="Article text formatting">
        <select
          className="rte-select"
          aria-label="Block format"
          defaultValue="P"
          disabled={isArrangeMode}
          onMouseDown={(e) => {
            saveSelection();
            e.stopPropagation();
          }}
          onChange={(e) => exec('formatBlock', e.target.value)}
        >
          <option value="P">Normal</option>
          <option value="H1">Heading 1</option>
          <option value="H2">Heading 2</option>
          <option value="H3">Heading 3</option>
        </select>

        <span className="rte-sep" aria-hidden="true"></span>

        <button type="button" className="rte-btn" disabled={isArrangeMode} title="Bold (Ctrl+B)" onMouseDown={(e) => e.preventDefault()} onClick={() => exec('bold')}>
          <i className="fas fa-bold"></i>
        </button>
        <button type="button" className="rte-btn" disabled={isArrangeMode} title="Italic (Ctrl+I)" onMouseDown={(e) => e.preventDefault()} onClick={() => exec('italic')}>
          <i className="fas fa-italic"></i>
        </button>
        <button type="button" className="rte-btn" disabled={isArrangeMode} title="Underline (Ctrl+U)" onMouseDown={(e) => e.preventDefault()} onClick={() => exec('underline')}>
          <i className="fas fa-underline"></i>
        </button>
        <button type="button" className="rte-btn" disabled={isArrangeMode} title="Strikethrough" onMouseDown={(e) => e.preventDefault()} onClick={() => exec('strikeThrough')}>
          <i className="fas fa-strikethrough"></i>
        </button>

        <span className="rte-sep" aria-hidden="true"></span>

        <button type="button" className="rte-btn" disabled={isArrangeMode} title="Bullet List" onMouseDown={(e) => e.preventDefault()} onClick={() => exec('insertUnorderedList')}>
          <i className="fas fa-list-ul"></i>
        </button>
        <button type="button" className="rte-btn" disabled={isArrangeMode} title="Numbered List" onMouseDown={(e) => e.preventDefault()} onClick={() => exec('insertOrderedList')}>
          <i className="fas fa-list-ol"></i>
        </button>
        <button type="button" className="rte-btn" disabled={isArrangeMode} title="Quote" onMouseDown={(e) => e.preventDefault()} onClick={() => exec('formatBlock', 'BLOCKQUOTE')}>
          <i className="fas fa-quote-right"></i>
        </button>

        <span className="rte-sep" aria-hidden="true"></span>

        <button type="button" className="rte-btn" disabled={isArrangeMode} title="Align Left" onMouseDown={(e) => e.preventDefault()} onClick={() => exec('justifyLeft')}>
          <i className="fas fa-align-left"></i>
        </button>
        <button type="button" className="rte-btn" disabled={isArrangeMode} title="Align Center" onMouseDown={(e) => e.preventDefault()} onClick={() => exec('justifyCenter')}>
          <i className="fas fa-align-center"></i>
        </button>
        <button type="button" className="rte-btn" disabled={isArrangeMode} title="Align Right" onMouseDown={(e) => e.preventDefault()} onClick={() => exec('justifyRight')}>
          <i className="fas fa-align-right"></i>
        </button>

        <span className="rte-sep" aria-hidden="true"></span>

        <button
          type="button"
          className="rte-btn"
          disabled={isArrangeMode}
          title="Insert Link"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            saveSelection();
            setShowLinkBox((v) => !v);
          }}
        >
          <i className="fas fa-link"></i>
        </button>

        <button type="button" className="rte-btn" disabled={isArrangeMode} title="Insert Table" onMouseDown={(e) => e.preventDefault()} onClick={insertTable}>
          <i className="fas fa-table"></i>
        </button>

        <button type="button" className="rte-btn" disabled={isArrangeMode} title="Insert Heading + Paragraph Section" onMouseDown={(e) => e.preventDefault()} onClick={insertHeadingAndParagraph}>
          <i className="fas fa-heading"></i> <span>+ Para</span>
        </button>

        {[2, 3, 4].map((n) => (
          <button
            key={n}
            type="button"
            className="rte-btn"
            disabled={isArrangeMode}
            title={`Insert ${n}-Column Layout`}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => insertColumnBlock(n)}
          >
            <i className={`fas ${n === 2 ? 'fa-columns' : 'fa-th-large'}`}></i> <span>{n}-Col</span>
          </button>
        ))}

        <button
          type="button"
          className="rte-btn rte-btn-img"
          disabled={isArrangeMode}
          title="Upload & Insert Picture"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            saveSelection();
            fileInputRef.current?.click();
          }}
        >
          <i className="fas fa-image"></i> <span>Picture</span>
        </button>

        <button type="button" className="rte-btn" disabled={isArrangeMode} title="Clear Formatting" onMouseDown={(e) => e.preventDefault()} onClick={() => exec('removeFormat')}>
          <i className="fas fa-remove-format"></i>
        </button>

        <button
          type="button"
          className={`rte-btn rte-btn-arrange ${isArrangeMode ? 'is-active' : ''}`}
          title="Drag & drop or reorder paragraphs, headings, tables, and pictures"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => (isArrangeMode ? exitArrangeMode() : enterArrangeMode())}
        >
          <i className={`fas ${isArrangeMode ? 'fa-check' : 'fa-arrows-alt-v'}`}></i>
          <span>{isArrangeMode ? 'Done Arranging' : 'Arrange Content'}</span>
        </button>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          multiple
          hidden
          onChange={(e) => {
            const files = Array.from(e.target.files || []);
            if (files.length > 0) uploadAndInsertImages(files);
            e.target.value = '';
          }}
        />
      </div>

      {!isArrangeMode && selectedImgState && (
        <div className="rte-img-bar" role="toolbar" aria-label="Selected picture layout">
          <span className="rte-img-bar-label"><i className="fas fa-image"></i> Picture:</span>
          <div className="rte-img-bar-group">
            {['w25', 'w50', 'w75', 'w100'].map((w) => (
              <button
                key={w}
                type="button"
                className={`rte-mini-btn ${selectedImgState.width === w ? 'is-active' : ''}`}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => setImageWidth(w)}
              >
                {w.slice(1)}%
              </button>
            ))}
          </div>
          <span className="rte-sep" aria-hidden="true"></span>
          <div className="rte-img-bar-group">
            <button type="button" className={`rte-mini-btn ${selectedImgState.align === 'left' ? 'is-active' : ''}`} onMouseDown={(e) => e.preventDefault()} onClick={() => setImageAlign('left')} title="Float Left (text wraps right)">
              Left Wrap
            </button>
            <button type="button" className={`rte-mini-btn ${selectedImgState.align === 'center' ? 'is-active' : ''}`} onMouseDown={(e) => e.preventDefault()} onClick={() => setImageAlign('center')}>
              Center
            </button>
            <button type="button" className={`rte-mini-btn ${selectedImgState.align === 'right' ? 'is-active' : ''}`} onMouseDown={(e) => e.preventDefault()} onClick={() => setImageAlign('right')} title="Float Right (text wraps left)">
              Right Wrap
            </button>
            <button type="button" className={`rte-mini-btn ${selectedImgState.align === 'block' ? 'is-active' : ''}`} onMouseDown={(e) => e.preventDefault()} onClick={() => setImageAlign('block')}>
              Full Block
            </button>
          </div>
          <span className="rte-sep" aria-hidden="true"></span>
          <div className="rte-img-bar-group">
            <button type="button" className="rte-mini-btn" onMouseDown={(e) => e.preventDefault()} onClick={() => moveSelectedImageBlock(-1)} title="Move picture up">
              &uarr; Up
            </button>
            <button type="button" className="rte-mini-btn" onMouseDown={(e) => e.preventDefault()} onClick={() => moveSelectedImageBlock(1)} title="Move picture down">
              &darr; Down
            </button>
            <button type="button" className="rte-mini-btn is-del" onMouseDown={(e) => e.preventDefault()} onClick={removeSelectedImage} title="Remove picture">
              <i className="fas fa-trash"></i>
            </button>
          </div>
        </div>
      )}

      {showLinkBox && !isArrangeMode && (
        <div className="rte-link-bar">
          <input
            type="url"
            value={linkUrl}
            onChange={(e) => setLinkUrl(e.target.value)}
            placeholder="https://example.com"
            onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), applyLink())}
          />
          <button type="button" className="btn-sm" onClick={applyLink}>Apply Link</button>
          <button type="button" className="btn-sm" onClick={() => setShowLinkBox(false)}>Cancel</button>
        </div>
      )}

      {uploadingCount > 0 && (
        <div className="rte-status rte-status-uploading">
          <i className="fas fa-spinner fa-spin"></i> Uploading picture{uploadingCount > 1 ? 's' : ''}...
        </div>
      )}

      {pasteNotice && (
        <div className="rte-status rte-status-warn">
          <i className="fas fa-info-circle"></i> {pasteNotice}
        </div>
      )}

      <div className="rte-visually-hidden" aria-live="polite">{liveMsg}</div>

      {isArrangeMode && (
        <div className="rte-arrange-wrap">
          <div className="rte-arrange-banner">
            <span><i className="fas fa-grip-vertical"></i> Drag the handle <strong>&#8942;&#8942;</strong> or use <strong>&uarr; / &darr;</strong> to rearrange sections, text, tables, and pictures.</span>
          </div>
          {blocks.length === 0 ? (
            <div className="rte-arrange-empty">No content blocks yet. Click Done Arranging to add text or pictures.</div>
          ) : (
            <div ref={arrangeListRef} className="rte-arrange-list">
              {blocks.map((blk, idx) => (
                <div
                  key={blk.id}
                  data-block-id={blk.id}
                  className={`rte-arrange-item ${draggingBlockId === blk.id ? 'is-lifted' : ''}`}
                >
                  <button
                    type="button"
                    className="rte-drag-handle"
                    aria-label={`Drag to reorder ${blk.label} at position ${idx + 1}`}
                    onPointerDown={(e) => handleArrangeHandlePointerDown(e, blk, idx)}
                  >
                    <i className="fas fa-grip-vertical" aria-hidden="true"></i>
                  </button>

                  <div className="rte-arrange-content">
                    <div className="rte-arrange-meta">
                      <span className="rte-blk-badge">{blk.label}</span>
                      <span className="rte-blk-pos">Block {idx + 1}</span>
                    </div>
                    <SafeBlockPreview html={blk.html} />
                  </div>

                  <div className="rte-arrange-actions">
                    <button
                      ref={(el) => { upBtnRefs.current[blk.id] = el; }}
                      type="button"
                      className="rte-mini-btn"
                      disabled={idx === 0}
                      title="Move Up"
                      aria-label={`Move ${blk.label} up`}
                      onClick={() => moveBlockByIndex(idx, -1, 'up')}
                    >
                      <i className="fas fa-arrow-up" aria-hidden="true"></i>
                    </button>
                    <button
                      ref={(el) => { downBtnRefs.current[blk.id] = el; }}
                      type="button"
                      className="rte-mini-btn"
                      disabled={idx === blocks.length - 1}
                      title="Move Down"
                      aria-label={`Move ${blk.label} down`}
                      onClick={() => moveBlockByIndex(idx, 1, 'down')}
                    >
                      <i className="fas fa-arrow-down" aria-hidden="true"></i>
                    </button>
                    <button
                      type="button"
                      className="rte-mini-btn"
                      title="Duplicate Block"
                      aria-label={`Duplicate ${blk.label}`}
                      onClick={() => duplicateBlock(idx)}
                    >
                      <i className="fas fa-copy" aria-hidden="true"></i>
                    </button>
                    <button
                      type="button"
                      className="rte-mini-btn is-del"
                      title="Delete Block"
                      aria-label={`Delete ${blk.label}`}
                      onClick={() => deleteBlock(idx)}
                    >
                      <i className="fas fa-trash" aria-hidden="true"></i>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="rte-surface-wrap" hidden={isArrangeMode}>
        {surfaceDropLine !== null && (
          <div className="rte-surface-drop-line" style={{ top: `${surfaceDropLine}px` }} aria-hidden="true">
            <span>Drop picture here</span>
          </div>
        )}
        <div
          ref={editorRef}
          className="rte-surface"
          contentEditable
          suppressContentEditableWarning
          role="textbox"
          aria-multiline="true"
          aria-label="Article Content Editor"
          data-placeholder="Paste directly from Word or PDF (formatting & pictures preserved), drag pictures here, or start typing..."
          onInput={() => {
            decorateImagesInEditor();
            emitChange();
          }}
          onClick={(e) => {
            const img = e.target?.closest?.('img');
            if (img && editorRef.current?.contains(img)) {
              syncSelectedImgState(img);
            } else {
              editorRef.current?.querySelectorAll('img.rte-img-selected').forEach((n) => n.classList.remove('rte-img-selected'));
              selectedImgRef.current = null;
              setSelectedImgState(null);
            }
          }}
          onBlur={saveSelection}
          onKeyUp={saveSelection}
          onMouseUp={saveSelection}
          onPaste={handlePaste}
          onDragStart={handleSurfaceDragStart}
          onDragOver={handleSurfaceDragOver}
          onDragLeave={handleSurfaceDragLeave}
          onDrop={handleSurfaceDrop}
          onDragEnd={handleSurfaceDragEnd}
        />
      </div>

      <div className="rte-hint">
        <i className="fas fa-magic"></i> Paste from Word/PDF, drag &amp; drop pictures to upload or move them anywhere, click any picture to resize or wrap text beside it, or click <strong>Arrange Content</strong> to reorder blocks.
      </div>
    </div>
  );
}
