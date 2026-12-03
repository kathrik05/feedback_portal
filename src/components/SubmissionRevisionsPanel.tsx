import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Edit3,
  ExternalLink,
  Eye,
  HelpCircle,
  MessageSquare,
  RotateCcw,
  Scissors,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { formatDateTime, formatShortDate } from '../data/seedData';
import {
  isBlockingPriority,
  TASK_PRIORITY_OPTIONS,
  TASK_PRIORITY_RANK,
  TASK_PRIORITY_STYLE,
  type CommentMention,
  type ReviewCycleState,
  type SubmissionRevisionTask,
  type TaskPriority,
} from '../types/portal';
import {
  formatRevisionLocation,
  getRevisionOpenLabel,
  getRevisionSnipThumbnail,
  getRevisionStatusMeta,
} from '../utils/revisionHelpers';

export interface RevisionHighlightTarget {
  revisionId: string;
  nonce: number;
}

interface SubmissionRevisionsPanelProps {
  viewerRole: 'student' | 'mentor';
  mentorName?: string;
  reviewState?: ReviewCycleState;
  revisionTasks: SubmissionRevisionTask[];
  highlightTarget?: RevisionHighlightTarget | null;
  onInspectRevisionTask?: (task: SubmissionRevisionTask) => void;
  onAskAboutRevision?: (mention: CommentMention) => void;
  onToggleRevisionFixed?: (taskId: string) => void;
  onResubmitFixes?: (note?: string) => void;
  onToggleRevisionResolved?: (taskId: string) => void;
  onSendBackRevisionTask?: (taskId: string) => void;
  onUpdateRevisionTask?: (
    taskId: string,
    patch: { comment?: string; priority?: TaskPriority; dueDate?: string }
  ) => void;
  onDeleteRevisionTask?: (taskId: string) => void;
  onPublishRevisionRound?: () => void;
}

type RevisionFilter = 'all' | 'must_fix' | 'should_fix' | 'optional' | 'fixed' | 'questions';

export function SubmissionRevisionsPanel({
  viewerRole,
  mentorName = 'your mentor',
  reviewState,
  revisionTasks,
  highlightTarget = null,
  onInspectRevisionTask,
  onAskAboutRevision,
  onToggleRevisionFixed,
  onResubmitFixes,
  onToggleRevisionResolved,
  onSendBackRevisionTask,
  onUpdateRevisionTask,
  onDeleteRevisionTask,
  onPublishRevisionRound,
}: SubmissionRevisionsPanelProps) {
  const [expiredNonce, setExpiredNonce] = useState(0);
  const [imagePreviewTaskId, setImagePreviewTaskId] = useState<string | null>(null);
  const [filter, setFilter] = useState<RevisionFilter>('all');
  const [sortByPriority, setSortByPriority] = useState(false);
  const [showApprovedHistory, setShowApprovedHistory] = useState(false);

  // Inline edit state for mentor
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [editComment, setEditComment] = useState('');
  const [editPriority, setEditPriority] = useState<TaskPriority>('Must Fix');
  const [editDueDate, setEditDueDate] = useState('');

  // Student Resubmit Confirmation Modal state
  const [resubmitModalOpen, setResubmitModalOpen] = useState(false);
  const [resubmitNote, setResubmitNote] = useState('');

  const cardRefs = useRef<Map<string, HTMLDivElement>>(new Map());

  const allActiveTasks = useMemo(
    () =>
      revisionTasks.filter(
        (t) =>
          t.status !== 'resolved' &&
          (viewerRole === 'student' ? t.status !== 'draft' : true)
      ),
    [revisionTasks, viewerRole]
  );

  const resolvedTasks = useMemo(
    () =>
      revisionTasks
        .filter((t) => t.status === 'resolved')
        .sort((a, b) => a.badgeNumber - b.badgeNumber),
    [revisionTasks]
  );

  const mustFixCount = useMemo(
    () => allActiveTasks.filter((t) => t.priority === 'Must Fix').length,
    [allActiveTasks]
  );
  const shouldFixCount = useMemo(
    () => allActiveTasks.filter((t) => t.priority === 'Should Fix').length,
    [allActiveTasks]
  );
  const optionalCount = useMemo(
    () => allActiveTasks.filter((t) => t.priority === 'Optional').length,
    [allActiveTasks]
  );
  const fixedCount = useMemo(
    () => allActiveTasks.filter((t) => t.status === 'student_fixed').length,
    [allActiveTasks]
  );
  const questionCount = useMemo(
    () => allActiveTasks.filter((t) => t.hasQuestion).length,
    [allActiveTasks]
  );
  const unsentDraftCount = useMemo(
    () => revisionTasks.filter((t) => t.status === 'draft').length,
    [revisionTasks]
  );

  const openMustFixTasks = useMemo(
    () =>
      allActiveTasks.filter(
        (t) => t.status === 'open' && isBlockingPriority(t.priority)
      ),
    [allActiveTasks]
  );
  const unansweredQuestionTasks = useMemo(
    () => allActiveTasks.filter((t) => t.hasQuestion),
    [allActiveTasks]
  );

  const visibleRevisionTasks = useMemo(() => {
    const filtered = allActiveTasks.filter((t) => {
      if (filter === 'must_fix') return t.priority === 'Must Fix';
      if (filter === 'should_fix') return t.priority === 'Should Fix';
      if (filter === 'optional') return t.priority === 'Optional';
      if (filter === 'fixed') return t.status === 'student_fixed';
      if (filter === 'questions') return Boolean(t.hasQuestion);
      return true;
    });
    return [...filtered].sort((a, b) => {
      if (sortByPriority) {
        const rankDiff = TASK_PRIORITY_RANK[a.priority] - TASK_PRIORITY_RANK[b.priority];
        if (rankDiff !== 0) return rankDiff;
      }
      return a.badgeNumber - b.badgeNumber;
    });
  }, [allActiveTasks, filter, sortByPriority]);

  const activeHighlightId =
    highlightTarget && highlightTarget.nonce > expiredNonce
      ? highlightTarget.revisionId
      : null;

  const imagePreviewTask = imagePreviewTaskId
    ? allActiveTasks.find((t) => t.id === imagePreviewTaskId) ?? null
    : null;

  const handleOpenRevision = (rev: SubmissionRevisionTask) => {
    if (
      rev.anchor.kind === 'link_snip' &&
      (rev.anchor.snipDataUrl || rev.anchor.screenshotDataUrl)
    ) {
      setImagePreviewTaskId(rev.id);
      return;
    }
    onInspectRevisionTask?.(rev);
  };

  const approvedExpanded =
    showApprovedHistory ||
    (activeHighlightId !== null &&
      resolvedTasks.some((t) => t.id === activeHighlightId));

  useEffect(() => {
    if (!highlightTarget) return;
    const scrollTimer = window.setTimeout(() => {
      cardRefs.current.get(highlightTarget.revisionId)?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    }, 60);
    const clearTimer = window.setTimeout(() => {
      setExpiredNonce(highlightTarget.nonce);
    }, 2300);
    return () => {
      window.clearTimeout(scrollTimer);
      window.clearTimeout(clearTimer);
    };
  }, [highlightTarget]);

  useEffect(() => {
    if (!resubmitModalOpen && !imagePreviewTaskId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setResubmitModalOpen(false);
        setImagePreviewTaskId(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [resubmitModalOpen, imagePreviewTaskId]);

  const handleConfirmResubmit = () => {
    onResubmitFixes?.(resubmitNote);
    setResubmitNote('');
    setResubmitModalOpen(false);
  };

  // All revisions approved completion state (preserves history instead of wiping to "No revision tasks yet"!)
  if (allActiveTasks.length === 0 && resolvedTasks.length > 0) {
    return (
      <div className="space-y-3">
        <div
          className="rounded-[3px] p-4 space-y-2"
          style={{
            backgroundColor: 'var(--ps-badge-green-bg)',
            border: '1px solid var(--ps-badge-green-border)',
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CheckCircle2
                className="h-5 w-5 shrink-0"
                style={{ color: 'var(--ps-badge-green-text)' }}
              />
              <div>
                <p
                  className="text-sm font-semibold"
                  style={{ color: 'var(--ps-badge-green-text)' }}
                >
                  All revisions approved ({resolvedTasks.length}/{resolvedTasks.length})
                </p>
                <p className="text-xs" style={{ color: 'var(--ps-text-high)' }}>
                  {viewerRole === 'student'
                    ? 'Every revision item has been verified and approved. No further fixes are needed.'
                    : 'All flagged items on this submission are approved. You can move to the next student.'}
                </p>
              </div>
            </div>
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span
              className="text-[11px] font-semibold uppercase tracking-[0.07em]"
              style={{ color: 'var(--ps-text-muted)' }}
            >
              Approved Revisions ({resolvedTasks.length})
            </span>
          </div>
          {resolvedTasks.map((rev) => {
            const locationLabel = formatRevisionLocation(rev);
            return (
              <div
                key={rev.id}
                ref={(el) => {
                  if (el) cardRefs.current.set(rev.id, el);
                  else cardRefs.current.delete(rev.id);
                }}
                className={`ps-card relative overflow-hidden py-3 pl-4 pr-3.5 ${
                  activeHighlightId === rev.id ? 'ps-highlight-ring' : ''
                }`}
                style={{ borderColor: 'var(--ps-badge-green-border)' }}
              >
                <span
                  className="absolute inset-y-0 left-0 w-1"
                  style={{ backgroundColor: 'var(--ps-green-6)' }}
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                    <span
                      className="inline-flex h-4.5 min-w-4.5 items-center justify-center rounded-full px-1 font-mono text-[10px] font-bold text-white"
                      style={{ backgroundColor: '#009e52' }}
                    >
                      #{rev.badgeNumber}
                    </span>
                    <span className="ps-badge ps-badge-green h-5 px-1.5 text-[9.5px]">
                      Approved
                    </span>
                    <span
                      title={locationLabel}
                      className="ps-badge ps-badge-neutral h-5 max-w-[260px] truncate px-1.5 text-[9.5px]"
                    >
                      {locationLabel}
                    </span>
                  </div>
                  {viewerRole === 'mentor' && onToggleRevisionResolved && (
                    <button
                      type="button"
                      onClick={() => onToggleRevisionResolved(rev.id)}
                      className="ps-btn-flat h-6 px-2 text-[10.5px]"
                    >
                      <RotateCcw className="h-3 w-3" />
                      Reopen
                    </button>
                  )}
                </div>
                <p className="mt-1.5 text-xs leading-relaxed opacity-80 whitespace-pre-wrap break-words">
                  {rev.comment}
                </p>
                <p className="mt-1 text-[10.5px]" style={{ color: 'var(--ps-text-muted)' }}>
                  Approved {formatDateTime(rev.resolvedAt ?? rev.createdAt)} · {rev.createdBy}
                </p>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  if (allActiveTasks.length === 0) {
    return (
      <div
        className="rounded-[3px] border border-dashed px-5 py-10 text-center space-y-2"
        style={{ borderColor: 'var(--ps-border-high)' }}
      >
        <Scissors
          className="mx-auto h-7 w-7 opacity-60"
          style={{ color: 'var(--ps-action-text)' }}
        />
        <p className="text-sm font-semibold">No revision tasks yet</p>
        <p className="text-xs" style={{ color: 'var(--ps-text-low)' }}>
          {viewerRole === 'mentor'
            ? 'Open any PDF, Code, Live Link, or GitHub upload to flag revisions directly.'
            : 'No required fixes right now. When your mentor flags areas to update, they will appear here.'}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* Priority & Progress Summary Header (visible without scrolling!) */}
      <div
        className="rounded-[3px] p-3 space-y-2.5"
        style={{
          backgroundColor: 'var(--ps-utility-10)',
          border: '1px solid var(--ps-border-low)',
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-[0.06em]"
              style={{ color: 'var(--ps-text-high)' }}
            >
              <RotateCcw className="h-3.5 w-3.5" style={{ color: 'var(--ps-orange-6)' }} />
              {fixedCount} of {allActiveTasks.length} fixed
            </span>
            {mustFixCount > 0 ? (
              <span className="ps-badge ps-badge-red h-5 px-1.5 text-[9.5px]">
                {mustFixCount} Must Fix
              </span>
            ) : (
              <span className="ps-badge ps-badge-green h-5 px-1.5 text-[9.5px]">
                0 Must Fix
              </span>
            )}
            {shouldFixCount > 0 && (
              <span className="ps-badge ps-badge-orange h-5 px-1.5 text-[9.5px]">
                {shouldFixCount} Should Fix
              </span>
            )}
            {optionalCount > 0 && (
              <span className="ps-badge ps-badge-neutral h-5 px-1.5 text-[9.5px]">
                {optionalCount} Optional
              </span>
            )}
            {questionCount > 0 && (
              <span className="ps-badge ps-badge-blue h-5 px-1.5 text-[9.5px]">
                <HelpCircle className="h-2.5 w-2.5" />
                {questionCount} {questionCount === 1 ? 'Question' : 'Questions'}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {viewerRole === 'mentor' && unsentDraftCount > 0 && onPublishRevisionRound && (
              <button
                type="button"
                onClick={onPublishRevisionRound}
                className="ps-btn-primary h-7 px-3 text-[11px]"
              >
                <Send className="h-3 w-3" />
                Send {unsentDraftCount} Draft {unsentDraftCount === 1 ? 'Review' : 'Reviews'}
              </button>
            )}

            {viewerRole === 'student' && onResubmitFixes && (
              <button
                type="button"
                onClick={() => setResubmitModalOpen(true)}
                className="ps-btn-primary h-7 px-3 text-[11px]"
              >
                <Send className="h-3 w-3" />
                {reviewState === 'resubmitted' ? 'Resubmit Again' : 'Resubmit Fixes'}
              </button>
            )}
          </div>
        </div>

        {/* Non-blocking notice when no Must Fix items remain */}
        {mustFixCount === 0 && (shouldFixCount > 0 || optionalCount > 0) && viewerRole === 'student' && (
          <p className="text-[11px]" style={{ color: 'var(--ps-text-low)' }}>
            No mandatory fixes required — only recommended or optional suggestions below.
          </p>
        )}

        {/* Filter & Priority Sort Bar when 2+ items exist */}
        {allActiveTasks.length > 1 && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <div className="flex flex-wrap items-center gap-1">
              {(
                [
                  { id: 'all', label: `All (${allActiveTasks.length})` },
                  ...(mustFixCount > 0
                    ? [{ id: 'must_fix' as const, label: `Must Fix (${mustFixCount})` }]
                    : []),
                  ...(shouldFixCount > 0
                    ? [{ id: 'should_fix' as const, label: `Should Fix (${shouldFixCount})` }]
                    : []),
                  ...(optionalCount > 0
                    ? [{ id: 'optional' as const, label: `Optional (${optionalCount})` }]
                    : []),
                  ...(fixedCount > 0
                    ? [{ id: 'fixed' as const, label: `Marked Fixed (${fixedCount})` }]
                    : []),
                  ...(questionCount > 0
                    ? [{ id: 'questions' as const, label: `Questions (${questionCount})` }]
                    : []),
                ] as { id: RevisionFilter; label: string }[]
              ).map((tab) => {
                const active = filter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setFilter(tab.id)}
                    className="rounded-[2px] px-2 py-0.5 text-[10.5px] font-semibold transition-colors"
                    style={{
                      backgroundColor: active
                        ? 'var(--ps-action-bg)'
                        : 'var(--ps-bg-3)',
                      color: active ? '#ffffff' : 'var(--ps-text-low)',
                      border: `1px solid ${active ? 'var(--ps-action-bg)' : 'var(--ps-border-low)'}`,
                    }}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setSortByPriority((prev) => !prev)}
              className="inline-flex items-center gap-1 rounded-[2px] px-2 py-0.5 text-[10.5px] font-semibold transition-colors"
              style={{
                backgroundColor: sortByPriority
                  ? 'var(--ps-badge-blue-bg)'
                  : 'var(--ps-bg-3)',
                color: sortByPriority
                  ? 'var(--ps-badge-blue-text)'
                  : 'var(--ps-text-low)',
                border: `1px solid ${
                  sortByPriority ? 'var(--ps-badge-blue-border)' : 'var(--ps-border-low)'
                }`,
              }}
            >
              <ArrowUpDown className="h-3 w-3" />
              {sortByPriority ? 'Sorted: Priority' : 'Sort: Priority'}
            </button>
          </div>
        )}
      </div>

      {/* Filtered empty state */}
      {visibleRevisionTasks.length === 0 ? (
        <div
          className="rounded-[3px] border border-dashed px-4 py-6 text-center text-xs"
          style={{ borderColor: 'var(--ps-border-high)', color: 'var(--ps-text-muted)' }}
        >
          No items match this filter.{' '}
          <button
            type="button"
            onClick={() => setFilter('all')}
            className="font-semibold underline"
            style={{ color: 'var(--ps-action-text)' }}
          >
            Show all ({allActiveTasks.length})
          </button>
        </div>
      ) : (
        visibleRevisionTasks.map((rev) => {
          const style = TASK_PRIORITY_STYLE[rev.priority];
          const statusBadge = getRevisionStatusMeta(rev.status, rev.priority);
          const locationLabel = formatRevisionLocation(rev);
          const openLabel = getRevisionOpenLabel(rev.anchor);
          const snipThumb = getRevisionSnipThumbnail(rev.anchor);
          const codeExcerpt =
            rev.anchor.kind === 'code_line' || rev.anchor.kind === 'github_action'
              ? rev.anchor.codeExcerpt
              : undefined;
          const isEditing = editingTaskId === rev.id;

          const mentionPayload: CommentMention = {
            id: `rev-${rev.id}`,
            kind: 'revision',
            label: `#${rev.badgeNumber} · ${locationLabel}`,
            targetId: rev.id,
            documentId: rev.documentId,
          };

          const isHighlighted = activeHighlightId === rev.id;

          return (
            <div
              key={rev.id}
              ref={(el) => {
                if (el) cardRefs.current.set(rev.id, el);
                else cardRefs.current.delete(rev.id);
              }}
              className={`ps-card relative overflow-hidden py-3 pl-4 pr-3.5 ${
                isHighlighted ? 'ps-highlight-ring' : ''
              }`}
              style={{
                borderColor:
                  rev.status === 'student_fixed'
                    ? 'var(--ps-badge-blue-border)'
                    : rev.status === 'open' && isBlockingPriority(rev.priority)
                    ? 'var(--ps-badge-orange-border)'
                    : 'var(--ps-border-low)',
              }}
            >
              <span
                className="absolute inset-y-0 left-0 w-1"
                style={{ backgroundColor: style.barColor }}
              />

              <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
                {snipThumb && (
                  <button
                    type="button"
                    onClick={() => handleOpenRevision(rev)}
                    title={
                      rev.anchor.kind === 'link_snip'
                        ? 'View captured screenshot'
                        : `Inspect highlighted area in ${openLabel}`
                    }
                    className="group relative h-16 w-full shrink-0 overflow-hidden rounded-[2px] bg-white sm:w-24"
                    style={{ border: '1px solid var(--ps-border-high)' }}
                  >
                    <img
                      src={snipThumb}
                      alt={`Snip #${rev.badgeNumber}`}
                      className="h-full w-full object-contain p-0.5 transition-transform group-hover:scale-105"
                    />
                    <span
                      className="absolute left-1 top-1 flex h-4.5 w-4.5 items-center justify-center rounded-full text-[9.5px] font-bold text-white shadow"
                      style={{
                        backgroundColor:
                          rev.status === 'student_fixed' ? '#2ea0d6' : '#f59127',
                      }}
                    >
                      {rev.badgeNumber}
                    </span>
                  </button>
                )}

                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                      <span
                        className="inline-flex h-4.5 min-w-4.5 items-center justify-center rounded-full px-1 font-mono text-[10px] font-bold text-white"
                        style={{
                          backgroundColor:
                            rev.status === 'student_fixed'
                              ? '#2ea0d6'
                              : isBlockingPriority(rev.priority)
                              ? '#f59127'
                              : '#64748b',
                        }}
                      >
                        #{rev.badgeNumber}
                      </span>
                      <span className={`ps-badge h-5 px-1.5 text-[9.5px] ${statusBadge.cls}`}>
                        {statusBadge.label}
                      </span>
                      <span className={`ps-badge h-5 px-1.5 text-[9.5px] ${style.badgeClass}`}>
                        {rev.priority}
                      </span>
                      {rev.hasQuestion && (
                        <span className="ps-badge ps-badge-blue h-5 px-1.5 text-[9.5px]">
                          <HelpCircle className="h-2.5 w-2.5" />
                          {viewerRole === 'student' ? 'Waiting for Mentor' : 'Student Question'}
                        </span>
                      )}
                      <span
                        title={
                          rev.anchor.kind === 'github_action' && rev.anchor.targetPath
                            ? `${rev.anchor.targetPath}${
                                rev.anchor.startLine
                                  ? `:${rev.anchor.startLine}${
                                      rev.anchor.endLine && rev.anchor.endLine !== rev.anchor.startLine
                                        ? `-${rev.anchor.endLine}`
                                        : ''
                                    }`
                                  : ''
                              } (${rev.documentName})`
                            : locationLabel
                        }
                        className="ps-badge ps-badge-neutral h-5 max-w-[260px] truncate px-1.5 text-[9.5px]"
                      >
                        {locationLabel}
                      </span>
                    </div>

                    <span
                      className="inline-flex items-center gap-1 text-[10.5px] shrink-0"
                      style={{ color: 'var(--ps-text-muted)' }}
                    >
                      <Calendar className="h-3 w-3" />
                      Due {formatShortDate(rev.dueDate)}
                    </span>
                  </div>

                  {codeExcerpt && (
                    <button
                      type="button"
                      onClick={() => onInspectRevisionTask?.(rev)}
                      className="block w-full overflow-hidden rounded-[2px] px-2.5 py-1.5 text-left font-mono text-[10px] leading-4 transition-opacity hover:opacity-90"
                      style={{
                        backgroundColor: '#0d0f12',
                        border: '1px solid var(--ps-border-low)',
                        color: 'var(--ps-code-blue)',
                      }}
                    >
                      <pre className="line-clamp-2 whitespace-pre">{codeExcerpt}</pre>
                    </button>
                  )}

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
                          onClick={() => {
                            if (onUpdateRevisionTask && editComment.trim()) {
                              onUpdateRevisionTask(rev.id, {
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
                    <p className="text-xs font-medium leading-relaxed whitespace-pre-wrap break-words">
                      {rev.comment}
                    </p>
                  )}

                  {!isEditing && (
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                      <span className="text-[10.5px]" style={{ color: 'var(--ps-text-muted)' }}>
                        Updated {formatDateTime(rev.updatedAt ?? rev.createdAt)} · {rev.createdBy}
                      </span>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {onInspectRevisionTask && (
                          <button
                            type="button"
                            onClick={() => handleOpenRevision(rev)}
                            className="ps-btn-flat h-6 px-2 text-[10.5px]"
                            style={{ color: 'var(--ps-action-text)' }}
                          >
                            <Eye className="h-3 w-3" />
                            {rev.anchor.kind === 'link_snip' && snipThumb ? 'Image' : openLabel}
                          </button>
                        )}

                        {onAskAboutRevision && (
                          <button
                            type="button"
                            onClick={() => onAskAboutRevision(mentionPayload)}
                            className="ps-btn-flat h-6 px-2 text-[10.5px]"
                            style={{ color: 'var(--ps-text-low)' }}
                          >
                            <MessageSquare className="h-3 w-3" />
                            {viewerRole === 'student' ? 'Ask' : 'Reply'}
                          </button>
                        )}

                        {viewerRole === 'student' && onToggleRevisionFixed && (
                          <button
                            type="button"
                            onClick={() => onToggleRevisionFixed(rev.id)}
                            className={
                              rev.status === 'student_fixed'
                                ? 'ps-btn-secondary h-6 px-2 text-[10.5px]'
                                : 'ps-btn-stroke h-6 px-2 text-[10.5px]'
                            }
                          >
                            <CheckCircle2 className="h-3 w-3" />
                            {rev.status === 'student_fixed' ? 'Marked Fixed' : 'Mark Fixed'}
                          </button>
                        )}

                        {viewerRole === 'mentor' && onUpdateRevisionTask && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingTaskId(rev.id);
                              setEditComment(rev.comment);
                              setEditPriority(rev.priority);
                              setEditDueDate(rev.dueDate);
                            }}
                            title="Edit revision task"
                            aria-label={`Edit revision task #${rev.badgeNumber}`}
                            className="ps-btn-flat h-6 w-6 p-0"
                          >
                            <Edit3 className="h-3 w-3" />
                          </button>
                        )}

                        {viewerRole === 'mentor' &&
                          onSendBackRevisionTask &&
                          rev.status === 'student_fixed' && (
                            <button
                              type="button"
                              onClick={() => onSendBackRevisionTask(rev.id)}
                              className="ps-btn-secondary h-6 px-2 text-[10.5px]"
                              style={{ color: 'var(--ps-badge-orange-text)' }}
                            >
                              <RotateCcw className="h-3 w-3" />
                              Still Needs Work
                            </button>
                          )}

                        {viewerRole === 'mentor' &&
                          onToggleRevisionResolved &&
                          rev.status !== 'draft' && (
                            <button
                              type="button"
                              onClick={() => onToggleRevisionResolved(rev.id)}
                              className="ps-btn-stroke h-6 px-2 text-[10.5px]"
                            >
                              <Check className="h-3 w-3" />
                              Approve
                            </button>
                          )}

                        {viewerRole === 'mentor' && onDeleteRevisionTask && (
                          <button
                            type="button"
                            onClick={() => onDeleteRevisionTask(rev.id)}
                            title="Delete revision task"
                            aria-label={`Delete revision task #${rev.badgeNumber}`}
                            className="ps-btn-flat h-6 w-6 p-0"
                            style={{ color: 'var(--ps-red-4)' }}
                          >
                            <Trash2 className="h-3 w-3" />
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

      {/* Collapsible Approved Revisions History */}
      {resolvedTasks.length > 0 && (
        <div
          className="rounded-[3px] overflow-hidden"
          style={{
            border: '1px solid var(--ps-badge-green-border)',
            backgroundColor: 'var(--ps-utility-10)',
          }}
        >
          <button
            type="button"
            onClick={() => setShowApprovedHistory((prev) => !prev)}
            className="flex w-full items-center justify-between px-3 py-2 text-xs font-semibold"
            style={{ color: 'var(--ps-badge-green-text)' }}
          >
            <span className="inline-flex items-center gap-1.5">
              {approvedExpanded ? (
                <ChevronDown className="h-3.5 w-3.5" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5" />
              )}
              <CheckCircle2 className="h-3.5 w-3.5" />
              Approved Revisions ({resolvedTasks.length})
            </span>
            <span className="text-[10.5px] opacity-80">
              {approvedExpanded ? 'Hide' : 'Show'}
            </span>
          </button>

          {approvedExpanded && (
            <div
              className="space-y-2 p-2.5"
              style={{ borderTop: '1px solid var(--ps-border-low)' }}
            >
              {resolvedTasks.map((rev) => {
                const locationLabel = formatRevisionLocation(rev);
                return (
                  <div
                    key={rev.id}
                    ref={(el) => {
                      if (el) cardRefs.current.set(rev.id, el);
                      else cardRefs.current.delete(rev.id);
                    }}
                    className={`ps-card px-3 py-2.5 text-xs ${
                      activeHighlightId === rev.id ? 'ps-highlight-ring' : ''
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                        <span className="font-mono text-[10.5px] font-bold" style={{ color: 'var(--ps-badge-green-text)' }}>
                          #{rev.badgeNumber}
                        </span>
                        <span className="ps-badge ps-badge-green h-4.5 px-1.5 text-[9.5px]">
                          Approved
                        </span>
                        <span className="truncate text-[11px]" style={{ color: 'var(--ps-text-low)' }}>
                          {locationLabel}
                        </span>
                      </div>
                      {viewerRole === 'mentor' && onToggleRevisionResolved && (
                        <button
                          type="button"
                          onClick={() => onToggleRevisionResolved(rev.id)}
                          className="ps-btn-flat h-6 px-2 text-[10.5px]"
                        >
                          <RotateCcw className="h-3 w-3" />
                          Reopen
                        </button>
                      )}
                    </div>
                    <p className="mt-1 opacity-75 whitespace-pre-wrap break-words">{rev.comment}</p>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Student Resubmit Fixes Confirmation Modal */}
      {resubmitModalOpen && viewerRole === 'student' && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/75 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Resubmit fixes for mentor review"
          onClick={() => setResubmitModalOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="animate-fade-in flex max-h-[calc(100dvh-24px)] w-full max-w-md flex-col overflow-hidden rounded-[3px] p-5 space-y-3.5"
            style={{
              backgroundColor: 'var(--ps-bg-2)',
              border: '1px solid var(--ps-border-high)',
              boxShadow: 'var(--ps-shadow-dialog)',
            }}
          >
            <div className="flex items-start justify-between gap-2 shrink-0">
              <div>
                <h3 className="text-base font-semibold">Resubmit Fixes</h3>
                <p className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--ps-text-low)' }}>
                  <strong>{mentorName}</strong> will see your submission marked{' '}
                  <strong>Resubmitted</strong>,{' '}
                  <strong>
                    {fixedCount} of {allActiveTasks.length}
                  </strong>{' '}
                  revision {allActiveTasks.length === 1 ? 'item' : 'items'} marked Fixed, and any note you add below.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setResubmitModalOpen(false)}
                aria-label="Close resubmit dialog"
                className="ps-btn-flat h-7 w-7 shrink-0 p-0"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {openMustFixTasks.length > 0 && (
              <div
                className="flex items-start gap-2 rounded-[3px] p-3 text-xs"
                style={{
                  backgroundColor: 'var(--ps-badge-orange-bg)',
                  border: '1px solid var(--ps-badge-orange-border)',
                  color: 'var(--ps-badge-orange-text)',
                }}
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <div>
                  <p className="font-semibold">
                    {openMustFixTasks.length} Must-Fix{' '}
                    {openMustFixTasks.length === 1 ? 'item is' : 'items are'} still open
                  </p>
                  <p className="mt-0.5 opacity-90">
                    Open:{' '}
                    {openMustFixTasks.map((t) => `#${t.badgeNumber}`).join(', ')}. You can go back and finish them first, or submit what you have ready now.
                  </p>
                </div>
              </div>
            )}

            {unansweredQuestionTasks.length > 0 && (
              <div
                className="flex items-start gap-2 rounded-[3px] p-2.5 text-xs"
                style={{
                  backgroundColor: 'var(--ps-badge-blue-bg)',
                  border: '1px solid var(--ps-badge-blue-border)',
                  color: 'var(--ps-badge-blue-text)',
                }}
              >
                <HelpCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  Note: {unansweredQuestionTasks.map((t) => `#${t.badgeNumber}`).join(', ')}{' '}
                  still {unansweredQuestionTasks.length === 1 ? 'has' : 'have'} an unanswered question waiting for {mentorName}.
                </span>
              </div>
            )}

            <div className="space-y-1.5">
              <label
                htmlFor="resubmit-summary-note"
                className="block text-xs font-semibold"
              >
                What did you fix? (Optional)
              </label>
              <textarea
                id="resubmit-summary-note"
                rows={2}
                value={resubmitNote}
                onChange={(e) => setResubmitNote(e.target.value)}
                placeholder="e.g., Added rel=noopener and GitHub links to PortfolioGrid.tsx..."
                className="ps-input p-2.5 text-xs leading-relaxed"
              />
            </div>

            <div className="flex justify-end gap-2 pt-1 shrink-0">
              <button
                type="button"
                onClick={() => setResubmitModalOpen(false)}
                className="ps-btn-secondary h-9 px-4 text-xs"
              >
                Go Back
              </button>
              <button
                type="button"
                onClick={handleConfirmResubmit}
                className="ps-btn-primary h-9 px-4 text-xs"
              >
                <Send className="h-3.5 w-3.5" />
                Confirm Resubmit
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Focused Screenshot-Only Preview Modal for Live Link Revision Snips */}
      {imagePreviewTask &&
        imagePreviewTask.anchor.kind === 'link_snip' && (() => {
          const prio = TASK_PRIORITY_STYLE[imagePreviewTask.priority];
          const previewSrc =
            imagePreviewTask.anchor.snipDataUrl ??
            imagePreviewTask.anchor.screenshotDataUrl;
          const statusMeta = getRevisionStatusMeta(
            imagePreviewTask.status,
            imagePreviewTask.priority
          );

          return (
            <div
              className="fixed inset-0 z-[60] flex items-center justify-center bg-black/75 p-3 sm:p-4"
              role="dialog"
              aria-modal="true"
              aria-label={`Screenshot review #${imagePreviewTask.badgeNumber}`}
              onClick={() => setImagePreviewTaskId(null)}
            >
              <div
                onClick={(e) => e.stopPropagation()}
                className="animate-fade-in flex max-h-[calc(100dvh-24px)] w-full max-w-xl flex-col overflow-hidden rounded-[3px]"
                style={{
                  backgroundColor: 'var(--ps-bg-2)',
                  border: '1px solid var(--ps-border-high)',
                  boxShadow: 'var(--ps-shadow-dialog)',
                }}
              >
                <div
                  className="flex items-center justify-between gap-3 px-4 py-3 shrink-0"
                  style={{ borderBottom: '1px solid var(--ps-border-low)' }}
                >
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className="inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1 font-mono text-[10.5px] font-bold text-white"
                      style={{ backgroundColor: '#f59127' }}
                    >
                      #{imagePreviewTask.badgeNumber}
                    </span>
                    <span className={`ps-badge h-5 px-1.5 text-[9.5px] ${prio.badgeClass}`}>
                      {imagePreviewTask.priority}
                    </span>
                    <span className={`ps-badge h-5 px-1.5 text-[9.5px] ${statusMeta.cls}`}>
                      {statusMeta.label}
                    </span>
                    <span className="ps-badge ps-badge-neutral h-5 px-1.5 text-[9.5px]">
                      {formatRevisionLocation(imagePreviewTask)}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setImagePreviewTaskId(null)}
                    aria-label="Close image preview"
                    className="ps-btn-flat h-7 w-7 shrink-0 p-0"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto p-4 space-y-3.5">
                  {previewSrc && (
                    <div
                      className="overflow-hidden rounded-[2px] bg-white p-2"
                      style={{ border: '1px solid var(--ps-border-low)' }}
                    >
                      <img
                        src={previewSrc}
                        alt={`Revision #${imagePreviewTask.badgeNumber}`}
                        className="mx-auto max-h-[58dvh] w-full object-contain"
                      />
                    </div>
                  )}

                  <div className="space-y-1">
                    <p className="text-sm leading-relaxed whitespace-pre-wrap">
                      {imagePreviewTask.comment}
                    </p>
                    <p className="text-xs" style={{ color: 'var(--ps-text-muted)' }}>
                      Updated {formatDateTime(imagePreviewTask.createdAt)} · Due{' '}
                      {formatShortDate(imagePreviewTask.dueDate)}
                    </p>
                  </div>
                </div>

                <div
                  className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 shrink-0"
                  style={{
                    borderTop: '1px solid var(--ps-border-low)',
                    backgroundColor: 'var(--ps-utility-10)',
                  }}
                >
                  {onInspectRevisionTask ? (
                    <button
                      type="button"
                      onClick={() => {
                        const target = imagePreviewTask;
                        setImagePreviewTaskId(null);
                        onInspectRevisionTask(target);
                      }}
                      className="ps-btn-flat h-8 px-2.5 text-xs"
                      style={{ color: 'var(--ps-action-text)' }}
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      Open Live Browser
                    </button>
                  ) : (
                    <span />
                  )}

                  <div className="flex items-center gap-2">
                    {viewerRole === 'student' && onToggleRevisionFixed && (
                      <button
                        type="button"
                        onClick={() => onToggleRevisionFixed(imagePreviewTask.id)}
                        className={
                          imagePreviewTask.status === 'student_fixed'
                            ? 'ps-btn-secondary h-8 px-3.5 text-xs'
                            : 'ps-btn-primary h-8 px-3.5 text-xs'
                        }
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {imagePreviewTask.status === 'student_fixed' ? 'Marked Fixed' : 'Mark Fixed'}
                      </button>
                    )}

                    {viewerRole === 'mentor' &&
                      onSendBackRevisionTask &&
                      imagePreviewTask.status === 'student_fixed' && (
                        <button
                          type="button"
                          onClick={() => {
                            onSendBackRevisionTask(imagePreviewTask.id);
                            setImagePreviewTaskId(null);
                          }}
                          className="ps-btn-secondary h-8 px-3 text-xs"
                          style={{ color: 'var(--ps-badge-orange-text)' }}
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          Still Needs Work
                        </button>
                      )}

                    {viewerRole === 'mentor' && onDeleteRevisionTask && (
                      <button
                        type="button"
                        onClick={() => {
                          onDeleteRevisionTask(imagePreviewTask.id);
                          setImagePreviewTaskId(null);
                        }}
                        className="ps-btn-flat h-8 px-2.5 text-xs"
                        style={{ color: 'var(--ps-red-4)' }}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Delete
                      </button>
                    )}

                    {viewerRole === 'mentor' &&
                      onToggleRevisionResolved &&
                      imagePreviewTask.status !== 'draft' && (
                        <button
                          type="button"
                          onClick={() => {
                            onToggleRevisionResolved(imagePreviewTask.id);
                            setImagePreviewTaskId(null);
                          }}
                          className="ps-btn-primary h-8 px-3.5 text-xs"
                        >
                          <Check className="h-3.5 w-3.5" />
                          Approve
                        </button>
                      )}
                  </div>
                </div>
              </div>
            </div>
          );
        })()}
    </div>
  );
}
