import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Calendar,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Edit3,
  FilePlus2,
  FolderOpen,
  FolderPlus,
  HelpCircle,
  Info,
  Link2,
  MessageSquare,
  MoreVertical,
  Plus,
  RotateCcw,
  Search,
  Send,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { usePortal } from '../../context/portalStore';
import {
  BATCH_PENDING_ROSTER,
  BATCH_ROSTERS,
  formatDateTime,
  formatShortDate,
} from '../../data/seedData';
import type {
  AssignmentBrief,
  AttachedDocument,
  BatchClass,
  CommentMention,
  DocumentSourceType,
  PortalNavigationTarget,
  StudentSubmission,
  SubmissionRevisionTask,
} from '../../types/portal';
import {
  DocumentTileGrid,
  resolveSourceType,
  type DocumentHighlightTarget,
  type ExternalInspectRequest,
} from '../DocumentTileGrid';
import { HomeCalendarModal } from '../HomeCalendarModal';
import {
  InstructionsAccordion,
  type InstructionFocusTarget,
} from '../InstructionsAccordion';
import { SubmissionCommentsPanel } from '../SubmissionCommentsPanel';
import {
  SubmissionRevisionsPanel,
  type RevisionHighlightTarget,
} from '../SubmissionRevisionsPanel';
import { NewAssignmentWindow } from './NewAssignmentWindow';

const FOLDER_COLORS = [
  { label: 'Blue', value: '#0084bd' },
  { label: 'Orange', value: '#f59127' },
  { label: 'Purple', value: '#8359df' },
  { label: 'Green', value: '#009e52' },
  { label: 'Pink', value: '#e7558b' },
];

function BatchFolderIcon({ accent }: { accent: string }) {
  const gradId = `folderSheen-${accent.replace('#', '')}`;
  return (
    <div className="relative mx-auto h-24 w-32 select-none transition-transform duration-200 group-hover:-translate-y-1">
      <svg
        viewBox="0 0 144 112"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="h-full w-full drop-shadow-[0_6px_14px_rgba(0,0,0,0.22)]"
        aria-hidden="true"
      >
        <path
          d="M12 18C12 12.4772 16.4772 8 22 8H54.5C58.1 8 61.4 9.9 63.2 13L67 19.5H122C127.523 19.5 132 23.9772 132 29.5V40H12V18Z"
          fill={accent}
          fillOpacity="0.82"
        />
        <rect x="8" y="34" width="128" height="70" rx="6" fill={accent} />
        <rect x="8" y="34" width="128" height="70" rx="6" fill={`url(#${gradId})`} />
        <line
          x1="22"
          y1="44"
          x2="122"
          y2="44"
          stroke="#FFFFFF"
          strokeOpacity="0.3"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
        <defs>
          <linearGradient
            id={gradId}
            x1="72"
            y1="34"
            x2="72"
            y2="104"
            gradientUnits="userSpaceOnUse"
          >
            <stop stopColor="#FFFFFF" stopOpacity="0.16" />
            <stop offset="1" stopColor="#000000" stopOpacity="0.18" />
          </linearGradient>
        </defs>
      </svg>
    </div>
  );
}

function submissionHasOpenQuestion(sub?: StudentSubmission): boolean {
  if (!sub) return false;
  if ((sub.revisionTasks ?? []).some((t) => t.status !== 'resolved' && t.hasQuestion)) {
    return true;
  }
  if (sub.comments.length > 0) {
    const latest = sub.comments[sub.comments.length - 1];
    if (latest.authorRole === 'student') return true;
  }
  return false;
}

function getLastActivity(subs: StudentSubmission[]): string {
  type EventItem = { time: number; text: string };
  const events: EventItem[] = [];

  subs.forEach((sub) => {
    const uploadTs = new Date(sub.uploadedAt ?? sub.updatedAt).getTime();
    events.push({
      time: uploadTs,
      text: `${sub.studentName} uploaded submission`,
    });
    if (sub.resubmittedAt) {
      events.push({
        time: new Date(sub.resubmittedAt).getTime(),
        text: `${sub.studentName} resubmitted fixes`,
      });
    }
    sub.comments.forEach((cmt) => {
      const isStudent = cmt.authorRole === 'student';
      events.push({
        time: new Date(cmt.createdAt).getTime(),
        text: isStudent
          ? `${cmt.mentorName} asked a question`
          : `${cmt.mentorName} commented on ${sub.studentName}`,
      });
    });
  });

  if (events.length === 0) return 'No submissions yet';
  events.sort((a, b) => b.time - a.time);
  return events[0].text;
}

type DeleteTarget =
  | { kind: 'class'; batch: BatchClass }
  | { kind: 'assignment'; assignment: AssignmentBrief };

export function MentorDashboard() {
  const {
    user,
    batches,
    assignments,
    submissions,
    navigationRequest,
    clearNavigationRequest,
    createBatch,
    deleteBatch,
    deleteAssignment,
    addAssignmentAttachments,
    deleteAssignmentAttachment,
    addMentorComment,
    editComment,
    deleteMentorComment,
    addRevisionTask,
    updateRevisionTask,
    deleteRevisionTask,
    publishRevisionRound,
    toggleRevisionResolved,
    sendBackRevisionTask,
  } = usePortal();

  const [selectedBatchId, setSelectedBatchId] = useState<string | null>(null);
  const [selectedAssignmentId, setSelectedAssignmentId] = useState<string | null>(null);
  const [activeStudentKey, setActiveStudentKey] = useState<string | null>(null);
  const [calendarOpen, setCalendarOpen] = useState(false);

  // Assignment Wizard State (Create from @MentorClasses or Folder, OR Edit existing)
  const [wizardState, setWizardState] = useState<{
    open: boolean;
    editingAssignment?: AssignmentBrief | null;
  }>({ open: false, editingAssignment: null });

  // Class Create / Info / Action Menu / Delete Confirmation States
  const [showCreateClassFlow, setShowCreateClassFlow] = useState(false);
  const [className, setClassName] = useState('');
  const [classProgram, setClassProgram] = useState('B.Tech CSE');
  const [classAccent, setClassAccent] = useState(FOLDER_COLORS[0].value);
  const [createdBatch, setCreatedBatch] = useState<BatchClass | null>(null);

  const [infoBatchId, setInfoBatchId] = useState<string | null>(null);
  const [openMenuKey, setOpenMenuKey] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [studentSearch, setStudentSearch] = useState('');
  const [studentStatusFilter, setStudentStatusFilter] = useState<
    'all' | 'resubmitted' | 'revision' | 'questions' | 'completed' | 'pending'
  >('all');
  const [showStudentListModal, setShowStudentListModal] = useState(false);
  const [reviewTab, setReviewTab] = useState<'uploads' | 'revisions' | 'comments'>('uploads');
  const [docTypeFilter, setDocTypeFilter] = useState<'all' | DocumentSourceType>('all');
  const [inspectRequest, setInspectRequest] = useState<ExternalInspectRequest | null>(null);
  const [instructionFocus, setInstructionFocus] = useState<InstructionFocusTarget | null>(null);
  const [revisionHighlight, setRevisionHighlight] = useState<RevisionHighlightTarget | null>(null);
  const [docHighlight, setDocHighlight] = useState<DocumentHighlightTarget | null>(null);
  const [mentionRequest, setMentionRequest] = useState<{
    mention: CommentMention;
    nonce: number;
  } | null>(null);

  useEffect(() => {
    if (!openMenuKey) return;
    const close = () => setOpenMenuKey(null);
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, [openMenuKey]);

  useEffect(() => {
    if (!showStudentListModal && !infoBatchId && !deleteTarget && !showCreateClassFlow) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (deleteTarget) setDeleteTarget(null);
      else if (showStudentListModal) setShowStudentListModal(false);
      else if (infoBatchId) setInfoBatchId(null);
      else if (showCreateClassFlow) setShowCreateClassFlow(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showStudentListModal, infoBatchId, deleteTarget, showCreateClassFlow]);

  const applyNavigation = (target: PortalNavigationTarget) => {
    const targetAsg = target.assignmentId
      ? assignments.find((a) => a.id === target.assignmentId)
      : undefined;
    const resolvedBatchId = target.batchId ?? targetAsg?.batchIds[0] ?? null;
    if (resolvedBatchId) setSelectedBatchId(resolvedBatchId);
    if (target.assignmentId) setSelectedAssignmentId(target.assignmentId);
    setStudentStatusFilter('all');
    if (target.submissionId) {
      setActiveStudentKey(target.submissionId);
    } else if (target.studentName && target.assignmentId) {
      const matched = submissions.find(
        (s) =>
          s.assignmentId === target.assignmentId &&
          s.studentName.toLowerCase() === target.studentName?.toLowerCase()
      );
      if (matched) setActiveStudentKey(matched.id);
    }
    if (target.tab) setReviewTab(target.tab);
    if (target.revisionId) {
      setRevisionHighlight({ revisionId: target.revisionId, nonce: Date.now() });
    }
    setWizardState({ open: false, editingAssignment: null });
    setShowStudentListModal(false);
  };

  useEffect(() => {
    if (!navigationRequest) return;
    const req = navigationRequest;
    const timer = window.setTimeout(() => {
      const targetAsg = req.assignmentId
        ? assignments.find((a) => a.id === req.assignmentId)
        : undefined;
      const resolvedBatchId = req.batchId ?? targetAsg?.batchIds[0] ?? null;
      if (resolvedBatchId) setSelectedBatchId(resolvedBatchId);
      if (req.assignmentId) setSelectedAssignmentId(req.assignmentId);
      setStudentStatusFilter('all');
      if (req.submissionId) {
        setActiveStudentKey(req.submissionId);
      } else if (req.studentName && req.assignmentId) {
        const matched = submissions.find(
          (s) =>
            s.assignmentId === req.assignmentId &&
            s.studentName.toLowerCase() === req.studentName?.toLowerCase()
        );
        if (matched) setActiveStudentKey(matched.id);
      }
      if (req.tab) setReviewTab(req.tab);
      if (req.revisionId) {
        setRevisionHighlight({ revisionId: req.revisionId, nonce: req.nonce });
      }
      setWizardState({ open: false, editingAssignment: null });
      setShowStudentListModal(false);
      clearNavigationRequest();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [navigationRequest, clearNavigationRequest, assignments, submissions]);

  const uploadedSubmissions = useMemo(
    () => submissions.filter((s) => s.status === 'uploaded'),
    [submissions]
  );

  const selectedBatch: BatchClass | null = useMemo(
    () => batches.find((b) => b.id === selectedBatchId) ?? null,
    [batches, selectedBatchId]
  );

  const infoBatch: BatchClass | null = useMemo(
    () => batches.find((b) => b.id === infoBatchId) ?? null,
    [batches, infoBatchId]
  );

  const batchAssignments = useMemo(
    () =>
      selectedBatch
        ? assignments.filter((a) => a.batchIds.includes(selectedBatch.id))
        : [],
    [assignments, selectedBatch]
  );

  const filteredAssignments = useMemo(() => {
    if (!search.trim()) return batchAssignments;
    const q = search.toLowerCase();
    return batchAssignments.filter(
      (asg) =>
        asg.title.toLowerCase().includes(q) ||
        asg.subjectName.toLowerCase().includes(q) ||
        asg.code.toLowerCase().includes(q)
    );
  }, [batchAssignments, search]);

  const selectedAssignment: AssignmentBrief | null = useMemo(
    () => batchAssignments.find((a) => a.id === selectedAssignmentId) ?? null,
    [batchAssignments, selectedAssignmentId]
  );

  const assignmentSubmissions = useMemo(
    () =>
      selectedAssignment && selectedBatch
        ? uploadedSubmissions.filter(
            (s) => s.assignmentId === selectedAssignment.id && s.batchId === selectedBatch.id
          )
        : [],
    [uploadedSubmissions, selectedAssignment, selectedBatch]
  );

  const studentRosterEntries = useMemo(() => {
    if (!selectedBatch || !selectedAssignment) return [];

    type RosterEntry = {
      key: string;
      studentName: string;
      status: 'submitted' | 'pending';
      queueBucket: 'completed' | 'resubmitted' | 'revision' | 'pending';
      hasQuestion: boolean;
      submittedAt?: string;
      submission?: StudentSubmission;
    };

    const submittedNames = new Set(
      assignmentSubmissions.map((s) => s.studentName.toLowerCase())
    );

    const submittedEntries: RosterEntry[] = assignmentSubmissions.map((sub) => {
      const activeRevs = (sub.revisionTasks ?? []).filter(
        (t) => t.status !== 'draft' && t.status !== 'resolved'
      );
      const bucket: RosterEntry['queueBucket'] =
        sub.reviewState === 'resubmitted'
          ? 'resubmitted'
          : sub.reviewState === 'revision_requested' && activeRevs.length > 0
          ? 'revision'
          : 'completed';
      return {
        key: sub.id,
        studentName: sub.studentName,
        status: 'submitted',
        queueBucket: bucket,
        hasQuestion: submissionHasOpenQuestion(sub),
        submittedAt: sub.uploadedAt ?? sub.updatedAt,
        submission: sub,
      };
    });

    const baseBatchRoster =
      BATCH_ROSTERS[selectedBatch.id] ?? BATCH_PENDING_ROSTER[selectedBatch.id] ?? [];
    const joinedNames = (selectedBatch.members ?? []).map((m) => m.name);
    const seenNames = new Set<string>();
    const fullBatchRoster: string[] = [];
    [...joinedNames, ...baseBatchRoster].forEach((name) => {
      const key = name.toLowerCase();
      if (!seenNames.has(key)) {
        seenNames.add(key);
        fullBatchRoster.push(name);
      }
    });

    const pendingNames = fullBatchRoster.filter(
      (name) => !submittedNames.has(name.toLowerCase())
    );

    const pendingEntries: RosterEntry[] = pendingNames.map((name, idx) => ({
      key: `pending-${selectedBatch.id}-${idx}`,
      studentName: name,
      status: 'pending',
      queueBucket: 'pending',
      hasQuestion: false,
    }));

    return [...submittedEntries, ...pendingEntries];
  }, [selectedBatch, selectedAssignment, assignmentSubmissions]);

  const statusFilteredRoster = useMemo(() => {
    if (studentStatusFilter === 'all') return studentRosterEntries;
    if (studentStatusFilter === 'questions') {
      return studentRosterEntries.filter((entry) => entry.hasQuestion);
    }
    return studentRosterEntries.filter((entry) => entry.queueBucket === studentStatusFilter);
  }, [studentRosterEntries, studentStatusFilter]);

  const modalFilteredStudents = useMemo(() => {
    if (!studentSearch.trim()) return statusFilteredRoster;
    const q = studentSearch.toLowerCase();
    return statusFilteredRoster.filter((entry) =>
      entry.studentName.toLowerCase().includes(q)
    );
  }, [statusFilteredRoster, studentSearch]);

  const activeEntry = useMemo(() => {
    if (statusFilteredRoster.length === 0) return studentRosterEntries[0] ?? null;
    return (
      statusFilteredRoster.find((e) => e.key === activeStudentKey) ??
      statusFilteredRoster[0]
    );
  }, [statusFilteredRoster, studentRosterEntries, activeStudentKey]);

  const activeIndex = useMemo(() => {
    if (!activeEntry) return -1;
    return statusFilteredRoster.findIndex((e) => e.key === activeEntry.key);
  }, [statusFilteredRoster, activeEntry]);

  const currentSubmission = activeEntry?.submission ?? null;

  const handleSelectStudent = (entryKey: string) => {
    setActiveStudentKey(entryKey);
    setDocTypeFilter('all');
    setShowStudentListModal(false);
  };

  const handleStepStudent = (delta: -1 | 1) => {
    if (statusFilteredRoster.length === 0 || activeIndex < 0) return;
    const nextIdx = activeIndex + delta;
    if (nextIdx < 0 || nextIdx >= statusFilteredRoster.length) return;
    setActiveStudentKey(statusFilteredRoster[nextIdx].key);
    setDocTypeFilter('all');
  };

  const handleOpenCreateClass = () => {
    setClassName('');
    setClassProgram('B.Tech CSE');
    setClassAccent(FOLDER_COLORS[0].value);
    setCreatedBatch(null);
    setCopiedField(null);
    setShowCreateClassFlow(true);
  };

  const handleCreateClassSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!className.trim()) return;
    const batch = createBatch({
      name: className,
      program: classProgram,
      accent: classAccent,
    });
    setCreatedBatch(batch);
  };

  const handleCopy = (value: string, key: string) => {
    void navigator.clipboard?.writeText(value);
    setCopiedField(key);
    window.setTimeout(() => setCopiedField(null), 1800);
  };

  const handleConfirmDelete = () => {
    if (!deleteTarget) return;
    if (deleteTarget.kind === 'class') {
      const id = deleteTarget.batch.id;
      deleteBatch(id);
      if (selectedBatchId === id) {
        setSelectedBatchId(null);
        setSelectedAssignmentId(null);
      }
      if (infoBatchId === id) setInfoBatchId(null);
    } else {
      const id = deleteTarget.assignment.id;
      deleteAssignment(id);
      if (selectedAssignmentId === id) setSelectedAssignmentId(null);
    }
    setDeleteTarget(null);
  };

  const handleCommentOnDoc = (doc: AttachedDocument) => {
    setReviewTab('comments');
    setMentionRequest({
      mention: {
        id: `doc-${doc.id}`,
        kind: 'document',
        label: doc.name,
        targetId: doc.id,
        documentId: doc.id,
      },
      nonce: Date.now(),
    });
  };

  const handleInspectRevisionTask = (task: SubmissionRevisionTask) => {
    setReviewTab('uploads');
    setDocTypeFilter('all');
    setInspectRequest({ docId: task.documentId, taskId: task.id, nonce: Date.now() });
  };

  const handleHighlightRevision = (revisionId: string) => {
    setReviewTab('revisions');
    setRevisionHighlight({ revisionId, nonce: Date.now() });
  };

  const handleAskAboutRevision = (mention: CommentMention) => {
    setReviewTab('comments');
    setMentionRequest({ mention, nonce: Date.now() });
  };

  const handleClickMention = (mention: CommentMention) => {
    const nonce = Date.now();
    if (mention.kind === 'brief') {
      setInstructionFocus({ segment: 'brief', nonce });
      return;
    }
    if (mention.kind === 'task') {
      setInstructionFocus({ segment: 'tasks', itemId: mention.targetId, nonce });
      return;
    }
    if (mention.kind === 'criteria') {
      setInstructionFocus({ segment: 'criteria', itemId: mention.targetId, nonce });
      return;
    }
    if (mention.kind === 'revision' && mention.targetId) {
      handleHighlightRevision(mention.targetId);
      return;
    }
    if (mention.kind === 'document' && (mention.documentId || mention.targetId)) {
      setReviewTab('uploads');
      setDocTypeFilter('all');
      setDocHighlight({ docId: mention.documentId ?? mention.targetId ?? '', nonce });
    }
  };

  // Full screen in same tab for Creating or Editing an Assignment (reachable from @MentorClasses, @MentorBatchFolder, or @MentorSubmissionReview)
  if (wizardState.open) {
    return (
      <NewAssignmentWindow
        key={wizardState.editingAssignment?.id ?? `new-${selectedBatch?.id ?? 'all'}`}
        initialBatchId={selectedBatch?.id}
        editingAssignment={wizardState.editingAssignment}
        backLabel={selectedBatch ? selectedBatch.name : 'Classes'}
        mentorName={user?.name}
        onClose={() => setWizardState({ open: false, editingAssignment: null })}
      />
    );
  }

  // Shared PSDS Modals: Class Info Modal & Delete Confirmation Modal
  const sharedModals = (
    <>
      {infoBatch && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`${infoBatch.name} info`}
          onClick={() => setInfoBatchId(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="animate-fade-in flex max-h-[86dvh] w-full max-w-md flex-col overflow-hidden rounded-[3px]"
            style={{
              backgroundColor: 'var(--ps-bg-2)',
              border: '1px solid var(--ps-border-high)',
              boxShadow: 'var(--ps-shadow-dialog)',
            }}
          >
            <div
              className="flex items-center justify-between gap-3 px-5 py-3.5 shrink-0"
              style={{ borderBottom: '1px solid var(--ps-border-low)' }}
            >
              <div>
                <div className="flex items-center gap-2.5">
                  <span
                    className="flex h-6 w-6 items-center justify-center rounded-[2px] text-white"
                    style={{ backgroundColor: infoBatch.accent }}
                  >
                    <FolderOpen className="h-3.5 w-3.5" />
                  </span>
                  <h2 className="text-base font-semibold">{infoBatch.name}</h2>
                </div>
                <p className="mt-0.5 text-xs" style={{ color: 'var(--ps-text-low)' }}>
                  {infoBatch.program}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInfoBatchId(null)}
                className="ps-btn-flat h-7 w-7 shrink-0 p-0"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-3.5 p-5">
              <div className="grid grid-cols-2 gap-3">
                <div className="ps-card p-3">
                  <span
                    className="text-[10px] font-semibold uppercase tracking-[0.08em]"
                    style={{ color: 'var(--ps-text-muted)' }}
                  >
                    Students
                  </span>
                  <p className="mt-1 text-lg font-semibold">{infoBatch.studentCount}</p>
                </div>
                <div className="ps-card p-3">
                  <span
                    className="text-[10px] font-semibold uppercase tracking-[0.08em]"
                    style={{ color: 'var(--ps-text-muted)' }}
                  >
                    Assignments
                  </span>
                  <p className="mt-1 text-lg font-semibold">
                    {assignments.filter((a) => a.batchIds.includes(infoBatch.id)).length}
                  </p>
                </div>
              </div>

              <div className="ps-card p-4">
                <span
                  className="text-[10.5px] font-semibold uppercase tracking-[0.08em]"
                  style={{ color: 'var(--ps-text-muted)' }}
                >
                  Class Join Code
                </span>
                <div className="mt-1.5 flex items-center justify-between gap-2">
                  <span className="font-mono text-lg font-semibold tracking-wider">
                    {infoBatch.joinCode}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopy(infoBatch.joinCode, `info-code-${infoBatch.id}`)}
                    className="ps-btn-stroke h-8 px-3 text-xs"
                  >
                    {copiedField === `info-code-${infoBatch.id}` ? (
                      <>
                        <Check className="h-3.5 w-3.5" /> Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" /> Copy
                      </>
                    )}
                  </button>
                </div>
              </div>

              <div className="ps-card p-4">
                <span
                  className="inline-flex items-center gap-1 text-[10.5px] font-semibold uppercase tracking-[0.08em]"
                  style={{ color: 'var(--ps-text-muted)' }}
                >
                  <Link2 className="h-3 w-3" /> Student Invite Link
                </span>
                <div className="mt-1.5 flex items-center justify-between gap-2">
                  <span
                    className="truncate font-mono text-xs"
                    style={{ color: 'var(--ps-text-low)' }}
                  >
                    {infoBatch.joinLink}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopy(infoBatch.joinLink, `info-link-${infoBatch.id}`)}
                    className="ps-btn-stroke h-8 shrink-0 px-3 text-xs"
                  >
                    {copiedField === `info-link-${infoBatch.id}` ? (
                      <>
                        <Check className="h-3.5 w-3.5" /> Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" /> Copy
                      </>
                    )}
                  </button>
                </div>
              </div>

              {(infoBatch.members?.length ?? 0) > 0 && (
                <div className="ps-card p-4">
                  <span
                    className="text-[10.5px] font-semibold uppercase tracking-[0.08em]"
                    style={{ color: 'var(--ps-text-muted)' }}
                  >
                    Enrolled Students ({infoBatch.members?.length})
                  </span>
                  <div className="mt-2 space-y-1.5">
                    {(infoBatch.members ?? []).map((member) => (
                      <div
                        key={member.email}
                        className="flex items-center justify-between gap-2 text-xs"
                      >
                        <span className="truncate font-medium">{member.name}</span>
                        <span
                          className="truncate text-[11px]"
                          style={{ color: 'var(--ps-text-muted)' }}
                        >
                          {member.email}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div
              className="flex items-center justify-between gap-2 px-5 py-3.5 shrink-0"
              style={{
                borderTop: '1px solid var(--ps-border-low)',
                backgroundColor: 'var(--ps-utility-10)',
              }}
            >
              <button
                type="button"
                onClick={() => {
                  const target = infoBatch;
                  setInfoBatchId(null);
                  setDeleteTarget({ kind: 'class', batch: target });
                }}
                className="ps-btn-flat h-9 px-3 text-xs"
                style={{ color: 'var(--ps-red-4)' }}
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete Class
              </button>

              <button
                type="button"
                onClick={() => setInfoBatchId(null)}
                className="ps-btn-primary h-9 px-4 text-xs"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {deleteTarget && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/75 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Confirm deletion"
          onClick={() => setDeleteTarget(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="animate-fade-in w-full max-w-sm rounded-[3px] p-5 space-y-3.5"
            style={{
              backgroundColor: 'var(--ps-bg-2)',
              border: '1px solid var(--ps-border-high)',
              boxShadow: 'var(--ps-shadow-dialog)',
            }}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0" style={{ color: 'var(--ps-red-5)' }} />
                  <h3 className="text-sm sm:text-base font-semibold">
                    {deleteTarget.kind === 'class'
                      ? `Delete ${deleteTarget.batch.name}?`
                      : `Delete ${deleteTarget.assignment.code}?`}
                  </h3>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed" style={{ color: 'var(--ps-text-low)' }}>
                  {deleteTarget.kind === 'class'
                    ? `This will permanently remove ${deleteTarget.batch.name} and its batch submissions.`
                    : `This will permanently delete "${deleteTarget.assignment.title}" and all student submissions attached to it.`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="ps-btn-flat h-7 w-7 shrink-0 p-0"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="ps-btn-secondary h-9 px-4 text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="inline-flex h-9 items-center gap-1.5 rounded-[3px] px-4 text-xs font-semibold text-white transition-opacity hover:opacity-90"
                style={{ backgroundColor: 'var(--ps-red-6)' }}
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete {deleteTarget.kind === 'class' ? 'Class' : 'Assignment'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );

  // LEVEL 3: Two-Part Review Screen — Left: #MentorInstructions | Right: #SubmittedDocuments (with Next/Prev + #StudentList Modal)
  if (selectedAssignment && selectedBatch) {
    const completedCount = studentRosterEntries.filter((e) => e.queueBucket === 'completed').length;
    const resubmittedCount = studentRosterEntries.filter((e) => e.queueBucket === 'resubmitted').length;
    const revisionCount = studentRosterEntries.filter((e) => e.queueBucket === 'revision').length;
    const questionsCount = studentRosterEntries.filter((e) => e.hasQuestion).length;
    const pendingCount = studentRosterEntries.filter((e) => e.queueBucket === 'pending').length;
    const totalSubmittedCount = studentRosterEntries.filter((e) => e.status === 'submitted').length;
    const activeInitials = (activeEntry?.studentName ?? 'ST')
      .split(' ')
      .map((p) => p[0])
      .join('')
      .slice(0, 2)
      .toUpperCase();
    const canStepPrev = activeIndex > 0;
    const canStepNext = activeIndex >= 0 && activeIndex < statusFilteredRoster.length - 1;
    const filterSuffix =
      studentStatusFilter === 'completed'
        ? ' · Completed'
        : studentStatusFilter === 'resubmitted'
        ? ' · Resubmitted'
        : studentStatusFilter === 'revision'
        ? ' · In Revision'
        : studentStatusFilter === 'questions'
        ? ' · Questions'
        : studentStatusFilter === 'pending'
        ? ' · Pending'
        : '';

    const currentActiveRevs = (currentSubmission?.revisionTasks ?? []).filter(
      (t) => t.status !== 'resolved'
    );
    const currentFixedCount = currentActiveRevs.filter((t) => t.status === 'student_fixed').length;
    const currentResolvedCount = (currentSubmission?.revisionTasks ?? []).filter(
      (t) => t.status === 'resolved'
    ).length;
    const currentAllApproved = currentActiveRevs.length === 0 && currentResolvedCount > 0;

    return (
      <div className="mx-auto flex w-full max-w-[1400px] flex-col gap-3 animate-fade-in lg:flex-1 lg:min-h-0">
        <div className="ps-surface px-4 py-2.5 sm:px-5 shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <button
                type="button"
                onClick={() => {
                  setSelectedAssignmentId(null);
                  setActiveStudentKey(null);
                  setStudentSearch('');
                  setStudentStatusFilter('all');
                  setShowStudentListModal(false);
                }}
                className="ps-btn-secondary h-8 px-3 text-xs shrink-0"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Back to {selectedBatch.name}
              </button>
              <h1
                title={selectedAssignment.title}
                className="min-w-0 truncate text-base sm:text-[18px] font-semibold leading-tight"
              >
                {selectedAssignment.title}
              </h1>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              {resubmittedCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setStudentStatusFilter('resubmitted');
                    setShowStudentListModal(true);
                  }}
                  title="View resubmitted students ready for re-review"
                  className="ps-badge ps-badge-blue cursor-pointer transition-opacity hover:opacity-85"
                >
                  <Send className="h-3 w-3" />
                  {resubmittedCount} resubmitted
                </button>
              )}
              {revisionCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setStudentStatusFilter('revision');
                    setShowStudentListModal(true);
                  }}
                  title="View students currently in revision"
                  className="ps-badge ps-badge-orange cursor-pointer transition-opacity hover:opacity-85"
                >
                  <RotateCcw className="h-3 w-3" />
                  {revisionCount} in revision
                </button>
              )}
              {questionsCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setStudentStatusFilter('questions');
                    setShowStudentListModal(true);
                  }}
                  title="View students with unanswered questions"
                  className="ps-badge ps-badge-blue cursor-pointer transition-opacity hover:opacity-85"
                >
                  <HelpCircle className="h-3 w-3" />
                  {questionsCount} {questionsCount === 1 ? 'question' : 'questions'}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setStudentStatusFilter('completed');
                  setShowStudentListModal(true);
                }}
                title="View completed students"
                className="ps-badge ps-badge-green cursor-pointer transition-opacity hover:opacity-85"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                {completedCount} completed
              </button>
              <button
                type="button"
                onClick={() => {
                  setStudentStatusFilter('pending');
                  setShowStudentListModal(true);
                }}
                title="View pending students"
                className="ps-badge ps-badge-yellow cursor-pointer transition-opacity hover:opacity-85"
              >
                <Clock className="h-3.5 w-3.5" />
                {pendingCount} pending
              </button>
              <button
                type="button"
                onClick={() =>
                  setWizardState({ open: true, editingAssignment: selectedAssignment })
                }
                className="ps-btn-secondary h-8 px-3 text-xs"
              >
                <Edit3 className="h-3.5 w-3.5" />
                Edit
              </button>
              <button
                type="button"
                onClick={() =>
                  setDeleteTarget({ kind: 'assignment', assignment: selectedAssignment })
                }
                title="Delete assignment"
                aria-label="Delete assignment"
                className="ps-btn-flat h-8 w-8 p-0"
                style={{ color: 'var(--ps-red-4)' }}
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>

        <div className="grid gap-3.5 lg:flex-1 lg:min-h-0 lg:grid-cols-12 lg:grid-rows-[minmax(0,1fr)]">
          {/* LEFT PART: #MentorInstructions (Common Assignment Instructions) */}
          <aside className="flex min-h-0 flex-col lg:col-span-5">
            <InstructionsAccordion
              assignment={selectedAssignment}
              activeDocs={currentSubmission?.documents ?? []}
              focusTarget={instructionFocus}
              maxHeightClass="max-h-[55vh]"
              canManageAttachments
              onAddAttachments={(docs) => addAssignmentAttachments(selectedAssignment.id, docs)}
              onDeleteAttachment={(docId) =>
                deleteAssignmentAttachment(selectedAssignment.id, docId)
              }
            />
          </aside>

          {/* RIGHT PART: #SubmittedDocuments with Student Next/Previous Traversal + Search Modal Trigger */}
          <div className="flex min-h-0 flex-col lg:col-span-7">
            <section className="ps-surface flex flex-1 min-h-0 flex-col gap-3 p-3.5 sm:p-4 lg:overflow-hidden">
              <div className="shrink-0">
                {/* Student Traversal & Search Bar */}
                <div
                  className="flex flex-col gap-2 pb-2.5 sm:flex-row sm:items-center sm:justify-between"
                  style={{ borderBottom: '1px solid var(--ps-border-low)' }}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <button
                      type="button"
                      disabled={!canStepPrev}
                      onClick={() => handleStepStudent(-1)}
                      aria-label="Previous student"
                      title="Previous student"
                      className="ps-btn-secondary h-8 w-8 shrink-0 p-0"
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </button>

                    {activeEntry ? (
                      <div className="flex items-center gap-2.5 min-w-0 px-1">
                        <span
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold text-white"
                          style={{
                            backgroundColor:
                              activeEntry.status === 'submitted'
                                ? 'var(--ps-blue-7)'
                                : 'var(--ps-utility-40)',
                          }}
                        >
                          {activeInitials}
                        </span>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <h2 className="truncate text-base font-semibold">
                              {activeEntry.studentName}
                            </h2>
                            {currentSubmission?.reviewState === 'resubmitted' ? (
                              <span className="ps-badge ps-badge-blue">
                                <Send className="h-3 w-3" />
                                Resubmitted
                              </span>
                            ) : currentSubmission?.reviewState === 'revision_requested' &&
                              currentActiveRevs.length > 0 ? (
                              <span className="ps-badge ps-badge-orange">
                                <RotateCcw className="h-3 w-3" />
                                In Revision
                              </span>
                            ) : currentAllApproved ? (
                              <span className="ps-badge ps-badge-green">
                                <CheckCircle2 className="h-3 w-3" />
                                All Approved
                              </span>
                            ) : activeEntry.status === 'submitted' ? (
                              <span className="ps-badge ps-badge-green">Completed</span>
                            ) : (
                              <span className="ps-badge ps-badge-yellow">Pending</span>
                            )}
                            {currentActiveRevs.length > 0 && (
                              <span className="ps-badge ps-badge-neutral font-mono">
                                {currentFixedCount}/{currentActiveRevs.length} fixed
                              </span>
                            )}
                            {activeEntry.hasQuestion && (
                              <span className="ps-badge ps-badge-blue">
                                <HelpCircle className="h-3 w-3" />
                                Question
                              </span>
                            )}
                          </div>
                          <div
                            className="mt-0.5 flex flex-wrap items-center gap-2 text-xs"
                            style={{ color: 'var(--ps-text-low)' }}
                          >
                            <span>
                              {activeEntry.submittedAt
                                ? `Submitted ${formatDateTime(activeEntry.submittedAt)}`
                                : 'Not submitted yet'}
                            </span>
                            {activeIndex >= 0 && (
                              <>
                                <span>•</span>
                                <span
                                  className="font-mono text-[11px]"
                                  style={{ color: 'var(--ps-text-muted)' }}
                                >
                                  {activeIndex + 1} / {statusFilteredRoster.length}
                                  {filterSuffix}
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="px-2">
                        <h2 className="text-base font-semibold">No students in roster</h2>
                      </div>
                    )}

                    <button
                      type="button"
                      disabled={!canStepNext}
                      onClick={() => handleStepStudent(1)}
                      aria-label="Next student"
                      title="Next student"
                      className="ps-btn-secondary h-8 w-8 shrink-0 p-0"
                    >
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowStudentListModal(true)}
                    className="ps-btn-stroke h-8 shrink-0 px-3 text-xs self-start sm:self-auto"
                  >
                    <Search className="h-3.5 w-3.5" />
                    Search Students
                  </button>
                </div>

                {/* 3-Segment PSDS View Toggle: Uploads | Revisions | Comments */}
                {currentSubmission && (() => {
                  const activeRevisions = (currentSubmission.revisionTasks ?? []).filter(
                    (t) => t.status !== 'resolved'
                  );
                  const unsentDraftCount = activeRevisions.filter((t) => t.status === 'draft').length;
                  const openRevisionCount = activeRevisions.filter(
                    (t) => t.status === 'open' || t.status === 'draft'
                  ).length;

                  return (
                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                      <div
                        role="tablist"
                        aria-label="Switch between uploads, revisions, and comments"
                        className="ps-view-toggle"
                      >
                        <button
                          type="button"
                          role="tab"
                          aria-selected={reviewTab === 'uploads'}
                          onClick={() => setReviewTab('uploads')}
                          className="ps-view-toggle-opt px-3"
                        >
                          Uploads ({currentSubmission.documents.length})
                        </button>

                        <button
                          type="button"
                          role="tab"
                          aria-selected={reviewTab === 'revisions'}
                          onClick={() => setReviewTab('revisions')}
                          className="ps-view-toggle-opt px-3"
                        >
                          Revisions ({activeRevisions.length})
                          {openRevisionCount > 0 && (
                            <span
                              className="h-1.5 w-1.5 rounded-full"
                              style={{ backgroundColor: 'var(--ps-orange-6)' }}
                            />
                          )}
                        </button>

                        <button
                          type="button"
                          role="tab"
                          aria-selected={reviewTab === 'comments'}
                          onClick={() => setReviewTab('comments')}
                          className="ps-view-toggle-opt px-3"
                        >
                          Comments (
                          {(currentSubmission.studentRemarks ? 1 : 0) +
                            currentSubmission.comments.length}
                          )
                        </button>
                      </div>

                      {unsentDraftCount > 0 && (
                        <button
                          type="button"
                          onClick={() => publishRevisionRound(currentSubmission.id)}
                          className="ps-btn-primary h-7 px-3 text-[11px]"
                        >
                          <Send className="h-3 w-3" />
                          Send {unsentDraftCount} Revision{' '}
                          {unsentDraftCount === 1 ? 'Task' : 'Tasks'}
                        </button>
                      )}
                    </div>
                  );
                })()}
              </div>

              {!currentSubmission ? (
                <div
                  className="flex flex-1 flex-col items-center justify-center rounded-[3px] border border-dashed px-6 py-10 text-center space-y-3"
                  style={{ borderColor: 'var(--ps-border-high)' }}
                >
                  <Clock className="mx-auto h-8 w-8" style={{ color: 'var(--ps-yellow-6)' }} />
                  {totalSubmittedCount === 0 ? (
                    <>
                      <div>
                        <p className="text-sm font-semibold">
                          No submissions yet for {selectedAssignment.code}
                        </p>
                        <p className="mt-1 max-w-sm text-xs" style={{ color: 'var(--ps-text-low)' }}>
                          None of the {studentRosterEntries.length} students in {selectedBatch.name} have uploaded deliverables yet. Due {formatShortDate(selectedAssignment.dueDate)}.
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() =>
                            setWizardState({ open: true, editingAssignment: selectedAssignment })
                          }
                          className="ps-btn-secondary h-8 px-3.5 text-xs"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          Edit Assignment
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedAssignmentId(null);
                            setActiveStudentKey(null);
                          }}
                          className="ps-btn-primary h-8 px-3.5 text-xs"
                        >
                          <ArrowLeft className="h-3.5 w-3.5" />
                          Back to {selectedBatch.name}
                        </button>
                      </div>
                    </>
                  ) : (
                    <>
                      <div>
                        <p className="text-sm font-semibold">
                          {activeEntry
                            ? `${activeEntry.studentName} has not submitted yet`
                            : 'No student selected'}
                        </p>
                        <p className="mt-1 text-xs" style={{ color: 'var(--ps-text-low)' }}>
                          Use Previous / Next above or open the student list to jump to one of the {totalSubmittedCount} submitted students.
                        </p>
                      </div>
                      <div className="pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            setStudentStatusFilter('completed');
                            setShowStudentListModal(true);
                          }}
                          className="ps-btn-secondary h-8 px-3.5 text-xs"
                        >
                          <Search className="h-3.5 w-3.5" />
                          Browse Submitted Students
                        </button>
                      </div>
                    </>
                  )}
                </div>
              ) : reviewTab === 'uploads' ? (
                <div className="flex-1 min-h-0 overflow-y-auto pr-1 space-y-3.5">
                  {currentSubmission.documents.length > 1 && (
                    <div className="ps-tabs" role="tablist" aria-label="Filter deliverable type">
                      {(
                        [
                          { id: 'all', label: `All (${currentSubmission.documents.length})` },
                          {
                            id: 'file',
                            label: `Files (${
                              currentSubmission.documents.filter(
                                (d) => resolveSourceType(d) === 'file'
                              ).length
                            })`,
                          },
                          {
                            id: 'github',
                            label: `GitHub (${
                              currentSubmission.documents.filter(
                                (d) => resolveSourceType(d) === 'github'
                              ).length
                            })`,
                          },
                          {
                            id: 'code',
                            label: `Code (${
                              currentSubmission.documents.filter(
                                (d) => resolveSourceType(d) === 'code'
                              ).length
                            })`,
                          },
                          {
                            id: 'link',
                            label: `Links (${
                              currentSubmission.documents.filter(
                                (d) => resolveSourceType(d) === 'link'
                              ).length
                            })`,
                          },
                        ] as const
                      ).map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          role="tab"
                          aria-selected={docTypeFilter === tab.id}
                          onClick={() => setDocTypeFilter(tab.id)}
                          className="ps-tab"
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>
                  )}

                  <DocumentTileGrid
                    documents={
                      docTypeFilter === 'all'
                        ? currentSubmission.documents
                        : currentSubmission.documents.filter(
                            (d) => resolveSourceType(d) === docTypeFilter
                          )
                    }
                    viewerRole="mentor"
                    subjectName={selectedAssignment.subjectName}
                    revisionTasks={currentSubmission.revisionTasks ?? []}
                    revisionRound={currentSubmission.revisionRound ?? 0}
                    externalInspect={inspectRequest}
                    highlightTarget={docHighlight}
                    onAddRevisionTask={(input) => addRevisionTask(currentSubmission.id, input)}
                    onUpdateRevisionTask={(taskId, patch) =>
                      updateRevisionTask(currentSubmission.id, taskId, patch)
                    }
                    onDeleteRevisionTask={(taskId) =>
                      deleteRevisionTask(currentSubmission.id, taskId)
                    }
                    onPublishRevisionRound={() => publishRevisionRound(currentSubmission.id)}
                    onToggleRevisionResolved={(taskId) =>
                      toggleRevisionResolved(currentSubmission.id, taskId)
                    }
                    onSendBackRevisionTask={(taskId) =>
                      sendBackRevisionTask(currentSubmission.id, taskId)
                    }
                    onCommentOnDoc={handleCommentOnDoc}
                    onPostQuickComment={(text, mentions) =>
                      addMentorComment(currentSubmission.id, text, mentions, [])
                    }
                    columns={2}
                  />
                </div>
              ) : reviewTab === 'revisions' ? (
                <div className="flex-1 min-h-0 overflow-y-auto pr-1">
                  <SubmissionRevisionsPanel
                    viewerRole="mentor"
                    reviewState={currentSubmission.reviewState}
                    revisionTasks={currentSubmission.revisionTasks ?? []}
                    highlightTarget={revisionHighlight}
                    onInspectRevisionTask={handleInspectRevisionTask}
                    onAskAboutRevision={handleAskAboutRevision}
                    onUpdateRevisionTask={(taskId, patch) =>
                      updateRevisionTask(currentSubmission.id, taskId, patch)
                    }
                    onToggleRevisionResolved={(taskId) =>
                      toggleRevisionResolved(currentSubmission.id, taskId)
                    }
                    onSendBackRevisionTask={(taskId) =>
                      sendBackRevisionTask(currentSubmission.id, taskId)
                    }
                    onDeleteRevisionTask={(taskId) =>
                      deleteRevisionTask(currentSubmission.id, taskId)
                    }
                    onPublishRevisionRound={() => publishRevisionRound(currentSubmission.id)}
                  />
                </div>
              ) : (
                <div className="flex flex-1 min-h-0 flex-col">
                  <SubmissionCommentsPanel
                    key={currentSubmission.id}
                    assignment={selectedAssignment}
                    viewerRole="mentor"
                    studentName={currentSubmission.studentName}
                    studentRemarks={currentSubmission.studentRemarks}
                    studentSubmittedAt={
                      currentSubmission.uploadedAt ?? currentSubmission.updatedAt
                    }
                    documents={currentSubmission.documents}
                    revisionTasks={currentSubmission.revisionTasks ?? []}
                    comments={currentSubmission.comments}
                    externalMentionRequest={mentionRequest}
                    onConsumeMentionRequest={() => setMentionRequest(null)}
                    onPostComment={(text, mentions, attachments) =>
                      addMentorComment(currentSubmission.id, text, mentions, attachments)
                    }
                    onEditComment={(commentId, nextText) =>
                      editComment(currentSubmission.id, commentId, nextText)
                    }
                    onDeleteComment={(commentId) =>
                      deleteMentorComment(currentSubmission.id, commentId)
                    }
                    onClickMention={handleClickMention}
                    onHighlightRevision={handleHighlightRevision}
                  />
                </div>
              )}
            </section>
          </div>
        </div>

        {/* PSDS Pop-up Modal: #StudentList (All / Resubmitted / In Revision / Questions / Completed / Pending + Search) */}
        {showStudentListModal && (
          <div
            className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-4"
            role="dialog"
            aria-modal="true"
            aria-label="Student list"
            onClick={() => setShowStudentListModal(false)}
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
                className="flex items-center justify-between gap-3 px-5 py-3.5 shrink-0"
                style={{ borderBottom: '1px solid var(--ps-border-low)' }}
              >
                <div className="flex items-center gap-2">
                  <h2 className="text-base font-semibold">Students</h2>
                  <span className="ps-badge ps-badge-neutral">
                    {modalFilteredStudents.length} shown
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowStudentListModal(false)}
                  aria-label="Close student list"
                  className="ps-btn-flat h-7 w-7 shrink-0 p-0"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div
                className="space-y-3 px-5 py-3 shrink-0"
                style={{ borderBottom: '1px solid var(--ps-border-low)' }}
              >
                <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Filter students">
                  {(
                    [
                      { id: 'all', label: `All (${studentRosterEntries.length})` },
                      { id: 'resubmitted', label: `Resubmitted (${resubmittedCount})` },
                      { id: 'revision', label: `In Revision (${revisionCount})` },
                      { id: 'questions', label: `Questions (${questionsCount})` },
                      { id: 'completed', label: `Completed (${completedCount})` },
                      { id: 'pending', label: `Pending (${pendingCount})` },
                    ] as const
                  ).map((tab) => {
                    const active = studentStatusFilter === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setStudentStatusFilter(tab.id)}
                        className="rounded-[2px] px-2.5 py-1 text-[11px] font-semibold transition-colors"
                        style={{
                          backgroundColor: active ? 'var(--ps-action-bg)' : 'var(--ps-bg-3)',
                          color: active ? '#ffffff' : 'var(--ps-text-low)',
                          border: `1px solid ${active ? 'var(--ps-action-bg)' : 'var(--ps-border-low)'}`,
                        }}
                      >
                        {tab.label}
                      </button>
                    );
                  })}
                </div>

                <div className="relative">
                  <Search
                    className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2"
                    style={{ color: 'var(--ps-text-muted)' }}
                  />
                  <input
                    autoFocus
                    type="text"
                    value={studentSearch}
                    onChange={(e) => setStudentSearch(e.target.value)}
                    placeholder="Search student name..."
                    className="ps-input h-9 pl-8.5 pr-8 text-xs"
                  />
                  {studentSearch && (
                    <button
                      type="button"
                      onClick={() => setStudentSearch('')}
                      aria-label="Clear search"
                      className="ps-btn-flat absolute right-1.5 top-1/2 h-6 w-6 -translate-y-1/2 p-0"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>

              <div className="flex-1 space-y-2 overflow-y-auto px-5 py-4">
                {modalFilteredStudents.length === 0 ? (
                  <p className="py-10 text-center text-xs" style={{ color: 'var(--ps-text-muted)' }}>
                    No matching students.
                  </p>
                ) : (
                  modalFilteredStudents.map((entry) => {
                    const active = activeEntry?.key === entry.key;
                    const initials = entry.studentName
                      .split(' ')
                      .map((p) => p[0])
                      .join('')
                      .slice(0, 2)
                      .toUpperCase();
                    const commentCount = entry.submission?.comments.length ?? 0;

                    return (
                      <button
                        key={entry.key}
                        type="button"
                        onClick={() => handleSelectStudent(entry.key)}
                        className="ps-card flex w-full items-center justify-between gap-3 px-3.5 py-3 text-left transition-all"
                        style={{
                          borderColor: active ? 'var(--ps-blue-5)' : 'var(--ps-border-low)',
                          backgroundColor: active ? 'var(--ps-badge-blue-bg)' : 'var(--ps-bg-3)',
                        }}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span
                            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold text-white"
                            style={{
                              backgroundColor:
                                entry.status === 'submitted'
                                  ? 'var(--ps-blue-7)'
                                  : 'var(--ps-utility-40)',
                            }}
                          >
                            {initials}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-xs font-semibold">{entry.studentName}</p>
                            <p className="mt-0.5 text-[11px]" style={{ color: 'var(--ps-text-low)' }}>
                              {entry.submittedAt
                                ? formatDateTime(entry.submittedAt)
                                : 'Not submitted yet'}
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-col items-end gap-1 shrink-0">
                          <div className="flex items-center gap-1">
                            {entry.hasQuestion && (
                              <span className="ps-badge ps-badge-blue h-5 px-1.5 text-[9.5px]">
                                <HelpCircle className="h-2.5 w-2.5" />
                                Question
                              </span>
                            )}
                            {entry.queueBucket === 'resubmitted' ? (
                              <span className="ps-badge ps-badge-blue">
                                Resubmitted
                              </span>
                            ) : entry.queueBucket === 'revision' ? (
                              <span className="ps-badge ps-badge-orange">
                                In Revision
                              </span>
                            ) : entry.queueBucket === 'completed' ? (
                              <span className="ps-badge ps-badge-green">Completed</span>
                            ) : (
                              <span className="ps-badge ps-badge-yellow">Pending</span>
                            )}
                          </div>
                          <div className="flex items-center gap-2 text-[10.5px]" style={{ color: 'var(--ps-text-low)' }}>
                            {(() => {
                              const revs = (entry.submission?.revisionTasks ?? []).filter(
                                (t) => t.status !== 'resolved' && t.status !== 'draft'
                              );
                              if (revs.length === 0) return null;
                              const f = revs.filter((t) => t.status === 'student_fixed').length;
                              return (
                                <span className="font-mono">
                                  {f}/{revs.length} fixed
                                </span>
                              );
                            })()}
                            {commentCount > 0 && (
                              <span className="inline-flex items-center gap-1">
                                <MessageSquare className="h-3 w-3" />
                                {commentCount}
                              </span>
                            )}
                          </div>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        )}

        {sharedModals}
      </div>
    );
  }

  // LEVEL 2: Inside a Batch Folder — Unified Assignments Grid (with Edit / Delete & Class Info)
  if (selectedBatch) {
    return (
      <div className="mx-auto flex w-full max-w-[1400px] flex-col gap-3 animate-fade-in lg:flex-1 lg:min-h-0">
        <div className="ps-surface px-4 py-3 sm:px-5 shrink-0">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <button
                type="button"
                onClick={() => {
                  setSelectedBatchId(null);
                  setSearch('');
                }}
                className="ps-btn-secondary mt-0.5 h-8 shrink-0 px-3 text-xs"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Classes
              </button>

              <div>
                <div
                  className="flex flex-wrap items-center gap-2 text-xs"
                  style={{ color: 'var(--ps-text-low)' }}
                >
                  <span
                    className="inline-flex h-5 w-5 items-center justify-center rounded-[2px] text-white"
                    style={{ backgroundColor: selectedBatch.accent }}
                  >
                    <FolderOpen className="h-3 w-3" />
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Users className="h-3.5 w-3.5" />
                    {selectedBatch.studentCount} students
                  </span>
                  <span>•</span>
                  <span className="font-mono text-[11px]" style={{ color: 'var(--ps-text-muted)' }}>
                    Code: {selectedBatch.joinCode}
                  </span>
                </div>
                <h1 className="mt-1 text-[20px] font-semibold">{selectedBatch.name}</h1>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
              <button
                type="button"
                onClick={() => setInfoBatchId(selectedBatch.id)}
                className="ps-btn-secondary h-9 px-3.5 text-xs"
              >
                <Info className="h-3.5 w-3.5" />
                Class Info &amp; Links
              </button>

              <button
                type="button"
                onClick={() => setWizardState({ open: true, editingAssignment: null })}
                className="ps-btn-primary h-9 px-4 text-xs"
              >
                <Plus className="h-4 w-4" />
                Add New Assignment
              </button>
            </div>
          </div>
        </div>

        <section className="ps-surface flex flex-col gap-4 p-4 sm:p-5 lg:flex-1 lg:min-h-0 lg:overflow-hidden">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between shrink-0">
            <h2 className="text-[20px] font-semibold">Assignments</h2>

            <div className="relative w-full sm:w-72">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2"
                style={{ color: 'var(--ps-text-muted)' }}
              />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search assignment, subject, code..."
                className="ps-input h-8 pl-8.5 pr-3 text-xs"
              />
            </div>
          </div>

          {batchAssignments.length === 0 && (
            <div
              className="flex flex-wrap items-center justify-between gap-3 rounded-[3px] px-4 py-3 text-xs shrink-0"
              style={{
                backgroundColor: 'var(--ps-utility-10)',
                border: '1px solid var(--ps-border-low)',
              }}
            >
              <div>
                <p className="font-semibold" style={{ color: 'var(--ps-text-high)' }}>
                  No assignments published to {selectedBatch.name} yet
                </p>
                <p className="mt-0.5" style={{ color: 'var(--ps-text-low)' }}>
                  Publish your first assignment below, or share join code{' '}
                  <span className="font-mono font-semibold">{selectedBatch.joinCode}</span> with students.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setWizardState({ open: true, editingAssignment: null })}
                className="ps-btn-primary h-8 px-3.5 text-xs shrink-0"
              >
                <Plus className="h-3.5 w-3.5" />
                Create First Assignment
              </button>
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 content-start lg:flex-1 lg:min-h-0 lg:overflow-y-auto lg:pr-1">
            {/* Add New Assignment Tile */}
            <button
              type="button"
              onClick={() => setWizardState({ open: true, editingAssignment: null })}
              className="ps-card ps-card-interactive group flex min-h-[224px] flex-col items-center justify-center p-6 text-center"
              style={{ borderStyle: 'dashed', borderColor: 'var(--ps-border-high)' }}
            >
              <div
                className="flex h-11 w-11 items-center justify-center rounded-[3px] transition-colors"
                style={{
                  backgroundColor: 'var(--ps-utility-20)',
                  color: 'var(--ps-action-text)',
                }}
              >
                <Plus className="h-5 w-5" />
              </div>
              <p className="mt-3.5 text-sm font-semibold">Add New Assignment</p>
              <p className="mt-1 max-w-[235px] text-xs" style={{ color: 'var(--ps-text-low)' }}>
                Create a new assignment for{' '}
                <span className="whitespace-nowrap">{selectedBatch.name}</span>
              </p>
            </button>

            {filteredAssignments.map((asg) => {
              const subs = uploadedSubmissions.filter(
                (s) => s.assignmentId === asg.id && s.batchId === selectedBatch.id
              );
              const totalComments = subs.reduce((sum, s) => sum + s.comments.length, 0);
              const resubCount = subs.filter((s) => s.reviewState === 'resubmitted').length;
              const qCount = subs.filter((s) => submissionHasOpenQuestion(s)).length;
              const lastActivity = getLastActivity(subs);
              const menuKey = `asg-menu-${asg.id}`;
              const menuOpen = openMenuKey === menuKey;

              return (
                <div
                  key={asg.id}
                  onClick={() => {
                    setSelectedAssignmentId(asg.id);
                    setActiveStudentKey(subs[0]?.id ?? null);
                  }}
                  className="ps-card ps-card-interactive group relative flex min-h-[224px] cursor-pointer flex-col justify-between p-5 text-left"
                >
                  <div className="min-w-0">
                    {/* Code, Due Date & PSDS Action Menu (Edit / Delete) */}
                    <div className="flex items-center justify-between gap-2">
                      <div
                        className="flex items-center gap-2 text-[11px]"
                        style={{ color: 'var(--ps-text-muted)' }}
                      >
                        <span className="font-mono font-semibold">{asg.code}</span>
                        <span>•</span>
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="h-3 w-3" />
                          {formatShortDate(asg.dueDate)}
                        </span>
                      </div>

                      <div className="relative" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() => setOpenMenuKey(menuOpen ? null : menuKey)}
                          aria-label={`Options for ${asg.title}`}
                          className="ps-btn-flat h-7 w-7 p-0"
                        >
                          <MoreVertical className="h-4 w-4" />
                        </button>

                        {menuOpen && (
                          <div className="ps-menu animate-fade-in absolute right-0 top-8 z-30">
                            <button
                              type="button"
                              onClick={() => {
                                setOpenMenuKey(null);
                                setSelectedAssignmentId(asg.id);
                                setActiveStudentKey(subs[0]?.id ?? null);
                              }}
                              className="ps-menu-item"
                            >
                              <ArrowUpRight className="h-3.5 w-3.5" />
                              Open Submissions
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setOpenMenuKey(null);
                                setWizardState({ open: true, editingAssignment: asg });
                              }}
                              className="ps-menu-item"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                              Edit Assignment
                            </button>
                            <div
                              className="my-1"
                              style={{ borderTop: '1px solid var(--ps-border-low)' }}
                            />
                            <button
                              type="button"
                              onClick={() => {
                                setOpenMenuKey(null);
                                setDeleteTarget({ kind: 'assignment', assignment: asg });
                              }}
                              className="ps-menu-item ps-menu-item-danger"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              Delete Assignment
                            </button>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="mt-2 flex items-center gap-2 min-w-0">
                      <p
                        title={asg.subjectName}
                        className="truncate text-[11px] font-semibold uppercase tracking-[0.08em]"
                        style={{ color: 'var(--ps-action-text)' }}
                      >
                        {asg.subjectName}
                      </p>
                      {asg.batchIds.length > 1 && (
                        <span className="ps-badge ps-badge-neutral h-5 shrink-0 px-1.5 text-[9.5px]">
                          {asg.batchIds.length} Classes
                        </span>
                      )}
                    </div>

                    <h3
                      title={asg.title}
                      className="mt-1 line-clamp-2 text-base font-semibold leading-snug"
                    >
                      {asg.title}
                    </h3>

                    {(resubCount > 0 || qCount > 0) && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {resubCount > 0 && (
                          <span className="ps-badge ps-badge-blue h-5 px-1.5 text-[9.5px]">
                            <Send className="h-2.5 w-2.5" />
                            {resubCount} resubmitted
                          </span>
                        )}
                        {qCount > 0 && (
                          <span className="ps-badge ps-badge-orange h-5 px-1.5 text-[9.5px]">
                            <HelpCircle className="h-2.5 w-2.5" />
                            {qCount} {qCount === 1 ? 'question' : 'questions'}
                          </span>
                        )}
                      </div>
                    )}

                    <div
                      className="mt-3.5 flex items-start gap-1.5 rounded-[2px] px-2.5 py-2 text-[11.5px]"
                      style={{
                        backgroundColor: 'var(--ps-utility-10)',
                        border: '1px solid var(--ps-border-low)',
                        color: 'var(--ps-text-low)',
                      }}
                    >
                      <Activity className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      <span className="line-clamp-2 leading-snug">{lastActivity}</span>
                    </div>
                  </div>

                  <div
                    className="mt-4 flex items-center justify-between pt-3 text-xs"
                    style={{ borderTop: '1px solid var(--ps-border-low)' }}
                  >
                    <div className="flex items-center gap-3.5 text-[11.5px]">
                      <span className="inline-flex items-center gap-1 font-semibold">
                        <Users className="h-3.5 w-3.5" style={{ color: 'var(--ps-action-text)' }} />
                        {subs.length} submitted
                      </span>
                      <span
                        className="inline-flex items-center gap-1"
                        style={{ color: 'var(--ps-text-low)' }}
                      >
                        <MessageSquare className="h-3.5 w-3.5" />
                        {totalComments} {totalComments === 1 ? 'comment' : 'comments'}
                      </span>
                    </div>

                    <ArrowUpRight className="h-4 w-4" style={{ color: 'var(--ps-action-text)' }} />
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {sharedModals}
      </div>
    );
  }

  // LEVEL 1: Select Class / Batch — Folder UI Icons + Create Common Assignment + Class Info / Delete
  return (
    <div className="mx-auto flex w-full max-w-[1400px] flex-col animate-fade-in lg:flex-1 lg:min-h-0">
      <section className="ps-surface flex flex-col p-5 sm:p-6 lg:flex-1 lg:min-h-0 lg:overflow-hidden">
        <div
          className="flex flex-col gap-3 pb-4 shrink-0 sm:flex-row sm:items-center sm:justify-between"
          style={{ borderBottom: '1px solid var(--ps-border-low)' }}
        >
          <div className="flex items-center gap-2.5">
            <h1 className="text-[24px] font-semibold">Classes</h1>
            <span className="ps-badge ps-badge-neutral">{batches.length}</span>
          </div>

          <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setCalendarOpen(true)}
              className="ps-btn-secondary h-9 px-3.5 text-xs"
            >
              <Calendar className="h-4 w-4" style={{ color: 'var(--ps-action-text)' }} />
              Calendar
            </button>

            <button
              type="button"
              disabled={batches.length === 0}
              onClick={() => setWizardState({ open: true, editingAssignment: null })}
              className="ps-btn-stroke h-9 px-4 text-xs"
            >
              <FilePlus2 className="h-4 w-4" />
              Add Assignment
            </button>

            <button
              type="button"
              onClick={handleOpenCreateClass}
              className="ps-btn-primary h-9 px-4 text-xs"
            >
              <FolderPlus className="h-4 w-4" />
              Add New Class
            </button>
          </div>
        </div>

        {batches.length === 0 && (
          <div
            className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-[3px] px-4 py-3 text-xs shrink-0"
            style={{
              backgroundColor: 'var(--ps-utility-10)',
              border: '1px solid var(--ps-border-low)',
            }}
          >
            <div>
              <p className="font-semibold" style={{ color: 'var(--ps-text-high)' }}>
                No classes yet
              </p>
              <p className="mt-0.5" style={{ color: 'var(--ps-text-low)' }}>
                Create your first class to publish assignments and review student submissions.
              </p>
            </div>
            <button
              type="button"
              onClick={handleOpenCreateClass}
              className="ps-btn-primary h-8 px-3.5 text-xs shrink-0"
            >
              <FolderPlus className="h-3.5 w-3.5" />
              Add New Class
            </button>
          </div>
        )}

        <div className="mt-5 grid gap-5 sm:grid-cols-2 lg:grid-cols-4 content-start lg:flex-1 lg:min-h-0 lg:overflow-y-auto lg:pr-1">
          {batches.map((batch) => {
            const menuKey = `batch-menu-${batch.id}`;
            const menuOpen = openMenuKey === menuKey;

            return (
              <div
                key={batch.id}
                onClick={() => setSelectedBatchId(batch.id)}
                className="ps-card ps-card-interactive group relative flex cursor-pointer flex-col items-center px-5 py-7 text-center"
              >
                {/* Subtle PSDS Action Menu (Class Info, Copy Links, Delete Class) */}
                <div
                  className="absolute right-2.5 top-2.5 z-20"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    onClick={() => setOpenMenuKey(menuOpen ? null : menuKey)}
                    aria-label={`Class options for ${batch.name}`}
                    className="ps-btn-flat h-7 w-7 p-0"
                  >
                    <MoreVertical className="h-4 w-4" />
                  </button>

                  {menuOpen && (
                    <div className="ps-menu animate-fade-in absolute right-0 top-8 z-30">
                      <button
                        type="button"
                        onClick={() => {
                          setOpenMenuKey(null);
                          setInfoBatchId(batch.id);
                        }}
                        className="ps-menu-item"
                      >
                        <Info className="h-3.5 w-3.5" />
                        Class Info &amp; Links
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          handleCopy(batch.joinCode, `menu-code-${batch.id}`);
                          setOpenMenuKey(null);
                        }}
                        className="ps-menu-item"
                      >
                        <Copy className="h-3.5 w-3.5" />
                        Copy Join Code
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          handleCopy(batch.joinLink, `menu-link-${batch.id}`);
                          setOpenMenuKey(null);
                        }}
                        className="ps-menu-item"
                      >
                        <Link2 className="h-3.5 w-3.5" />
                        Copy Invite Link
                      </button>
                      <div
                        className="my-1"
                        style={{ borderTop: '1px solid var(--ps-border-low)' }}
                      />
                      <button
                        type="button"
                        onClick={() => {
                          setOpenMenuKey(null);
                          setDeleteTarget({ kind: 'class', batch });
                        }}
                        className="ps-menu-item ps-menu-item-danger"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Delete Class
                      </button>
                    </div>
                  )}
                </div>

                <BatchFolderIcon accent={batch.accent} />

                <h2 className="mt-4 text-base font-semibold">{batch.name}</h2>
                <p className="mt-1 text-xs" style={{ color: 'var(--ps-text-low)' }}>
                  {batch.studentCount} {batch.studentCount === 1 ? 'student' : 'students'}
                </p>
              </div>
            );
          })}

          <button
            type="button"
            onClick={handleOpenCreateClass}
            className="ps-card ps-card-interactive group flex flex-col items-center justify-center px-5 py-7 text-center"
            style={{ borderStyle: 'dashed', borderColor: 'var(--ps-border-high)' }}
          >
            <div
              className="flex h-12 w-12 items-center justify-center rounded-[3px]"
              style={{
                backgroundColor: 'var(--ps-utility-20)',
                color: 'var(--ps-action-text)',
              }}
            >
              <Plus className="h-6 w-6" />
            </div>
            <p className="mt-4 text-sm font-semibold">Add New Class</p>
            <p className="mt-1 text-xs" style={{ color: 'var(--ps-text-muted)' }}>
              Generate invite link &amp; code
            </p>
          </button>
        </div>
      </section>

      {/* PSDS Dialog: Create New Class 2-Step Flow */}
      {showCreateClassFlow && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Create new class flow"
        >
          <div
            className="animate-fade-in flex max-h-[86dvh] w-full max-w-md flex-col overflow-hidden rounded-[3px]"
            style={{
              backgroundColor: 'var(--ps-bg-2)',
              border: '1px solid var(--ps-border-high)',
              boxShadow: 'var(--ps-shadow-dialog)',
            }}
          >
            {!createdBatch ? (
              <form onSubmit={handleCreateClassSubmit} className="flex min-h-0 flex-1 flex-col">
                <div
                  className="flex items-center justify-between gap-3 px-5 py-3.5 shrink-0"
                  style={{ borderBottom: '1px solid var(--ps-border-low)' }}
                >
                  <div>
                    <h2 className="text-base font-semibold">New Class</h2>
                    <p className="mt-0.5 text-xs" style={{ color: 'var(--ps-text-low)' }}>
                      Step 1 of 2 — Name your class to generate a join link &amp; code.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowCreateClassFlow(false)}
                    className="ps-btn-flat h-7 w-7 shrink-0 p-0"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto space-y-4 p-5">
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold">Batch / Class Name</label>
                    <input
                      required
                      autoFocus
                      type="text"
                      value={className}
                      onChange={(e) => setClassName(e.target.value)}
                      placeholder="e.g., Squad 72"
                      className="ps-input h-10 px-3"
                    />
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-semibold">
                      Program / Cohort (Optional)
                    </label>
                    <input
                      type="text"
                      value={classProgram}
                      onChange={(e) => setClassProgram(e.target.value)}
                      placeholder="e.g., B.Tech CSE · Year 1"
                      className="ps-input h-10 px-3"
                    />
                  </div>

                  <div>
                    <label className="mb-2 block text-xs font-semibold">Folder Color</label>
                    <div className="flex items-center gap-2.5">
                      {FOLDER_COLORS.map((c) => (
                        <button
                          key={c.value}
                          type="button"
                          onClick={() => setClassAccent(c.value)}
                          title={c.label}
                          style={{
                            backgroundColor: c.value,
                            outline:
                              classAccent === c.value ? '2px solid var(--ps-text-high)' : 'none',
                            outlineOffset: '2px',
                          }}
                          className="h-7 w-7 rounded-full transition-transform hover:scale-105"
                        />
                      ))}
                    </div>
                  </div>
                </div>

                <div
                  className="flex justify-end gap-2 px-5 py-3.5 shrink-0"
                  style={{
                    borderTop: '1px solid var(--ps-border-low)',
                    backgroundColor: 'var(--ps-utility-10)',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => setShowCreateClassFlow(false)}
                    className="ps-btn-secondary h-9 px-4 text-xs"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={!className.trim()}
                    className="ps-btn-primary h-9 px-4 text-xs"
                  >
                    Create Class
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </form>
            ) : (
              <div className="flex min-h-0 flex-1 flex-col">
                <div
                  className="flex items-center justify-between gap-3 px-5 py-3.5 shrink-0"
                  style={{ borderBottom: '1px solid var(--ps-border-low)' }}
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <CheckCircle2
                        className="h-4 w-4 shrink-0"
                        style={{ color: 'var(--ps-green-4)' }}
                      />
                      <h2 className="text-base font-semibold">{createdBatch.name} Created</h2>
                    </div>
                    <p className="mt-0.5 text-xs" style={{ color: 'var(--ps-text-low)' }}>
                      Step 2 of 2 — Share the class code or invite link so students can join.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowCreateClassFlow(false)}
                    className="ps-btn-flat h-7 w-7 shrink-0 p-0"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto space-y-3.5 p-5">
                  <div className="ps-card p-4">
                    <span
                      className="text-[10.5px] font-semibold uppercase tracking-[0.08em]"
                      style={{ color: 'var(--ps-text-muted)' }}
                    >
                      Class Code
                    </span>
                    <div className="mt-1.5 flex items-center justify-between gap-2">
                      <span className="font-mono text-xl font-semibold tracking-wider">
                        {createdBatch.joinCode}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCopy(createdBatch.joinCode, 'create-code')}
                        className="ps-btn-stroke h-8 px-3 text-xs"
                      >
                        {copiedField === 'create-code' ? (
                          <>
                            <Check className="h-3.5 w-3.5" />
                            Copied
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" />
                            Copy Code
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  <div className="ps-card p-4">
                    <span
                      className="inline-flex items-center gap-1 text-[10.5px] font-semibold uppercase tracking-[0.08em]"
                      style={{ color: 'var(--ps-text-muted)' }}
                    >
                      <Link2 className="h-3 w-3" /> Invite Link
                    </span>
                    <div className="mt-1.5 flex items-center justify-between gap-2">
                      <span
                        className="truncate font-mono text-xs"
                        style={{ color: 'var(--ps-text-low)' }}
                      >
                        {createdBatch.joinLink}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCopy(createdBatch.joinLink, 'create-link')}
                        className="ps-btn-stroke h-8 shrink-0 px-3 text-xs"
                      >
                        {copiedField === 'create-link' ? (
                          <>
                            <Check className="h-3.5 w-3.5" />
                            Copied
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" />
                            Copy Link
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </div>

                <div
                  className="flex justify-end gap-2 px-5 py-3.5 shrink-0"
                  style={{
                    borderTop: '1px solid var(--ps-border-low)',
                    backgroundColor: 'var(--ps-utility-10)',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => setShowCreateClassFlow(false)}
                    className="ps-btn-secondary h-9 px-4 text-xs"
                  >
                    Done
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const id = createdBatch.id;
                      setShowCreateClassFlow(false);
                      setSelectedBatchId(id);
                    }}
                    className="ps-btn-primary h-9 px-4 text-xs"
                  >
                    Open Folder
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {calendarOpen && (
        <HomeCalendarModal
          role="mentor"
          onClose={() => setCalendarOpen(false)}
          onSelectEvent={applyNavigation}
        />
      )}

      {sharedModals}
    </div>
  );
}
