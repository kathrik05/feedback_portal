import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AtSign,
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Code2,
  Download,
  Edit3,
  FileImage,
  FileText,
  GitBranch,
  Globe,
  Layers,
  Paperclip,
  Scissors,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { formatBytes, formatDateTime } from '../data/seedData';
import type {
  AssignmentBrief,
  AttachedDocument,
  CommentAttachment,
  CommentMention,
  CommentMentionKind,
  FeedbackAnchor,
  MentorComment,
  SubmissionRevisionTask,
} from '../types/portal';
import { formatRevisionLocation } from '../utils/revisionHelpers';

function AnchorPillIcon({ anchor }: { anchor: FeedbackAnchor }) {
  if (anchor.kind === 'github_action') return <GitBranch className="h-3 w-3 shrink-0" />;
  if (anchor.kind === 'code_line') return <Code2 className="h-3 w-3 shrink-0" />;
  if (anchor.kind === 'link_snip') return <Globe className="h-3 w-3 shrink-0" />;
  return <Scissors className="h-3 w-3 shrink-0" />;
}

function MentionIcon({ kind }: { kind: CommentMentionKind }) {
  if (kind === 'task') return <Layers className="h-3 w-3 shrink-0" />;
  if (kind === 'criteria') return <ClipboardCheck className="h-3 w-3 shrink-0" />;
  if (kind === 'revision') return <Scissors className="h-3 w-3 shrink-0" />;
  return <FileText className="h-3 w-3 shrink-0" />;
}

function getInlinePillColors(kind: CommentMentionKind): {
  bg: string;
  border: string;
  text: string;
} {
  if (kind === 'revision') {
    return {
      bg: 'var(--ps-badge-orange-bg)',
      border: 'var(--ps-badge-orange-border)',
      text: 'var(--ps-badge-orange-text)',
    };
  }
  if (kind === 'task') {
    return {
      bg: 'var(--ps-badge-blue-bg)',
      border: 'var(--ps-badge-blue-border)',
      text: 'var(--ps-badge-blue-text)',
    };
  }
  if (kind === 'criteria') {
    return {
      bg: 'var(--ps-badge-yellow-bg)',
      border: 'var(--ps-badge-yellow-border)',
      text: 'var(--ps-badge-yellow-text)',
    };
  }
  return {
    bg: 'var(--ps-badge-neutral-bg)',
    border: 'var(--ps-badge-neutral-border)',
    text: 'var(--ps-text-high)',
  };
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function formatTimeOnly(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d
    .toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    })
    .toUpperCase();
}

function isImageAttachment(att: CommentAttachment): boolean {
  return (
    att.type.startsWith('image/') ||
    /\.(png|jpe?g|webp|gif|svg)$/i.test(att.name)
  );
}

function readCommentAttachment(file: File): Promise<CommentAttachment> {
  return new Promise((resolve) => {
    const id = `att-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const isImg =
      file.type.startsWith('image/') || /\.(png|jpe?g|webp|gif)$/i.test(file.name);

    const reader = new FileReader();
    reader.onload = () => {
      const rawUrl = typeof reader.result === 'string' ? reader.result : undefined;
      if (!isImg || !rawUrl) {
        resolve({
          id,
          name: file.name,
          size: file.size,
          type: file.type || 'application/octet-stream',
          previewUrl: rawUrl,
        });
        return;
      }

      // Compress image attachments gently so chat stays snappy in localStorage
      const img = new Image();
      img.onload = () => {
        const maxWidth = 1080;
        const ratio = img.width > maxWidth ? maxWidth / img.width : 1;
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * ratio));
        canvas.height = Math.max(1, Math.round(img.height * ratio));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve({
            id,
            name: file.name,
            size: file.size,
            type: file.type || 'image/jpeg',
            previewUrl: rawUrl,
          });
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve({
          id,
          name: file.name,
          size: file.size,
          type: 'image/jpeg',
          previewUrl: canvas.toDataURL('image/jpeg', 0.82),
        });
      };
      img.onerror = () =>
        resolve({
          id,
          name: file.name,
          size: file.size,
          type: file.type || 'image/png',
          previewUrl: rawUrl,
        });
      img.src = rawUrl;
    };
    reader.onerror = () =>
      resolve({
        id,
        name: file.name,
        size: file.size,
        type: file.type || 'application/octet-stream',
      });
    reader.readAsDataURL(file);
  });
}

function triggerAttachmentDownload(att: CommentAttachment) {
  if (!att.previewUrl) return;
  const a = document.createElement('a');
  a.href = att.previewUrl;
  a.download = att.name;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

function InlineCommentBody({
  text,
  mentions,
  onClickMention,
}: {
  text: string;
  mentions?: CommentMention[];
  onClickMention?: (mention: CommentMention) => void;
}) {
  if (!text) return null;

  if (!mentions || mentions.length === 0) {
    return (
      <p
        className="text-sm leading-relaxed whitespace-pre-wrap"
        style={{ color: 'var(--ps-text-low)' }}
      >
        {text}
      </p>
    );
  }

  const sorted = [...mentions].sort((a, b) => b.label.length - a.label.length);
  const mapByToken = new Map<string, CommentMention>();
  sorted.forEach((m) => {
    mapByToken.set(`@${m.label}`, m);
  });

  const pattern = new RegExp(
    `(${sorted.map((m) => `@${escapeRegExp(m.label)}`).join('|')})`,
    'g'
  );

  const usedIds = new Set<string>();
  const parts = text.split(pattern);

  const nodes: React.ReactNode[] = parts.map((part, idx) => {
    const matched = mapByToken.get(part);
    if (!matched) {
      return <React.Fragment key={idx}>{part}</React.Fragment>;
    }
    usedIds.add(matched.id);
    const colors = getInlinePillColors(matched.kind);
    return (
      <button
        key={`${matched.id}-${idx}`}
        type="button"
        onClick={() => onClickMention?.(matched)}
        title={`Highlight ${matched.label}`}
        className="mx-0.5 inline-flex max-w-full cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 align-baseline text-[11.5px] font-semibold leading-tight transition-opacity hover:opacity-85"
        style={{
          backgroundColor: colors.bg,
          border: `1px solid ${colors.border}`,
          color: colors.text,
        }}
      >
        <MentionIcon kind={matched.kind} />
        <span className="max-w-[230px] truncate">@{matched.label}</span>
      </button>
    );
  });

  const remaining = mentions.filter((m) => !usedIds.has(m.id));
  const prefixNodes = remaining.map((m) => {
    const colors = getInlinePillColors(m.kind);
    return (
      <button
        key={`pre-${m.id}`}
        type="button"
        onClick={() => onClickMention?.(m)}
        title={`Highlight ${m.label}`}
        className="mr-1.5 inline-flex max-w-full cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 align-baseline text-[11.5px] font-semibold leading-tight transition-opacity hover:opacity-85"
        style={{
          backgroundColor: colors.bg,
          border: `1px solid ${colors.border}`,
          color: colors.text,
        }}
      >
        <MentionIcon kind={m.kind} />
        <span className="max-w-[230px] truncate">@{m.label}</span>
      </button>
    );
  });

  return (
    <p
      className="text-sm leading-relaxed whitespace-pre-wrap"
      style={{ color: 'var(--ps-text-low)' }}
    >
      {prefixNodes}
      {nodes}
    </p>
  );
}

export interface SubmissionCommentsPanelProps {
  assignment: AssignmentBrief;
  viewerRole: 'student' | 'mentor';
  studentName: string;
  studentRemarks?: string;
  studentSubmittedAt?: string;
  documents: AttachedDocument[];
  revisionTasks: SubmissionRevisionTask[];
  comments: MentorComment[];
  externalMentionRequest?: { mention: CommentMention; nonce: number } | null;
  onConsumeMentionRequest?: () => void;
  onPostComment: (
    text: string,
    mentions: CommentMention[],
    attachments: CommentAttachment[]
  ) => void;
  onEditComment?: (commentId: string, nextText: string) => void;
  onDeleteComment?: (commentId: string) => void;
  onClickMention?: (mention: CommentMention) => void;
  onHighlightRevision?: (revisionId: string) => void;
}

export function SubmissionCommentsPanel({
  assignment,
  viewerRole,
  studentName,
  studentRemarks,
  studentSubmittedAt,
  documents,
  revisionTasks,
  comments,
  externalMentionRequest = null,
  onConsumeMentionRequest,
  onPostComment,
  onEditComment,
  onDeleteComment,
  onClickMention,
  onHighlightRevision,
}: SubmissionCommentsPanelProps) {
  const [text, setText] = useState('');
  const [trackedMentions, setTrackedMentions] = useState<CommentMention[]>([]);
  const [pinnedMentions, setPinnedMentions] = useState<CommentMention[]>([]);
  const [pendingAttachments, setPendingAttachments] = useState<CommentAttachment[]>([]);
  const [previewAttachment, setPreviewAttachment] = useState<CommentAttachment | null>(
    null
  );
  const [pickerOpen, setPickerOpen] = useState(false);
  const [mentionQuery, setMentionQuery] = useState('');
  const [expandedPillGroups, setExpandedPillGroups] = useState<Record<string, boolean>>({});
  const [editingCommentId, setEditingCommentId] = useState<string | null>(null);
  const [editCommentText, setEditCommentText] = useState('');
  const lastConsumedNonceRef = useRef(0);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const composerFormRef = useRef<HTMLFormElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const pickerRef = useRef<HTMLDivElement | null>(null);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);
  const prevCountRef = useRef(comments.length);

  // Auto-scroll chat feed to bottom when new comments arrive
  useEffect(() => {
    if (comments.length > prevCountRef.current && chatScrollRef.current) {
      chatScrollRef.current.scrollTo({
        top: chatScrollRef.current.scrollHeight,
        behavior: 'smooth',
      });
    }
    prevCountRef.current = comments.length;
  }, [comments.length]);

  useEffect(() => {
    if (
      !externalMentionRequest ||
      externalMentionRequest.nonce <= lastConsumedNonceRef.current
    ) {
      return;
    }
    const { mention: incoming, nonce } = externalMentionRequest;
    const timer = window.setTimeout(() => {
      lastConsumedNonceRef.current = nonce;
      setPinnedMentions((prev) =>
        prev.some((m) => m.id === incoming.id) ? prev : [...prev, incoming]
      );
      if (chatScrollRef.current) {
        chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
      }
      composerFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      textareaRef.current?.focus();
      onConsumeMentionRequest?.();
    }, 20);
    return () => window.clearTimeout(timer);
  }, [externalMentionRequest, onConsumeMentionRequest]);

  useEffect(() => {
    if (!previewAttachment) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setPreviewAttachment(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [previewAttachment]);

  useEffect(() => {
    if (!pickerOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (pickerRef.current && !pickerRef.current.contains(e.target as Node)) {
        setPickerOpen(false);
      }
    };
    window.addEventListener('mousedown', handleOutside);
    return () => window.removeEventListener('mousedown', handleOutside);
  }, [pickerOpen]);

  const visibleRevisionTasks = useMemo(
    () =>
      revisionTasks
        .filter((t) => (viewerRole === 'student' ? t.status !== 'draft' : true))
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    [revisionTasks, viewerRole]
  );

  const activeRevisionTasks = useMemo(
    () => visibleRevisionTasks.filter((t) => t.status !== 'resolved'),
    [visibleRevisionTasks]
  );

  const timelineItems = useMemo(() => {
    type TimelineItem =
      | { kind: 'revision_pill'; id: string; timestamp: string; rev: SubmissionRevisionTask }
      | { kind: 'comment'; id: string; timestamp: string; comment: MentorComment };

    const items: TimelineItem[] = [
      ...visibleRevisionTasks.map((rev) => ({
        kind: 'revision_pill' as const,
        id: `pill-${rev.id}`,
        timestamp: rev.createdAt,
        rev,
      })),
      ...comments.map((cmt) => ({
        kind: 'comment' as const,
        id: cmt.id,
        timestamp: cmt.createdAt,
        comment: cmt,
      })),
    ];

    return items.sort((a, b) => a.timestamp.localeCompare(b.timestamp));
  }, [visibleRevisionTasks, comments]);

  const groupedTimeline = useMemo(() => {
    type GroupedEntry =
      | { kind: 'revision_pill'; id: string; rev: SubmissionRevisionTask }
      | { kind: 'revision_group'; id: string; revs: SubmissionRevisionTask[] }
      | { kind: 'comment'; id: string; comment: MentorComment };

    const out: GroupedEntry[] = [];
    let pillBuffer: SubmissionRevisionTask[] = [];

    const flushBuffer = () => {
      if (pillBuffer.length === 0) return;
      if (pillBuffer.length >= 4) {
        out.push({
          kind: 'revision_group',
          id: `grp-${pillBuffer[0].id}-${pillBuffer.length}`,
          revs: [...pillBuffer],
        });
      } else {
        pillBuffer.forEach((rev) =>
          out.push({ kind: 'revision_pill', id: `pill-${rev.id}`, rev })
        );
      }
      pillBuffer = [];
    };

    timelineItems.forEach((item) => {
      if (item.kind === 'revision_pill') {
        pillBuffer.push(item.rev);
      } else {
        flushBuffer();
        out.push({ kind: 'comment', id: item.id, comment: item.comment });
      }
    });
    flushBuffer();
    return out;
  }, [timelineItems]);
  const mentionCatalog = useMemo(() => {
    const groups: { title: string; items: CommentMention[] }[] = [];

    groups.push({
      title: 'Brief',
      items: [
        {
          id: `brief-${assignment.id}`,
          kind: 'brief',
          label: 'Brief & Guidelines',
          targetId: assignment.id,
        },
      ],
    });

    if (activeRevisionTasks.length > 0) {
      groups.push({
        title: 'Revision Tasks',
        items: activeRevisionTasks.map((rev) => ({
          id: `rev-${rev.id}`,
          kind: 'revision',
          label: `#${rev.badgeNumber} · ${formatRevisionLocation(rev)}`,
          targetId: rev.id,
          documentId: rev.documentId,
        })),
      });
    }

    if (assignment.tasks.length > 0) {
      groups.push({
        title: 'Tasks',
        items: assignment.tasks.map((t, idx) => ({
          id: `task-${t.id}`,
          kind: 'task',
          label: `Task ${idx + 1}: ${t.name}`,
          targetId: t.id,
        })),
      });
    }

    if (assignment.evaluationCriteria.length > 0) {
      groups.push({
        title: 'Evaluation Criteria',
        items: assignment.evaluationCriteria.map((c) => ({
          id: `crit-${c.id}`,
          kind: 'criteria',
          label: c.title,
          targetId: c.id,
        })),
      });
    }

    if (documents.length > 0) {
      groups.push({
        title: 'Uploads',
        items: documents.map((d) => ({
          id: `doc-${d.id}`,
          kind: 'document',
          label: d.name,
          targetId: d.id,
          documentId: d.id,
        })),
      });
    }

    return groups;
  }, [assignment, activeRevisionTasks, documents]);

  const filteredGroups = useMemo(() => {
    const q = mentionQuery.trim().toLowerCase();
    if (!q) return mentionCatalog;
    return mentionCatalog
      .map((g) => ({
        ...g,
        items: g.items.filter(
          (item) =>
            item.label.toLowerCase().includes(q) || g.title.toLowerCase().includes(q)
        ),
      }))
      .filter((g) => g.items.length > 0);
  }, [mentionCatalog, mentionQuery]);

  const insertInlineMention = (mention: CommentMention) => {
    setTrackedMentions((prev) =>
      prev.some((m) => m.id === mention.id) ? prev : [...prev, mention]
    );

    const token = `@${mention.label} `;
    setText((prev) => {
      if (/(?:^|\s)@[^\s@]*$/.test(prev)) {
        return prev.replace(/(^|\s)@[^\s@]*$/, `$1${token}`);
      }
      const el = textareaRef.current;
      if (el && typeof el.selectionStart === 'number') {
        const start = el.selectionStart;
        const end = el.selectionEnd;
        const before = prev.slice(0, start);
        const after = prev.slice(end);
        const needsSpace = before.length > 0 && !/\s$/.test(before);
        return `${before}${needsSpace ? ' ' : ''}${token}${after}`;
      }
      return prev.trim() ? `${prev.trimEnd()} ${token}` : token;
    });

    setMentionQuery('');
    setPickerOpen(false);
    window.setTimeout(() => {
      const el = textareaRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(el.value.length, el.value.length);
      }
    }, 20);
  };

  const handleFilesSelected = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const parsed = await Promise.all(Array.from(fileList).map(readCommentAttachment));
    setPendingAttachments((prev) => [...prev, ...parsed]);
  };

  const handleTextareaPaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    const imageFiles: File[] = [];
    for (const item of Array.from(items)) {
      if (item.type.startsWith('image/')) {
        const f = item.getAsFile();
        if (f) imageFiles.push(f);
      }
    }
    if (imageFiles.length === 0) return;
    e.preventDefault();
    void Promise.all(
      imageFiles.map((f, idx) => {
        const named =
          f.name && f.name !== 'image.png'
            ? f
            : new File([f], `screenshot-${Date.now()}-${idx + 1}.png`, { type: f.type });
        return readCommentAttachment(named);
      })
    ).then((parsed) => {
      setPendingAttachments((prev) => [...prev, ...parsed]);
    });
  };

  const handleTextChange = (value: string) => {
    setText(value);
    const match = value.match(/(?:^|\s)@([^\s@]*)$/);
    if (match) {
      setMentionQuery(match[1] ?? '');
      setPickerOpen(true);
    } else if (pickerOpen && mentionQuery) {
      setMentionQuery('');
    }
  };

  const canPost = text.trim().length > 0 || pendingAttachments.length > 0;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canPost) return;
    const trimmed = text.trim();
    const inlineActive = trackedMentions.filter((m) => trimmed.includes(`@${m.label}`));
    const mergedMap = new Map<string, CommentMention>();
    pinnedMentions.forEach((m) => mergedMap.set(m.id, m));
    inlineActive.forEach((m) => mergedMap.set(m.id, m));
    const activeMentions = Array.from(mergedMap.values());
    onPostComment(trimmed, activeMentions, pendingAttachments);
    setText('');
    setTrackedMentions([]);
    setPinnedMentions([]);
    setPendingAttachments([]);
    setPickerOpen(false);
    setMentionQuery('');
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
  };

  return (
    <div className="flex flex-1 min-h-0 flex-col gap-2.5">
      {/* SCROLLABLE CHAT SPACE */}
      <div
        ref={chatScrollRef}
        className="min-h-[160px] max-h-[52vh] flex-1 space-y-3 overflow-y-auto pr-1.5 lg:max-h-none"
      >
        {studentRemarks?.trim() && (
          <div className="ps-card p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold">
                  {viewerRole === 'student' ? 'You' : studentName}
                </span>
                <span className="ps-badge ps-badge-neutral">Submission Note</span>
              </div>
              {studentSubmittedAt && (
                <span className="text-[11px]" style={{ color: 'var(--ps-text-muted)' }}>
                  {formatDateTime(studentSubmittedAt)}
                </span>
              )}
            </div>
            <p
              className="mt-2.5 text-sm leading-relaxed whitespace-pre-wrap"
              style={{ color: 'var(--ps-text-low)' }}
            >
              {studentRemarks}
            </p>
          </div>
        )}

        {groupedTimeline.map((entry) => {
          const renderSinglePill = (rev: SubmissionRevisionTask) => {
            const isResolved = rev.status === 'resolved';
            const isFixed = rev.status === 'student_fixed';
            const pillBorder = isResolved
              ? 'var(--ps-badge-green-border)'
              : isFixed
              ? 'var(--ps-badge-blue-border)'
              : 'var(--ps-badge-orange-border)';
            const pillBg = isResolved
              ? 'var(--ps-badge-green-bg)'
              : isFixed
              ? 'var(--ps-badge-blue-bg)'
              : 'var(--ps-badge-orange-bg)';
            const pillText = isResolved
              ? 'var(--ps-badge-green-text)'
              : isFixed
              ? 'var(--ps-badge-blue-text)'
              : 'var(--ps-badge-orange-text)';
            const locationLabel = formatRevisionLocation(rev);

            return (
              <div key={`pill-${rev.id}`} className="flex justify-center py-0.5">
                {isResolved ? (
                  <button
                    type="button"
                    onClick={() => onHighlightRevision?.(rev.id)}
                    title={`View approved #${rev.badgeNumber}: ${locationLabel}`}
                    className="inline-flex max-w-full cursor-pointer items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-medium opacity-85 transition-opacity hover:opacity-100"
                    style={{
                      backgroundColor: pillBg,
                      border: `1px solid ${pillBorder}`,
                      color: pillText,
                    }}
                  >
                    <Check className="h-3 w-3 shrink-0" />
                    <span className="font-semibold">Approved #{rev.badgeNumber}</span>
                    <span className="max-w-[220px] truncate">{locationLabel}</span>
                    <span className="opacity-70">·</span>
                    <span className="shrink-0 opacity-85">{formatTimeOnly(rev.createdAt)}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onHighlightRevision?.(rev.id)}
                    title={`Jump to revision #${rev.badgeNumber}: ${locationLabel}`}
                    className="inline-flex max-w-full cursor-pointer items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-medium transition-opacity hover:opacity-85"
                    style={{
                      backgroundColor: pillBg,
                      border: `1px solid ${pillBorder}`,
                      color: pillText,
                    }}
                  >
                    <AnchorPillIcon anchor={rev.anchor} />
                    <span className="font-semibold">#{rev.badgeNumber}</span>
                    <span className="max-w-[220px] truncate">{locationLabel}</span>
                    <span className="opacity-70">·</span>
                    <span className="shrink-0 opacity-85">{formatTimeOnly(rev.createdAt)}</span>
                  </button>
                )}
              </div>
            );
          };

          if (entry.kind === 'revision_pill') {
            return renderSinglePill(entry.rev);
          }

          if (entry.kind === 'revision_group') {
            const expanded = Boolean(expandedPillGroups[entry.id]);
            const fixedInGroup = entry.revs.filter(
              (r) => r.status === 'student_fixed' || r.status === 'resolved'
            ).length;
            return (
              <div key={entry.id} className="space-y-1.5 py-0.5">
                <div className="flex justify-center">
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedPillGroups((prev) => ({ ...prev, [entry.id]: !expanded }))
                    }
                    className="inline-flex max-w-full cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1 text-[11px] font-semibold transition-opacity hover:opacity-90"
                    style={{
                      backgroundColor: 'var(--ps-badge-orange-bg)',
                      border: '1px solid var(--ps-badge-orange-border)',
                      color: 'var(--ps-badge-orange-text)',
                    }}
                  >
                    <AnchorPillIcon anchor={entry.revs[0].anchor} />
                    <span>
                      {entry.revs.length} revision items assigned ({fixedInGroup}/{entry.revs.length} done)
                    </span>
                    {expanded ? (
                      <ChevronUp className="h-3.5 w-3.5 shrink-0" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5 shrink-0" />
                    )}
                  </button>
                </div>
                {expanded && (
                  <div className="space-y-1">{entry.revs.map(renderSinglePill)}</div>
                )}
              </div>
            );
          }

          const cmt = entry.comment;
          const isStudentComment = cmt.authorRole === 'student';
          const isOwnComment =
            (viewerRole === 'student' && isStudentComment) ||
            (viewerRole === 'mentor' && !isStudentComment);
          const canEdit = Boolean(onEditComment) && isOwnComment;
          const canDelete = Boolean(onDeleteComment) && isOwnComment;
          const isEditingThis = editingCommentId === cmt.id;

          return (
            <div
              key={cmt.id}
              className="ps-card p-4 space-y-2.5"
              style={{
                borderLeft: isStudentComment
                  ? '3px solid var(--ps-utility-40)'
                  : '3px solid var(--ps-blue-6)',
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold">
                    {viewerRole === 'student' && isStudentComment ? 'You' : cmt.mentorName}
                  </span>
                  <span
                    className={`ps-badge ${
                      isStudentComment ? 'ps-badge-neutral' : 'ps-badge-blue'
                    }`}
                  >
                    {isStudentComment ? 'Student' : 'Mentor'}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px]" style={{ color: 'var(--ps-text-muted)' }}>
                    {formatDateTime(cmt.createdAt)}
                    {cmt.editedAt ? ' (edited)' : ''}
                  </span>
                  {canEdit && !isEditingThis && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingCommentId(cmt.id);
                        setEditCommentText(cmt.text);
                      }}
                      title="Edit comment"
                      aria-label="Edit comment"
                      className="ps-btn-flat h-7 w-7 p-0"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                  )}
                  {canDelete && onDeleteComment && !isEditingThis && (
                    <button
                      type="button"
                      onClick={() => onDeleteComment(cmt.id)}
                      title="Delete comment"
                      aria-label="Delete comment"
                      className="ps-btn-flat h-7 w-7 p-0"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {isEditingThis ? (
                <div className="space-y-2">
                  <textarea
                    autoFocus
                    rows={3}
                    value={editCommentText}
                    onChange={(e) => setEditCommentText(e.target.value)}
                    className="ps-input p-2.5 text-xs leading-relaxed"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingCommentId(null)}
                      className="ps-btn-secondary h-7 px-3 text-[11px]"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={!editCommentText.trim()}
                      onClick={() => {
                        if (onEditComment && editCommentText.trim()) {
                          onEditComment(cmt.id, editCommentText.trim());
                        }
                        setEditingCommentId(null);
                      }}
                      className="ps-btn-primary h-7 px-3 text-[11px]"
                    >
                      <Check className="h-3 w-3" />
                      Save
                    </button>
                  </div>
                </div>
              ) : (
                <InlineCommentBody
                  text={cmt.text}
                  mentions={cmt.mentions}
                  onClickMention={onClickMention}
                />
              )}

              {/* Attached Images & Files */}
              {cmt.attachments && cmt.attachments.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-0.5">
                  {cmt.attachments.map((att) =>
                    isImageAttachment(att) && att.previewUrl ? (
                      <button
                        key={att.id}
                        type="button"
                        onClick={() => setPreviewAttachment(att)}
                        title={`View ${att.name}`}
                        className="group overflow-hidden rounded-[2px] bg-white p-0.5 transition-opacity hover:opacity-90"
                        style={{ border: '1px solid var(--ps-border-high)' }}
                      >
                        <img
                          src={att.previewUrl}
                          alt={att.name}
                          className="max-h-32 max-w-[210px] rounded-[1px] object-contain"
                        />
                      </button>
                    ) : (
                      <button
                        key={att.id}
                        type="button"
                        onClick={() => triggerAttachmentDownload(att)}
                        className="inline-flex max-w-[240px] items-center gap-2 rounded-[2px] px-2.5 py-1.5 text-left text-xs transition-colors hover:bg-[var(--ps-utility-20)]"
                        style={{
                          backgroundColor: 'var(--ps-utility-10)',
                          border: '1px solid var(--ps-border-low)',
                          color: 'var(--ps-text-high)',
                        }}
                      >
                        <FileText
                          className="h-3.5 w-3.5 shrink-0"
                          style={{ color: 'var(--ps-action-text)' }}
                        />
                        <span className="truncate font-medium">{att.name}</span>
                        <span
                          className="shrink-0 font-mono text-[10px]"
                          style={{ color: 'var(--ps-text-muted)' }}
                        >
                          {formatBytes(att.size)}
                        </span>
                        <Download className="h-3 w-3 shrink-0 opacity-70" />
                      </button>
                    )
                  )}
                </div>
              )}
            </div>
          );
        })}

        {timelineItems.length === 0 && !studentRemarks?.trim() && (
          <div
            className="rounded-[3px] border border-dashed px-4 py-6 text-center text-xs"
            style={{ borderColor: 'var(--ps-border-high)', color: 'var(--ps-text-low)' }}
          >
            No comments yet. Type <code className="font-mono">@</code> to mention elements inline or attach files/screenshots below.
          </div>
        )}
      </div>

      {/* UNIFIED COMPACT COMPOSER: STICKY AT BOTTOM */}
      <form
        ref={composerFormRef}
        onSubmit={handleSubmit}
        className="sticky bottom-0 z-10 shrink-0 pt-2"
        style={{
          backgroundColor: 'var(--ps-bg-2)',
          borderTop: '1px solid var(--ps-border-low)',
        }}
      >
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept="image/*,.pdf,.doc,.docx,.txt,.md,.zip,.ts,.tsx,.js,.py,.json,.html,.css"
          className="hidden"
          onChange={(e) => {
            void handleFilesSelected(e.target.files);
            e.target.value = '';
          }}
        />

        <div className="ps-input-box relative flex flex-col">
          {/* Pinned Mention Chips (from Ask / Reply / Comment buttons) */}
          {pinnedMentions.length > 0 && (
            <div
              className="flex flex-wrap items-center gap-1.5 px-2.5 pt-2 pb-1.5"
              style={{ borderBottom: '1px solid var(--ps-border-low)' }}
            >
              <span
                className="text-[10px] font-semibold uppercase tracking-[0.06em]"
                style={{ color: 'var(--ps-text-muted)' }}
              >
                Mentioning
              </span>
              {pinnedMentions.map((m) => {
                const colors = getInlinePillColors(m.kind);
                return (
                  <span
                    key={m.id}
                    className="inline-flex max-w-full items-center gap-1 rounded-full pl-2 pr-1 py-0.5 text-[11px] font-semibold leading-tight"
                    style={{
                      backgroundColor: colors.bg,
                      border: `1px solid ${colors.border}`,
                      color: colors.text,
                    }}
                  >
                    <MentionIcon kind={m.kind} />
                    <span className="max-w-[230px] truncate">@{m.label}</span>
                    <button
                      type="button"
                      onClick={() =>
                        setPinnedMentions((prev) => prev.filter((item) => item.id !== m.id))
                      }
                      aria-label={`Remove mention ${m.label}`}
                      className="inline-flex h-4 w-4 items-center justify-center rounded-full hover:bg-black/15"
                    >
                      <X className="h-2.5 w-2.5" />
                    </button>
                  </span>
                );
              })}
            </div>
          )}

          {/* Pending File / Image Attachments Strip inside input */}
          {pendingAttachments.length > 0 && (
            <div
              className="flex flex-wrap gap-1.5 px-2.5 pt-2 pb-1.5"
              style={{ borderBottom: '1px solid var(--ps-border-low)' }}
            >
              {pendingAttachments.map((att) => (
                <div
                  key={att.id}
                  className="flex items-center gap-1.5 rounded-[2px] px-2 py-0.5 text-xs"
                  style={{
                    backgroundColor: 'var(--ps-utility-10)',
                    border: '1px solid var(--ps-border-high)',
                  }}
                >
                  {isImageAttachment(att) && att.previewUrl ? (
                    <img
                      src={att.previewUrl}
                      alt={att.name}
                      className="h-5 w-5 rounded-[1px] object-cover bg-white"
                    />
                  ) : (
                    <FileImage
                      className="h-3 w-3 shrink-0"
                      style={{ color: 'var(--ps-action-text)' }}
                    />
                  )}
                  <span className="max-w-[130px] truncate text-[11px] font-medium">
                    {att.name}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setPendingAttachments((prev) => prev.filter((item) => item.id !== att.id))
                    }
                    aria-label={`Remove ${att.name}`}
                    className="ps-btn-flat h-4 w-4 p-0"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Single-bar Input + Inline Attach / @Mention / Send Controls */}
          <div className="flex items-end gap-1 px-2 py-1.5">
            <textarea
              ref={textareaRef}
              id="submission-comment-box"
              aria-label={viewerRole === 'student' ? 'Ask a Question / Comment' : 'Add Mentor Comment'}
              rows={1}
              value={text}
              onChange={(e) => {
                handleTextChange(e.target.value);
                const el = e.currentTarget;
                el.style.height = 'auto';
                el.style.height = `${Math.min(el.scrollHeight, 88)}px`;
              }}
              onPaste={handleTextareaPaste}
              onKeyDown={(e) => {
                if (
                  e.key === 'Enter' &&
                  !e.shiftKey &&
                  !pickerOpen &&
                  canPost
                ) {
                  e.preventDefault();
                  handleSubmit(e);
                  if (textareaRef.current) {
                    textareaRef.current.style.height = 'auto';
                  }
                }
              }}
              placeholder={
                pinnedMentions.length > 0
                  ? `${viewerRole === 'student' ? 'Ask' : 'Reply'} about ${pinnedMentions[0].label}...`
                  : viewerRole === 'student'
                  ? 'Write a comment... (@ to mention, Ctrl+V to paste)'
                  : 'Write feedback... (@ to mention, Ctrl+V to paste)'
              }
              className="min-h-[30px] max-h-[88px] flex-1 resize-none bg-transparent px-1 py-1 text-xs leading-snug outline-none"
              style={{ color: 'var(--ps-text-high)' }}
            />

            <div className="flex items-center gap-0.5 shrink-0 pb-0.5">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="ps-btn-flat h-7 w-7 p-0"
                title="Attach file or paste image (Ctrl+V)"
                aria-label="Attach file"
              >
                <Paperclip className="h-3.5 w-3.5" />
              </button>

              <div ref={pickerRef} className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setMentionQuery('');
                    setPickerOpen((prev) => !prev);
                  }}
                  className="ps-btn-flat h-7 w-7 p-0"
                  style={pickerOpen ? { color: 'var(--ps-action-text)' } : undefined}
                  title="Mention brief, task, criteria, revision, or file (@)"
                  aria-label="Mention element"
                >
                  <AtSign className="h-3.5 w-3.5" />
                </button>

                {pickerOpen && (
                  <div
                    className="animate-fade-in absolute right-0 bottom-9 z-40 w-80 max-w-[85vw] overflow-hidden rounded-[3px]"
                    style={{
                      backgroundColor: 'var(--ps-bg-2)',
                      border: '1px solid var(--ps-border-high)',
                      boxShadow: 'var(--ps-shadow-dialog)',
                    }}
                  >
                    <div
                      className="p-2"
                      style={{ borderBottom: '1px solid var(--ps-border-low)' }}
                    >
                      <input
                        autoFocus
                        type="text"
                        value={mentionQuery}
                        onChange={(e) => setMentionQuery(e.target.value)}
                        placeholder="Search brief, tasks, criteria, revisions, files..."
                        className="ps-input h-8 px-2.5 text-xs"
                      />
                    </div>
                    <div className="max-h-56 overflow-y-auto p-1.5 space-y-2">
                      {filteredGroups.length === 0 ? (
                        <p
                          className="py-4 text-center text-xs"
                          style={{ color: 'var(--ps-text-muted)' }}
                        >
                          No matching elements.
                        </p>
                      ) : (
                        filteredGroups.map((group) => (
                          <div key={group.title} className="space-y-0.5">
                            <p
                              className="px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.08em]"
                              style={{ color: 'var(--ps-text-muted)' }}
                            >
                              {group.title}
                            </p>
                            {group.items.map((item) => {
                              const alreadyInText = text.includes(`@${item.label}`);
                              return (
                                <button
                                  key={item.id}
                                  type="button"
                                  onClick={() => insertInlineMention(item)}
                                  className="ps-menu-item flex w-full items-center justify-between gap-2 text-left"
                                >
                                  <span className="inline-flex min-w-0 items-center gap-2">
                                    <MentionIcon kind={item.kind} />
                                    <span className="truncate text-xs">{item.label}</span>
                                  </span>
                                  {alreadyInText && (
                                    <Check
                                      className="h-3.5 w-3.5 shrink-0"
                                      style={{ color: 'var(--ps-action-text)' }}
                                    />
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>

              <button
                type="submit"
                disabled={!canPost}
                title={
                  viewerRole === 'student'
                    ? 'Send question (Enter)'
                    : 'Send comment (Enter)'
                }
                aria-label={viewerRole === 'student' ? 'Post Question' : 'Post Comment'}
                className="ps-btn-primary ml-0.5 h-7 w-7 p-0"
              >
                <Send className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      </form>

      {/* Image Attachment Lightbox */}
      {previewAttachment && previewAttachment.previewUrl && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 p-3 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={previewAttachment.name}
          onClick={() => setPreviewAttachment(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="animate-fade-in flex max-h-[88dvh] max-w-4xl flex-col overflow-hidden rounded-[3px]"
            style={{
              backgroundColor: 'var(--ps-bg-2)',
              border: '1px solid var(--ps-border-high)',
              boxShadow: 'var(--ps-shadow-dialog)',
            }}
          >
            <div
              className="flex items-center justify-between gap-3 px-4 py-2.5 shrink-0"
              style={{ borderBottom: '1px solid var(--ps-border-low)' }}
            >
              <span className="truncate font-mono text-xs font-semibold">
                {previewAttachment.name}
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => triggerAttachmentDownload(previewAttachment)}
                  className="ps-btn-secondary h-7 px-2.5 text-xs"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewAttachment(null)}
                  className="ps-btn-flat h-7 w-7 p-0"
                  aria-label="Close image preview"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-auto bg-[#0d0f12] p-3 sm:p-4">
              <img
                src={previewAttachment.previewUrl}
                alt={previewAttachment.name}
                className="mx-auto max-h-[76dvh] rounded-[2px] object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
