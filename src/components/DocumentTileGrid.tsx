import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  Code2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileCode2,
  FileImage,
  FileText,
  Film,
  GitBranch,
  Globe,
  Link2,
  MessageSquare,
  MoreVertical,
  Play,
  RefreshCw,
  Scissors,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import type {
  AttachedDocument,
  CommentMention,
  DocumentSourceType,
  FeedbackAnchor,
  SubmissionRevisionTask,
  TaskPriority,
} from '../types/portal';
import { formatBytes } from '../data/seedData';
import { CodeReviewViewer } from './CodeReviewViewer';
import { GithubReviewViewer } from './GithubReviewViewer';
import { ImageSnipViewer } from './ImageSnipViewer';
import { LiveLinkReviewViewer } from './LiveLinkReviewViewer';
import { PdfSnipViewer } from './PdfSnipViewer';

export interface ExternalInspectRequest {
  docId: string;
  taskId?: string | null;
  nonce: number;
}

export interface DocumentHighlightTarget {
  docId: string;
  nonce: number;
}

interface DocumentTileGridProps {
  documents: AttachedDocument[];
  viewerRole?: 'mentor' | 'student';
  readOnlyPreview?: boolean;
  subjectName?: string;
  revisionTasks?: SubmissionRevisionTask[];
  revisionRound?: number;
  externalInspect?: ExternalInspectRequest | null;
  highlightTarget?: DocumentHighlightTarget | null;
  onAddRevisionTask?: (input: {
    documentId: string;
    documentName: string;
    comment: string;
    priority: TaskPriority;
    dueDate: string;
    anchor: FeedbackAnchor;
  }) => SubmissionRevisionTask | null;
  onUpdateRevisionTask?: (
    taskId: string,
    patch: { comment?: string; priority?: TaskPriority; dueDate?: string }
  ) => void;
  onDeleteRevisionTask?: (taskId: string) => void;
  onPublishRevisionRound?: () => void;
  onToggleRevisionFixed?: (taskId: string) => void;
  onToggleRevisionResolved?: (taskId: string) => void;
  onSendBackRevisionTask?: (taskId: string) => void;
  onDetach?: (docId: string) => void;
  onReupload?: (doc: AttachedDocument) => void;
  onCommentOnDoc?: (doc: AttachedDocument) => void;
  onPostQuickComment?: (text: string, mentions: CommentMention[]) => void;
  columns?: 2 | 3;
}

export function resolveSourceType(doc: AttachedDocument): DocumentSourceType {
  if (doc.sourceType) return doc.sourceType;
  if (doc.url && doc.url.toLowerCase().includes('github.com')) return 'github';
  if (doc.url) return 'link';
  if (doc.textContent && !doc.previewUrl) return 'code';
  return 'file';
}

function getFileSubKind(doc: AttachedDocument): 'pdf' | 'image' | 'video' | 'other' {
  const lower = doc.name.toLowerCase();
  if (doc.type === 'application/pdf' || lower.endsWith('.pdf')) return 'pdf';
  if (doc.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|svg)$/.test(lower)) return 'image';
  if (doc.type.startsWith('video/') || /\.(mp4|webm|mov|ogg)$/.test(lower)) return 'video';
  return 'other';
}

function getHostname(url?: string): string {
  if (!url) return '';
  if (url.startsWith('/')) return 'live-preview';
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

function triggerDownload(doc: AttachedDocument) {
  const a = document.createElement('a');
  if (doc.previewUrl) {
    a.href = doc.previewUrl;
  } else if (doc.textContent) {
    const blob = new Blob([doc.textContent], { type: 'text/plain;charset=utf-8' });
    a.href = URL.createObjectURL(blob);
  } else {
    return;
  }
  a.download = doc.name;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

export function DocumentTileGrid({
  documents,
  viewerRole = 'student',
  readOnlyPreview = false,
  subjectName,
  revisionTasks = [],
  revisionRound = 0,
  externalInspect = null,
  highlightTarget = null,
  onAddRevisionTask,
  onUpdateRevisionTask,
  onDeleteRevisionTask,
  onPublishRevisionRound,
  onToggleRevisionFixed,
  onToggleRevisionResolved,
  onSendBackRevisionTask,
  onDetach,
  onReupload,
  onCommentOnDoc,
  onPostQuickComment,
  columns = 2,
}: DocumentTileGridProps) {
  const [localPreview, setLocalPreview] = useState<{
    docId: string;
    taskId?: string | null;
    nonce: number;
  } | null>(null);
  const [dismissedExternalNonce, setDismissedExternalNonce] = useState(0);
  const [expiredHighlightNonce, setExpiredHighlightNonce] = useState(0);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [quickCommentOpen, setQuickCommentOpen] = useState(false);
  const [quickCommentText, setQuickCommentText] = useState('');
  const [quickCommentSent, setQuickCommentSent] = useState(false);
  const tileRefs = useRef<Map<string, HTMLDivElement>>(new Map());

  const activeHighlightDocId =
    highlightTarget && highlightTarget.nonce > expiredHighlightNonce
      ? highlightTarget.docId
      : null;

  useEffect(() => {
    if (!highlightTarget) return;
    const scrollTimer = window.setTimeout(() => {
      tileRefs.current.get(highlightTarget.docId)?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    }, 60);
    const clearTimer = window.setTimeout(() => {
      setExpiredHighlightNonce(highlightTarget.nonce);
    }, 2300);
    return () => {
      window.clearTimeout(scrollTimer);
      window.clearTimeout(clearTimer);
    };
  }, [highlightTarget]);

  const activePreviewState = (() => {
    const extValid =
      externalInspect && externalInspect.nonce > dismissedExternalNonce
        ? externalInspect
        : null;
    if (extValid && (!localPreview || extValid.nonce >= localPreview.nonce)) {
      return extValid;
    }
    return localPreview;
  })();

  const previewDoc = activePreviewState
    ? documents.find((d) => d.id === activePreviewState.docId) ?? null
    : null;

  const openPreview = (doc: AttachedDocument, taskId?: string | null) => {
    setQuickCommentOpen(false);
    setQuickCommentText('');
    setQuickCommentSent(false);
    setLocalPreview({ docId: doc.id, taskId: taskId ?? null, nonce: Date.now() });
  };

  const closePreview = () => {
    setQuickCommentOpen(false);
    setQuickCommentText('');
    setLocalPreview(null);
    if (externalInspect) {
      setDismissedExternalNonce(externalInspect.nonce);
    }
  };

  // Escape closes quick comment drawer first, then closes the preview modal (respecting inner viewer Escape handling)
  useEffect(() => {
    if (!previewDoc) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if (quickCommentOpen) {
        setQuickCommentOpen(false);
        return;
      }
      closePreview();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  useEffect(() => {
    if (!openMenuId) return;
    const close = () => setOpenMenuId(null);
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, [openMenuId]);

  if (documents.length === 0) return null;

  const copyText = (text: string, id: string) => {
    void navigator.clipboard?.writeText(text);
    setCopiedId(id);
    window.setTimeout(() => setCopiedId(null), 1600);
  };

  const handleQuickCommentSubmit = (e: React.FormEvent, doc: AttachedDocument) => {
    e.preventDefault();
    const trimmed = quickCommentText.trim();
    if (!trimmed || !onPostQuickComment) return;
    const mention: CommentMention = {
      id: `doc-${doc.id}`,
      kind: 'document',
      label: doc.name,
      targetId: doc.id,
      documentId: doc.id,
    };
    const finalText = trimmed.includes(`@${doc.name}`)
      ? trimmed
      : `@${doc.name} ${trimmed}`;
    onPostQuickComment(finalText, [mention]);
    setQuickCommentText('');
    setQuickCommentSent(true);
    window.setTimeout(() => setQuickCommentSent(false), 2000);
  };

  return (
    <>
      <div
        className={`grid gap-3 ${
          columns === 3 ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3' : 'grid-cols-1 sm:grid-cols-2'
        }`}
      >
        {documents.map((doc) => {
          const source = resolveSourceType(doc);
          const fileKind = getFileSubKind(doc);
          const menuOpen = openMenuId === doc.id;
          const isCopied = copiedId === doc.id;
          const docSnips = revisionTasks.filter(
            (t) =>
              t.documentId === doc.id &&
              t.status !== 'resolved' &&
              (viewerRole === 'mentor' || t.status !== 'draft')
          );
          const openDocSnips = docSnips.filter(
            (t) => t.status === 'open' || t.status === 'draft'
          ).length;

          const badgeMeta =
            source === 'github'
              ? { label: 'GITHUB', cls: 'ps-badge-neutral' }
              : source === 'code'
              ? { label: (doc.language || 'CODE').toUpperCase(), cls: 'ps-badge-blue' }
              : source === 'link'
              ? { label: (doc.platform || 'LINK').toUpperCase(), cls: 'ps-badge-blue' }
              : fileKind === 'pdf'
              ? { label: 'PDF', cls: 'ps-badge-red' }
              : fileKind === 'image'
              ? { label: 'IMG', cls: 'ps-badge-green' }
              : fileKind === 'video'
              ? { label: 'MP4', cls: 'ps-badge-yellow' }
              : { label: 'FILE', cls: 'ps-badge-neutral' };

          return (
            <div
              key={doc.id}
              ref={(el) => {
                if (el) tileRefs.current.set(doc.id, el);
                else tileRefs.current.delete(doc.id);
              }}
              onClick={() => openPreview(doc)}
              className={`ps-card ps-card-interactive group relative flex cursor-pointer flex-col ${
                activeHighlightDocId === doc.id ? 'ps-highlight-ring' : ''
              }`}
            >
              {/* PSDS Action Menu Trigger (top-right) */}
              <div
                className="absolute right-2 top-2 z-20"
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  onClick={() => setOpenMenuId(menuOpen ? null : doc.id)}
                  aria-label={`Actions for ${doc.name}`}
                  aria-expanded={menuOpen}
                  className="flex h-7 w-7 items-center justify-center rounded-[2px] transition-colors"
                  style={{
                    backgroundColor: 'var(--ps-bg-2)',
                    border: '1px solid var(--ps-border-high)',
                    color: 'var(--ps-text-high)',
                  }}
                >
                  <MoreVertical className="h-3.5 w-3.5" />
                </button>

                {menuOpen && (
                  <div className="ps-menu animate-fade-in absolute right-0 top-8 z-30">
                    <button
                      type="button"
                      onClick={() => {
                        setOpenMenuId(null);
                        openPreview(doc);
                      }}
                      className="ps-menu-item"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      {fileKind === 'pdf' && viewerRole === 'mentor'
                        ? 'Inspect & Snip Review'
                        : 'Preview / Inspect'}
                    </button>

                    {doc.url && (
                      <a
                        href={doc.url}
                        target="_blank"
                        rel="noreferrer"
                        onClick={() => setOpenMenuId(null)}
                        className="ps-menu-item"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        Open in New Tab
                      </a>
                    )}

                    {(doc.url || doc.textContent) && (
                      <button
                        type="button"
                        onClick={() => {
                          copyText(doc.url || doc.textContent || '', doc.id);
                          setOpenMenuId(null);
                        }}
                        className="ps-menu-item"
                      >
                        <Copy className="h-3.5 w-3.5" />
                        {doc.url ? 'Copy Link' : 'Copy Code'}
                      </button>
                    )}

                    {(doc.previewUrl || doc.textContent) && (
                      <button
                        type="button"
                        onClick={() => {
                          triggerDownload(doc);
                          setOpenMenuId(null);
                        }}
                        className="ps-menu-item"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Download
                      </button>
                    )}

                    {onCommentOnDoc && (
                      <button
                        type="button"
                        onClick={() => {
                          setOpenMenuId(null);
                          onCommentOnDoc(doc);
                        }}
                        className="ps-menu-item"
                      >
                        <MessageSquare className="h-3.5 w-3.5" />
                        Comment on Item
                      </button>
                    )}

                    {onReupload && (
                      <button
                        type="button"
                        onClick={() => {
                          setOpenMenuId(null);
                          onReupload(doc);
                        }}
                        className="ps-menu-item"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        {source === 'file' ? 'Re-upload File' : 'Edit / Replace'}
                      </button>
                    )}

                    {onDetach && (
                      <>
                        <div
                          className="my-1"
                          style={{ borderTop: '1px solid var(--ps-border-low)' }}
                        />
                        <button
                          type="button"
                          onClick={() => {
                            setOpenMenuId(null);
                            onDetach(doc.id);
                          }}
                          className="ps-menu-item ps-menu-item-danger"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Delete
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>

              {/* Visual Tile Media Preview Surface */}
              <div
                className="relative flex h-28 items-center justify-center overflow-hidden rounded-t-[2px] p-3"
                style={{
                  backgroundColor: 'var(--ps-utility-10)',
                  borderBottom: '1px solid var(--ps-border-low)',
                }}
              >
                {/* Top-Left Source Type Badge + Version + Revision Count */}
                <div className="absolute left-2 top-2 z-10 flex items-center gap-1">
                  <span className={`ps-badge h-5 px-1.5 text-[9.5px] ${badgeMeta.cls}`}>
                    {badgeMeta.label}
                  </span>
                  {doc.version && doc.version > 1 && (
                    <span className="ps-badge ps-badge-blue h-5 px-1.5 text-[9.5px]">
                      v{doc.version}
                    </span>
                  )}
                  {docSnips.length > 0 && (
                    <span
                      className={`ps-badge h-5 px-1.5 text-[9.5px] ${
                        openDocSnips > 0 ? 'ps-badge-orange' : 'ps-badge-green'
                      }`}
                    >
                      {source === 'github' ? (
                        <GitBranch className="h-2.5 w-2.5" />
                      ) : source === 'code' ? (
                        <Code2 className="h-2.5 w-2.5" />
                      ) : source === 'link' ? (
                        <Globe className="h-2.5 w-2.5" />
                      ) : (
                        <Scissors className="h-2.5 w-2.5" />
                      )}
                      {docSnips.length}
                    </span>
                  )}
                </div>

                {source === 'github' ? (
                  <div className="flex flex-col items-center justify-center gap-1.5 text-center px-2">
                    <div
                      className="flex h-10 w-10 items-center justify-center rounded-[3px]"
                      style={{
                        backgroundColor: 'var(--ps-bg-2)',
                        border: '1px solid var(--ps-border-high)',
                        color: 'var(--ps-text-high)',
                      }}
                    >
                      <GitBranch className="h-5 w-5" />
                    </div>
                    <span
                      className="max-w-full truncate font-mono text-[11px]"
                      style={{ color: 'var(--ps-action-text)' }}
                    >
                      {doc.branch || 'main'}
                      {doc.commitRef ? ` · ${doc.commitRef}` : ''}
                    </span>
                  </div>
                ) : source === 'code' ? (
                  <div
                    className="h-full w-full overflow-hidden rounded-[2px] px-2.5 pb-2 pt-7 font-mono text-[9.5px] leading-4"
                    style={{
                      backgroundColor: '#0d0f12',
                      border: '1px solid var(--ps-border-low)',
                      color: 'var(--ps-code-blue)',
                    }}
                  >
                    <pre className="whitespace-pre opacity-90">
                      {(doc.textContent || '// Empty snippet')
                        .split('\n')
                        .slice(0, 4)
                        .join('\n')}
                    </pre>
                  </div>
                ) : source === 'link' ? (
                  <div className="flex flex-col items-center justify-center gap-1.5 text-center px-2">
                    <div
                      className="flex h-10 w-10 items-center justify-center rounded-[3px]"
                      style={{
                        backgroundColor: 'var(--ps-badge-blue-bg)',
                        border: '1px solid var(--ps-badge-blue-border)',
                        color: 'var(--ps-action-text)',
                      }}
                    >
                      <Globe className="h-5 w-5" />
                    </div>
                    <span
                      className="max-w-[160px] truncate font-mono text-[10.5px]"
                      style={{ color: 'var(--ps-text-low)' }}
                    >
                      {getHostname(doc.url)}
                    </span>
                  </div>
                ) : fileKind === 'image' && doc.previewUrl ? (
                  <img
                    src={doc.previewUrl}
                    alt={doc.name}
                    className="h-full w-full rounded-[2px] object-cover"
                  />
                ) : fileKind === 'video' ? (
                  <div className="flex flex-col items-center justify-center gap-1.5">
                    <div
                      className="flex h-11 w-11 items-center justify-center rounded-full"
                      style={{
                        backgroundColor: 'var(--ps-action-bg)',
                        color: '#ffffff',
                      }}
                    >
                      <Play className="ml-0.5 h-5 w-5" />
                    </div>
                    <span className="font-mono text-[10px]" style={{ color: 'var(--ps-text-low)' }}>
                      Video Preview
                    </span>
                  </div>
                ) : fileKind === 'pdf' ? (
                  <div
                    className="relative flex h-20 w-16 flex-col justify-between rounded-[2px] p-2 transition-transform group-hover:-translate-y-0.5"
                    style={{
                      backgroundColor: 'var(--ps-bg-2)',
                      border: '1px solid var(--ps-border-high)',
                    }}
                  >
                    <div className="space-y-1.5 pt-2">
                      <div className="h-1 w-full rounded-[1px]" style={{ backgroundColor: 'var(--ps-utility-40)' }} />
                      <div className="h-1 w-4/5 rounded-[1px]" style={{ backgroundColor: 'var(--ps-utility-30)' }} />
                      <div className="h-1 w-3/5 rounded-[1px]" style={{ backgroundColor: 'var(--ps-utility-20)' }} />
                    </div>
                    <div className="h-1 w-1/2 rounded-[1px]" style={{ backgroundColor: 'var(--ps-red-5)' }} />
                  </div>
                ) : (
                  <FileText className="h-8 w-8" style={{ color: 'var(--ps-text-low)' }} />
                )}

                {isCopied && (
                  <span
                    className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-[2px] px-2 py-0.5 text-[10px] font-semibold text-white"
                    style={{ backgroundColor: 'var(--ps-green-6)' }}
                  >
                    <Check className="h-3 w-3" /> Copied
                  </span>
                )}
              </div>

              {/* Tile Footer Metadata */}
              <div className="p-3">
                {doc.taskName && (
                  <p
                    title={doc.taskName}
                    className="mb-1 truncate text-[10px] font-semibold uppercase tracking-[0.06em]"
                    style={{ color: 'var(--ps-action-text)' }}
                  >
                    {doc.taskName}
                  </p>
                )}
                <p
                  title={doc.name}
                  className="truncate text-xs font-semibold"
                  style={{ color: 'var(--ps-text-high)' }}
                >
                  {doc.name}
                </p>
                <div
                  className="mt-1.5 flex items-center justify-between text-[11px]"
                  style={{ color: 'var(--ps-text-muted)' }}
                >
                  <span className="truncate font-mono">
                    {source === 'github'
                      ? `branch: ${doc.branch || 'main'}`
                      : source === 'link'
                      ? getHostname(doc.url)
                      : source === 'code'
                      ? `${(doc.textContent || '').split('\n').length} lines`
                      : formatBytes(doc.size)}
                  </span>
                  <span className="shrink-0 font-semibold" style={{ color: 'var(--ps-action-text)' }}>
                    {!readOnlyPreview && viewerRole === 'mentor'
                      ? source === 'code'
                        ? 'Review Code'
                        : source === 'link'
                        ? 'Review Link'
                        : source === 'github'
                        ? 'Review Repo'
                        : fileKind === 'pdf'
                        ? 'Review PDF'
                        : fileKind === 'image'
                        ? 'Review Image'
                        : 'Inspect'
                      : 'View'}
                  </span>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Preview / Inspector Dialog — portaled to document.body so it always clears TopBar and fits 100dvh */}
      {previewDoc &&
        createPortal(
          (() => {
            const source = resolveSourceType(previewDoc);
            const fileKind = getFileSubKind(previewDoc);
            const isWideReviewer =
              (source === 'file' &&
                (fileKind === 'pdf' || fileKind === 'image') &&
                Boolean(previewDoc.previewUrl)) ||
              source === 'code' ||
              source === 'link' ||
              source === 'github';

            return (
              <div
                className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 p-2 sm:p-3"
                role="dialog"
                aria-modal="true"
                aria-label={`Inspect ${previewDoc.name}`}
                onClick={closePreview}
              >
                <div
                  onClick={(e) => e.stopPropagation()}
                  className={`animate-fade-in flex w-full flex-col overflow-hidden rounded-[3px] p-2.5 sm:p-3 ${
                    isWideReviewer
                      ? 'h-full max-h-full max-w-[1400px]'
                      : 'max-h-full max-w-4xl'
                  }`}
                  style={{
                    backgroundColor: 'var(--ps-bg-2)',
                    border: '1px solid var(--ps-border-high)',
                    boxShadow: 'var(--ps-shadow-dialog)',
                  }}
                >
              {/* Dialog Top Bar */}
              <div className="shrink-0 flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    {source === 'github' ? (
                      <GitBranch className="h-4 w-4 shrink-0" style={{ color: 'var(--ps-action-text)' }} />
                    ) : source === 'code' ? (
                      <Code2 className="h-4 w-4 shrink-0" style={{ color: 'var(--ps-action-text)' }} />
                    ) : source === 'link' ? (
                      <Link2 className="h-4 w-4 shrink-0" style={{ color: 'var(--ps-action-text)' }} />
                    ) : fileKind === 'image' ? (
                      <FileImage className="h-4 w-4 shrink-0" style={{ color: 'var(--ps-green-4)' }} />
                    ) : fileKind === 'video' ? (
                      <Film className="h-4 w-4 shrink-0" style={{ color: 'var(--ps-yellow-6)' }} />
                    ) : (
                      <FileText className="h-4 w-4 shrink-0" style={{ color: 'var(--ps-red-5)' }} />
                    )}
                    <h3 className="truncate font-mono text-sm font-semibold">{previewDoc.name}</h3>
                    {previewDoc.taskName && (
                      <span className="ps-badge ps-badge-blue hidden sm:inline-flex">
                        {previewDoc.taskName}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {(previewDoc.url || previewDoc.textContent) && (
                    <button
                      type="button"
                      onClick={() =>
                        copyText(previewDoc.url || previewDoc.textContent || '', 'preview-copy')
                      }
                      className="ps-btn-secondary h-8 px-2.5 text-xs"
                    >
                      {copiedId === 'preview-copy' ? (
                        <>
                          <Check className="h-3.5 w-3.5" /> Copied
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" /> {previewDoc.url ? 'Copy URL' : 'Copy Code'}
                        </>
                      )}
                    </button>
                  )}

                  {(previewDoc.previewUrl || previewDoc.textContent) && (
                    <button
                      type="button"
                      onClick={() => triggerDownload(previewDoc)}
                      className="ps-btn-secondary h-8 px-2.5 text-xs"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download
                    </button>
                  )}

                  {(onPostQuickComment || onCommentOnDoc) && (
                    <button
                      type="button"
                      onClick={() => {
                        if (onPostQuickComment) {
                          setQuickCommentOpen((prev) => !prev);
                          return;
                        }
                        if (onCommentOnDoc) {
                          const target = previewDoc;
                          closePreview();
                          onCommentOnDoc(target);
                        }
                      }}
                      className={
                        quickCommentOpen
                          ? 'ps-btn-primary h-8 px-2.5 text-xs'
                          : 'ps-btn-stroke h-8 px-2.5 text-xs'
                      }
                    >
                      <MessageSquare className="h-3.5 w-3.5" />
                      Comment
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={closePreview}
                    className="ps-btn-flat h-8 w-8 p-0"
                    aria-label="Close preview"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* In-Modal Quick Comment Bar (keeps viewer open — zero forced tab switching!) */}
              {quickCommentOpen && onPostQuickComment && (
                <form
                  onSubmit={(e) => handleQuickCommentSubmit(e, previewDoc)}
                  className="mt-2.5 shrink-0 animate-fade-in rounded-[3px] p-2.5 space-y-2"
                  style={{
                    backgroundColor: 'var(--ps-bg-3)',
                    border: '1px solid var(--ps-blue-5)',
                  }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <span className="inline-flex items-center gap-1.5 font-semibold">
                      <MessageSquare className="h-3.5 w-3.5" style={{ color: 'var(--ps-action-text)' }} />
                      Quick comment on <span className="font-mono">@{previewDoc.name}</span>
                      {quickCommentSent && (
                        <span className="ps-badge ps-badge-green h-5 px-1.5 text-[9.5px]">
                          <Check className="h-3 w-3" /> Posted
                        </span>
                      )}
                    </span>
                    <div className="flex items-center gap-2">
                      {onCommentOnDoc && (
                        <button
                          type="button"
                          onClick={() => {
                            const target = previewDoc;
                            closePreview();
                            onCommentOnDoc(target);
                          }}
                          className="text-[11px] font-semibold hover:underline"
                          style={{ color: 'var(--ps-action-text)' }}
                        >
                          Open full thread
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setQuickCommentOpen(false)}
                        aria-label="Close quick comment"
                        className="ps-btn-flat h-6 w-6 p-0"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      autoFocus
                      type="text"
                      value={quickCommentText}
                      onChange={(e) => setQuickCommentText(e.target.value)}
                      placeholder={
                        viewerRole === 'mentor'
                          ? `Leave a note on ${previewDoc.name} without closing the viewer...`
                          : `Ask your mentor about ${previewDoc.name}...`
                      }
                      className="ps-input h-8 flex-1 px-2.5 text-xs"
                    />
                    <button
                      type="submit"
                      disabled={!quickCommentText.trim()}
                      className="ps-btn-primary h-8 px-3 text-xs shrink-0"
                    >
                      <Send className="h-3 w-3" />
                      Post
                    </button>
                  </div>
                </form>
              )}

              {/* Dialog Content Body */}
              <div
                className={`mt-2 min-h-0 flex-1 rounded-[2px] ${
                  isWideReviewer ? 'flex flex-col overflow-hidden' : 'overflow-auto'
                }`}
                style={{
                  backgroundColor: 'var(--ps-bg-1)',
                  border: '1px solid var(--ps-border-low)',
                }}
              >
                {source === 'github' ? (
                  <GithubReviewViewer
                    key={`${previewDoc.id}-${activePreviewState?.nonce ?? 0}`}
                    doc={previewDoc}
                    viewerRole={viewerRole}
                    readOnlyPreview={readOnlyPreview}
                    subjectName={subjectName}
                    revisionTasks={revisionTasks}
                    initialFocusTaskId={activePreviewState?.taskId ?? null}
                    onAddGithubAction={readOnlyPreview ? undefined : onAddRevisionTask}
                    onUpdateTask={readOnlyPreview ? undefined : onUpdateRevisionTask}
                    onDeleteTask={readOnlyPreview ? undefined : onDeleteRevisionTask}
                    onPublishRevisionRound={readOnlyPreview ? undefined : onPublishRevisionRound}
                    onToggleFixed={readOnlyPreview ? undefined : onToggleRevisionFixed}
                    onToggleResolved={readOnlyPreview ? undefined : onToggleRevisionResolved}
                    onSendBackTask={readOnlyPreview ? undefined : onSendBackRevisionTask}
                  />
                ) : source === 'code' ? (
                  <CodeReviewViewer
                    key={`${previewDoc.id}-${activePreviewState?.nonce ?? 0}`}
                    doc={previewDoc}
                    viewerRole={viewerRole}
                    readOnlyPreview={readOnlyPreview}
                    subjectName={subjectName}
                    revisionTasks={revisionTasks}
                    initialFocusTaskId={activePreviewState?.taskId ?? null}
                    onAddCodeReview={readOnlyPreview ? undefined : onAddRevisionTask}
                    onUpdateTask={readOnlyPreview ? undefined : onUpdateRevisionTask}
                    onDeleteTask={readOnlyPreview ? undefined : onDeleteRevisionTask}
                    onPublishRevisionRound={readOnlyPreview ? undefined : onPublishRevisionRound}
                    onToggleFixed={readOnlyPreview ? undefined : onToggleRevisionFixed}
                    onToggleResolved={readOnlyPreview ? undefined : onToggleRevisionResolved}
                    onSendBackTask={readOnlyPreview ? undefined : onSendBackRevisionTask}
                  />
                ) : source === 'link' ? (
                  <LiveLinkReviewViewer
                    key={`${previewDoc.id}-${activePreviewState?.nonce ?? 0}`}
                    doc={previewDoc}
                    viewerRole={viewerRole}
                    readOnlyPreview={readOnlyPreview}
                    subjectName={subjectName}
                    revisionTasks={revisionTasks}
                    initialFocusTaskId={activePreviewState?.taskId ?? null}
                    onAddLinkSnip={readOnlyPreview ? undefined : onAddRevisionTask}
                    onUpdateTask={readOnlyPreview ? undefined : onUpdateRevisionTask}
                    onDeleteTask={readOnlyPreview ? undefined : onDeleteRevisionTask}
                    onPublishRevisionRound={readOnlyPreview ? undefined : onPublishRevisionRound}
                    onToggleFixed={readOnlyPreview ? undefined : onToggleRevisionFixed}
                    onToggleResolved={readOnlyPreview ? undefined : onToggleRevisionResolved}
                    onSendBackTask={readOnlyPreview ? undefined : onSendBackRevisionTask}
                  />
                ) : fileKind === 'pdf' && previewDoc.previewUrl ? (
                  <PdfSnipViewer
                    key={`${previewDoc.id}-${activePreviewState?.nonce ?? 0}`}
                    doc={previewDoc}
                    viewerRole={viewerRole}
                    readOnlyPreview={readOnlyPreview}
                    subjectName={subjectName}
                    revisionTasks={revisionTasks}
                    revisionRound={revisionRound}
                    initialFocusTaskId={activePreviewState?.taskId ?? null}
                    onAddSnip={readOnlyPreview ? undefined : onAddRevisionTask}
                    onUpdateTask={readOnlyPreview ? undefined : onUpdateRevisionTask}
                    onDeleteTask={readOnlyPreview ? undefined : onDeleteRevisionTask}
                    onPublishRevisionRound={readOnlyPreview ? undefined : onPublishRevisionRound}
                    onToggleFixed={readOnlyPreview ? undefined : onToggleRevisionFixed}
                    onToggleResolved={readOnlyPreview ? undefined : onToggleRevisionResolved}
                    onSendBackTask={readOnlyPreview ? undefined : onSendBackRevisionTask}
                  />
                ) : fileKind === 'image' && previewDoc.previewUrl ? (
                  <ImageSnipViewer
                    key={`${previewDoc.id}-${activePreviewState?.nonce ?? 0}`}
                    doc={previewDoc}
                    viewerRole={viewerRole}
                    readOnlyPreview={readOnlyPreview}
                    subjectName={subjectName}
                    revisionTasks={revisionTasks}
                    initialFocusTaskId={activePreviewState?.taskId ?? null}
                    onAddSnip={readOnlyPreview ? undefined : onAddRevisionTask}
                    onUpdateTask={readOnlyPreview ? undefined : onUpdateRevisionTask}
                    onDeleteTask={readOnlyPreview ? undefined : onDeleteRevisionTask}
                    onPublishRevisionRound={readOnlyPreview ? undefined : onPublishRevisionRound}
                    onToggleFixed={readOnlyPreview ? undefined : onToggleRevisionFixed}
                    onToggleResolved={readOnlyPreview ? undefined : onToggleRevisionResolved}
                    onSendBackTask={readOnlyPreview ? undefined : onSendBackRevisionTask}
                  />
                ) : fileKind === 'video' && previewDoc.previewUrl ? (
                  <div className="flex items-center justify-center bg-black p-3">
                    <video
                      src={previewDoc.previewUrl}
                      controls
                      className="max-h-[78dvh] w-full rounded-[2px]"
                    />
                  </div>
                ) : (
                  <div
                    className="flex flex-col items-center justify-center py-16 text-center text-xs"
                    style={{ color: 'var(--ps-text-low)' }}
                  >
                    <FileCode2 className="h-9 w-9 opacity-45" />
                    <p className="mt-2 font-semibold">{previewDoc.name}</p>
                    <p className="mt-1">{formatBytes(previewDoc.size)}</p>
                  </div>
                )}
              </div>
            </div>
          </div>
            );
          })(),
          document.body
        )}
    </>
  );
}
