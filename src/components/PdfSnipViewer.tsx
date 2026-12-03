import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  Calendar,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Columns2,
  Crosshair,
  Edit3,
  Eye,
  Loader2,
  Plus,
  RotateCcw,
  Scissors,
  Send,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { formatDateTime, formatShortDate } from '../data/seedData';
import {
  TASK_PRIORITY_OPTIONS,
  TASK_PRIORITY_STYLE,
  type AttachedDocument,
  type DocumentVersion,
  type PdfSnipAnchor,
  type SubmissionRevisionTask,
  type TaskPriority,
} from '../types/portal';
import { getRevisionStatusMeta } from '../utils/revisionHelpers';
import { QuickSnippetsBar } from './QuickSnippetsBar';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

function getDefaultRevisionDueDate(): string {
  const d = new Date();
  d.setDate(d.getDate() + 2);
  return d.toISOString().slice(0, 10);
}

function getSnipColor(task: Pick<SubmissionRevisionTask, 'status' | 'priority'>): string {
  if (task.status === 'resolved') return '#009e52';
  if (task.status === 'student_fixed') return '#2ea0d6';
  if (task.priority === 'Must Fix') return '#e7558b';
  if (task.priority === 'Should Fix') return '#f59127';
  return '#8a99a8';
}

function dataUrlToUint8Array(dataUrl: string): Uint8Array {
  const base64 = dataUrl.split(',')[1] ?? '';
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

interface PendingSnipDraft {
  page: number;
  x: number;
  y: number;
  width: number;
  height: number;
  snipDataUrl?: string;
}

interface DragRectState {
  page: number;
  startX: number;
  startY: number;
  currX: number;
  currY: number;
}

type PdfRevisionTask = SubmissionRevisionTask & { anchor: PdfSnipAnchor };

function isPdfRevisionTask(t: SubmissionRevisionTask): t is PdfRevisionTask {
  return t.anchor.kind === 'pdf_snip';
}

interface PdfPageCanvasProps {
  pdfDoc: pdfjsLib.PDFDocumentProxy;
  pageNumber: number;
  scale: number;
  snipMode: boolean;
  pageTasks: PdfRevisionTask[];
  activeTaskId: string | null;
  pendingSnip: PendingSnipDraft | null;
  nextBadgeNumber: number;
  canAnnotate: boolean;
  viewerRole: 'mentor' | 'student';
  subjectName?: string;
  onRegisterCanvas: (page: number, canvas: HTMLCanvasElement | null) => void;
  onRegisterPageEl: (page: number, el: HTMLDivElement | null) => void;
  onStartSnipDraft: (draft: PendingSnipDraft) => void;
  onSelectTask: (taskId: string | null) => void;
  onOpenTasksModal: () => void;
  onToggleFixed?: (taskId: string) => void;
  onToggleResolved?: (taskId: string) => void;
  onSendBackTask?: (taskId: string) => void;
  onDeleteTask?: (taskId: string) => void;
  // Inline form props when pendingSnip belongs to this page
  draftComment: string;
  draftPriority: TaskPriority;
  draftDueDate: string;
  onChangeDraftComment: (v: string) => void;
  onChangeDraftPriority: (v: TaskPriority) => void;
  onChangeDraftDueDate: (v: string) => void;
  onSubmitDraft: (e: React.FormEvent) => void;
  onCancelDraft: () => void;
}

function PdfPageCanvas({
  pdfDoc,
  pageNumber,
  scale,
  snipMode,
  pageTasks,
  activeTaskId,
  pendingSnip,
  nextBadgeNumber,
  canAnnotate,
  viewerRole,
  subjectName,
  onRegisterCanvas,
  onRegisterPageEl,
  onStartSnipDraft,
  onSelectTask,
  onOpenTasksModal,
  onToggleFixed,
  onToggleResolved,
  onSendBackTask,
  onDeleteTask,
  draftComment,
  draftPriority,
  draftDueDate,
  onChangeDraftComment,
  onChangeDraftPriority,
  onChangeDraftDueDate,
  onSubmitDraft,
  onCancelDraft,
}: PdfPageCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [pageSize, setPageSize] = useState<{ width: number; height: number }>({
    width: 612 * scale,
    height: 792 * scale,
  });
  const [drag, setDrag] = useState<DragRectState | null>(null);

  useEffect(() => {
    onRegisterCanvas(pageNumber, canvasRef.current);
    onRegisterPageEl(pageNumber, containerRef.current);
    return () => {
      onRegisterCanvas(pageNumber, null);
      onRegisterPageEl(pageNumber, null);
    };
  }, [pageNumber, onRegisterCanvas, onRegisterPageEl]);

  useEffect(() => {
    let cancelled = false;
    let renderTask: pdfjsLib.RenderTask | null = null;

    async function renderPage() {
      const page = await pdfDoc.getPage(pageNumber);
      if (cancelled) return;
      const viewport = page.getViewport({ scale });
      setPageSize({ width: viewport.width, height: viewport.height });

      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(viewport.width * dpr);
      canvas.height = Math.floor(viewport.height * dpr);
      canvas.style.width = `${viewport.width}px`;
      canvas.style.height = `${viewport.height}px`;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      renderTask = page.render({ canvasContext: ctx, viewport, canvas });
      try {
        await renderTask.promise;
      } catch {
        // Ignore cancelled renders when zooming
      }
    }

    void renderPage();
    return () => {
      cancelled = true;
      renderTask?.cancel();
    };
  }, [pdfDoc, pageNumber, scale]);

  const captureSnipFromCanvas = (
    xPct: number,
    yPct: number,
    wPct: number,
    hPct: number
  ): string | undefined => {
    const src = canvasRef.current;
    if (!src || src.width === 0 || src.height === 0) return undefined;
    try {
      const sx = Math.max(0, Math.floor((xPct / 100) * src.width));
      const sy = Math.max(0, Math.floor((yPct / 100) * src.height));
      const sw = Math.max(8, Math.floor((wPct / 100) * src.width));
      const sh = Math.max(8, Math.floor((hPct / 100) * src.height));

      const maxOutWidth = 440;
      const ratio = sw > maxOutWidth ? maxOutWidth / sw : 1;
      const out = document.createElement('canvas');
      out.width = Math.max(1, Math.round(sw * ratio));
      out.height = Math.max(1, Math.round(sh * ratio));
      const ctx = out.getContext('2d');
      if (!ctx) return undefined;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, out.width, out.height);
      ctx.drawImage(src, sx, sy, sw, sh, 0, 0, out.width, out.height);
      return out.toDataURL('image/jpeg', 0.82);
    } catch {
      return undefined;
    }
  };

  const toPercentCoords = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return { x: 0, y: 0 };
    const x = Math.min(100, Math.max(0, ((e.clientX - rect.left) / rect.width) * 100));
    const y = Math.min(100, Math.max(0, ((e.clientY - rect.top) / rect.height) * 100));
    return { x, y };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!snipMode || !canAnnotate) return;
    if ((e.target as HTMLElement).closest('[data-snip-ui="true"]')) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    onSelectTask(null);
    const { x, y } = toPercentCoords(e);
    setDrag({ page: pageNumber, startX: x, startY: y, currX: x, currY: y });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!drag) return;
    const { x, y } = toPercentCoords(e);
    setDrag((prev) => (prev ? { ...prev, currX: x, currY: y } : null));
  };

  const handlePointerUp = () => {
    if (!drag) return;
    const x = Math.min(drag.startX, drag.currX);
    const y = Math.min(drag.startY, drag.currY);
    const width = Math.abs(drag.currX - drag.startX);
    const height = Math.abs(drag.currY - drag.startY);
    setDrag(null);
    if (width < 2.2 || height < 1.8) return;

    const snipDataUrl = captureSnipFromCanvas(x, y, width, height);
    onStartSnipDraft({
      page: pageNumber,
      x: Number(x.toFixed(2)),
      y: Number(y.toFixed(2)),
      width: Number(width.toFixed(2)),
      height: Number(height.toFixed(2)),
      snipDataUrl,
    });
  };

  const dragBox = drag
    ? {
        x: Math.min(drag.startX, drag.currX),
        y: Math.min(drag.startY, drag.currY),
        width: Math.abs(drag.currX - drag.startX),
        height: Math.abs(drag.currY - drag.startY),
      }
    : null;

  const hasPendingOnThisPage = pendingSnip && pendingSnip.page === pageNumber;
  const activeTaskOnThisPage = pageTasks.find((t) => t.id === activeTaskId) ?? null;

  return (
    <div className="flex flex-col items-center gap-1.5">
      <div className="flex w-full items-center justify-between px-1 text-[11px]" style={{ maxWidth: pageSize.width }}>
        <span className="font-mono" style={{ color: 'var(--ps-text-muted)' }}>
          Page {pageNumber}
        </span>
        {pageTasks.length > 0 && (
          <span className="font-semibold" style={{ color: 'var(--ps-action-text)' }}>
            {pageTasks.length} {pageTasks.length === 1 ? 'review' : 'reviews'}
          </span>
        )}
      </div>

      <div
        ref={containerRef}
        aria-label={snipMode && canAnnotate ? `PDF page ${pageNumber} snip canvas — drag to select region` : `PDF page ${pageNumber}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        className={`relative select-none rounded-[2px] bg-white shadow-lg ${
          snipMode && canAnnotate ? 'cursor-crosshair touch-none' : ''
        }`}
        style={{
          width: pageSize.width,
          height: pageSize.height,
          border: snipMode && canAnnotate ? '2px solid var(--ps-blue-5)' : '1px solid var(--ps-border-high)',
        }}
      >
        <canvas ref={canvasRef} className="block rounded-[2px]" />

        {/* Clipping layer for Windows Snipping Tool dimmed scrim & spotlight cutout */}
        <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-[2px]">
          {snipMode && canAnnotate && !dragBox && !hasPendingOnThisPage && (
            <div className="absolute inset-0 bg-[#0d0f12]/38 transition-opacity" />
          )}

          {dragBox && (
            <div
              className="absolute"
              style={{
                left: `${dragBox.x}%`,
                top: `${dragBox.y}%`,
                width: `${dragBox.width}%`,
                height: `${dragBox.height}%`,
                border: '2px dashed #2ea0d6',
                boxShadow: '0 0 0 9999px rgba(13, 15, 18, 0.50)',
              }}
            >
              <span
                className="absolute -top-6 left-0 inline-flex items-center gap-1 whitespace-nowrap rounded-[2px] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-white"
                style={{ backgroundColor: '#0074ab' }}
              >
                <Scissors className="h-2.5 w-2.5" /> #{nextBadgeNumber} · Release to review
              </span>
            </div>
          )}

          {hasPendingOnThisPage && pendingSnip && (
            <div
              className="absolute"
              style={{
                left: `${pendingSnip.x}%`,
                top: `${pendingSnip.y}%`,
                width: `${pendingSnip.width}%`,
                height: `${pendingSnip.height}%`,
                border: '2px solid #f59127',
                boxShadow: '0 0 0 9999px rgba(13, 15, 18, 0.45)',
              }}
            >
              <span
                className="absolute -left-2.5 -top-2.5 flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-bold text-white shadow"
                style={{ backgroundColor: '#f59127' }}
              >
                {nextBadgeNumber}
              </span>
            </div>
          )}
        </div>

        {/* Saved Snip Highlight Rectangles + Numbered Badges */}
        {pageTasks.map((task) => {
          const anchor = task.anchor;
          const color = getSnipColor(task);
          const isSelected = activeTaskId === task.id;

          return (
            <div
              key={task.id}
              data-snip-ui="true"
              onClick={(e) => {
                e.stopPropagation();
                onSelectTask(isSelected ? null : task.id);
              }}
              className="group absolute cursor-pointer rounded-[2px] transition-all"
              style={{
                left: `${anchor.x}%`,
                top: `${anchor.y}%`,
                width: `${anchor.width}%`,
                height: `${anchor.height}%`,
                border: `2px ${task.status === 'draft' ? 'dashed' : 'solid'} ${color}`,
                backgroundColor: isSelected ? `${color}28` : `${color}16`,
                boxShadow: isSelected ? `0 0 0 3px ${color}55` : 'none',
                zIndex: isSelected ? 25 : 15,
              }}
            >
              {/* Circular Numbered Badge */}
              <button
                type="button"
                data-snip-ui="true"
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectTask(isSelected ? null : task.id);
                }}
                title={`Review #${task.badgeNumber}: ${task.comment}`}
                className="absolute -left-3 -top-3 flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-bold text-white shadow-md transition-transform hover:scale-110"
                style={{
                  backgroundColor: color,
                  border: '2px solid #ffffff',
                }}
              >
                {task.badgeNumber}
              </button>
            </div>
          );
        })}

        {/* Inline Review Input Popover immediately after releasing Windows-style snip */}
        {hasPendingOnThisPage && pendingSnip && (
          <div
            data-snip-ui="true"
            onClick={(e) => e.stopPropagation()}
            className="animate-fade-in absolute z-40 w-[320px] max-w-[92%] rounded-[3px] p-3.5"
            style={{
              left: `${Math.min(Math.max(pendingSnip.x, 2), 45)}%`,
              top:
                pendingSnip.y + pendingSnip.height > 64
                  ? `${Math.max(2, pendingSnip.y - 36)}%`
                  : `${Math.min(82, pendingSnip.y + pendingSnip.height + 1.5)}%`,
              backgroundColor: 'var(--ps-bg-2)',
              border: '1px solid var(--ps-blue-5)',
              boxShadow: 'var(--ps-shadow-dialog)',
            }}
          >
            <form onSubmit={onSubmitDraft} className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    className="flex h-5 w-5 items-center justify-center rounded-full text-[10.5px] font-bold text-white"
                    style={{ backgroundColor: '#f59127' }}
                  >
                    {nextBadgeNumber}
                  </span>
                  <span className="text-xs font-semibold">
                    Snip Review #{nextBadgeNumber}
                  </span>
                  <span className="ps-badge ps-badge-neutral h-5 px-1.5 text-[9.5px]">
                    Page {pendingSnip.page}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onCancelDraft}
                  className="ps-btn-flat h-6 w-6 p-0"
                  aria-label="Cancel snip review"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>

              {pendingSnip.snipDataUrl && (
                <div
                  className="overflow-hidden rounded-[2px] bg-white p-1"
                  style={{ border: '1px solid var(--ps-border-low)' }}
                >
                  <img
                    src={pendingSnip.snipDataUrl}
                    alt="Snipped region"
                    className="max-h-20 w-full object-contain"
                  />
                </div>
              )}

              <QuickSnippetsBar
                compact
                subjectName={subjectName}
                currentText={draftComment}
                currentPriority={draftPriority}
                onApplySnippet={(text, prio) => {
                  onChangeDraftComment(text);
                  onChangeDraftPriority(prio);
                }}
              />

              <textarea
                autoFocus
                required
                rows={2}
                value={draftComment}
                onChange={(e) => onChangeDraftComment(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && draftComment.trim()) {
                    e.preventDefault();
                    onSubmitDraft(e);
                  }
                }}
                placeholder="Point out the mistake and tell the student what to redo..."
                className="ps-input p-2.5 text-xs leading-relaxed"
              />

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label
                    className="mb-1 block text-[10px] font-semibold uppercase tracking-[0.06em]"
                    style={{ color: 'var(--ps-text-muted)' }}
                  >
                    Priority
                  </label>
                  <select
                    value={draftPriority}
                    onChange={(e) => onChangeDraftPriority(e.target.value as TaskPriority)}
                    className="ps-input h-8 px-2 text-xs"
                  >
                    {TASK_PRIORITY_OPTIONS.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label
                    className="mb-1 block text-[10px] font-semibold uppercase tracking-[0.06em]"
                    style={{ color: 'var(--ps-text-muted)' }}
                  >
                    Redo Due Date
                  </label>
                  <input
                    type="date"
                    value={draftDueDate}
                    onChange={(e) => onChangeDraftDueDate(e.target.value)}
                    className="ps-input h-8 px-2 text-xs"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={onCancelDraft}
                  className="ps-btn-secondary h-8 px-3 text-xs"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!draftComment.trim()}
                  className="ps-btn-primary h-8 px-3.5 text-xs"
                >
                  <Check className="h-3.5 w-3.5" />
                  Save Review #{nextBadgeNumber}
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Quick Inspector Popover when clicking an existing numbered snip badge */}
        {activeTaskOnThisPage && !hasPendingOnThisPage && (() => {
          const anchor = activeTaskOnThisPage.anchor;
          const color = getSnipColor(activeTaskOnThisPage);
          const statusMeta = getRevisionStatusMeta(
            activeTaskOnThisPage.status,
            activeTaskOnThisPage.priority
          );
          const prioMeta = TASK_PRIORITY_STYLE[activeTaskOnThisPage.priority];

          return (
            <div
              data-snip-ui="true"
              onClick={(e) => e.stopPropagation()}
              className="animate-fade-in absolute z-30 w-[300px] max-w-[92%] rounded-[3px] p-3.5 space-y-2.5"
              style={{
                left: `${Math.min(Math.max(anchor.x, 2), 48)}%`,
                top:
                  anchor.y + anchor.height > 68
                    ? `${Math.max(2, anchor.y - 28)}%`
                    : `${Math.min(82, anchor.y + anchor.height + 1.5)}%`,
                backgroundColor: 'var(--ps-bg-2)',
                border: `1px solid ${color}`,
                boxShadow: 'var(--ps-shadow-dialog)',
              }}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className="flex h-5 w-5 items-center justify-center rounded-full text-[10.5px] font-bold text-white"
                    style={{ backgroundColor: color }}
                  >
                    {activeTaskOnThisPage.badgeNumber}
                  </span>
                  <span className={`ps-badge h-5 px-1.5 text-[9.5px] ${prioMeta.badgeClass}`}>
                    {activeTaskOnThisPage.priority}
                  </span>
                  <span className={`ps-badge h-5 px-1.5 text-[9.5px] ${statusMeta.cls}`}>
                    {statusMeta.label}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => onSelectTask(null)}
                  className="ps-btn-flat h-6 w-6 p-0"
                  aria-label="Close snip popover"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>

              <p
                className="text-xs leading-relaxed whitespace-pre-wrap"
                style={{ color: 'var(--ps-text-high)' }}
              >
                {activeTaskOnThisPage.comment}
              </p>

              <div
                className="flex items-center justify-between gap-2 text-[11px]"
                style={{ color: 'var(--ps-text-muted)' }}
              >
                <span className="truncate">
                  {activeTaskOnThisPage.documentName} · p.{activeTaskOnThisPage.anchor.page}
                </span>
                <span className="shrink-0">Due {formatShortDate(activeTaskOnThisPage.dueDate)}</span>
              </div>

              <div
                className="flex flex-wrap items-center justify-between gap-2 pt-2"
                style={{ borderTop: '1px solid var(--ps-border-low)' }}
              >
                <button
                  type="button"
                  onClick={onOpenTasksModal}
                  className="text-[11px] font-semibold hover:underline"
                  style={{ color: 'var(--ps-action-text)' }}
                >
                  Open Task List
                </button>

                <div className="flex items-center gap-1.5">
                  {viewerRole === 'student' &&
                    onToggleFixed &&
                    activeTaskOnThisPage.status !== 'resolved' && (
                      <button
                        type="button"
                        onClick={() => onToggleFixed(activeTaskOnThisPage.id)}
                        className={
                          activeTaskOnThisPage.status === 'student_fixed'
                            ? 'ps-btn-secondary h-7 px-2.5 text-[11px]'
                            : 'ps-btn-primary h-7 px-2.5 text-[11px]'
                        }
                      >
                        <CheckCircle2 className="h-3 w-3" />
                        {activeTaskOnThisPage.status === 'student_fixed'
                          ? 'Marked Fixed'
                          : 'Mark Fixed'}
                      </button>
                    )}

                  {viewerRole === 'mentor' &&
                    onSendBackTask &&
                    activeTaskOnThisPage.status === 'student_fixed' && (
                      <button
                        type="button"
                        onClick={() => {
                          onSendBackTask(activeTaskOnThisPage.id);
                          onSelectTask(null);
                        }}
                        className="ps-btn-secondary h-7 px-2 text-[11px]"
                        style={{ color: 'var(--ps-badge-orange-text)' }}
                      >
                        <RotateCcw className="h-3 w-3" />
                        Still Needs Work
                      </button>
                    )}

                  {viewerRole === 'mentor' &&
                    onToggleResolved &&
                    activeTaskOnThisPage.status !== 'draft' && (
                      <button
                        type="button"
                        onClick={() => onToggleResolved(activeTaskOnThisPage.id)}
                        className="ps-btn-stroke h-7 px-2.5 text-[11px]"
                      >
                        <Check className="h-3 w-3" />
                        {activeTaskOnThisPage.status === 'resolved' ? 'Reopen' : 'Approve'}
                      </button>
                    )}

                  {viewerRole === 'mentor' && onDeleteTask && (
                    <button
                      type="button"
                      onClick={() => {
                        onDeleteTask(activeTaskOnThisPage.id);
                        onSelectTask(null);
                      }}
                      title="Delete review"
                      aria-label={`Delete review #${activeTaskOnThisPage.badgeNumber}`}
                      className="ps-btn-flat h-7 w-7 p-0"
                      style={{ color: 'var(--ps-red-4)' }}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })()}
      </div>
    </div>
  );
}

interface PdfVersionPaneProps {
  versionObj: DocumentVersion;
  scale: number;
  snipMode: boolean;
  canAnnotate: boolean;
  viewerRole: 'mentor' | 'student';
  subjectName?: string;
  tasksForVersion: PdfRevisionTask[];
  activeTaskId: string | null;
  pendingSnip: PendingSnipDraft | null;
  nextBadgeNumber: number;
  scrollRequest: { page: number; nonce: number } | null;
  onNumPages?: (n: number) => void;
  onStartSnipDraft?: (draft: PendingSnipDraft) => void;
  onSelectTask: (taskId: string | null) => void;
  onOpenTasksModal: () => void;
  onToggleFixed?: (taskId: string) => void;
  onToggleResolved?: (taskId: string) => void;
  onSendBackTask?: (taskId: string) => void;
  onDeleteTask?: (taskId: string) => void;
  draftComment: string;
  draftPriority: TaskPriority;
  draftDueDate: string;
  onChangeDraftComment: (v: string) => void;
  onChangeDraftPriority: (v: TaskPriority) => void;
  onChangeDraftDueDate: (v: string) => void;
  onSubmitDraft: (e: React.FormEvent) => void;
  onCancelDraft: () => void;
}

function PdfVersionPane({
  versionObj,
  scale,
  snipMode,
  canAnnotate,
  viewerRole,
  subjectName,
  tasksForVersion,
  activeTaskId,
  pendingSnip,
  nextBadgeNumber,
  scrollRequest,
  onNumPages,
  onStartSnipDraft,
  onSelectTask,
  onOpenTasksModal,
  onToggleFixed,
  onToggleResolved,
  onSendBackTask,
  onDeleteTask,
  draftComment,
  draftPriority,
  draftDueDate,
  onChangeDraftComment,
  onChangeDraftPriority,
  onChangeDraftDueDate,
  onSubmitDraft,
  onCancelDraft,
}: PdfVersionPaneProps) {
  const [pdfDoc, setPdfDoc] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [numPages, setNumPages] = useState(0);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const canvasMapRef = useRef<Map<number, HTMLCanvasElement>>(new Map());
  const pageElMapRef = useRef<Map<number, HTMLDivElement>>(new Map());

  useEffect(() => {
    let active = true;
    let loadingTask: pdfjsLib.PDFDocumentLoadingTask | null = null;

    async function load() {
      if (!versionObj.previewUrl) {
        setLoadError('No PDF preview data available.');
        setLoading(false);
        return;
      }
      setLoading(true);
      setLoadError(null);
      try {
        loadingTask = versionObj.previewUrl.startsWith('data:')
          ? pdfjsLib.getDocument({ data: dataUrlToUint8Array(versionObj.previewUrl) })
          : pdfjsLib.getDocument({ url: versionObj.previewUrl });
        const loaded = await loadingTask.promise;
        if (!active) {
          void loadingTask.destroy();
          return;
        }
        setPdfDoc(loaded);
        setNumPages(loaded.numPages);
        onNumPages?.(loaded.numPages);
        setLoading(false);
      } catch (err) {
        if (!active) return;
        setLoadError(err instanceof Error ? err.message : 'Unable to render PDF.');
        setLoading(false);
      }
    }

    void load();
    return () => {
      active = false;
      void loadingTask?.destroy();
    };
  }, [versionObj.previewUrl, onNumPages]);

  useEffect(() => {
    if (!scrollRequest || loading || numPages === 0) return;
    const timer = window.setTimeout(() => {
      const el = pageElMapRef.current.get(scrollRequest.page);
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 140);
    return () => window.clearTimeout(timer);
  }, [scrollRequest, loading, numPages]);

  const registerCanvas = useMemo(
    () => (page: number, canvas: HTMLCanvasElement | null) => {
      if (canvas) canvasMapRef.current.set(page, canvas);
      else canvasMapRef.current.delete(page);
    },
    []
  );

  const registerPageEl = useMemo(
    () => (page: number, el: HTMLDivElement | null) => {
      if (el) pageElMapRef.current.set(page, el);
      else pageElMapRef.current.delete(page);
    },
    []
  );

  if (loading) {
    return (
      <div
        className="flex h-full min-h-[260px] flex-col items-center justify-center gap-2 text-xs"
        style={{ color: 'var(--ps-text-low)' }}
      >
        <Loader2 className="h-6 w-6 animate-spin" style={{ color: 'var(--ps-action-text)' }} />
        <span>Rendering v{versionObj.version} pages...</span>
      </div>
    );
  }

  if (loadError || !pdfDoc) {
    return (
      <div className="flex h-full min-h-[260px] flex-col items-center justify-center gap-3 p-6 text-center">
        <p className="text-sm font-semibold">Canvas PDF preview unavailable</p>
        <p className="max-w-md text-xs" style={{ color: 'var(--ps-text-low)' }}>
          {loadError || 'Falling back to standard PDF view.'}
        </p>
        {versionObj.previewUrl && (
          <iframe
            src={versionObj.previewUrl}
            title={versionObj.name}
            className="h-[54vh] w-full rounded-[2px] bg-white"
          />
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center gap-6 pb-16">
      {Array.from({ length: numPages }, (_, idx) => {
        const pNum = idx + 1;
        return (
          <PdfPageCanvas
            key={`${versionObj.version}-${pNum}`}
            pdfDoc={pdfDoc}
            pageNumber={pNum}
            scale={scale}
            snipMode={snipMode}
            pageTasks={tasksForVersion.filter((t) => t.anchor.page === pNum)}
            activeTaskId={activeTaskId}
            pendingSnip={canAnnotate ? pendingSnip : null}
            nextBadgeNumber={nextBadgeNumber}
            canAnnotate={canAnnotate}
            viewerRole={viewerRole}
            subjectName={subjectName}
            onRegisterCanvas={registerCanvas}
            onRegisterPageEl={registerPageEl}
            onStartSnipDraft={(draft) => onStartSnipDraft?.(draft)}
            onSelectTask={onSelectTask}
            onOpenTasksModal={onOpenTasksModal}
            onToggleFixed={onToggleFixed}
            onToggleResolved={onToggleResolved}
            onSendBackTask={onSendBackTask}
            onDeleteTask={onDeleteTask}
            draftComment={draftComment}
            draftPriority={draftPriority}
            draftDueDate={draftDueDate}
            onChangeDraftComment={onChangeDraftComment}
            onChangeDraftPriority={onChangeDraftPriority}
            onChangeDraftDueDate={onChangeDraftDueDate}
            onSubmitDraft={onSubmitDraft}
            onCancelDraft={onCancelDraft}
          />
        );
      })}
    </div>
  );
}

export interface PdfSnipViewerProps {
  doc: AttachedDocument;
  viewerRole: 'mentor' | 'student';
  subjectName?: string;
  revisionTasks: SubmissionRevisionTask[];
  revisionRound?: number;
  readOnlyPreview?: boolean;
  initialFocusTaskId?: string | null;
  onAddSnip?: (input: {
    documentId: string;
    documentName: string;
    comment: string;
    priority: TaskPriority;
    dueDate: string;
    anchor: PdfSnipAnchor;
  }) => SubmissionRevisionTask | null;
  onUpdateTask?: (
    taskId: string,
    patch: { comment?: string; priority?: TaskPriority; dueDate?: string }
  ) => void;
  onDeleteTask?: (taskId: string) => void;
  onPublishRevisionRound?: () => void;
  onToggleFixed?: (taskId: string) => void;
  onToggleResolved?: (taskId: string) => void;
  onSendBackTask?: (taskId: string) => void;
}

export function PdfSnipViewer({
  doc,
  viewerRole,
  readOnlyPreview = false,
  subjectName,
  revisionTasks,
  initialFocusTaskId = null,
  onAddSnip,
  onUpdateTask,
  onDeleteTask,
  onPublishRevisionRound,
  onToggleFixed,
  onToggleResolved,
  onSendBackTask,
}: PdfSnipViewerProps) {
  const canAnnotate = !readOnlyPreview && viewerRole === 'mentor' && Boolean(onAddSnip);

  // Normalized document version history (v1, v2, ...)
  const versionList: DocumentVersion[] = useMemo(() => {
    if (doc.versions && doc.versions.length > 0) {
      return [...doc.versions].sort((a, b) => a.version - b.version);
    }
    return [
      {
        version: doc.version ?? 1,
        name: doc.name,
        size: doc.size,
        type: doc.type,
        previewUrl: doc.previewUrl,
        uploadedAt: '',
      },
    ];
  }, [doc]);

  const latestVersionObj = versionList[versionList.length - 1];
  const hasMultipleVersions = versionList.length > 1;
  const defaultCompareBaseVersion =
    versionList.length >= 2
      ? versionList[versionList.length - 2].version
      : latestVersionObj.version;

  // Active tasks for this PDF (hide approved/resolved tasks whose cycle is over; students never see unsent drafts)
  const docTasks: PdfRevisionTask[] = useMemo(() => {
    const forDoc = revisionTasks.filter((t): t is PdfRevisionTask => {
      if (!isPdfRevisionTask(t)) return false;
      if (t.status === 'resolved') return false;
      if (viewerRole === 'student' && t.status === 'draft') return false;
      return t.documentId === doc.id;
    });
    return [...forDoc].sort((a, b) => a.badgeNumber - b.badgeNumber);
  }, [revisionTasks, doc.id, viewerRole]);

  const initialFocusTask = initialFocusTaskId
    ? docTasks.find((t) => t.id === initialFocusTaskId) ?? null
    : null;

  const [viewMode, setViewMode] = useState<'single' | 'compare'>('single');
  const [selectedVersion, setSelectedVersion] = useState<number>(() =>
    initialFocusTask
      ? initialFocusTask.anchor.documentVersion ?? 1
      : latestVersionObj.version
  );
  const [compareBaseVersion, setCompareBaseVersion] = useState<number>(
    defaultCompareBaseVersion
  );

  const [numPages, setNumPages] = useState(1);
  const [currentPage, setCurrentPage] = useState(() =>
    initialFocusTask ? initialFocusTask.anchor.page : 1
  );
  const [scale, setScale] = useState(1.1);
  const [scrollRequest, setScrollRequest] = useState<{
    page: number;
    nonce: number;
  } | null>(() =>
    initialFocusTask
      ? { page: initialFocusTask.anchor.page, nonce: Date.now() }
      : null
  );

  const [snipMode, setSnipMode] = useState(false);
  const [pendingSnip, setPendingSnip] = useState<PendingSnipDraft | null>(null);
  const [draftComment, setDraftComment] = useState('');
  const [draftPriority, setDraftPriority] = useState<TaskPriority>('Must Fix');
  const [draftDueDate, setDraftDueDate] = useState(getDefaultRevisionDueDate);

  const [activeTaskId, setActiveTaskId] = useState<string | null>(initialFocusTaskId);
  const [showTasksModal, setShowTasksModal] = useState(false);
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [editComment, setEditComment] = useState('');
  const [editPriority, setEditPriority] = useState<TaskPriority>('Must Fix');
  const [editDueDate, setEditDueDate] = useState('');

  const activeVersionObj =
    versionList.find((v) => v.version === selectedVersion) ?? latestVersionObj;
  const compareLeftObj =
    versionList.find((v) => v.version === compareBaseVersion) ?? versionList[0];

  // Which version receives newly drawn snips (in Compare mode, always latest version!)
  const annotateVersionObj =
    viewMode === 'compare' ? latestVersionObj : activeVersionObj;

  const draftTasks = useMemo(
    () => docTasks.filter((t) => t.status === 'draft'),
    [docTasks]
  );

  const allDraftCount = useMemo(
    () => revisionTasks.filter((t) => t.status === 'draft').length,
    [revisionTasks]
  );

  const nextBadgeNumber = useMemo(
    () => revisionTasks.reduce((max, t) => Math.max(max, t.badgeNumber), 0) + 1,
    [revisionTasks]
  );

  const tasksForVersion = (ver: number) =>
    docTasks.filter((t) => (t.anchor.documentVersion ?? 1) === ver);

  const olderVersionSnips = useMemo(
    () =>
      docTasks.filter(
        (t) => (t.anchor.documentVersion ?? 1) < latestVersionObj.version
      ),
    [docTasks, latestVersionObj.version]
  );

  const handleNumPages = useMemo(
    () => (n: number) => {
      setNumPages(n);
    },
    []
  );

  // Keyboard shortcuts (S to toggle snip mode, Esc to exit snip/draft/modal)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT';

      if (e.key === 'Escape') {
        if (pendingSnip) {
          e.preventDefault();
          setPendingSnip(null);
        } else if (showTasksModal) {
          e.preventDefault();
          setShowTasksModal(false);
        } else if (snipMode) {
          e.preventDefault();
          setSnipMode(false);
        } else if (activeTaskId) {
          e.preventDefault();
          setActiveTaskId(null);
        }
        return;
      }
      if (!typing && canAnnotate && (e.key === 's' || e.key === 'S')) {
        e.preventDefault();
        setSnipMode((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [canAnnotate, pendingSnip, showTasksModal, snipMode, activeTaskId]);

  const scrollToPage = (pageNum: number) => {
    const clamped = Math.min(Math.max(1, pageNum), Math.max(1, numPages));
    setCurrentPage(clamped);
    setScrollRequest({ page: clamped, nonce: Date.now() });
  };

  const handleJumpToTask = (task: PdfRevisionTask) => {
    const targetVer = task.anchor.documentVersion ?? 1;
    setShowTasksModal(false);
    setSnipMode(false);
    setViewMode('single');
    setSelectedVersion(targetVer);
    setActiveTaskId(task.id);
    setCurrentPage(task.anchor.page);
    setScrollRequest({ page: task.anchor.page, nonce: Date.now() });
  };

  const handleSubmitSnipDraft = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingSnip || !draftComment.trim() || !onAddSnip) return;
    const created = onAddSnip({
      documentId: doc.id,
      documentName: annotateVersionObj.name,
      comment: draftComment.trim(),
      priority: draftPriority,
      dueDate: draftDueDate || getDefaultRevisionDueDate(),
      anchor: {
        kind: 'pdf_snip',
        documentVersion: annotateVersionObj.version,
        page: pendingSnip.page,
        x: pendingSnip.x,
        y: pendingSnip.y,
        width: pendingSnip.width,
        height: pendingSnip.height,
        snipDataUrl: pendingSnip.snipDataUrl,
      },
    });
    setPendingSnip(null);
    setDraftComment('');
    setDraftPriority('Must Fix');
    setSnipMode(false);
    if (created) {
      setActiveTaskId(created.id);
    }
  };

  const startEditingTask = (task: SubmissionRevisionTask) => {
    setEditingTaskId(task.id);
    setEditComment(task.comment);
    setEditPriority(task.priority);
    setEditDueDate(task.dueDate);
  };

  const saveEditingTask = (taskId: string) => {
    if (!onUpdateTask || !editComment.trim()) return;
    onUpdateTask(taskId, {
      comment: editComment.trim(),
      priority: editPriority,
      dueDate: editDueDate,
    });
    setEditingTaskId(null);
  };

  const compareScale = Math.max(0.68, Number((scale * 0.72).toFixed(2)));

  return (
    <div className="relative flex flex-1 h-full min-h-0 flex-col overflow-hidden">
      {/* PSDS PDF Viewer Toolbar */}
      <div
        className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 shrink-0"
        style={{
          backgroundColor: 'var(--ps-bg-2)',
          borderBottom: '1px solid var(--ps-border-low)',
        }}
      >
        {/* Left: Page Nav + Zoom + Version Switcher */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={currentPage <= 1}
              onClick={() => scrollToPage(currentPage - 1)}
              className="ps-btn-secondary h-7 w-7 p-0"
              aria-label="Previous page"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <span
              className="min-w-[68px] text-center font-mono text-[11px]"
              style={{ color: 'var(--ps-text-low)' }}
            >
              Page {currentPage} / {Math.max(1, numPages)}
            </span>
            <button
              type="button"
              disabled={currentPage >= numPages}
              onClick={() => scrollToPage(currentPage + 1)}
              className="ps-btn-secondary h-7 w-7 p-0"
              aria-label="Next page"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div
            className="mx-0.5 h-4 w-px"
            style={{ backgroundColor: 'var(--ps-border-low)' }}
          />

          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={scale <= 0.75}
              onClick={() => setScale((s) => Math.max(0.75, Number((s - 0.15).toFixed(2))))}
              className="ps-btn-secondary h-7 w-7 p-0"
              aria-label="Zoom out"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <span
              className="min-w-[42px] text-center font-mono text-[11px]"
              style={{ color: 'var(--ps-text-low)' }}
            >
              {Math.round((viewMode === 'compare' ? compareScale : scale) * 100)}%
            </span>
            <button
              type="button"
              disabled={scale >= 1.7}
              onClick={() => setScale((s) => Math.min(1.7, Number((s + 0.15).toFixed(2))))}
              className="ps-btn-secondary h-7 w-7 p-0"
              aria-label="Zoom in"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Version Switcher (v1 | v2 | Compare) when re-uploaded versions exist */}
          {hasMultipleVersions && (
            <>
              <div
                className="mx-0.5 h-4 w-px"
                style={{ backgroundColor: 'var(--ps-border-low)' }}
              />
              <div
                role="tablist"
                aria-label="PDF document versions"
                className="ps-view-toggle"
              >
                {versionList.map((ver) => {
                  const verSnipCount = tasksForVersion(ver.version).length;
                  const isActive =
                    viewMode === 'single' && selectedVersion === ver.version;
                  return (
                    <button
                      key={ver.version}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      onClick={() => {
                        setViewMode('single');
                        setSelectedVersion(ver.version);
                        setPendingSnip(null);
                      }}
                      className="ps-view-toggle-opt px-2.5 text-[11px]"
                    >
                      <span>v{ver.version}</span>
                      {verSnipCount > 0 && (
                        <span
                          className="h-1.5 w-1.5 rounded-full"
                          style={{ backgroundColor: 'var(--ps-orange-6)' }}
                        />
                      )}
                    </button>
                  );
                })}
                <button
                  type="button"
                  role="tab"
                  aria-selected={viewMode === 'compare'}
                  onClick={() => {
                    setViewMode('compare');
                    setPendingSnip(null);
                  }}
                  className="ps-view-toggle-opt px-2.5 text-[11px]"
                >
                  <Columns2 className="h-3 w-3" />
                  <span>Compare</span>
                </button>
              </div>
            </>
          )}
        </div>

        {/* Right: Windows-Style Snip Tool + Task-Style Reviews Pop-up Trigger */}
        <div className="flex flex-wrap items-center gap-2">
          {canAnnotate && (
            <button
              type="button"
              onClick={() => {
                setPendingSnip(null);
                setActiveTaskId(null);
                setSnipMode((prev) => !prev);
              }}
              className={
                snipMode
                  ? 'ps-btn-primary h-8 px-3 text-xs'
                  : 'ps-btn-stroke h-8 px-3 text-xs'
              }
              title={`Toggle Windows-style snip tool on v${annotateVersionObj.version} (Shortcut: S)`}
            >
              <Scissors className="h-3.5 w-3.5" />
              {snipMode
                ? `Snipping v${annotateVersionObj.version} (Esc)`
                : hasMultipleVersions
                ? `Snip v${annotateVersionObj.version}`
                : 'Snip Review'}
            </button>
          )}

          {canAnnotate && allDraftCount > 0 && onPublishRevisionRound && (
            <button
              type="button"
              onClick={onPublishRevisionRound}
              className="ps-btn-primary h-8 px-3 text-xs"
            >
              <Send className="h-3.5 w-3.5" />
              Send {allDraftCount} {allDraftCount === 1 ? 'Task' : 'Tasks'}
            </button>
          )}

          {!readOnlyPreview && (
            <button
              type="button"
              onClick={() => setShowTasksModal(true)}
              className="ps-btn-secondary h-8 px-3 text-xs"
            >
              <ClipboardList className="h-3.5 w-3.5" />
              Review Tasks ({docTasks.length})
              {canAnnotate && draftTasks.length > 0 && (
                <span
                  className="ml-0.5 rounded-full px-1.5 py-0.2 text-[10px] font-bold"
                  style={{
                    backgroundColor: 'var(--ps-badge-orange-bg)',
                    color: 'var(--ps-badge-orange-text)',
                  }}
                >
                  {draftTasks.length} draft
                </span>
              )}
            </button>
          )}
        </div>
      </div>

      {/* Contextual Banner when viewing Latest v2 while open snips exist on earlier version */}
      {hasMultipleVersions &&
        viewMode === 'single' &&
        selectedVersion === latestVersionObj.version &&
        olderVersionSnips.length > 0 &&
        !snipMode && (
          <div
            className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-xs shrink-0"
            style={{
              backgroundColor: 'var(--ps-badge-orange-bg)',
              borderBottom: '1px solid var(--ps-badge-orange-border)',
              color: 'var(--ps-badge-orange-text)',
            }}
          >
            <span className="font-medium">
              Viewing latest <strong>v{latestVersionObj.version}</strong> — {olderVersionSnips.length}{' '}
              open {olderVersionSnips.length === 1 ? 'revision' : 'revisions'} pinned to{' '}
              <strong>v{compareLeftObj.version}</strong>.
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setViewMode('compare')}
                className="inline-flex items-center gap-1 font-semibold underline"
              >
                <Columns2 className="h-3.5 w-3.5" />
                Compare v{compareLeftObj.version} vs v{latestVersionObj.version}
              </button>
              <button
                type="button"
                onClick={() => setShowTasksModal(true)}
                className="font-semibold underline"
              >
                Review Tasks
              </button>
            </div>
          </div>
        )}

      {/* Snip Mode Active Hint Banner */}
      {snipMode && canAnnotate && (
        <div
          className="flex items-center justify-between gap-2 px-4 py-2 text-xs shrink-0"
          style={{
            backgroundColor: 'var(--ps-badge-blue-bg)',
            borderBottom: '1px solid var(--ps-badge-blue-border)',
            color: 'var(--ps-badge-blue-text)',
          }}
        >
          <span className="inline-flex items-center gap-2 font-semibold">
            <Crosshair className="h-3.5 w-3.5" />
            Drag across any region on{' '}
            {hasMultipleVersions ? `v${annotateVersionObj.version}` : 'the PDF'} to snip &amp; highlight — badge #{nextBadgeNumber} will appear right on the spot.
          </span>
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                setPendingSnip({
                  page: currentPage,
                  x: 12,
                  y: 26,
                  width: 48,
                  height: 16,
                });
                setDraftComment('');
                setDraftPriority('Must Fix');
                setDraftDueDate(getDefaultRevisionDueDate());
              }}
              className="text-[11px] font-semibold underline"
            >
              Quick Pin Page {currentPage}
            </button>
            <button
              type="button"
              onClick={() => setSnipMode(false)}
              className="text-[11px] font-semibold underline"
            >
              Exit Snip
            </button>
          </div>
        </div>
      )}

      {/* Scrollable Multi-Page PDF Canvas Surface (Single Version OR Side-by-Side Compare) */}
      {viewMode === 'compare' && hasMultipleVersions ? (
        <div
          className="grid min-h-0 flex-1 grid-cols-1 overflow-hidden md:grid-cols-2"
          style={{ backgroundColor: 'var(--ps-bg-1)' }}
          onClick={() => {
            if (!snipMode) setActiveTaskId(null);
          }}
        >
          {/* LEFT PANE: Before / Older Version (with locked snips) */}
          <div
            className="flex min-h-0 flex-col overflow-hidden"
            style={{ borderRight: '1px solid var(--ps-border-low)' }}
          >
            <div
              className="flex items-center justify-between gap-2 px-3.5 py-2 text-xs shrink-0"
              style={{
                backgroundColor: 'var(--ps-bg-2)',
                borderBottom: '1px solid var(--ps-border-low)',
              }}
            >
              <div className="flex items-center gap-2 min-w-0">
                <span className="ps-badge ps-badge-orange h-5 px-1.5 text-[9.5px]">
                  Before
                </span>
                {versionList.length > 2 ? (
                  <select
                    value={compareBaseVersion}
                    onChange={(e) => setCompareBaseVersion(Number(e.target.value))}
                    className="ps-input h-6 w-16 px-1.5 text-[11px]"
                  >
                    {versionList
                      .filter((v) => v.version < latestVersionObj.version)
                      .map((v) => (
                        <option key={v.version} value={v.version}>
                          v{v.version}
                        </option>
                      ))}
                  </select>
                ) : (
                  <span className="font-mono font-semibold">v{compareLeftObj.version}</span>
                )}
                <span className="truncate" style={{ color: 'var(--ps-text-low)' }}>
                  {compareLeftObj.name}
                </span>
              </div>
              <span className="shrink-0 font-mono text-[10.5px]" style={{ color: 'var(--ps-text-muted)' }}>
                {tasksForVersion(compareLeftObj.version).length} snips
              </span>
            </div>

            <div className="min-h-0 flex-1 overflow-auto px-3 py-4">
              <PdfVersionPane
                versionObj={compareLeftObj}
                scale={compareScale}
                snipMode={false}
                canAnnotate={false}
                viewerRole={viewerRole}
                subjectName={subjectName}
                tasksForVersion={tasksForVersion(compareLeftObj.version)}
                activeTaskId={activeTaskId}
                pendingSnip={null}
                nextBadgeNumber={nextBadgeNumber}
                scrollRequest={scrollRequest}
                onSelectTask={setActiveTaskId}
                onOpenTasksModal={() => setShowTasksModal(true)}
                onToggleFixed={onToggleFixed}
                onToggleResolved={onToggleResolved}
                onSendBackTask={onSendBackTask}
                onDeleteTask={onDeleteTask}
                draftComment={draftComment}
                draftPriority={draftPriority}
                draftDueDate={draftDueDate}
                onChangeDraftComment={setDraftComment}
                onChangeDraftPriority={setDraftPriority}
                onChangeDraftDueDate={setDraftDueDate}
                onSubmitDraft={handleSubmitSnipDraft}
                onCancelDraft={() => setPendingSnip(null)}
              />
            </div>
          </div>

          {/* RIGHT PANE: Latest Version (clean + snippable!) */}
          <div className="flex min-h-0 flex-col overflow-hidden">
            <div
              className="flex items-center justify-between gap-2 px-3.5 py-2 text-xs shrink-0"
              style={{
                backgroundColor: 'var(--ps-bg-2)',
                borderBottom: '1px solid var(--ps-border-low)',
              }}
            >
              <div className="flex items-center gap-2 min-w-0">
                <span className="ps-badge ps-badge-blue h-5 px-1.5 text-[9.5px]">
                  Latest · v{latestVersionObj.version}
                </span>
                <span className="truncate" style={{ color: 'var(--ps-text-low)' }}>
                  {latestVersionObj.name}
                </span>
              </div>
              <span className="shrink-0 font-mono text-[10.5px]" style={{ color: 'var(--ps-text-muted)' }}>
                {tasksForVersion(latestVersionObj.version).length} snips
              </span>
            </div>

            <div className="min-h-0 flex-1 overflow-auto px-3 py-4">
              <PdfVersionPane
                versionObj={latestVersionObj}
                scale={compareScale}
                snipMode={snipMode}
                canAnnotate={canAnnotate}
                viewerRole={viewerRole}
                subjectName={subjectName}
                tasksForVersion={tasksForVersion(latestVersionObj.version)}
                activeTaskId={activeTaskId}
                pendingSnip={pendingSnip}
                nextBadgeNumber={nextBadgeNumber}
                scrollRequest={scrollRequest}
                onNumPages={handleNumPages}
                onStartSnipDraft={(draft) => {
                  setPendingSnip(draft);
                  setDraftComment('');
                  setDraftPriority('Must Fix');
                  setDraftDueDate(getDefaultRevisionDueDate());
                }}
                onSelectTask={setActiveTaskId}
                onOpenTasksModal={() => setShowTasksModal(true)}
                onToggleFixed={onToggleFixed}
                onToggleResolved={onToggleResolved}
                onSendBackTask={onSendBackTask}
                onDeleteTask={onDeleteTask}
                draftComment={draftComment}
                draftPriority={draftPriority}
                draftDueDate={draftDueDate}
                onChangeDraftComment={setDraftComment}
                onChangeDraftPriority={setDraftPriority}
                onChangeDraftDueDate={setDraftDueDate}
                onSubmitDraft={handleSubmitSnipDraft}
                onCancelDraft={() => setPendingSnip(null)}
              />
            </div>
          </div>
        </div>
      ) : (
        <div
          className="relative min-h-0 flex-1 overflow-auto px-4 py-5"
          style={{ backgroundColor: 'var(--ps-bg-1)' }}
          onClick={() => {
            if (!snipMode) setActiveTaskId(null);
          }}
        >
          <PdfVersionPane
            versionObj={activeVersionObj}
            scale={scale}
            snipMode={snipMode}
            canAnnotate={canAnnotate}
            viewerRole={viewerRole}
            subjectName={subjectName}
            tasksForVersion={tasksForVersion(activeVersionObj.version)}
            activeTaskId={activeTaskId}
            pendingSnip={pendingSnip}
            nextBadgeNumber={nextBadgeNumber}
            scrollRequest={scrollRequest}
            onNumPages={handleNumPages}
            onStartSnipDraft={(draft) => {
              setPendingSnip(draft);
              setDraftComment('');
              setDraftPriority('Must Fix');
              setDraftDueDate(getDefaultRevisionDueDate());
            }}
            onSelectTask={setActiveTaskId}
            onOpenTasksModal={() => setShowTasksModal(true)}
            onToggleFixed={onToggleFixed}
            onToggleResolved={onToggleResolved}
            onSendBackTask={onSendBackTask}
            onDeleteTask={onDeleteTask}
            draftComment={draftComment}
            draftPriority={draftPriority}
            draftDueDate={draftDueDate}
            onChangeDraftComment={setDraftComment}
            onChangeDraftPriority={setDraftPriority}
            onChangeDraftDueDate={setDraftDueDate}
            onSubmitDraft={handleSubmitSnipDraft}
            onCancelDraft={() => setPendingSnip(null)}
          />
        </div>
      )}

      {/* Bottom Floating Action Bar — direct 1-click Send */}
      {canAnnotate && draftTasks.length > 0 && !pendingSnip && !showTasksModal && (
        <div
          className="animate-fade-in absolute bottom-4 right-5 z-30 flex items-center gap-2 rounded-[3px] px-3.5 py-2"
          style={{
            backgroundColor: 'var(--ps-bg-2)',
            border: '1px solid var(--ps-blue-5)',
            boxShadow: 'var(--ps-shadow-dialog)',
          }}
        >
          <span className="text-xs font-semibold">
            {draftTasks.length} snip {draftTasks.length === 1 ? 'review' : 'reviews'} ready
          </span>
          <button
            type="button"
            onClick={() => setShowTasksModal(true)}
            className="ps-btn-secondary h-8 px-2.5 text-xs"
          >
            <ClipboardList className="h-3.5 w-3.5" />
            Preview
          </button>
          {onPublishRevisionRound && (
            <button
              type="button"
              onClick={onPublishRevisionRound}
              className="ps-btn-primary h-8 px-3.5 text-xs"
            >
              <Send className="h-3.5 w-3.5" />
              Send {allDraftCount} {allDraftCount === 1 ? 'Task' : 'Tasks'}
            </button>
          )}
        </div>
      )}

      {/* TASK-STYLE REVIEWS POP-UP MODAL */}
      {showTasksModal && (
        <div
          className="absolute inset-0 z-50 flex items-center justify-center bg-black/70 p-3 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="PDF review tasks"
          onClick={() => setShowTasksModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="animate-fade-in flex max-h-[86%] w-full max-w-xl flex-col overflow-hidden rounded-[3px]"
            style={{
              backgroundColor: 'var(--ps-bg-2)',
              border: '1px solid var(--ps-border-high)',
              boxShadow: 'var(--ps-shadow-dialog)',
            }}
          >
            {/* Modal Header */}
            <div
              className="flex items-center justify-between gap-3 px-4 py-3 sm:px-5 shrink-0"
              style={{ borderBottom: '1px solid var(--ps-border-low)' }}
            >
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm sm:text-base font-semibold">PDF Revision Tasks</h3>
                  <span className="ps-badge ps-badge-neutral">{docTasks.length} total</span>
                  {draftTasks.length > 0 && viewerRole === 'mentor' && (
                    <span className="ps-badge ps-badge-orange">
                      {draftTasks.length} unsent draft
                    </span>
                  )}
                </div>
                <p className="mt-0.5 text-xs" style={{ color: 'var(--ps-text-low)' }}>
                  {viewerRole === 'mentor'
                    ? 'Sent reviews appear in the student’s Revisions tab and as compact pills in Comments.'
                    : 'Click any snip thumbnail to jump to the highlighted area on the PDF.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowTasksModal(false)}
                aria-label="Close review tasks popup"
                className="ps-btn-flat h-7 w-7 shrink-0 p-0"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Modal Task List */}
            <div className="flex-1 space-y-2.5 overflow-y-auto px-4 py-3.5 sm:px-5">
              {docTasks.length === 0 ? (
                <div
                  className="rounded-[3px] border border-dashed px-6 py-10 text-center space-y-3"
                  style={{ borderColor: 'var(--ps-border-high)' }}
                >
                  <Scissors
                    className="mx-auto h-7 w-7"
                    style={{ color: 'var(--ps-action-text)' }}
                  />
                  <div>
                    <p className="text-sm font-semibold">No PDF snip reviews yet</p>
                    <p className="mt-1 text-xs" style={{ color: 'var(--ps-text-low)' }}>
                      {canAnnotate
                        ? 'Activate Snip Review, drag over any mistake on the PDF, and write your feedback directly on it.'
                        : 'Your mentor has not added any visual PDF revision tasks yet.'}
                    </p>
                  </div>
                  {canAnnotate && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowTasksModal(false);
                        setSnipMode(true);
                      }}
                      className="ps-btn-primary h-8 px-4 text-xs"
                    >
                      <Scissors className="h-3.5 w-3.5" />
                      Start Snipping
                    </button>
                  )}
                </div>
              ) : (
                docTasks.map((task) => {
                  const prio = TASK_PRIORITY_STYLE[task.priority];
                  const statusMeta = getRevisionStatusMeta(task.status, task.priority);
                  const badgeColor = getSnipColor(task);
                  const isEditing = editingTaskId === task.id;

                  return (
                    <div
                      key={task.id}
                      className="ps-card relative overflow-hidden p-4 pl-5"
                    >
                      <span
                        className="absolute inset-y-0 left-0 w-1"
                        style={{ backgroundColor: prio.barColor }}
                      />

                      <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
                        {/* Cropped PDF Snip Thumbnail */}
                        {task.anchor.snipDataUrl && (
                          <button
                            type="button"
                            onClick={() => handleJumpToTask(task)}
                            title="Jump to highlighted region on PDF"
                            className="group relative h-20 w-full shrink-0 overflow-hidden rounded-[2px] bg-white sm:w-32"
                            style={{ border: `1px solid ${badgeColor}` }}
                          >
                            <img
                              src={task.anchor.snipDataUrl}
                              alt={`Snip #${task.badgeNumber}`}
                              className="h-full w-full object-contain p-0.5 transition-transform group-hover:scale-105"
                            />
                            <span
                              className="absolute left-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-bold text-white shadow"
                              style={{ backgroundColor: badgeColor }}
                            >
                              {task.badgeNumber}
                            </span>
                          </button>
                        )}

                        {/* Task Details */}
                        <div className="min-w-0 flex-1 space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-1.5">
                              {!task.anchor.snipDataUrl && (
                                <span
                                  className="flex h-5 w-5 items-center justify-center rounded-full text-[10.5px] font-bold text-white"
                                  style={{ backgroundColor: badgeColor }}
                                >
                                  {task.badgeNumber}
                                </span>
                              )}
                              <span className="font-mono text-[11px] font-semibold">
                                #{task.badgeNumber}
                              </span>
                              <span className={`ps-badge h-5 px-1.5 text-[9.5px] ${prio.badgeClass}`}>
                                {task.priority}
                              </span>
                              <span className={`ps-badge h-5 px-1.5 text-[9.5px] ${statusMeta.cls}`}>
                                {statusMeta.label}
                              </span>
                              <span className="ps-badge ps-badge-neutral h-5 max-w-[230px] truncate px-1.5 text-[9.5px]">
                                {task.documentName}
                                {hasMultipleVersions ? ` · v${task.anchor.documentVersion ?? 1}` : ''} · p.
                                {task.anchor.page}
                              </span>
                            </div>

                            <span
                              className="inline-flex items-center gap-1 text-[11px]"
                              style={{ color: 'var(--ps-text-muted)' }}
                            >
                              <Calendar className="h-3 w-3" />
                              Due {formatShortDate(task.dueDate)}
                            </span>
                          </div>

                          {isEditing ? (
                            <div className="space-y-2 pt-1">
                              <textarea
                                rows={2}
                                value={editComment}
                                onChange={(e) => setEditComment(e.target.value)}
                                className="ps-input p-2 text-xs"
                              />
                              <div className="flex flex-wrap items-center gap-2">
                                <select
                                  value={editPriority}
                                  onChange={(e) => setEditPriority(e.target.value as TaskPriority)}
                                  className="ps-input h-7 w-28 px-2 text-xs"
                                >
                                  {TASK_PRIORITY_OPTIONS.map((p) => (
                                    <option key={p} value={p}>
                                      {p}
                                    </option>
                                  ))}
                                </select>
                                <input
                                  type="date"
                                  value={editDueDate}
                                  onChange={(e) => setEditDueDate(e.target.value)}
                                  className="ps-input h-7 w-36 px-2 text-xs"
                                />
                                <button
                                  type="button"
                                  onClick={() => saveEditingTask(task.id)}
                                  className="ps-btn-primary h-7 px-3 text-[11px]"
                                >
                                  Save
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingTaskId(null)}
                                  className="ps-btn-secondary h-7 px-2.5 text-[11px]"
                                >
                                  Cancel
                                </button>
                              </div>
                            </div>
                          ) : (
                            <p
                              className="text-xs leading-relaxed whitespace-pre-wrap"
                              style={{ color: 'var(--ps-text-high)' }}
                            >
                              {task.comment}
                            </p>
                          )}

                          {/* Task Action Row */}
                          {!isEditing && (
                            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                              <span
                                className="text-[11px]"
                                style={{ color: 'var(--ps-text-muted)' }}
                              >
                                Updated {formatDateTime(task.createdAt)} · {task.createdBy}
                              </span>

                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleJumpToTask(task)}
                                  className="ps-btn-flat h-7 px-2 text-[11px]"
                                  style={{ color: 'var(--ps-action-text)' }}
                                >
                                  <Eye className="h-3 w-3" />
                                  Show on PDF
                                </button>

                                {viewerRole === 'student' &&
                                  onToggleFixed &&
                                  task.status !== 'resolved' && (
                                    <button
                                      type="button"
                                      onClick={() => onToggleFixed(task.id)}
                                      className={
                                        task.status === 'student_fixed'
                                          ? 'ps-btn-secondary h-7 px-2.5 text-[11px]'
                                          : 'ps-btn-primary h-7 px-2.5 text-[11px]'
                                      }
                                    >
                                      <CheckCircle2 className="h-3 w-3" />
                                      {task.status === 'student_fixed' ? 'Fixed' : 'Mark Fixed'}
                                    </button>
                                  )}

                                {viewerRole === 'mentor' && onUpdateTask && (
                                  <button
                                    type="button"
                                    onClick={() => startEditingTask(task)}
                                    className="ps-btn-flat h-7 w-7 p-0"
                                    title="Edit review"
                                    aria-label={`Edit review #${task.badgeNumber}`}
                                  >
                                    <Edit3 className="h-3.5 w-3.5" />
                                  </button>
                                )}

                                {viewerRole === 'mentor' &&
                                  onSendBackTask &&
                                  task.status === 'student_fixed' && (
                                    <button
                                      type="button"
                                      onClick={() => onSendBackTask(task.id)}
                                      className="ps-btn-secondary h-7 px-2.5 text-[11px]"
                                      style={{ color: 'var(--ps-badge-orange-text)' }}
                                    >
                                      <RotateCcw className="h-3 w-3" />
                                      Still Needs Work
                                    </button>
                                  )}

                                {viewerRole === 'mentor' &&
                                  onToggleResolved &&
                                  task.status !== 'draft' && (
                                    <button
                                      type="button"
                                      onClick={() => onToggleResolved(task.id)}
                                      className="ps-btn-stroke h-7 px-2.5 text-[11px]"
                                    >
                                      <Check className="h-3 w-3" />
                                      {task.status === 'resolved' ? 'Reopen' : 'Approve'}
                                    </button>
                                  )}

                                {viewerRole === 'mentor' && onDeleteTask && (
                                  <button
                                    type="button"
                                    onClick={() => onDeleteTask(task.id)}
                                    className="ps-btn-flat h-7 w-7 p-0"
                                    title="Delete review"
                                    aria-label={`Delete review #${task.badgeNumber}`}
                                    style={{ color: 'var(--ps-red-4)' }}
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Modal Footer: Publish Revision Tasks / Add Snip */}
            <div
              className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 shrink-0"
              style={{
                borderTop: '1px solid var(--ps-border-low)',
                backgroundColor: 'var(--ps-utility-10)',
              }}
            >
              {canAnnotate ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setShowTasksModal(false);
                      setSnipMode(true);
                    }}
                    className="ps-btn-secondary h-8 px-3 text-xs"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Another Snip
                  </button>

                  {allDraftCount > 0 && onPublishRevisionRound && (
                    <button
                      type="button"
                      onClick={() => {
                        onPublishRevisionRound();
                        setShowTasksModal(false);
                      }}
                      className="ps-btn-primary h-8 px-4 text-xs"
                    >
                      <Send className="h-3.5 w-3.5" />
                      Send {allDraftCount} Revision {allDraftCount === 1 ? 'Task' : 'Tasks'}
                    </button>
                  )}
                </>
              ) : (
                <div className="flex w-full items-center justify-between">
                  <span className="text-xs" style={{ color: 'var(--ps-text-low)' }}>
                    Fix each highlighted item, then re-upload your updated PDF.
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowTasksModal(false)}
                    className="ps-btn-primary h-8 px-4 text-xs"
                  >
                    Done
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
