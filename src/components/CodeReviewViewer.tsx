import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  Check,
  CheckCircle2,
  ClipboardList,
  Code2,
  Copy,
  Crosshair,
  Edit3,
  Eye,
  GitCompare,
  RotateCcw,
  Scissors,
  Send,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { formatDateTime, formatShortDate } from '../data/seedData';
import {
  TASK_PRIORITY_OPTIONS,
  TASK_PRIORITY_STYLE,
  type AttachedDocument,
  type CodeLineAnchor,
  type DocumentVersion,
  type SubmissionRevisionTask,
  type TaskPriority,
} from '../types/portal';
import { getRevisionStatusMeta } from '../utils/revisionHelpers';
import { HighlightedCodeLine } from './CodeHighlight';
import { QuickSnippetsBar } from './QuickSnippetsBar';

type CodeRevisionTask = SubmissionRevisionTask & { anchor: CodeLineAnchor };

function isCodeRevisionTask(t: SubmissionRevisionTask): t is CodeRevisionTask {
  return t.anchor.kind === 'code_line';
}

function getDefaultRevisionDueDate(): string {
  const d = new Date();
  d.setDate(d.getDate() + 2);
  return d.toISOString().slice(0, 10);
}

function getReviewColor(task: Pick<SubmissionRevisionTask, 'status' | 'priority'>): string {
  if (task.status === 'student_fixed') return '#2ea0d6';
  if (task.priority === 'Must Fix') return '#e7558b';
  if (task.priority === 'Should Fix') return '#f59127';
  return '#8a99a8';
}

function formatLineRange(startLine: number, endLine: number): string {
  return startLine === endLine ? `L${startLine}` : `L${startLine}–L${endLine}`;
}

interface DiffLine {
  kind: 'same' | 'added' | 'removed';
  oldNum?: number;
  newNum?: number;
  text: string;
}

function computeLineDiff(oldText: string, newText: string): DiffLine[] {
  const a = oldText.split('\n');
  const b = newText.split('\n');
  const m = a.length;
  const n = b.length;

  // Fallback for very large files to keep UI instant
  if (m * n > 90000) {
    const out: DiffLine[] = [];
    const maxLen = Math.max(m, n);
    for (let i = 0; i < maxLen; i += 1) {
      if (a[i] === b[i]) {
        out.push({ kind: 'same', oldNum: i + 1, newNum: i + 1, text: b[i] ?? '' });
      } else {
        if (i < m) out.push({ kind: 'removed', oldNum: i + 1, text: a[i] });
        if (i < n) out.push({ kind: 'added', newNum: i + 1, text: b[i] });
      }
    }
    return out;
  }

  const dp: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));
  for (let i = m - 1; i >= 0; i -= 1) {
    for (let j = n - 1; j >= 0; j -= 1) {
      dp[i][j] =
        a[i] === b[j]
          ? dp[i + 1][j + 1] + 1
          : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }

  const result: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      result.push({ kind: 'same', oldNum: i + 1, newNum: j + 1, text: a[i] });
      i += 1;
      j += 1;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      result.push({ kind: 'removed', oldNum: i + 1, text: a[i] });
      i += 1;
    } else {
      result.push({ kind: 'added', newNum: j + 1, text: b[j] });
      j += 1;
    }
  }
  while (i < m) {
    result.push({ kind: 'removed', oldNum: i + 1, text: a[i] });
    i += 1;
  }
  while (j < n) {
    result.push({ kind: 'added', newNum: j + 1, text: b[j] });
    j += 1;
  }
  return result;
}

export interface CodeReviewViewerProps {
  doc: AttachedDocument;
  viewerRole: 'mentor' | 'student';
  readOnlyPreview?: boolean;
  subjectName?: string;
  revisionTasks: SubmissionRevisionTask[];
  initialFocusTaskId?: string | null;
  onAddCodeReview?: (input: {
    documentId: string;
    documentName: string;
    comment: string;
    priority: TaskPriority;
    dueDate: string;
    anchor: CodeLineAnchor;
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

export function CodeReviewViewer({
  doc,
  viewerRole,
  readOnlyPreview = false,
  subjectName,
  revisionTasks,
  initialFocusTaskId = null,
  onAddCodeReview,
  onUpdateTask,
  onDeleteTask,
  onPublishRevisionRound,
  onToggleFixed,
  onToggleResolved,
  onSendBackTask,
}: CodeReviewViewerProps) {
  const canAnnotate = !readOnlyPreview && viewerRole === 'mentor' && Boolean(onAddCodeReview);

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
        textContent: doc.textContent ?? '',
        language: doc.language,
        uploadedAt: '',
      },
    ];
  }, [doc]);

  const latestVersionObj = versionList[versionList.length - 1];
  const prevVersionObj =
    versionList.length >= 2 ? versionList[versionList.length - 2] : versionList[0];
  const hasMultipleVersions = versionList.length > 1;

  const docTasks: CodeRevisionTask[] = useMemo(() => {
    const filtered = revisionTasks.filter((t): t is CodeRevisionTask => {
      if (!isCodeRevisionTask(t)) return false;
      if (t.status === 'resolved') return false;
      if (viewerRole === 'student' && t.status === 'draft') return false;
      return t.documentId === doc.id;
    });
    return [...filtered].sort((a, b) => a.badgeNumber - b.badgeNumber);
  }, [revisionTasks, doc.id, viewerRole]);

  const initialFocusTask = initialFocusTaskId
    ? docTasks.find((t) => t.id === initialFocusTaskId) ?? null
    : null;

  const [viewMode, setViewMode] = useState<'code' | 'diff'>('code');
  const [selectedVersion, setSelectedVersion] = useState<number>(() =>
    initialFocusTask
      ? initialFocusTask.anchor.documentVersion ?? 1
      : latestVersionObj.version
  );

  // Snip-style line selection mode: press button -> drag/click lines -> review modal pops
  const [selectMode, setSelectMode] = useState(false);
  const [dragAnchorLine, setDragAnchorLine] = useState<number | null>(null);
  const [selectedRange, setSelectedRange] = useState<{
    startLine: number;
    endLine: number;
  } | null>(null);
  const [composerOpen, setComposerOpen] = useState(false);
  const [draftComment, setDraftComment] = useState('');
  const [draftPriority, setDraftPriority] = useState<TaskPriority>('Must Fix');
  const [draftDueDate, setDraftDueDate] = useState(getDefaultRevisionDueDate);
  const [showSuggestionBox, setShowSuggestionBox] = useState(false);
  const [draftSuggestion, setDraftSuggestion] = useState('');

  const [activeTaskId, setActiveTaskId] = useState<string | null>(initialFocusTaskId);
  const [showTasksModal, setShowTasksModal] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [editComment, setEditComment] = useState('');
  const [editPriority, setEditPriority] = useState<TaskPriority>('Must Fix');
  const [editDueDate, setEditDueDate] = useState('');

  const lineRefs = useRef<Map<number, HTMLDivElement>>(new Map());

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT';

      if (e.key === 'Escape') {
        if (composerOpen) {
          e.preventDefault();
          setComposerOpen(false);
          setSelectedRange(null);
        } else if (showTasksModal) {
          e.preventDefault();
          setShowTasksModal(false);
        } else if (selectMode) {
          e.preventDefault();
          setSelectMode(false);
          setDragAnchorLine(null);
          setSelectedRange(null);
        } else if (activeTaskId) {
          e.preventDefault();
          setActiveTaskId(null);
        }
        return;
      }

      if (!typing && canAnnotate && viewMode === 'code' && (e.key === 's' || e.key === 'S')) {
        e.preventDefault();
        setComposerOpen(false);
        setSelectedRange(null);
        setDragAnchorLine(null);
        setActiveTaskId(null);
        setSelectMode((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [canAnnotate, viewMode, composerOpen, showTasksModal, selectMode, activeTaskId]);

  const activeVersionObj =
    versionList.find((v) => v.version === selectedVersion) ?? latestVersionObj;
  const codeLines = useMemo(
    () => (activeVersionObj.textContent ?? '// Empty file').split('\n'),
    [activeVersionObj.textContent]
  );

  const versionTasks = useMemo(
    () =>
      docTasks.filter(
        (t) => (t.anchor.documentVersion ?? 1) === activeVersionObj.version
      ),
    [docTasks, activeVersionObj.version]
  );

  const olderVersionTasks = useMemo(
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

  const diffLines = useMemo(() => {
    if (!hasMultipleVersions || viewMode !== 'diff') return [];
    return computeLineDiff(
      prevVersionObj.textContent ?? '',
      latestVersionObj.textContent ?? ''
    );
  }, [hasMultipleVersions, viewMode, prevVersionObj.textContent, latestVersionObj.textContent]);

  // Global mouseup ends line drag and opens the review modal cleanly
  useEffect(() => {
    if (dragAnchorLine === null) return;
    const handleUp = () => {
      setDragAnchorLine(null);
      setDraftComment('');
      setDraftPriority('Must Fix');
      setDraftDueDate(getDefaultRevisionDueDate());
      setShowSuggestionBox(false);
      setDraftSuggestion('');
      setComposerOpen(true);
    };
    window.addEventListener('mouseup', handleUp);
    return () => window.removeEventListener('mouseup', handleUp);
  }, [dragAnchorLine]);

  // Auto-scroll to focused code review when opened from Revisions tab
  useEffect(() => {
    if (!initialFocusTask) return;
    const timer = window.setTimeout(() => {
      lineRefs.current.get(initialFocusTask.anchor.startLine)?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    }, 100);
    return () => window.clearTimeout(timer);
  }, [initialFocusTask]);

  const handleLineMouseDown = (lineNum: number) => {
    if (!canAnnotate || !selectMode || composerOpen) return;
    setActiveTaskId(null);
    setDragAnchorLine(lineNum);
    setSelectedRange({ startLine: lineNum, endLine: lineNum });
  };

  const handleLineMouseEnter = (lineNum: number) => {
    if (dragAnchorLine === null || !canAnnotate || !selectMode) return;
    setSelectedRange({
      startLine: Math.min(dragAnchorLine, lineNum),
      endLine: Math.max(dragAnchorLine, lineNum),
    });
  };

  const handleSubmitCodeReview = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRange || !draftComment.trim() || !onAddCodeReview) return;
    const normStart = Math.max(1, Math.min(selectedRange.startLine, selectedRange.endLine));
    const normEnd = Math.min(
      codeLines.length,
      Math.max(selectedRange.startLine, selectedRange.endLine)
    );
    const excerpt = codeLines
      .slice(normStart - 1, normEnd)
      .join('\n')
      .slice(0, 420);

    const created = onAddCodeReview({
      documentId: doc.id,
      documentName: activeVersionObj.name,
      comment: draftComment.trim(),
      priority: draftPriority,
      dueDate: draftDueDate || getDefaultRevisionDueDate(),
      anchor: {
        kind: 'code_line',
        documentVersion: activeVersionObj.version,
        startLine: normStart,
        endLine: normEnd,
        codeExcerpt: excerpt,
        suggestedCode:
          showSuggestionBox && draftSuggestion.trim()
            ? draftSuggestion
            : undefined,
      },
    });
    setComposerOpen(false);
    setSelectedRange(null);
    setSelectMode(false);
    setDraftComment('');
    setShowSuggestionBox(false);
    setDraftSuggestion('');
    if (created) {
      setActiveTaskId(created.id);
    }
  };

  const handleJumpToTask = (task: CodeRevisionTask) => {
    setShowTasksModal(false);
    setViewMode('code');
    setSelectedVersion(task.anchor.documentVersion ?? 1);
    setSelectMode(false);
    setComposerOpen(false);
    setSelectedRange(null);
    setActiveTaskId(task.id);
    window.setTimeout(() => {
      lineRefs.current.get(task.anchor.startLine)?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    }, 80);
  };

  const copySnippet = (value: string, id: string) => {
    void navigator.clipboard?.writeText(value);
    setCopiedId(id);
    window.setTimeout(() => setCopiedId(null), 1500);
  };

  return (
    <div className="relative flex flex-1 h-full min-h-0 flex-col overflow-hidden">
      {/* PSDS Code Viewer Toolbar */}
      <div
        className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 shrink-0"
        style={{
          backgroundColor: 'var(--ps-bg-2)',
          borderBottom: '1px solid var(--ps-border-low)',
        }}
      >
        <div className="flex flex-wrap items-center gap-2">
          <span className="ps-badge ps-badge-blue">
            {(activeVersionObj.language || doc.language || 'CODE').toUpperCase()}
          </span>
          <span className="font-mono text-[11px]" style={{ color: 'var(--ps-text-muted)' }}>
            {codeLines.length} lines
          </span>

          {hasMultipleVersions && (
            <>
              <div
                className="mx-0.5 h-4 w-px"
                style={{ backgroundColor: 'var(--ps-border-low)' }}
              />
              <div role="tablist" aria-label="Code versions" className="ps-view-toggle">
                {versionList.map((ver) => {
                  const verCount = docTasks.filter(
                    (t) => (t.anchor.documentVersion ?? 1) === ver.version
                  ).length;
                  const active = viewMode === 'code' && selectedVersion === ver.version;
                  return (
                    <button
                      key={ver.version}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => {
                        setViewMode('code');
                        setSelectedVersion(ver.version);
                        setComposerOpen(false);
                        setSelectedRange(null);
                      }}
                      className="ps-view-toggle-opt px-2.5 text-[11px]"
                    >
                      <span>v{ver.version}</span>
                      {verCount > 0 && (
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
                  aria-selected={viewMode === 'diff'}
                  onClick={() => {
                    setViewMode('diff');
                    setSelectMode(false);
                    setComposerOpen(false);
                    setSelectedRange(null);
                  }}
                  className="ps-view-toggle-opt px-2.5 text-[11px]"
                >
                  <GitCompare className="h-3 w-3" />
                  <span>Diff</span>
                </button>
              </div>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canAnnotate && viewMode === 'code' && (
            <button
              type="button"
              onClick={() => {
                setComposerOpen(false);
                setSelectedRange(null);
                setDragAnchorLine(null);
                setActiveTaskId(null);
                setSelectMode((prev) => !prev);
              }}
              className={
                selectMode
                  ? 'ps-btn-primary h-8 px-3 text-xs'
                  : 'ps-btn-stroke h-8 px-3 text-xs'
              }
              title="Toggle line selection mode to highlight one or multiple lines (Shortcut: S)"
            >
              <Scissors className="h-3.5 w-3.5" />
              {selectMode ? 'Selecting Lines (Esc)' : 'Select Lines'}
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

      {/* Banner when viewing Latest v2 while older version has open reviews */}
      {hasMultipleVersions &&
        viewMode === 'code' &&
        selectedVersion === latestVersionObj.version &&
        olderVersionTasks.length > 0 && (
          <div
            className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-xs shrink-0"
            style={{
              backgroundColor: 'var(--ps-badge-orange-bg)',
              borderBottom: '1px solid var(--ps-badge-orange-border)',
              color: 'var(--ps-badge-orange-text)',
            }}
          >
            <span>
              Viewing latest <strong>v{latestVersionObj.version}</strong> — {olderVersionTasks.length}{' '}
              open {olderVersionTasks.length === 1 ? 'review' : 'reviews'} pinned to{' '}
              <strong>v{prevVersionObj.version}</strong>.
            </span>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setViewMode('diff')}
                className="inline-flex items-center gap-1 font-semibold underline"
              >
                <GitCompare className="h-3.5 w-3.5" />
                View Diff (v{prevVersionObj.version} → v{latestVersionObj.version})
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

      {/* Line Selection Mode Active Hint Banner */}
      {selectMode && canAnnotate && viewMode === 'code' && (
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
            {dragAnchorLine !== null && selectedRange
              ? `Selecting ${formatLineRange(selectedRange.startLine, selectedRange.endLine)} (${
                  selectedRange.endLine - selectedRange.startLine + 1
                } ${
                  selectedRange.endLine === selectedRange.startLine ? 'line' : 'lines'
                }) — release to open review #${nextBadgeNumber}.`
              : `Drag across lines (or click a line) to select code for review #${nextBadgeNumber}.`}
          </span>
          <button
            type="button"
            onClick={() => {
              setSelectMode(false);
              setDragAnchorLine(null);
              setSelectedRange(null);
              setComposerOpen(false);
            }}
            className="text-[11px] font-semibold underline shrink-0"
          >
            Exit Selection
          </button>
        </div>
      )}

      {/* Main Code or Diff Body */}
      {viewMode === 'diff' && hasMultipleVersions ? (
        <div
          className="min-h-0 flex-1 overflow-auto py-3 font-mono text-xs leading-6"
          style={{ backgroundColor: '#0d0f12', color: 'var(--ps-code-white)' }}
        >
          <div
            className="mb-2 flex items-center justify-between px-4 pb-2 text-[11px]"
            style={{
              borderBottom: '1px solid var(--ps-border-low)',
              color: 'var(--ps-code-gray)',
            }}
          >
            <span>
              Comparing v{prevVersionObj.version} ({prevVersionObj.name}) → v{latestVersionObj.version}{' '}
              ({latestVersionObj.name})
            </span>
            <div className="flex items-center gap-3">
              <span style={{ color: '#e7558b' }}>
                -{diffLines.filter((l) => l.kind === 'removed').length} removed
              </span>
              <span style={{ color: '#009e52' }}>
                +{diffLines.filter((l) => l.kind === 'added').length} added
              </span>
            </div>
          </div>

          {diffLines.map((dl, idx) => (
            <div
              key={idx}
              className="flex px-3"
              style={{
                backgroundColor:
                  dl.kind === 'added'
                    ? 'rgba(0, 158, 82, 0.16)'
                    : dl.kind === 'removed'
                    ? 'rgba(210, 28, 9, 0.18)'
                    : 'transparent',
              }}
            >
              <span
                className="w-9 shrink-0 select-none text-right pr-2 text-[11px]"
                style={{ color: 'var(--ps-code-gray)' }}
              >
                {dl.oldNum ?? ''}
              </span>
              <span
                className="w-9 shrink-0 select-none text-right pr-2 text-[11px]"
                style={{ color: 'var(--ps-code-gray)' }}
              >
                {dl.newNum ?? ''}
              </span>
              <span
                className="w-5 shrink-0 select-none font-bold"
                style={{
                  color:
                    dl.kind === 'added'
                      ? '#4ad88a'
                      : dl.kind === 'removed'
                      ? '#ff6b6b'
                      : 'var(--ps-code-gray)',
                }}
              >
                {dl.kind === 'added' ? '+' : dl.kind === 'removed' ? '-' : ' '}
              </span>
              <pre className="flex-1 whitespace-pre">{dl.text || ' '}</pre>
            </div>
          ))}
        </div>
      ) : (
        <div
          className={`min-h-0 flex-1 overflow-auto py-3 font-mono text-xs leading-6 ${
            selectMode && canAnnotate ? 'select-none cursor-crosshair' : 'select-text'
          }`}
          style={{ backgroundColor: '#0d0f12', color: 'var(--ps-code-white)' }}
        >
          {codeLines.map((line, idx) => {
            const lineNum = idx + 1;
            const isSelected =
              selectedRange !== null &&
              lineNum >= selectedRange.startLine &&
              lineNum <= selectedRange.endLine;

            const coveringTasks = versionTasks.filter(
              (t) => lineNum >= t.anchor.startLine && lineNum <= t.anchor.endLine
            );
            const startingTasks = versionTasks.filter(
              (t) => t.anchor.startLine === lineNum
            );
            const endingActiveTasks = versionTasks.filter(
              (t) => t.anchor.endLine === lineNum && activeTaskId === t.id
            );
            const primaryCover = coveringTasks[0];
            const coverColor = primaryCover ? getReviewColor(primaryCover) : undefined;

            return (
              <React.Fragment key={lineNum}>
                <div
                  ref={(el) => {
                    if (el) lineRefs.current.set(lineNum, el);
                    else lineRefs.current.delete(lineNum);
                  }}
                  onMouseDown={(e) => {
                    if (!selectMode || !canAnnotate || composerOpen) return;
                    e.preventDefault();
                    handleLineMouseDown(lineNum);
                  }}
                  onMouseEnter={() => handleLineMouseEnter(lineNum)}
                  className={`group relative flex items-start px-3 transition-colors ${
                    selectMode && canAnnotate
                      ? 'hover:bg-[#2ea0d6]/15'
                      : 'hover:bg-white/[0.04]'
                  }`}
                  style={{
                    backgroundColor: isSelected
                      ? 'rgba(46, 160, 214, 0.24)'
                      : coverColor
                      ? `${coverColor}18`
                      : undefined,
                    borderLeft: isSelected
                      ? '3px solid #2ea0d6'
                      : coverColor
                      ? `3px solid ${coverColor}`
                      : '3px solid transparent',
                  }}
                >
                  {/* Line Number Gutter */}
                  <span
                    className="mr-3 flex w-10 shrink-0 select-none items-center justify-end text-right text-[11px]"
                    style={{ color: isSelected ? '#2ea0d6' : 'var(--ps-code-gray)' }}
                  >
                    {lineNum}
                  </span>

                  {/* Code Text */}
                  <pre className="flex-1 whitespace-pre overflow-x-visible">
                    <HighlightedCodeLine line={line} />
                  </pre>

                  {/* Live Dragging Range Tag on Start Line */}
                  {dragAnchorLine !== null &&
                    selectedRange &&
                    selectedRange.startLine === lineNum && (
                      <span
                        className="ml-2 inline-flex shrink-0 items-center gap-1 rounded-[2px] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-white"
                        style={{ backgroundColor: '#0074ab' }}
                      >
                        <Scissors className="h-2.5 w-2.5" /> #{nextBadgeNumber} ·{' '}
                        {formatLineRange(selectedRange.startLine, selectedRange.endLine)} · Release
                      </span>
                    )}

                  {/* Numbered Review Badges anchored on startLine */}
                  {startingTasks.length > 0 && dragAnchorLine === null && (
                    <div className="ml-2 flex shrink-0 items-center gap-1 py-0.5">
                      {startingTasks.map((t) => {
                        const c = getReviewColor(t);
                        const isOpen = activeTaskId === t.id;
                        return (
                          <button
                            key={t.id}
                            type="button"
                            onMouseDown={(e) => e.stopPropagation()}
                            onClick={() => setActiveTaskId(isOpen ? null : t.id)}
                            title={`Review #${t.badgeNumber}: ${t.comment}`}
                            className="flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 font-sans text-[10px] font-bold text-white shadow transition-transform hover:scale-110"
                            style={{
                              backgroundColor: c,
                              outline: isOpen ? '2px solid #ffffff' : 'none',
                            }}
                          >
                            #{t.badgeNumber}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Expanded Active Code Review Card beneath its endLine */}
                {endingActiveTasks.map((task) => {
                  const color = getReviewColor(task);
                  const prio = TASK_PRIORITY_STYLE[task.priority];
                  const statusMeta = getRevisionStatusMeta(task.status, task.priority);

                  return (
                    <div
                      key={task.id}
                      className="mx-4 my-2.5 animate-fade-in rounded-[3px] p-4 font-sans space-y-2.5"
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
                            {task.badgeNumber}
                          </span>
                          <span className="ps-badge ps-badge-blue h-5 px-1.5 text-[9.5px]">
                            {formatLineRange(task.anchor.startLine, task.anchor.endLine)}
                          </span>
                          <span className={`ps-badge h-5 px-1.5 text-[9.5px] ${prio.badgeClass}`}>
                            {task.priority}
                          </span>
                          <span className={`ps-badge h-5 px-1.5 text-[9.5px] ${statusMeta.cls}`}>
                            {statusMeta.label}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setActiveTaskId(null)}
                          className="ps-btn-flat h-6 w-6 p-0"
                          aria-label="Close review card"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      <p className="text-xs leading-relaxed whitespace-pre-wrap">
                        {task.comment}
                      </p>

                      {task.anchor.suggestedCode && (
                        <div
                          className="overflow-hidden rounded-[2px]"
                          style={{
                            backgroundColor: '#0d0f12',
                            border: '1px solid var(--ps-badge-green-border)',
                          }}
                        >
                          <div
                            className="flex items-center justify-between px-3 py-1.5 text-[10.5px]"
                            style={{
                              backgroundColor: 'var(--ps-badge-green-bg)',
                              color: 'var(--ps-badge-green-text)',
                            }}
                          >
                            <span className="font-semibold">Suggested Fix</span>
                            <button
                              type="button"
                              onClick={() =>
                                copySnippet(task.anchor.suggestedCode ?? '', `sug-${task.id}`)
                              }
                              className="inline-flex items-center gap-1 font-semibold hover:underline"
                            >
                              {copiedId === `sug-${task.id}` ? (
                                <>
                                  <Check className="h-3 w-3" /> Copied
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3 w-3" /> Copy
                                </>
                              )}
                            </button>
                          </div>
                          <pre
                            className="overflow-x-auto p-3 font-mono text-[11px] leading-5"
                            style={{ color: 'var(--ps-code-green)' }}
                          >
                            {task.anchor.suggestedCode}
                          </pre>
                        </div>
                      )}

                      <div
                        className="flex flex-wrap items-center justify-between gap-2 pt-2 text-[11px]"
                        style={{
                          borderTop: '1px solid var(--ps-border-low)',
                          color: 'var(--ps-text-muted)',
                        }}
                      >
                        <span>
                          Updated {formatDateTime(task.createdAt)} · Due{' '}
                          {formatShortDate(task.dueDate)}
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

                          {viewerRole === 'mentor' &&
                            onSendBackTask &&
                            task.status === 'student_fixed' && (
                              <button
                                type="button"
                                onClick={() => {
                                  onSendBackTask(task.id);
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
                            task.status !== 'draft' && (
                              <button
                                type="button"
                                onClick={() => {
                                  onToggleResolved(task.id);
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
                                onDeleteTask(task.id);
                                setActiveTaskId(null);
                              }}
                              className="ps-btn-flat h-7 w-7 p-0"
                              style={{ color: 'var(--ps-red-4)' }}
                              title="Delete review"
                              aria-label={`Delete review #${task.badgeNumber}`}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </React.Fragment>
            );
          })}
        </div>
      )}

      {/* Centered Code Review Modal (pops after selecting lines in Select Lines mode) */}
      {canAnnotate && composerOpen && selectedRange && (() => {
        const normStart = Math.max(1, Math.min(selectedRange.startLine, selectedRange.endLine));
        const normEnd = Math.min(
          codeLines.length,
          Math.max(selectedRange.startLine, selectedRange.endLine)
        );
        const previewLines = codeLines.slice(normStart - 1, normEnd);

        return (
          <div
            onClick={() => {
              setComposerOpen(false);
              setSelectedRange(null);
            }}
            role="dialog"
            aria-modal="true"
            aria-label={`Code Review #${nextBadgeNumber}`}
            className="absolute inset-0 z-40 flex items-center justify-center bg-black/60 p-3 sm:p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="animate-fade-in flex max-h-[88%] w-full max-w-lg flex-col overflow-hidden rounded-[3px]"
              style={{
                backgroundColor: 'var(--ps-bg-2)',
                border: '1px solid var(--ps-blue-5)',
                boxShadow: 'var(--ps-shadow-dialog)',
                color: 'var(--ps-text-high)',
              }}
            >
              <div
                className="flex items-center justify-between gap-2 px-4 py-3 shrink-0"
                style={{ borderBottom: '1px solid var(--ps-border-low)' }}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className="flex h-5 w-5 items-center justify-center rounded-full text-[10.5px] font-bold text-white"
                    style={{ backgroundColor: '#f59127' }}
                  >
                    {nextBadgeNumber}
                  </span>
                  <span className="text-xs font-semibold">
                    Code Review #{nextBadgeNumber}
                  </span>
                  <span className="ps-badge ps-badge-blue h-5 px-1.5 text-[9.5px]">
                    {formatLineRange(normStart, normEnd)}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setComposerOpen(false);
                    setSelectedRange(null);
                  }}
                  className="ps-btn-flat h-6 w-6 p-0"
                  aria-label="Cancel review"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>

              <form
                onSubmit={handleSubmitCodeReview}
                className="flex-1 overflow-y-auto p-4 space-y-3"
              >
                {/* Selected Code Preview + Quick Range Fine-Tune */}
                <div
                  className="overflow-hidden rounded-[2px]"
                  style={{
                    backgroundColor: '#0d0f12',
                    border: '1px solid var(--ps-border-low)',
                  }}
                >
                  <div
                    className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 text-[10.5px]"
                    style={{
                      backgroundColor: 'rgba(255,255,255,0.04)',
                      borderBottom: '1px solid var(--ps-border-low)',
                      color: 'var(--ps-code-gray)',
                    }}
                  >
                    <span className="font-mono font-semibold">
                      Selected ({previewLines.length}{' '}
                      {previewLines.length === 1 ? 'line' : 'lines'})
                    </span>
                    <div className="flex items-center gap-1.5">
                      <label className="inline-flex items-center gap-1">
                        <span>From</span>
                        <input
                          type="number"
                          min={1}
                          max={codeLines.length}
                          value={selectedRange.startLine}
                          onChange={(e) => {
                            const val = Math.min(
                              codeLines.length,
                              Math.max(1, Number(e.target.value) || 1)
                            );
                            setSelectedRange((prev) =>
                              prev ? { ...prev, startLine: val } : { startLine: val, endLine: val }
                            );
                          }}
                          className="ps-input h-6 w-14 px-1.5 font-mono text-[11px]"
                        />
                      </label>
                      <label className="inline-flex items-center gap-1">
                        <span>To</span>
                        <input
                          type="number"
                          min={1}
                          max={codeLines.length}
                          value={selectedRange.endLine}
                          onChange={(e) => {
                            const val = Math.min(
                              codeLines.length,
                              Math.max(1, Number(e.target.value) || 1)
                            );
                            setSelectedRange((prev) =>
                              prev ? { ...prev, endLine: val } : { startLine: val, endLine: val }
                            );
                          }}
                          className="ps-input h-6 w-14 px-1.5 font-mono text-[11px]"
                        />
                      </label>
                    </div>
                  </div>
                  <div className="max-h-28 overflow-auto py-1.5 font-mono text-[11px] leading-5">
                    {previewLines.map((line, idx) => (
                      <div key={normStart + idx} className="flex px-2.5">
                        <span
                          className="mr-2.5 w-7 shrink-0 select-none text-right"
                          style={{ color: 'var(--ps-code-gray)' }}
                        >
                          {normStart + idx}
                        </span>
                        <pre className="whitespace-pre">
                          <HighlightedCodeLine line={line} />
                        </pre>
                      </div>
                    ))}
                  </div>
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

                <textarea
                  autoFocus
                  required
                  rows={3}
                  value={draftComment}
                  onChange={(e) => setDraftComment(e.target.value)}
                  onKeyDown={(e) => {
                    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && draftComment.trim()) {
                      e.preventDefault();
                      handleSubmitCodeReview(e);
                    }
                  }}
                  placeholder="Explain the issue on these lines and what the student should fix..."
                  className="ps-input p-2.5 text-xs leading-relaxed"
                />

                {/* Optional Suggested Code Fix */}
                <div>
                  <button
                    type="button"
                    onClick={() => {
                      if (!showSuggestionBox && !draftSuggestion) {
                        setDraftSuggestion(previewLines.join('\n'));
                      }
                      setShowSuggestionBox((prev) => !prev);
                    }}
                    className="inline-flex items-center gap-1.5 text-[11px] font-semibold hover:underline"
                    style={{ color: 'var(--ps-action-text)' }}
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    {showSuggestionBox ? 'Hide Suggested Fix' : '+ Suggest Code Fix (Optional)'}
                  </button>

                  {showSuggestionBox && (
                    <textarea
                      rows={4}
                      value={draftSuggestion}
                      onChange={(e) => setDraftSuggestion(e.target.value)}
                      placeholder="Write suggested replacement code..."
                      className="ps-input mt-2 p-2.5 font-mono text-xs leading-5"
                    />
                  )}
                </div>

                <div className="flex flex-wrap items-end justify-between gap-3 pt-1">
                  <div className="flex flex-wrap items-center gap-2">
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
                        className="ps-input h-8 w-32 px-2 text-xs"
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
                        className="ps-input h-8 w-36 px-2 text-xs"
                      />
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setComposerOpen(false);
                        setSelectedRange(null);
                      }}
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
                </div>
              </form>
            </div>
          </div>
        );
      })()}

      {/* Floating bottom bar when mentor has draft code reviews ready — 1-click Send without extra modal */}
      {canAnnotate && draftTasks.length > 0 && !composerOpen && !showTasksModal && (
        <div
          className="animate-fade-in absolute bottom-4 right-5 z-30 flex items-center gap-2 rounded-[3px] px-3.5 py-2"
          style={{
            backgroundColor: 'var(--ps-bg-2)',
            border: '1px solid var(--ps-blue-5)',
            boxShadow: 'var(--ps-shadow-dialog)',
          }}
        >
          <span className="text-xs font-semibold">
            {draftTasks.length} code {draftTasks.length === 1 ? 'review' : 'reviews'} ready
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

      {/* TASK-STYLE CODE REVIEWS MODAL */}
      {showTasksModal && (
        <div
          className="absolute inset-0 z-50 flex items-center justify-center bg-black/70 p-3 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Code review tasks"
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
                  <h3 className="text-sm sm:text-base font-semibold">Code Revision Tasks</h3>
                  <span className="ps-badge ps-badge-neutral">{docTasks.length} active</span>
                  {draftTasks.length > 0 && viewerRole === 'mentor' && (
                    <span className="ps-badge ps-badge-orange">
                      {draftTasks.length} unsent draft
                    </span>
                  )}
                </div>
                <p className="mt-0.5 text-xs" style={{ color: 'var(--ps-text-low)' }}>
                  {viewerRole === 'mentor'
                    ? 'Sent code reviews appear in the student’s Revisions tab and as compact pills in Comments.'
                    : 'Click any item to jump straight to the highlighted lines.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowTasksModal(false)}
                className="ps-btn-flat h-7 w-7 shrink-0 p-0"
                aria-label="Close code reviews"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-2.5 overflow-y-auto px-4 py-3.5 sm:px-5">
              {docTasks.length === 0 ? (
                <div
                  className="rounded-[3px] border border-dashed px-6 py-10 text-center space-y-2"
                  style={{ borderColor: 'var(--ps-border-high)' }}
                >
                  <Code2
                    className="mx-auto h-7 w-7"
                    style={{ color: 'var(--ps-action-text)' }}
                  />
                  <p className="text-sm font-semibold">No active code reviews</p>
                  <p className="text-xs" style={{ color: 'var(--ps-text-low)' }}>
                    {canAnnotate
                      ? 'Click or drag across line numbers in the code viewer to leave targeted line feedback.'
                      : 'No line-level revision tasks on this file.'}
                  </p>
                </div>
              ) : (
                docTasks.map((task) => {
                  const prio = TASK_PRIORITY_STYLE[task.priority];
                  const statusMeta = getRevisionStatusMeta(task.status, task.priority);
                  const badgeColor = getReviewColor(task);
                  const isEditing = editingTaskId === task.id;

                  return (
                    <div key={task.id} className="ps-card relative overflow-hidden p-4 pl-5 space-y-2">
                      <span
                        className="absolute inset-y-0 left-0 w-1"
                        style={{ backgroundColor: prio.barColor }}
                      />

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className="flex h-5 w-5 items-center justify-center rounded-full text-[10.5px] font-bold text-white"
                            style={{ backgroundColor: badgeColor }}
                          >
                            {task.badgeNumber}
                          </span>
                          <span className={`ps-badge h-5 px-1.5 text-[9.5px] ${prio.badgeClass}`}>
                            {task.priority}
                          </span>
                          <span className={`ps-badge h-5 px-1.5 text-[9.5px] ${statusMeta.cls}`}>
                            {statusMeta.label}
                          </span>
                          <span className="ps-badge ps-badge-neutral h-5 px-1.5 text-[9.5px]">
                            {task.documentName}
                            {hasMultipleVersions ? ` · v${task.anchor.documentVersion ?? 1}` : ''} ·{' '}
                            {formatLineRange(task.anchor.startLine, task.anchor.endLine)}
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

                      {task.anchor.codeExcerpt && (
                        <button
                          type="button"
                          onClick={() => handleJumpToTask(task)}
                          className="block w-full overflow-hidden rounded-[2px] p-2.5 text-left font-mono text-[10.5px] leading-4 transition-opacity hover:opacity-90"
                          style={{
                            backgroundColor: '#0d0f12',
                            border: '1px solid var(--ps-border-low)',
                            color: 'var(--ps-code-blue)',
                          }}
                        >
                          <pre className="line-clamp-3 whitespace-pre">
                            {task.anchor.codeExcerpt}
                          </pre>
                        </button>
                      )}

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
                        <p className="text-xs leading-relaxed whitespace-pre-wrap">{task.comment}</p>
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
                              Jump to Lines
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
                                  Approve
                                </button>
                              )}

                            {viewerRole === 'mentor' && onDeleteTask && (
                              <button
                                type="button"
                                onClick={() => onDeleteTask(task.id)}
                                className="ps-btn-flat h-7 w-7 p-0"
                                style={{ color: 'var(--ps-red-4)' }}
                                title="Delete review"
                                aria-label={`Delete review #${task.badgeNumber}`}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      )}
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
                    onClick={() => setShowTasksModal(false)}
                    className="ps-btn-secondary h-8 px-3 text-xs"
                  >
                    Back to Code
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
                    Fix highlighted lines, replace your code file, mark fixed, and resubmit.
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
