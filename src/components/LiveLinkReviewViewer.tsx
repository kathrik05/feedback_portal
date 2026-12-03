import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  Camera,
  Check,
  CheckCircle2,
  ClipboardList,
  Clock,
  Crosshair,
  Edit3,
  ExternalLink,
  Eye,
  Globe,
  ImagePlus,
  Loader2,
  Monitor,
  Plus,
  RotateCcw,
  Scissors,
  Send,
  Smartphone,
  Tablet,
  Trash2,
  X,
} from 'lucide-react';
import { formatDateTime, formatShortDate } from '../data/seedData';
import {
  TASK_PRIORITY_OPTIONS,
  TASK_PRIORITY_STYLE,
  type AttachedDocument,
  type LinkSnipAnchor,
  type LiveLinkViewport,
  type SubmissionRevisionTask,
  type TaskPriority,
} from '../types/portal';
import { getRevisionStatusMeta, getViewportLabel } from '../utils/revisionHelpers';
import { QuickSnippetsBar } from './QuickSnippetsBar';

type LinkRevisionTask = SubmissionRevisionTask & { anchor: LinkSnipAnchor };

function isLinkRevisionTask(t: SubmissionRevisionTask): t is LinkRevisionTask {
  return t.anchor.kind === 'link_snip';
}

function getDefaultRevisionDueDate(): string {
  const d = new Date();
  d.setDate(d.getDate() + 2);
  return d.toISOString().slice(0, 10);
}

function getSnipColor(task: Pick<SubmissionRevisionTask, 'status' | 'priority'>): string {
  if (task.status === 'student_fixed') return '#2ea0d6';
  if (task.priority === 'Must Fix') return '#e7558b';
  if (task.priority === 'Should Fix') return '#f59127';
  return '#8a99a8';
}

function compressImageFile(file: File | Blob, maxWidth = 1100): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const src = typeof reader.result === 'string' ? reader.result : '';
      const img = new Image();
      img.onload = () => {
        const ratio = img.width > maxWidth ? maxWidth / img.width : 1;
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * ratio));
        canvas.height = Math.max(1, Math.round(img.height * ratio));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(src);
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.8));
      };
      img.onerror = () => resolve(src);
      img.src = src;
    };
    reader.onerror = () => reject(new Error('Failed to read screenshot'));
    reader.readAsDataURL(file);
  });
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

async function captureStageFrame(
  stageEl: HTMLElement | null
): Promise<string | null> {
  if (!navigator.mediaDevices?.getDisplayMedia) return null;
  let stream: MediaStream | null = null;
  try {
    const constraints = {
      video: { displaySurface: 'browser' },
      audio: false,
      preferCurrentTab: true,
      selfBrowserSurface: 'include',
    } as DisplayMediaStreamOptions;
    stream = await navigator.mediaDevices.getDisplayMedia(constraints);

    const track = stream.getVideoTracks()[0];
    const settings = track?.getSettings() as MediaTrackSettings & {
      displaySurface?: string;
    };

    const video = document.createElement('video');
    video.srcObject = stream;
    video.muted = true;
    video.playsInline = true;

    await new Promise<void>((resolve, reject) => {
      video.onloadeddata = () => resolve();
      video.onerror = () => reject(new Error('Video load failed'));
    });
    await video.play();
    // Wait two frames so Chromium paints the actual tab pixels
    await new Promise<void>((r) =>
      requestAnimationFrame(() => requestAnimationFrame(() => r()))
    );

    const vw = video.videoWidth;
    const vh = video.videoHeight;
    if (!vw || !vh) return null;

    let sx = 0;
    let sy = 0;
    let sw = vw;
    let sh = vh;

    // If current browser tab was captured, crop precisely to the live viewport stage
    if (stageEl && settings?.displaySurface === 'browser') {
      const rect = stageEl.getBoundingClientRect();
      const scaleX = vw / Math.max(1, window.innerWidth);
      const scaleY = vh / Math.max(1, window.innerHeight);
      sx = Math.max(0, Math.round(rect.left * scaleX));
      sy = Math.max(0, Math.round(rect.top * scaleY));
      sw = Math.min(vw - sx, Math.max(16, Math.round(rect.width * scaleX)));
      sh = Math.min(vh - sy, Math.max(16, Math.round(rect.height * scaleY)));
    }

    const maxOutWidth = 1200;
    const ratio = sw > maxOutWidth ? maxOutWidth / sw : 1;
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(sw * ratio));
    canvas.height = Math.max(1, Math.round(sh * ratio));
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(video, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.85);
  } catch {
    return null;
  } finally {
    stream?.getTracks().forEach((t) => t.stop());
  }
}

function cropFromDataUrl(
  dataUrl: string,
  xPct: number,
  yPct: number,
  wPct: number,
  hPct: number
): Promise<string | undefined> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(cropFromImageElement(img, xPct, yPct, wPct, hPct));
    img.onerror = () => resolve(undefined);
    img.src = dataUrl;
  });
}

interface PendingLinkSnip {
  x: number;
  y: number;
  width: number;
  height: number;
  mode: 'live' | 'screenshot';
  snipDataUrl?: string;
  screenshotDataUrl?: string;
}

export interface LiveLinkReviewViewerProps {
  doc: AttachedDocument;
  viewerRole: 'mentor' | 'student';
  readOnlyPreview?: boolean;
  subjectName?: string;
  revisionTasks: SubmissionRevisionTask[];
  initialFocusTaskId?: string | null;
  onAddLinkSnip?: (input: {
    documentId: string;
    documentName: string;
    comment: string;
    priority: TaskPriority;
    dueDate: string;
    anchor: LinkSnipAnchor;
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

export function LiveLinkReviewViewer({
  doc,
  viewerRole,
  readOnlyPreview = false,
  subjectName,
  revisionTasks,
  initialFocusTaskId = null,
  onAddLinkSnip,
  onUpdateTask,
  onDeleteTask,
  onPublishRevisionRound,
  onToggleFixed,
  onToggleResolved,
  onSendBackTask,
}: LiveLinkReviewViewerProps) {
  const canAnnotate = !readOnlyPreview && viewerRole === 'mentor' && Boolean(onAddLinkSnip);

  const docTasks: LinkRevisionTask[] = useMemo(() => {
    const filtered = revisionTasks.filter((t): t is LinkRevisionTask => {
      if (!isLinkRevisionTask(t)) return false;
      if (t.status === 'resolved') return false;
      if (viewerRole === 'student' && t.status === 'draft') return false;
      return t.documentId === doc.id;
    });
    return [...filtered].sort((a, b) => a.badgeNumber - b.badgeNumber);
  }, [revisionTasks, doc.id, viewerRole]);

  const initialFocusTask = initialFocusTaskId
    ? docTasks.find((t) => t.id === initialFocusTaskId) ?? null
    : null;

  const [viewport, setViewport] = useState<LiveLinkViewport>(
    () => initialFocusTask?.anchor.viewport ?? 'desktop'
  );
  const [surfaceMode, setSurfaceMode] = useState<'live' | 'screenshot'>(() =>
    initialFocusTask?.anchor.mode === 'screenshot' &&
    initialFocusTask.anchor.screenshotDataUrl
      ? 'screenshot'
      : 'live'
  );
  const [pastedScreenshot, setPastedScreenshot] = useState<string | null>(
    () => initialFocusTask?.anchor.screenshotDataUrl ?? null
  );

  const [snipMode, setSnipMode] = useState(false);
  const [capturingFrame, setCapturingFrame] = useState(false);
  const [captureNotice, setCaptureNotice] = useState<string | null>(null);
  const [drag, setDrag] = useState<{
    startX: number;
    startY: number;
    currX: number;
    currY: number;
  } | null>(null);
  const [pendingSnip, setPendingSnip] = useState<PendingLinkSnip | null>(null);
  const [draftComment, setDraftComment] = useState('');
  const [draftPriority, setDraftPriority] = useState<TaskPriority>('Must Fix');
  const [draftDueDate, setDraftDueDate] = useState(getDefaultRevisionDueDate);

  const [activeTaskId, setActiveTaskId] = useState<string | null>(initialFocusTaskId);
  const [showTasksModal, setShowTasksModal] = useState(false);
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [editComment, setEditComment] = useState('');
  const [editPriority, setEditPriority] = useState<TaskPriority>('Must Fix');
  const [editDueDate, setEditDueDate] = useState('');

  const stageRef = useRef<HTMLDivElement | null>(null);
  const screenshotImgRef = useRef<HTMLImageElement | null>(null);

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

  const latestReviewedAt = useMemo(() => {
    if (doc.reviewedAt) return doc.reviewedAt;
    const published = docTasks.filter((t) => t.status !== 'draft');
    return published.length > 0 ? published[published.length - 1]?.createdAt : undefined;
  }, [doc.reviewedAt, docTasks]);

  // Tasks visible on the currently displayed surface & viewport
  const surfaceTasks = useMemo(() => {
    if (surfaceMode === 'screenshot') {
      return docTasks.filter(
        (t) =>
          t.anchor.mode === 'screenshot' &&
          (!pastedScreenshot || t.anchor.screenshotDataUrl === pastedScreenshot)
      );
    }
    return docTasks.filter(
      (t) => t.anchor.mode === 'live' && t.anchor.viewport === viewport
    );
  }, [docTasks, surfaceMode, viewport, pastedScreenshot]);

  // Global Ctrl+V screenshot paste listener for Mentor (attaches directly to pending snip OR opens new grab!)
  useEffect(() => {
    if (!canAnnotate) return;
    const handlePaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const blob = item.getAsFile();
          if (!blob) continue;
          e.preventDefault();
          void compressImageFile(blob).then((dataUrl) => {
            setCaptureNotice(null);
            setPendingSnip((prev) => {
              if (prev && !prev.snipDataUrl) {
                return {
                  ...prev,
                  mode: 'screenshot',
                  snipDataUrl: dataUrl,
                  screenshotDataUrl: dataUrl,
                };
              }
              setPastedScreenshot(dataUrl);
              setSurfaceMode('screenshot');
              setSnipMode(true);
              setActiveTaskId(null);
              return null;
            });
          });
          break;
        }
      }
    };
    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [canAnnotate]);

  const handleToggleSnipMode = async () => {
    setCaptureNotice(null);
    if (snipMode) {
      setSnipMode(false);
      setPendingSnip(null);
      return;
    }
    setPendingSnip(null);
    setActiveTaskId(null);

    // If already viewing a captured/pasted screenshot OR local live preview, enter snip mode immediately
    if ((surfaceMode === 'screenshot' && pastedScreenshot) || doc.url?.startsWith('/')) {
      setSnipMode(true);
      return;
    }

    // Automatically capture a crisp live screenshot of the viewport before activating snip mode
    setCapturingFrame(true);
    const captured = await captureStageFrame(stageRef.current);
    setCapturingFrame(false);

    if (captured) {
      setPastedScreenshot(captured);
      setSurfaceMode('screenshot');
      setSnipMode(true);
    } else {
      // Graceful fallback if tab-share prompt was cancelled or unavailable
      setCaptureNotice(
        'Tab capture skipped — drag to mark live, or press Ctrl+V / upload a screenshot to attach an image crop.'
      );
      setSnipMode(true);
    }
  };

  const handleCaptureIntoPendingSnip = async () => {
    if (!pendingSnip) return;
    setCapturingFrame(true);
    const full = await captureStageFrame(stageRef.current);
    setCapturingFrame(false);
    if (!full) {
      setCaptureNotice('Tip: Grab with Win+Shift+S and press Ctrl+V to attach image.');
      return;
    }
    const cropped = await cropFromDataUrl(
      full,
      pendingSnip.x,
      pendingSnip.y,
      pendingSnip.width,
      pendingSnip.height
    );
    setPastedScreenshot(full);
    setSurfaceMode('screenshot');
    setPendingSnip((prev) =>
      prev
        ? {
            ...prev,
            mode: 'screenshot',
            snipDataUrl: cropped ?? full,
            screenshotDataUrl: full,
          }
        : null
    );
  };

  // Keyboard shortcuts (S for snip, Esc to cancel)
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
        void handleToggleSnipMode();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const toPct = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return { x: 0, y: 0 };
    return {
      x: Math.min(100, Math.max(0, ((e.clientX - rect.left) / rect.width) * 100)),
      y: Math.min(100, Math.max(0, ((e.clientY - rect.top) / rect.height) * 100)),
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!snipMode || !canAnnotate) return;
    if ((e.target as HTMLElement).closest('[data-snip-ui="true"]')) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setActiveTaskId(null);
    const { x, y } = toPct(e);
    setDrag({ startX: x, startY: y, currX: x, currY: y });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!drag) return;
    const { x, y } = toPct(e);
    setDrag((prev) => (prev ? { ...prev, currX: x, currY: y } : null));
  };

  const handlePointerUp = () => {
    if (!drag) return;
    const x = Math.min(drag.startX, drag.currX);
    const y = Math.min(drag.startY, drag.currY);
    const width = Math.abs(drag.currX - drag.startX);
    const height = Math.abs(drag.currY - drag.startY);
    setDrag(null);
    if (width < 2 || height < 2) return;

    const snipDataUrl =
      surfaceMode === 'screenshot'
        ? cropFromImageElement(screenshotImgRef.current, x, y, width, height)
        : undefined;

    setPendingSnip({
      x: Number(x.toFixed(2)),
      y: Number(y.toFixed(2)),
      width: Number(width.toFixed(2)),
      height: Number(height.toFixed(2)),
      mode: surfaceMode,
      snipDataUrl,
      screenshotDataUrl:
        surfaceMode === 'screenshot' ? pastedScreenshot ?? undefined : undefined,
    });
    setDraftComment('');
    setDraftPriority('Must Fix');
    setDraftDueDate(getDefaultRevisionDueDate());
  };

  const handleSubmitSnip = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingSnip || !draftComment.trim() || !onAddLinkSnip) return;
    const created = onAddLinkSnip({
      documentId: doc.id,
      documentName: doc.name,
      comment: draftComment.trim(),
      priority: draftPriority,
      dueDate: draftDueDate || getDefaultRevisionDueDate(),
      anchor: {
        kind: 'link_snip',
        viewport,
        mode: pendingSnip.mode,
        x: pendingSnip.x,
        y: pendingSnip.y,
        width: pendingSnip.width,
        height: pendingSnip.height,
        snipDataUrl: pendingSnip.snipDataUrl,
        screenshotDataUrl: pendingSnip.screenshotDataUrl,
        reviewedAt: new Date().toISOString(),
      },
    });
    setPendingSnip(null);
    setDraftComment('');
    setSnipMode(false);
    if (created) setActiveTaskId(created.id);
  };

  const handleJumpToTask = (task: LinkRevisionTask) => {
    setShowTasksModal(false);
    setSnipMode(false);
    setViewport(task.anchor.viewport);
    if (task.anchor.mode === 'screenshot' && task.anchor.screenshotDataUrl) {
      setPastedScreenshot(task.anchor.screenshotDataUrl);
      setSurfaceMode('screenshot');
    } else {
      setSurfaceMode('live');
    }
    setActiveTaskId(task.id);
  };

  const dragBox = drag
    ? {
        x: Math.min(drag.startX, drag.currX),
        y: Math.min(drag.startY, drag.currY),
        width: Math.abs(drag.currX - drag.startX),
        height: Math.abs(drag.currY - drag.startY),
      }
    : null;

  const activeTaskOnStage = surfaceTasks.find((t) => t.id === activeTaskId) ?? null;

  const viewportWidthStyle =
    surfaceMode === 'screenshot'
      ? '100%'
      : viewport === 'mobile'
      ? '375px'
      : viewport === 'tablet'
      ? '768px'
      : '100%';

  return (
    <div className="relative flex h-full min-h-0 flex-col overflow-hidden">
      {/* PSDS Browser & Annotation Toolbar */}
      <div
        className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 shrink-0"
        style={{
          backgroundColor: 'var(--ps-bg-2)',
          borderBottom: '1px solid var(--ps-border-low)',
        }}
      >
        {/* Left: Viewport Switcher + Live / Screenshot Mode */}
        <div className="flex flex-wrap items-center gap-2">
          <div role="tablist" aria-label="Responsive viewport" className="ps-view-toggle">
            {(
              [
                { id: 'desktop', label: 'Desktop', icon: Monitor },
                { id: 'tablet', label: 'Tablet', icon: Tablet },
                { id: 'mobile', label: 'Mobile', icon: Smartphone },
              ] as const
            ).map((vp) => {
              const Icon = vp.icon;
              const vpCount = docTasks.filter((t) => t.anchor.viewport === vp.id).length;
              return (
                <button
                  key={vp.id}
                  type="button"
                  role="tab"
                  aria-selected={viewport === vp.id && surfaceMode === 'live'}
                  onClick={() => {
                    setViewport(vp.id);
                    setSurfaceMode('live');
                    setPendingSnip(null);
                  }}
                  className="ps-view-toggle-opt px-2.5 text-[11px]"
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">{vp.label}</span>
                  {vpCount > 0 && (
                    <span
                      className="h-1.5 w-1.5 rounded-full"
                      style={{ backgroundColor: 'var(--ps-orange-6)' }}
                    />
                  )}
                </button>
              );
            })}
          </div>

          {pastedScreenshot && (
            <button
              type="button"
              onClick={() => {
                if (surfaceMode === 'screenshot') {
                  setSurfaceMode('live');
                  setSnipMode(false);
                  setPendingSnip(null);
                } else {
                  setSurfaceMode('screenshot');
                  setPendingSnip(null);
                }
              }}
              className={
                surfaceMode === 'screenshot'
                  ? 'ps-btn-primary h-7 px-2.5 text-[11px]'
                  : 'ps-btn-secondary h-7 px-2.5 text-[11px]'
              }
            >
              <ImagePlus className="h-3 w-3" />
              {surfaceMode === 'screenshot' ? 'Back to Live Scroll' : 'Show Snapshot'}
            </button>
          )}
        </div>

        {/* Right: Snip Review + Open New Tab + Review Tasks */}
        <div className="flex flex-wrap items-center gap-2">
          {canAnnotate && (
            <button
              type="button"
              disabled={capturingFrame}
              onClick={() => void handleToggleSnipMode()}
              className={
                snipMode
                  ? 'ps-btn-primary h-8 px-3 text-xs'
                  : 'ps-btn-stroke h-8 px-3 text-xs'
              }
              title="Capture live screenshot and snip an area to review (Shortcut: S)"
            >
              {capturingFrame ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Scissors className="h-3.5 w-3.5" />
              )}
              {capturingFrame
                ? 'Capturing...'
                : snipMode
                ? 'Snipping Active (Esc)'
                : 'Snip Review'}
            </button>
          )}

          {doc.url && (
            <a
              href={doc.url}
              target="_blank"
              rel="noreferrer"
              className="ps-btn-secondary h-8 px-2.5 text-xs"
              title="Open live URL in new tab"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Open</span>
            </a>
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

      {/* Slim Address / Paste-Hint Bar */}
      <div
        className="flex flex-wrap items-center justify-between gap-2 px-4 py-1.5 text-[11px] shrink-0"
        style={{
          backgroundColor: snipMode ? 'var(--ps-badge-blue-bg)' : 'var(--ps-utility-10)',
          borderBottom: '1px solid var(--ps-border-low)',
          color: snipMode ? 'var(--ps-badge-blue-text)' : 'var(--ps-text-muted)',
        }}
      >
        {snipMode ? (
          <>
            <span className="inline-flex items-center gap-1.5 font-semibold">
              <Crosshair className="h-3.5 w-3.5" />
              {captureNotice ??
                `Drag over any area on ${
                  surfaceMode === 'screenshot' ? 'the live snapshot' : getViewportLabel(viewport)
                } to pin review #${nextBadgeNumber}.`}
            </span>
            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setPendingSnip({
                    x: 14,
                    y: 20,
                    width: 40,
                    height: 20,
                    mode: surfaceMode,
                    screenshotDataUrl:
                      surfaceMode === 'screenshot' ? pastedScreenshot ?? undefined : undefined,
                  });
                  setDraftComment('');
                  setDraftPriority('Must Fix');
                  setDraftDueDate(getDefaultRevisionDueDate());
                }}
                className="font-semibold underline"
              >
                Quick Pin
              </button>
              <button
                type="button"
                onClick={() => {
                  setSnipMode(false);
                  setPendingSnip(null);
                  setSurfaceMode('live');
                }}
                className="font-semibold underline"
              >
                Browse &amp; Scroll Live Site
              </button>
            </div>
          </>
        ) : (
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <span className="inline-flex min-w-0 items-center gap-1.5 truncate font-mono">
              <Globe className="h-3 w-3 shrink-0" style={{ color: 'var(--ps-action-text)' }} />
              <span className="truncate">{doc.url}</span>
            </span>
            <span className="ps-badge ps-badge-neutral h-4.5 px-1.5 text-[9.5px]">
              v{doc.version ?? 1}
            </span>
            {latestReviewedAt && (
              <span className="ps-badge ps-badge-green h-4.5 px-1.5 text-[9.5px]">
                <Clock className="h-2.5 w-2.5" />
                Reviewed {formatDateTime(latestReviewedAt)}
              </span>
            )}
          </div>
        )}
        {canAnnotate && !snipMode && (
          <span className="shrink-0">
            Scroll the site freely, then click <strong>Snip Review</strong> to capture &amp; mark.
          </span>
        )}
      </div>

      {/* Responsive Browser / Screenshot Annotation Stage */}
      <div
        className="flex flex-1 items-start justify-center overflow-auto p-4 pb-12"
        style={{ backgroundColor: 'var(--ps-bg-1)' }}
        onClick={() => {
          if (!snipMode) setActiveTaskId(null);
        }}
      >
        <div
          ref={stageRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          className={`relative mx-auto rounded-[3px] bg-white shadow-xl transition-[width] duration-200 ${
            snipMode && canAnnotate ? 'cursor-crosshair select-none' : ''
          }`}
          style={{
            width: viewportWidthStyle,
            maxWidth: '100%',
            height: surfaceMode === 'screenshot' ? 'auto' : '100%',
            minHeight: surfaceMode === 'screenshot' ? '260px' : '460px',
            border:
              snipMode && canAnnotate
                ? '2px solid var(--ps-blue-5)'
                : '1px solid var(--ps-border-high)',
          }}
        >
          {surfaceMode === 'screenshot' && pastedScreenshot ? (
            <img
              ref={screenshotImgRef}
              src={pastedScreenshot}
              alt={`Screenshot of ${doc.name}`}
              className="block h-auto w-full select-none"
              draggable={false}
            />
          ) : doc.url ? (
            <iframe
              src={doc.url}
              title={doc.name}
              className="h-full w-full bg-white"
              style={{ pointerEvents: snipMode ? 'none' : 'auto' }}
            />
          ) : (
            <div className="flex h-full items-center justify-center p-8 text-xs text-slate-500">
              No URL attached.
            </div>
          )}

          {/* Windows-Style Dimmed Scrim & Cutout Layer */}
          <div className="pointer-events-none absolute inset-0 overflow-hidden">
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

          {/* Saved Numbered Highlight Boxes on this viewport / screenshot */}
          {surfaceTasks.map((task) => {
            const a = task.anchor;
            const color = getSnipColor(task);
            const isSelected = activeTaskId === task.id;
            return (
              <div
                key={task.id}
                data-snip-ui="true"
                onClick={(e) => {
                  e.stopPropagation();
                  setActiveTaskId(isSelected ? null : task.id);
                }}
                className="pointer-events-auto absolute cursor-pointer rounded-[2px] transition-all"
                style={{
                  left: `${a.x}%`,
                  top: `${a.y}%`,
                  width: `${a.width}%`,
                  height: `${a.height}%`,
                  border: `2px ${task.status === 'draft' ? 'dashed' : 'solid'} ${color}`,
                  backgroundColor: isSelected ? `${color}28` : `${color}16`,
                  boxShadow: isSelected ? `0 0 0 3px ${color}55` : 'none',
                  zIndex: isSelected ? 25 : 15,
                }}
              >
                <button
                  type="button"
                  data-snip-ui="true"
                  onClick={(e) => {
                    e.stopPropagation();
                    setActiveTaskId(isSelected ? null : task.id);
                  }}
                  className="absolute -left-3 -top-3 flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-bold text-white shadow-md transition-transform hover:scale-110"
                  style={{ backgroundColor: color, border: '2px solid #ffffff' }}
                >
                  {task.badgeNumber}
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Unclipped Centered Review Composer Overlay (always visible & scrollable) */}
      {pendingSnip && (
        <div
          data-snip-ui="true"
          onClick={() => setPendingSnip(null)}
          className="absolute inset-0 z-40 flex items-center justify-center bg-black/55 p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="animate-fade-in max-h-full w-full max-w-md overflow-y-auto rounded-[3px] p-4"
            style={{
              backgroundColor: 'var(--ps-bg-2)',
              border: '1px solid var(--ps-blue-5)',
              boxShadow: 'var(--ps-shadow-dialog)',
              color: 'var(--ps-text-high)',
            }}
          >
            <form onSubmit={handleSubmitSnip} className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    className="flex h-5 w-5 items-center justify-center rounded-full text-[10.5px] font-bold text-white"
                    style={{ backgroundColor: '#f59127' }}
                  >
                    {nextBadgeNumber}
                  </span>
                  <span className="text-xs font-semibold">
                    UI Review #{nextBadgeNumber}
                  </span>
                  <span className="ps-badge ps-badge-neutral h-5 px-1.5 text-[9.5px]">
                    {getViewportLabel(viewport)}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setPendingSnip(null)}
                  aria-label="Close UI review composer"
                  className="ps-btn-flat h-6 w-6 p-0"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>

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

              {pendingSnip.snipDataUrl ? (
                <div
                  className="overflow-hidden rounded-[2px] bg-white p-1.5"
                  style={{ border: '1px solid var(--ps-border-low)' }}
                >
                  <img
                    src={pendingSnip.snipDataUrl}
                    alt="Snipped UI area"
                    className="max-h-40 w-full object-contain"
                  />
                </div>
              ) : (
                <div
                  className="flex items-center justify-between gap-2 rounded-[2px] px-2.5 py-2 text-[11px]"
                  style={{
                    backgroundColor: 'var(--ps-utility-10)',
                    border: '1px dashed var(--ps-border-high)',
                    color: 'var(--ps-text-low)',
                  }}
                >
                  <span>No screenshot attached yet (or press Ctrl+V)</span>
                  <button
                    type="button"
                    disabled={capturingFrame}
                    onClick={() => void handleCaptureIntoPendingSnip()}
                    className="ps-btn-stroke h-6 shrink-0 px-2 text-[10.5px]"
                  >
                    <Camera className="h-3 w-3" />
                    Capture
                  </button>
                </div>
              )}

              <textarea
                autoFocus
                required
                rows={3}
                value={draftComment}
                onChange={(e) => setDraftComment(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && draftComment.trim()) {
                    e.preventDefault();
                    handleSubmitSnip(e);
                  }
                }}
                placeholder="Describe the UI/UX or layout fix needed here..."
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
                  className="ps-btn-primary h-8 px-4 text-xs"
                >
                  <Check className="h-3.5 w-3.5" />
                  Save Review #{nextBadgeNumber}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Unclipped Centered Inspector Overlay for clicked badge */}
      {activeTaskOnStage && !pendingSnip && !showTasksModal && (() => {
        const a = activeTaskOnStage.anchor;
        const color = getSnipColor(activeTaskOnStage);
        const prio = TASK_PRIORITY_STYLE[activeTaskOnStage.priority];
        const statusMeta = getRevisionStatusMeta(
          activeTaskOnStage.status,
          activeTaskOnStage.priority
        );

        return (
          <div
            data-snip-ui="true"
            onClick={() => setActiveTaskId(null)}
            className="absolute inset-0 z-30 flex items-center justify-center bg-black/45 p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="animate-fade-in max-h-full w-full max-w-sm overflow-y-auto rounded-[3px] p-4 space-y-3"
              style={{
                backgroundColor: 'var(--ps-bg-2)',
                border: `1px solid ${color}`,
                boxShadow: 'var(--ps-shadow-dialog)',
                color: 'var(--ps-text-high)',
              }}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className="flex h-5 w-5 items-center justify-center rounded-full text-[10.5px] font-bold text-white"
                    style={{ backgroundColor: color }}
                  >
                    {activeTaskOnStage.badgeNumber}
                  </span>
                  <span className={`ps-badge h-5 px-1.5 text-[9.5px] ${prio.badgeClass}`}>
                    {activeTaskOnStage.priority}
                  </span>
                  <span className={`ps-badge h-5 px-1.5 text-[9.5px] ${statusMeta.cls}`}>
                    {statusMeta.label}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTaskId(null)}
                  aria-label="Close UI review details"
                  className="ps-btn-flat h-6 w-6 p-0"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>

              {a.snipDataUrl && (
                <div
                  className="overflow-hidden rounded-[2px] bg-white p-1.5"
                  style={{ border: '1px solid var(--ps-border-low)' }}
                >
                  <img
                    src={a.snipDataUrl}
                    alt={`Snip #${activeTaskOnStage.badgeNumber}`}
                    className="max-h-40 w-full object-contain"
                  />
                </div>
              )}

              <p className="text-xs leading-relaxed whitespace-pre-wrap">
                {activeTaskOnStage.comment}
              </p>

              <div
                className="flex items-center justify-between text-[11px]"
                style={{ color: 'var(--ps-text-muted)' }}
              >
                <span>{getViewportLabel(a.viewport)}</span>
                <span>Due {formatShortDate(activeTaskOnStage.dueDate)}</span>
              </div>

              <div
                className="flex items-center justify-between gap-2 pt-2"
                style={{ borderTop: '1px solid var(--ps-border-low)' }}
              >
                <button
                  type="button"
                  onClick={() => setShowTasksModal(true)}
                  className="text-[11px] font-semibold hover:underline"
                  style={{ color: 'var(--ps-action-text)' }}
                >
                  Open Task List
                </button>
                <div className="flex items-center gap-1.5">
                  {viewerRole === 'student' && onToggleFixed && (
                    <button
                      type="button"
                      onClick={() => onToggleFixed(activeTaskOnStage.id)}
                      className={
                        activeTaskOnStage.status === 'student_fixed'
                          ? 'ps-btn-secondary h-7 px-2.5 text-[11px]'
                          : 'ps-btn-primary h-7 px-2.5 text-[11px]'
                      }
                    >
                      <CheckCircle2 className="h-3 w-3" />
                      {activeTaskOnStage.status === 'student_fixed' ? 'Fixed' : 'Mark Fixed'}
                    </button>
                  )}
                  {viewerRole === 'mentor' &&
                    onSendBackTask &&
                    activeTaskOnStage.status === 'student_fixed' && (
                      <button
                        type="button"
                        onClick={() => {
                          onSendBackTask(activeTaskOnStage.id);
                          setActiveTaskId(null);
                        }}
                        className="ps-btn-secondary h-7 px-2.5 text-[11px]"
                        style={{ color: 'var(--ps-badge-orange-text)' }}
                      >
                        <RotateCcw className="h-3 w-3" />
                        Still Needs Work
                      </button>
                    )}
                  {viewerRole === 'mentor' &&
                    onToggleResolved &&
                    activeTaskOnStage.status !== 'draft' && (
                      <button
                        type="button"
                        onClick={() => {
                          onToggleResolved(activeTaskOnStage.id);
                          setActiveTaskId(null);
                        }}
                        className="ps-btn-stroke h-7 px-2.5 text-[11px]"
                      >
                        <Check className="h-3 w-3" />
                        Approve
                      </button>
                    )}
                  {viewerRole === 'mentor' && onDeleteTask && (
                    <button
                      type="button"
                      onClick={() => {
                        onDeleteTask(activeTaskOnStage.id);
                        setActiveTaskId(null);
                      }}
                      title="Delete review"
                      aria-label={`Delete review #${activeTaskOnStage.badgeNumber}`}
                      className="ps-btn-flat h-7 w-7 p-0"
                      style={{ color: 'var(--ps-red-4)' }}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Bottom Floating Send Bar for draft snips — direct 1-click Send */}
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
            {draftTasks.length} UI {draftTasks.length === 1 ? 'review' : 'reviews'} ready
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

      {/* TASK-STYLE LIVE LINK REVIEWS MODAL */}
      {showTasksModal && (
        <div
          className="absolute inset-0 z-50 flex items-center justify-center bg-black/70 p-3 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Live link review tasks"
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
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm sm:text-base font-semibold">Live Link Revision Tasks</h3>
                  <span className="ps-badge ps-badge-neutral">{docTasks.length} active</span>
                  {draftTasks.length > 0 && viewerRole === 'mentor' && (
                    <span className="ps-badge ps-badge-orange">
                      {draftTasks.length} unsent draft
                    </span>
                  )}
                </div>
                <p className="mt-0.5 text-xs" style={{ color: 'var(--ps-text-low)' }}>
                  Sent reviews appear in Revisions and as compact pills in Comments.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowTasksModal(false)}
                aria-label="Close live link revision tasks"
                className="ps-btn-flat h-7 w-7 shrink-0 p-0"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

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
                  <p className="text-sm font-semibold">No active live-link reviews</p>
                  <p className="text-xs" style={{ color: 'var(--ps-text-low)' }}>
                    {canAnnotate
                      ? 'Toggle Snip Review on Desktop/Tablet/Mobile, or paste a screenshot with Ctrl+V to annotate.'
                      : 'No UI revision tasks on this link.'}
                  </p>
                </div>
              ) : (
                docTasks.map((task) => {
                  const prio = TASK_PRIORITY_STYLE[task.priority];
                  const statusMeta = getRevisionStatusMeta(task.status, task.priority);
                  const badgeColor = getSnipColor(task);
                  const isEditing = editingTaskId === task.id;

                  return (
                    <div key={task.id} className="ps-card relative overflow-hidden p-4 pl-5">
                      <span
                        className="absolute inset-y-0 left-0 w-1"
                        style={{ backgroundColor: prio.barColor }}
                      />
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
                        {task.anchor.snipDataUrl && (
                          <button
                            type="button"
                            onClick={() => handleJumpToTask(task)}
                            className="group relative h-20 w-full shrink-0 overflow-hidden rounded-[2px] bg-white sm:w-32"
                            style={{ border: `1px solid ${badgeColor}` }}
                          >
                            <img
                              src={task.anchor.snipDataUrl}
                              alt={`UI Snip #${task.badgeNumber}`}
                              className="h-full w-full object-contain p-0.5 transition-transform group-hover:scale-105"
                            />
                            <span
                              className="absolute left-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-bold text-white"
                              style={{ backgroundColor: badgeColor }}
                            >
                              {task.badgeNumber}
                            </span>
                          </button>
                        )}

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
                              <span className={`ps-badge h-5 px-1.5 text-[9.5px] ${prio.badgeClass}`}>
                                {task.priority}
                              </span>
                              <span className={`ps-badge h-5 px-1.5 text-[9.5px] ${statusMeta.cls}`}>
                                {statusMeta.label}
                              </span>
                              <span className="ps-badge ps-badge-neutral h-5 px-1.5 text-[9.5px]">
                                {getViewportLabel(task.anchor.viewport)}
                                {task.anchor.mode === 'screenshot' ? ' · Screenshot' : ''}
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
                            <div className="space-y-2">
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
                                  onClick={() => {
                                    if (onUpdateTask && editComment.trim()) {
                                      onUpdateTask(task.id, {
                                        comment: editComment.trim(),
                                        priority: editPriority,
                                        dueDate: editDueDate,
                                      });
                                    }
                                    setEditingTaskId(null);
                                  }}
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
                            <p className="text-xs leading-relaxed whitespace-pre-wrap">
                              {task.comment}
                            </p>
                          )}

                          {!isEditing && (
                            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                              <span className="text-[11px]" style={{ color: 'var(--ps-text-muted)' }}>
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
                                  Show Pin
                                </button>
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
                                    {task.status === 'student_fixed' ? 'Fixed' : 'Mark Fixed'}
                                  </button>
                                )}
                                {viewerRole === 'mentor' && onUpdateTask && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingTaskId(task.id);
                                      setEditComment(task.comment);
                                      setEditPriority(task.priority);
                                      setEditDueDate(task.dueDate);
                                    }}
                                    title="Edit review"
                                    aria-label={`Edit review #${task.badgeNumber}`}
                                    className="ps-btn-flat h-7 w-7 p-0"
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
                                      Approve
                                    </button>
                                  )}
                                {viewerRole === 'mentor' && onDeleteTask && (
                                  <button
                                    type="button"
                                    onClick={() => onDeleteTask(task.id)}
                                    title="Delete review"
                                    aria-label={`Delete review #${task.badgeNumber}`}
                                    className="ps-btn-flat h-7 w-7 p-0"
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
                      void handleToggleSnipMode();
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
                    Fix each highlighted UI item and redeploy your link.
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
