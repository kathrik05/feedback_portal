import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  Check,
  CheckCircle2,
  ClipboardList,
  Columns2,
  Crosshair,
  Edit3,
  Eye,
  RotateCcw,
  Scissors,
  Send,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { formatShortDate } from '../data/seedData';
import {
  TASK_PRIORITY_OPTIONS,
  TASK_PRIORITY_STYLE,
  type AttachedDocument,
  type DocumentVersion,
  type ImageSnipAnchor,
  type SubmissionRevisionTask,
  type TaskPriority,
} from '../types/portal';
import { getRevisionStatusMeta } from '../utils/revisionHelpers';
import { QuickSnippetsBar } from './QuickSnippetsBar';

type ImageRevisionTask = SubmissionRevisionTask & { anchor: ImageSnipAnchor };

function isImageRevisionTask(t: SubmissionRevisionTask): t is ImageRevisionTask {
  return t.anchor.kind === 'image_snip';
}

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

function cropFromImageElement(
  img: HTMLImageElement | null,
  xPct: number,
  yPct: number,
  wPct: number,
  hPct: number
): string | undefined {
  if (!img || !img.naturalWidth || !img.naturalHeight) return undefined;
  try {
    const sx = Math.max(0, Math.floor((xPct / 100) * img.naturalWidth));
    const sy = Math.max(0, Math.floor((yPct / 100) * img.naturalHeight));
    const sw = Math.max(8, Math.floor((wPct / 100) * img.naturalWidth));
    const sh = Math.max(8, Math.floor((hPct / 100) * img.naturalHeight));
    const maxOut = 440;
    const ratio = sw > maxOut ? maxOut / sw : 1;
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(sw * ratio));
    canvas.height = Math.max(1, Math.round(sh * ratio));
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.82);
  } catch {
    return undefined;
  }
}

interface PendingImageSnip {
  x: number;
  y: number;
  width: number;
  height: number;
  snipDataUrl?: string;
}

interface ImageCanvasStageProps {
  versionObj: DocumentVersion;
  zoomPct: number;
  snipMode: boolean;
  canAnnotate: boolean;
  tasks: ImageRevisionTask[];
  activeTaskId: string | null;
  pendingSnip: PendingImageSnip | null;
  nextBadgeNumber: number;
  onSelectTask: (id: string | null) => void;
  onStartSnipDraft?: (draft: PendingImageSnip) => void;
}

function ImageCanvasStage({
  versionObj,
  zoomPct,
  snipMode,
  canAnnotate,
  tasks,
  activeTaskId,
  pendingSnip,
  nextBadgeNumber,
  onSelectTask,
  onStartSnipDraft,
}: ImageCanvasStageProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const dragStartRef = useRef<{ x: number; y: number } | null>(null);
  const [dragBox, setDragBox] = useState<{
    x: number;
    y: number;
    width: number;
    height: number;
  } | null>(null);

  const getRelativePct = (clientX: number, clientY: number) => {
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return { x: 0, y: 0 };
    const x = Math.min(100, Math.max(0, ((clientX - rect.left) / rect.width) * 100));
    const y = Math.min(100, Math.max(0, ((clientY - rect.top) / rect.height) * 100));
    return { x, y };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!snipMode || !canAnnotate || !onStartSnipDraft) return;
    if ((e.target as HTMLElement).closest('[data-snip-ui="true"]')) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = getRelativePct(e.clientX, e.clientY);
    dragStartRef.current = pt;
    setDragBox({ x: pt.x, y: pt.y, width: 0, height: 0 });
    onSelectTask(null);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStartRef.current) return;
    const pt = getRelativePct(e.clientX, e.clientY);
    const start = dragStartRef.current;
    setDragBox({
      x: Math.min(start.x, pt.x),
      y: Math.min(start.y, pt.y),
      width: Math.abs(pt.x - start.x),
      height: Math.abs(pt.y - start.y),
    });
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStartRef.current || !onStartSnipDraft) return;
    const pt = getRelativePct(e.clientX, e.clientY);
    const start = dragStartRef.current;
    dragStartRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    const rawW = Math.abs(pt.x - start.x);
    const rawH = Math.abs(pt.y - start.y);
    setDragBox(null);

    const x = rawW < 1.5 ? Math.max(2, Math.min(82, start.x - 9)) : Math.min(start.x, pt.x);
    const y = rawH < 1.5 ? Math.max(2, Math.min(86, start.y - 6)) : Math.min(start.y, pt.y);
    const width = rawW < 1.5 ? 18 : Math.min(100 - x, Math.max(4, rawW));
    const height = rawH < 1.5 ? 12 : Math.min(100 - y, Math.max(4, rawH));

    const snipDataUrl = cropFromImageElement(imgRef.current, x, y, width, height);
    onStartSnipDraft({ x, y, width, height, snipDataUrl });
  };

  if (!versionObj.previewUrl) {
    return (
      <div className="flex h-64 items-center justify-center text-xs" style={{ color: 'var(--ps-text-muted)' }}>
        Image preview unavailable.
      </div>
    );
  }

  return (
    <div
      ref={stageRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      className={`relative mx-auto inline-block rounded-[3px] shadow-xl ${
        snipMode && canAnnotate ? 'cursor-crosshair select-none' : ''
      }`}
      style={{
        width: `${zoomPct}%`,
        maxWidth: zoomPct <= 100 ? '100%' : 'none',
        border:
          snipMode && canAnnotate
            ? '2px solid var(--ps-blue-5)'
            : '1px solid var(--ps-border-high)',
        backgroundColor: '#0d0f12',
      }}
    >
      <img
        ref={imgRef}
        src={versionObj.previewUrl}
        alt={versionObj.name}
        draggable={false}
        className="block h-auto w-full select-none rounded-[2px]"
      />

      {/* Dimmed Scrim & Active Drag Cutout Layer */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-[2px]">
        {snipMode && canAnnotate && !dragBox && !pendingSnip && (
          <div className="absolute inset-0 bg-[#0d0f12]/35" />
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
              boxShadow: '0 0 0 9999px rgba(13, 15, 18, 0.48)',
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

        {pendingSnip && (
          <div
            className="absolute"
            style={{
              left: `${pendingSnip.x}%`,
              top: `${pendingSnip.y}%`,
              width: `${pendingSnip.width}%`,
              height: `${pendingSnip.height}%`,
              border: '2px solid #f59127',
              boxShadow: '0 0 0 9999px rgba(13, 15, 18, 0.44)',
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

      {/* Saved Numbered Highlight Boxes */}
      {tasks.map((task) => {
        const a = task.anchor;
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
            className="pointer-events-auto absolute cursor-pointer rounded-[2px] transition-all"
            style={{
              left: `${a.x}%`,
              top: `${a.y}%`,
              width: `${a.width}%`,
              height: `${a.height}%`,
              border: `2px ${task.status === 'draft' ? 'dashed' : 'solid'} ${color}`,
              backgroundColor: isSelected ? `${color}28` : `${color}18`,
              boxShadow: isSelected ? `0 0 0 3px ${color}55` : 'none',
              zIndex: isSelected ? 25 : 15,
            }}
          >
            <button
              type="button"
              data-snip-ui="true"
              onClick={(e) => {
                e.stopPropagation();
                onSelectTask(isSelected ? null : task.id);
              }}
              title={`Review #${task.badgeNumber}: ${task.comment}`}
              className="absolute -left-3 -top-3 flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-bold text-white shadow-md transition-transform hover:scale-110"
              style={{ backgroundColor: color, border: '2px solid #ffffff' }}
            >
              {task.badgeNumber}
            </button>
          </div>
        );
      })}
    </div>
  );
}

export interface ImageSnipViewerProps {
  doc: AttachedDocument;
  viewerRole: 'mentor' | 'student';
  readOnlyPreview?: boolean;
  subjectName?: string;
  revisionTasks: SubmissionRevisionTask[];
  initialFocusTaskId?: string | null;
  onAddSnip?: (input: {
    documentId: string;
    documentName: string;
    comment: string;
    priority: TaskPriority;
    dueDate: string;
    anchor: ImageSnipAnchor;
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

export function ImageSnipViewer({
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
}: ImageSnipViewerProps) {
  const canAnnotate = !readOnlyPreview && viewerRole === 'mentor' && Boolean(onAddSnip);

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
  const prevVersionObj =
    versionList.length >= 2 ? versionList[versionList.length - 2] : versionList[0];
  const hasMultipleVersions = versionList.length > 1;

  const docTasks: ImageRevisionTask[] = useMemo(() => {
    const filtered = revisionTasks.filter((t): t is ImageRevisionTask => {
      if (!isImageRevisionTask(t)) return false;
      if (t.status === 'resolved') return false;
      if (viewerRole === 'student' && t.status === 'draft') return false;
      return t.documentId === doc.id;
    });
    return [...filtered].sort((a, b) => a.badgeNumber - b.badgeNumber);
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
  const [zoomPct, setZoomPct] = useState<number>(85);
  const [snipMode, setSnipMode] = useState(false);
  const [pendingSnip, setPendingSnip] = useState<PendingImageSnip | null>(null);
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
  const annotateVersionObj =
    viewMode === 'compare' ? latestVersionObj : activeVersionObj;

  const tasksForVersion = (ver: number) =>
    docTasks.filter((t) => (t.anchor.documentVersion ?? 1) === ver);

  const olderVersionSnips = useMemo(
    () =>
      docTasks.filter(
        (t) => (t.anchor.documentVersion ?? 1) < latestVersionObj.version
      ),
    [docTasks, latestVersionObj.version]
  );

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

  const activeTask = useMemo(
    () => docTasks.find((t) => t.id === activeTaskId) ?? null,
    [docTasks, activeTaskId]
  );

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
        setPendingSnip(null);
        setActiveTaskId(null);
        setSnipMode((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [canAnnotate, pendingSnip, showTasksModal, snipMode, activeTaskId]);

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
        kind: 'image_snip',
        documentVersion: annotateVersionObj.version,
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

  const handleJumpToTask = (task: ImageRevisionTask) => {
    setShowTasksModal(false);
    setSnipMode(false);
    setViewMode('single');
    setSelectedVersion(task.anchor.documentVersion ?? 1);
    setActiveTaskId(task.id);
  };

  const startEditingTask = (task: ImageRevisionTask) => {
    setEditingTaskId(task.id);
    setEditComment(task.comment);
    setEditPriority(task.priority);
    setEditDueDate(task.dueDate);
  };

  const saveEditTask = (e: React.FormEvent, taskId: string) => {
    e.preventDefault();
    if (!editComment.trim() || !onUpdateTask) return;
    onUpdateTask(taskId, {
      comment: editComment.trim(),
      priority: editPriority,
      dueDate: editDueDate,
    });
    setEditingTaskId(null);
  };

  return (
    <div className="relative flex flex-1 h-full min-h-0 flex-col overflow-hidden">
      {/* Toolbar */}
      <div
        className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 shrink-0"
        style={{
          backgroundColor: 'var(--ps-bg-2)',
          borderBottom: '1px solid var(--ps-border-low)',
        }}
      >
        {/* Left: Zoom + Version Switcher */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={zoomPct <= 40}
              onClick={() => setZoomPct((z) => Math.max(40, z - 15))}
              className="ps-btn-secondary h-7 w-7 p-0"
              aria-label="Zoom out"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setZoomPct(85)}
              title="Reset zoom"
              className="min-w-[44px] text-center font-mono text-[11px] hover:underline"
              style={{ color: 'var(--ps-text-low)' }}
            >
              {zoomPct}%
            </button>
            <button
              type="button"
              disabled={zoomPct >= 200}
              onClick={() => setZoomPct((z) => Math.min(200, z + 15))}
              className="ps-btn-secondary h-7 w-7 p-0"
              aria-label="Zoom in"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
          </div>

          {hasMultipleVersions && (
            <>
              <div
                className="mx-0.5 h-4 w-px"
                style={{ backgroundColor: 'var(--ps-border-low)' }}
              />
              <div role="tablist" aria-label="Image versions" className="ps-view-toggle">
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

        {/* Right: Snip Review + Send + Review Tasks */}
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
              title="Toggle Windows-style snip tool on image (Shortcut: S)"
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
                  className="ml-0.5 rounded-full px-1.5 text-[10px] font-bold"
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

      {/* Older-version snips notice */}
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
              <strong>v{prevVersionObj.version}</strong>.
            </span>
            <button
              type="button"
              onClick={() => setViewMode('compare')}
              className="inline-flex items-center gap-1 font-semibold underline"
            >
              <Columns2 className="h-3.5 w-3.5" />
              Compare v{prevVersionObj.version} vs v{latestVersionObj.version}
            </button>
          </div>
        )}

      {/* Snip Mode Active Hint Banner */}
      {snipMode && canAnnotate && (
        <div
          className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-xs shrink-0"
          style={{
            backgroundColor: 'var(--ps-badge-blue-bg)',
            borderBottom: '1px solid var(--ps-badge-blue-border)',
            color: 'var(--ps-badge-blue-text)',
          }}
        >
          <span className="inline-flex items-center gap-2 font-semibold">
            <Crosshair className="h-3.5 w-3.5 shrink-0" />
            Drag across any region on the image to snip &amp; highlight — badge #{nextBadgeNumber}{' '}
            will appear right on the spot.
          </span>
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                setPendingSnip({ x: 15, y: 20, width: 40, height: 22 });
                setDraftComment('');
                setDraftPriority('Must Fix');
                setDraftDueDate(getDefaultRevisionDueDate());
              }}
              className="text-[11px] font-semibold underline"
            >
              Quick Pin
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

      {/* Scrollable Image Stage (Single or Side-by-Side Compare) */}
      {viewMode === 'compare' && hasMultipleVersions ? (
        <div
          className="grid min-h-0 flex-1 grid-cols-1 overflow-hidden md:grid-cols-2"
          style={{ backgroundColor: 'var(--ps-bg-1)' }}
          onClick={() => {
            if (!snipMode) setActiveTaskId(null);
          }}
        >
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
              <span className="ps-badge ps-badge-orange h-5 px-1.5 text-[9.5px]">
                Before · v{prevVersionObj.version}
              </span>
              <span className="font-mono text-[10.5px]" style={{ color: 'var(--ps-text-muted)' }}>
                {tasksForVersion(prevVersionObj.version).length} snips
              </span>
            </div>
            <div className="min-h-0 flex-1 overflow-auto p-4 text-center">
              <ImageCanvasStage
                versionObj={prevVersionObj}
                zoomPct={100}
                snipMode={false}
                canAnnotate={false}
                tasks={tasksForVersion(prevVersionObj.version)}
                activeTaskId={activeTaskId}
                pendingSnip={null}
                nextBadgeNumber={nextBadgeNumber}
                onSelectTask={setActiveTaskId}
              />
            </div>
          </div>

          <div className="flex min-h-0 flex-col overflow-hidden">
            <div
              className="flex items-center justify-between gap-2 px-3.5 py-2 text-xs shrink-0"
              style={{
                backgroundColor: 'var(--ps-bg-2)',
                borderBottom: '1px solid var(--ps-border-low)',
              }}
            >
              <span className="ps-badge ps-badge-blue h-5 px-1.5 text-[9.5px]">
                Latest · v{latestVersionObj.version}
              </span>
              <span className="font-mono text-[10.5px]" style={{ color: 'var(--ps-text-muted)' }}>
                {tasksForVersion(latestVersionObj.version).length} snips
              </span>
            </div>
            <div className="min-h-0 flex-1 overflow-auto p-4 text-center">
              <ImageCanvasStage
                versionObj={latestVersionObj}
                zoomPct={100}
                snipMode={snipMode}
                canAnnotate={canAnnotate}
                tasks={tasksForVersion(latestVersionObj.version)}
                activeTaskId={activeTaskId}
                pendingSnip={pendingSnip}
                nextBadgeNumber={nextBadgeNumber}
                onSelectTask={setActiveTaskId}
                onStartSnipDraft={(draft) => {
                  setPendingSnip(draft);
                  setDraftComment('');
                  setDraftPriority('Must Fix');
                  setDraftDueDate(getDefaultRevisionDueDate());
                }}
              />
            </div>
          </div>
        </div>
      ) : (
        <div
          className="relative min-h-0 flex-1 overflow-auto p-4 pb-12 text-center"
          style={{ backgroundColor: 'var(--ps-bg-1)' }}
          onClick={() => {
            if (!snipMode) setActiveTaskId(null);
          }}
        >
          <ImageCanvasStage
            versionObj={activeVersionObj}
            zoomPct={zoomPct}
            snipMode={snipMode}
            canAnnotate={canAnnotate}
            tasks={tasksForVersion(activeVersionObj.version)}
            activeTaskId={activeTaskId}
            pendingSnip={pendingSnip}
            nextBadgeNumber={nextBadgeNumber}
            onSelectTask={setActiveTaskId}
            onStartSnipDraft={(draft) => {
              setPendingSnip(draft);
              setDraftComment('');
              setDraftPriority('Must Fix');
              setDraftDueDate(getDefaultRevisionDueDate());
            }}
          />
        </div>
      )}

      {/* Centered Review Composer Modal (immediately after snipping) */}
      {canAnnotate && pendingSnip && (
        <div
          data-snip-ui="true"
          onClick={() => setPendingSnip(null)}
          role="dialog"
          aria-modal="true"
          aria-label={`Image Snip Review #${nextBadgeNumber}`}
          className="absolute inset-0 z-40 flex items-center justify-center bg-black/55 p-3 sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="animate-fade-in flex max-h-[88%] w-full max-w-md flex-col overflow-hidden rounded-[3px]"
            style={{
              backgroundColor: 'var(--ps-bg-2)',
              border: '1px solid var(--ps-blue-5)',
              boxShadow: 'var(--ps-shadow-dialog)',
            }}
          >
            <div
              className="flex items-center justify-between gap-2 px-4 py-3 shrink-0"
              style={{ borderBottom: '1px solid var(--ps-border-low)' }}
            >
              <div className="flex items-center gap-2">
                <span
                  className="flex h-5 w-5 items-center justify-center rounded-full text-[10.5px] font-bold text-white"
                  style={{ backgroundColor: '#f59127' }}
                >
                  {nextBadgeNumber}
                </span>
                <span className="text-xs font-semibold">
                  Image Snip Review #{nextBadgeNumber}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setPendingSnip(null)}
                className="ps-btn-flat h-6 w-6 p-0"
                aria-label="Cancel snip review"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            <form onSubmit={handleSubmitSnipDraft} className="flex-1 overflow-y-auto p-4 space-y-3">
              {pendingSnip.snipDataUrl && (
                <div
                  className="overflow-hidden rounded-[2px] bg-black/40 p-1.5 text-center"
                  style={{ border: '1px solid var(--ps-border-low)' }}
                >
                  <img
                    src={pendingSnip.snipDataUrl}
                    alt="Snipped region preview"
                    className="mx-auto max-h-28 rounded-[2px] object-contain"
                  />
                </div>
              )}

              <QuickSnippetsBar
                compact
                subjectName={subjectName}
                currentText={draftComment}
                currentPriority={draftPriority}
                onApplySnippet={(text, prio) => {
                  setDraftComment(text);
                  setDraftPriority(prio);
                }}
              />

              <textarea
                autoFocus
                required
                rows={3}
                value={draftComment}
                onChange={(e) => setDraftComment(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && draftComment.trim()) {
                    e.preventDefault();
                    handleSubmitSnipDraft(e);
                  }
                }}
                placeholder="Explain what should be fixed in this snipped region..."
                className="ps-input p-2.5 text-xs leading-relaxed"
              />

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label
                    className="mb-1 block text-[10px] font-semibold uppercase tracking-[0.06em]"
                    style={{ color: 'var(--ps-text-muted)' }}
                  >
                    Priority
                  </label>
                  <select
                    value={draftPriority}
                    onChange={(e) => setDraftPriority(e.target.value as TaskPriority)}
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
                    onChange={(e) => setDraftDueDate(e.target.value)}
                    className="ps-input h-8 px-2 text-xs"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setPendingSnip(null)}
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
        </div>
      )}

      {/* Selected Snip Detail Floating Card */}
      {activeTask && !pendingSnip && !showTasksModal && (() => {
        const color = getSnipColor(activeTask);
        const prio = TASK_PRIORITY_STYLE[activeTask.priority];
        const statusMeta = getRevisionStatusMeta(activeTask.status, activeTask.priority);

        return (
          <div
            data-snip-ui="true"
            className="animate-fade-in absolute bottom-4 left-4 z-30 w-[calc(100%-32px)] max-w-md rounded-[3px] p-3.5 space-y-2.5"
            style={{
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
                  {activeTask.badgeNumber}
                </span>
                <span className={`ps-badge ${prio.badgeClass} h-5 px-1.5 text-[9.5px]`}>
                  {activeTask.priority}
                </span>
                <span className={`ps-badge ${statusMeta.cls} h-5 px-1.5 text-[9.5px]`}>
                  {statusMeta.label}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setActiveTaskId(null)}
                className="ps-btn-flat h-6 w-6 p-0"
                aria-label="Close snip details"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            <p className="whitespace-pre-line text-xs leading-relaxed">{activeTask.comment}</p>

            <div
              className="flex flex-wrap items-center justify-between gap-2 pt-2 text-[11px]"
              style={{ borderTop: '1px solid var(--ps-border-low)' }}
            >
              <span
                className="inline-flex items-center gap-1.5"
                style={{ color: 'var(--ps-text-muted)' }}
              >
                <Calendar className="h-3 w-3" />
                Due {formatShortDate(activeTask.dueDate)} · {activeTask.createdBy}
              </span>

              <div className="flex items-center gap-1.5">
                {viewerRole === 'student' && onToggleFixed && (
                  <button
                    type="button"
                    onClick={() => onToggleFixed(activeTask.id)}
                    className={
                      activeTask.status === 'student_fixed'
                        ? 'ps-btn-secondary h-7 px-2.5 text-[11px]'
                        : 'ps-btn-primary h-7 px-2.5 text-[11px]'
                    }
                  >
                    <CheckCircle2 className="h-3 w-3" />
                    {activeTask.status === 'student_fixed' ? 'Marked Fixed' : 'Mark Fixed'}
                  </button>
                )}

                {canAnnotate && activeTask.status === 'student_fixed' && onSendBackTask && (
                  <button
                    type="button"
                    onClick={() => onSendBackTask(activeTask.id)}
                    className="ps-btn-secondary h-7 px-2.5 text-[11px]"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Needs Work
                  </button>
                )}

                {canAnnotate && activeTask.status !== 'draft' && onToggleResolved && (
                  <button
                    type="button"
                    onClick={() => onToggleResolved(activeTask.id)}
                    className="ps-btn-primary h-7 px-2.5 text-[11px]"
                  >
                    <CheckCircle2 className="h-3 w-3" />
                    Approve
                  </button>
                )}

                {canAnnotate && onDeleteTask && (
                  <button
                    type="button"
                    onClick={() => {
                      onDeleteTask(activeTask.id);
                      setActiveTaskId(null);
                    }}
                    className="ps-btn-flat h-7 w-7 p-0"
                    aria-label={`Delete review #${activeTask.badgeNumber}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>
        );
      })()}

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

      {/* Review Tasks Modal */}
      {showTasksModal && (
        <div
          className="absolute inset-0 z-50 flex items-center justify-center bg-black/70 p-3 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Image review tasks"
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
            <div
              className="flex items-center justify-between gap-3 px-4 py-3 sm:px-5 shrink-0"
              style={{ borderBottom: '1px solid var(--ps-border-low)' }}
            >
              <div>
                <h3 className="text-sm font-semibold sm:text-base">Image Revision Tasks</h3>
                <p className="mt-0.5 text-xs" style={{ color: 'var(--ps-text-low)' }}>
                  {doc.name} · {docTasks.length} {docTasks.length === 1 ? 'item' : 'items'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowTasksModal(false)}
                className="ps-btn-flat h-7 w-7 p-0"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
              {docTasks.length === 0 ? (
                <div
                  className="rounded-[3px] border border-dashed py-10 text-center text-xs"
                  style={{ borderColor: 'var(--ps-border-high)', color: 'var(--ps-text-muted)' }}
                >
                  {canAnnotate
                    ? 'Click Snip Review (or press S) and drag across any area of the image to pin feedback.'
                    : 'No open image revision tasks.'}
                </div>
              ) : (
                docTasks.map((task) => {
                  const prio = TASK_PRIORITY_STYLE[task.priority];
                  const statusMeta = getRevisionStatusMeta(task.status, task.priority);
                  const isEditing = editingTaskId === task.id;

                  return (
                    <div
                      key={task.id}
                      className="ps-card relative overflow-hidden p-3.5 pl-5 space-y-2.5"
                    >
                      <span
                        className="absolute inset-y-0 left-0 w-1"
                        style={{ backgroundColor: prio.barColor }}
                      />

                      {isEditing ? (
                        <form onSubmit={(e) => saveEditTask(e, task.id)} className="space-y-2">
                          <textarea
                            rows={2}
                            required
                            value={editComment}
                            onChange={(e) => setEditComment(e.target.value)}
                            className="ps-input p-2 text-xs"
                          />
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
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
                                className="ps-input h-7 w-32 px-2 text-xs"
                              />
                            </div>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setEditingTaskId(null)}
                                className="ps-btn-secondary h-7 px-2.5 text-xs"
                              >
                                Cancel
                              </button>
                              <button type="submit" className="ps-btn-primary h-7 px-3 text-xs">
                                Save
                              </button>
                            </div>
                          </div>
                        </form>
                      ) : (
                        <>
                          <div className="flex items-start gap-3">
                            {task.anchor.snipDataUrl && (
                              <button
                                type="button"
                                onClick={() => handleJumpToTask(task)}
                                className="h-14 w-20 shrink-0 overflow-hidden rounded-[2px] bg-black/30"
                                style={{ border: '1px solid var(--ps-border-high)' }}
                              >
                                <img
                                  src={task.anchor.snipDataUrl}
                                  alt={`Snip #${task.badgeNumber}`}
                                  className="h-full w-full object-contain"
                                />
                              </button>
                            )}
                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-mono text-xs font-bold">
                                  #{task.badgeNumber}
                                </span>
                                {hasMultipleVersions && (
                                  <span className="ps-badge ps-badge-neutral h-5 px-1.5 text-[9.5px]">
                                    v{task.anchor.documentVersion ?? 1}
                                  </span>
                                )}
                                <span
                                  className={`ps-badge ${prio.badgeClass} h-5 px-1.5 text-[9.5px]`}
                                >
                                  {task.priority}
                                </span>
                                <span
                                  className={`ps-badge ${statusMeta.cls} h-5 px-1.5 text-[9.5px]`}
                                >
                                  {statusMeta.label}
                                </span>
                              </div>
                              <p className="whitespace-pre-line text-xs leading-relaxed">
                                {task.comment}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleJumpToTask(task)}
                              className="ps-btn-stroke h-7 shrink-0 px-2.5 text-[11px]"
                            >
                              <Eye className="h-3 w-3" />
                              Jump
                            </button>
                          </div>

                          <div
                            className="flex flex-wrap items-center justify-between gap-2 pt-2 text-[11px]"
                            style={{ borderTop: '1px solid var(--ps-border-low)' }}
                          >
                            <span
                              className="inline-flex items-center gap-1.5"
                              style={{ color: 'var(--ps-text-muted)' }}
                            >
                              <Calendar className="h-3 w-3" />
                              Due {formatShortDate(task.dueDate)} · {task.createdBy}
                            </span>

                            <div className="flex items-center gap-1.5">
                              {viewerRole === 'student' && onToggleFixed && (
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
                                  {task.status === 'student_fixed' ? 'Marked Fixed' : 'Mark Fixed'}
                                </button>
                              )}

                              {canAnnotate && task.status === 'student_fixed' && onSendBackTask && (
                                <button
                                  type="button"
                                  onClick={() => onSendBackTask(task.id)}
                                  className="ps-btn-secondary h-7 px-2.5 text-[11px]"
                                >
                                  <RotateCcw className="h-3 w-3" />
                                  Needs Work
                                </button>
                              )}

                              {canAnnotate && task.status !== 'draft' && onToggleResolved && (
                                <button
                                  type="button"
                                  onClick={() => onToggleResolved(task.id)}
                                  className="ps-btn-primary h-7 px-2.5 text-[11px]"
                                >
                                  <CheckCircle2 className="h-3 w-3" />
                                  Approve
                                </button>
                              )}

                              {canAnnotate && onUpdateTask && (
                                <button
                                  type="button"
                                  onClick={() => startEditingTask(task)}
                                  className="ps-btn-flat h-7 w-7 p-0"
                                  aria-label={`Edit review #${task.badgeNumber}`}
                                >
                                  <Edit3 className="h-3.5 w-3.5" />
                                </button>
                              )}

                              {canAnnotate && onDeleteTask && (
                                <button
                                  type="button"
                                  onClick={() => onDeleteTask(task.id)}
                                  className="ps-btn-flat h-7 w-7 p-0"
                                  aria-label={`Delete review #${task.badgeNumber}`}
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        </>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {canAnnotate && allDraftCount > 0 && onPublishRevisionRound && (
              <div
                className="flex items-center justify-end gap-2 px-4 py-3 shrink-0"
                style={{
                  borderTop: '1px solid var(--ps-border-low)',
                  backgroundColor: 'var(--ps-bg-3)',
                }}
              >
                <button
                  type="button"
                  onClick={() => {
                    onPublishRevisionRound();
                    setShowTasksModal(false);
                  }}
                  className="ps-btn-primary h-8 px-4 text-xs"
                >
                  <Send className="h-3.5 w-3.5" />
                  Send {allDraftCount} {allDraftCount === 1 ? 'Task' : 'Tasks'}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
