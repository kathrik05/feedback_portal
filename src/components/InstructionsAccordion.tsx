import { useEffect, useRef, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Code2,
  FileText,
  GitBranch,
  Layers,
  Link2,
  Paperclip,
  Upload,
  UserCheck,
} from 'lucide-react';
import { formatShortDate } from '../data/seedData';
import {
  TASK_FORMAT_META,
  type AssignmentBrief,
  type AttachedDocument,
  type TaskFormatType,
} from '../types/portal';
import { AttachmentComposer } from './AttachmentComposer';
import { DocumentTileGrid } from './DocumentTileGrid';

function TaskFormatIcon({ format }: { format: TaskFormatType }) {
  if (format === 'github') return <GitBranch className="h-3 w-3" />;
  if (format === 'code') return <Code2 className="h-3 w-3" />;
  if (format === 'link') return <Link2 className="h-3 w-3" />;
  if (format === 'file') return <FileText className="h-3 w-3" />;
  return <Layers className="h-3 w-3" />;
}

export interface InstructionFocusTarget {
  segment: 'brief' | 'tasks' | 'criteria';
  itemId?: string;
  nonce: number;
}

interface InstructionsAccordionProps {
  assignment: AssignmentBrief;
  activeDocs?: AttachedDocument[];
  focusTarget?: InstructionFocusTarget | null;
  maxHeightClass?: string;
  canManageAttachments?: boolean;
  onAddAttachments?: (docs: AttachedDocument[]) => void;
  onDeleteAttachment?: (docId: string) => void;
}

type SegmentKey = 'brief' | 'tasks' | 'criteria';

export function InstructionsAccordion({
  assignment,
  activeDocs = [],
  focusTarget = null,
  maxHeightClass = 'max-h-[620px]',
  canManageAttachments = false,
  onAddAttachments,
  onDeleteAttachment,
}: InstructionsAccordionProps) {
  const [manualSelection, setManualSelection] = useState<{
    seg: SegmentKey;
    nonce: number;
  } | null>(null);
  const [expiredFocusNonce, setExpiredFocusNonce] = useState(0);
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const itemRefs = useRef<Map<string, HTMLElement>>(new Map());
  const mentorAttachments = assignment.attachments ?? [];

  const activeSegment: SegmentKey =
    focusTarget && (!manualSelection || focusTarget.nonce >= manualSelection.nonce)
      ? focusTarget.segment
      : manualSelection?.seg ?? 'brief';

  const activeHighlight =
    focusTarget && focusTarget.nonce > expiredFocusNonce ? focusTarget : null;

  useEffect(() => {
    if (!focusTarget) return;
    const key =
      focusTarget.segment === 'brief'
        ? 'brief'
        : `${focusTarget.segment}:${focusTarget.itemId ?? ''}`;
    const scrollTimer = window.setTimeout(() => {
      const el = itemRefs.current.get(key);
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 60);
    const clearTimer = window.setTimeout(() => {
      setExpiredFocusNonce(focusTarget.nonce);
    }, 2300);
    return () => {
      window.clearTimeout(scrollTimer);
      window.clearTimeout(clearTimer);
    };
  }, [focusTarget]);

  const registerRef = (key: string) => (el: HTMLElement | null) => {
    if (el) itemRefs.current.set(key, el);
    else itemRefs.current.delete(key);
  };

  const totalCriteriaMarks = assignment.evaluationCriteria.reduce(
    (sum, c) => sum + c.maxMarks,
    0
  );

  const segments: { id: SegmentKey; label: string; icon: typeof FileText }[] = [
    { id: 'brief', label: 'Brief', icon: FileText },
    { id: 'tasks', label: `Tasks (${assignment.tasks.length})`, icon: Layers },
    { id: 'criteria', label: `Criteria (${totalCriteriaMarks}p)`, icon: ClipboardCheck },
  ];

  return (
    <section className="ps-surface flex flex-1 min-h-0 flex-col overflow-hidden">
      {/* Static Header + PSDS Segmented Control Switch */}
      <div
        className="space-y-2.5 px-4 pt-3.5 pb-3 sm:px-5 shrink-0"
        style={{ borderBottom: '1px solid var(--ps-border-low)' }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold">Instructions</h2>
          <span className="ps-badge ps-badge-neutral">{assignment.tasks.length} Tasks</span>
        </div>

        {/* PSDS Segmented Control (View Toggle) */}
        <div
          role="tablist"
          aria-label="Assignment instruction sections"
          className="ps-view-toggle w-full"
        >
          {segments.map((seg) => {
            const Icon = seg.icon;
            return (
              <button
                key={seg.id}
                type="button"
                role="tab"
                aria-selected={activeSegment === seg.id}
                onClick={() => setManualSelection({ seg: seg.id, nonce: Date.now() })}
                className="ps-view-toggle-opt flex-1 px-2 text-[11px] whitespace-nowrap"
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span>{seg.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Scrollable Segment Content */}
      <div className={`${maxHeightClass} flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 lg:max-h-none`}>
        {activeSegment === 'brief' && (
          <div
            ref={registerRef('brief')}
            className={`animate-fade-in space-y-3 rounded-[3px] p-1 transition-colors ${
              activeHighlight?.segment === 'brief' ? 'ps-highlight-ring border p-3' : ''
            }`}
          >
            <div
              className="space-y-2 pb-3"
              style={{ borderBottom: '1px solid var(--ps-border-low)' }}
            >
              <h3 className="text-base font-semibold leading-snug">{assignment.title}</h3>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs">
                <span className="ps-badge ps-badge-neutral">{assignment.code}</span>
                <span style={{ color: 'var(--ps-text-low)' }}>
                  {assignment.courseName} ·{' '}
                  <strong style={{ color: 'var(--ps-action-text)' }}>
                    {assignment.subjectName}
                  </strong>
                </span>
                <span
                  className="inline-flex items-center gap-1"
                  style={{ color: 'var(--ps-text-muted)' }}
                >
                  <Calendar className="h-3.5 w-3.5" />
                  Due {formatShortDate(assignment.dueDate)}
                </span>
                <span
                  className="inline-flex items-center gap-1"
                  style={{ color: 'var(--ps-text-low)' }}
                >
                  <UserCheck className="h-3.5 w-3.5" style={{ color: 'var(--ps-action-text)' }} />
                  Assigned by{' '}
                  <strong style={{ color: 'var(--ps-text-high)' }}>{assignment.mentorName}</strong>
                </span>
              </div>
            </div>

            <p
              className="text-sm leading-relaxed whitespace-pre-line"
              style={{ color: 'var(--ps-text-low)' }}
            >
              {assignment.instructions}
            </p>

            {/* Mentor Reference Attachments shown inside Brief */}
            {(canManageAttachments || mentorAttachments.length > 0) && (
              <div
                className="space-y-3 pt-4"
                style={{ borderTop: '1px solid var(--ps-border-low)' }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span
                    className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.08em]"
                    style={{ color: 'var(--ps-text-muted)' }}
                  >
                    <Paperclip className="h-3.5 w-3.5" />
                    Attachments ({mentorAttachments.length})
                  </span>
                  {canManageAttachments && onAddAttachments && (
                    <button
                      type="button"
                      onClick={() => setUploadModalOpen(true)}
                      className="ps-btn-stroke h-7 px-2.5 text-[11px]"
                    >
                      <Upload className="h-3 w-3" />
                      Upload
                    </button>
                  )}
                </div>

                {mentorAttachments.length > 0 ? (
                  <DocumentTileGrid
                    documents={mentorAttachments}
                    viewerRole="student"
                    readOnlyPreview
                    columns={2}
                    onDetach={canManageAttachments ? onDeleteAttachment : undefined}
                  />
                ) : (
                  <p className="text-xs" style={{ color: 'var(--ps-text-muted)' }}>
                    No attachments yet. Upload starter files, specs, repos, or reference links for students.
                  </p>
                )}
              </div>
            )}
          </div>
        )}

        {activeSegment === 'tasks' && (
          <div className="space-y-2.5 animate-fade-in">
            {assignment.tasks.length === 0 ? (
              <p className="py-6 text-center text-xs" style={{ color: 'var(--ps-text-muted)' }}>
                No tasks defined for this assignment.
              </p>
            ) : (
              assignment.tasks.map((task, idx) => {
                const taskDocs = activeDocs.filter((d) => d.taskId === task.id);
                const isHighlighted =
                  activeHighlight?.segment === 'tasks' &&
                  activeHighlight.itemId === task.id;

                return (
                  <div
                    key={task.id}
                    ref={registerRef(`tasks:${task.id}`)}
                    className={`ps-card flex flex-col gap-2 px-3.5 py-3 sm:flex-row sm:items-start sm:justify-between ${
                      isHighlighted ? 'ps-highlight-ring' : ''
                    }`}
                  >
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className="font-mono text-[10.5px] font-semibold"
                          style={{ color: 'var(--ps-text-muted)' }}
                        >
                          TASK {idx + 1}
                        </span>
                        <span className="ps-badge ps-badge-blue">
                          <TaskFormatIcon format={task.format} />
                          {TASK_FORMAT_META[task.format].short}
                        </span>
                        {taskDocs.length > 0 && (
                          <span className="ps-badge ps-badge-green">
                            <CheckCircle2 className="h-3 w-3" /> {taskDocs.length} attached
                          </span>
                        )}
                      </div>
                      <p className="text-xs font-semibold">{task.name}</p>
                      {task.description && (
                        <p
                          className="whitespace-pre-line text-xs leading-relaxed"
                          style={{ color: 'var(--ps-text-low)' }}
                        >
                          {task.description}
                        </p>
                      )}
                    </div>
                    <span
                      className="inline-flex shrink-0 items-center gap-1 text-[11px]"
                      style={{ color: 'var(--ps-text-low)' }}
                    >
                      <Calendar className="h-3 w-3" />
                      {formatShortDate(task.dueDate)}
                    </span>
                  </div>
                );
              })
            )}
          </div>
        )}

        {activeSegment === 'criteria' && (
          <div className="space-y-2.5 animate-fade-in">
            {assignment.evaluationCriteria.length === 0 ? (
              <p className="py-6 text-center text-xs" style={{ color: 'var(--ps-text-muted)' }}>
                No evaluation criteria defined.
              </p>
            ) : (
              assignment.evaluationCriteria.map((c) => {
                const isHighlighted =
                  activeHighlight?.segment === 'criteria' &&
                  activeHighlight.itemId === c.id;

                return (
                  <div
                    key={c.id}
                    ref={registerRef(`criteria:${c.id}`)}
                    className={`ps-card flex items-start justify-between gap-3 p-3.5 text-xs ${
                      isHighlighted ? 'ps-highlight-ring' : ''
                    }`}
                  >
                    <div>
                      <p className="font-semibold">{c.title}</p>
                      <p
                        className="mt-1 text-[11.5px] leading-relaxed"
                        style={{ color: 'var(--ps-text-low)' }}
                      >
                        {c.description}
                      </p>
                    </div>
                    <span className="ps-badge ps-badge-neutral shrink-0">{c.maxMarks}p</span>
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>

      {uploadModalOpen && onAddAttachments && (
        <AttachmentComposer
          tasks={[]}
          onAttach={(docs) => {
            onAddAttachments(docs);
            setUploadModalOpen(false);
          }}
          onClose={() => setUploadModalOpen(false)}
        />
      )}
    </section>
  );
}
