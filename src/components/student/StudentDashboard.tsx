import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  Calendar,
  CheckCircle2,
  FileText,
  FolderOpen,
  KeyRound,
  MessageSquare,
  Plus,
  RotateCcw,
  Send,
  Upload,
  X,
} from 'lucide-react';
import { usePortal } from '../../context/portalStore';
import { formatDateTime, formatShortDate } from '../../data/seedData';
import {
  isBlockingPriority,
  type AssignmentBrief,
  type AttachedDocument,
  type BatchClass,
  type CommentMention,
  type PortalNavigationTarget,
  type StudentSubmission,
  type SubmissionRevisionTask,
} from '../../types/portal';
import { AttachmentComposer } from '../AttachmentComposer';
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

function AssignmentDetailWorkspace({
  assignment,
  batch,
  existingSubmission,
  initialTab,
  initialRevisionId,
  onBack,
}: {
  assignment: AssignmentBrief;
  batch?: BatchClass;
  existingSubmission?: StudentSubmission;
  initialTab?: 'uploads' | 'revisions' | 'comments';
  initialRevisionId?: string;
  onBack: () => void;
}) {
  const {
    user,
    confirmStudentUpload,
    addStudentComment,
    editComment,
    deleteMentorComment,
    toggleRevisionFixed,
    submitStudentRevisions,
  } = usePortal();

  const isUploaded = existingSubmission?.status === 'uploaded';
  const revisionTasks = existingSubmission?.revisionTasks ?? [];
  const publishedRevisions = revisionTasks.filter(
    (t) => t.status !== 'draft' && t.status !== 'resolved'
  );
  const resolvedRevisions = revisionTasks.filter((t) => t.status === 'resolved');
  const openRevisions = publishedRevisions.filter((t) => t.status === 'open').length;
  const allApproved =
    publishedRevisions.length === 0 && resolvedRevisions.length > 0;
  const reviewState = existingSubmission?.reviewState;
  const revisionRound = existingSubmission?.revisionRound ?? 0;

  const [documents, setDocuments] = useState<AttachedDocument[]>(
    () => existingSubmission?.documents ?? []
  );
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [editingDoc, setEditingDoc] = useState<AttachedDocument | null>(null);
  const [remarks, setRemarks] = useState<string>(
    () => existingSubmission?.studentRemarks ?? ''
  );
  const [panelTab, setPanelTab] = useState<'uploads' | 'revisions' | 'comments'>(() =>
    initialTab ?? (openRevisions > 0 ? 'revisions' : 'uploads')
  );
  const [inspectRequest, setInspectRequest] = useState<ExternalInspectRequest | null>(null);
  const [instructionFocus, setInstructionFocus] = useState<InstructionFocusTarget | null>(null);
  const [revisionHighlight, setRevisionHighlight] = useState<RevisionHighlightTarget | null>(() =>
    initialRevisionId ? { revisionId: initialRevisionId, nonce: Date.now() } : null
  );
  const [docHighlight, setDocHighlight] = useState<DocumentHighlightTarget | null>(null);
  const [mentionRequest, setMentionRequest] = useState<{
    mention: CommentMention;
    nonce: number;
  } | null>(null);
  const reuploadInputRef = useRef<HTMLInputElement | null>(null);
  const reuploadTargetRef = useRef<AttachedDocument | null>(null);

  const activeDocs = isUploaded ? existingSubmission?.documents ?? [] : documents;

  const handleRequestReupload = (doc: AttachedDocument) => {
    if (resolveSourceType(doc) === 'file') {
      reuploadTargetRef.current = doc;
      reuploadInputRef.current?.click();
      return;
    }
    setEditingDoc(doc);
    setUploadModalOpen(true);
  };

  const handleDirectFileReupload = (file: File | undefined) => {
    const target = reuploadTargetRef.current;
    if (!file || !target) return;
    const isVideo = file.type.startsWith('video/') || /\.(mp4|webm|mov)$/i.test(file.name);
    const applyReplacement = (previewUrl?: string) => {
      handleAttach(
        [
          {
            id: target.id,
            sourceType: 'file',
            taskId: target.taskId,
            taskName: target.taskName,
            name: file.name,
            size: file.size,
            type: file.type || 'application/octet-stream',
            previewUrl,
          },
        ],
        target.id
      );
      reuploadTargetRef.current = null;
    };

    if (isVideo) {
      applyReplacement(URL.createObjectURL(file));
      return;
    }
    const reader = new FileReader();
    reader.onload = () =>
      applyReplacement(typeof reader.result === 'string' ? reader.result : undefined);
    reader.onerror = () => applyReplacement(undefined);
    reader.readAsDataURL(file);
  };

  const commitLiveDocuments = (nextDocs: AttachedDocument[], actionSummary?: string) => {
    setDocuments(nextDocs);
    if (isUploaded) {
      confirmStudentUpload({
        assignmentId: assignment.id,
        documents: nextDocs,
        studentRemarks: existingSubmission?.studentRemarks ?? remarks,
        actionSummary,
      });
    }
  };

  const handleAttach = (incoming: AttachedDocument[], replaceId?: string) => {
    const now = new Date().toISOString();
    const baseDocs = isUploaded ? existingSubmission?.documents ?? [] : documents;

    let nextDocs: AttachedDocument[];
    if (replaceId && incoming.length > 0) {
      const doc = incoming[0];
      nextDocs = baseDocs.map((item) => {
        if (item.id !== replaceId) return item;
        if (
          (resolveSourceType(item) === 'file' && resolveSourceType(doc) === 'file') ||
          (resolveSourceType(item) === 'code' && resolveSourceType(doc) === 'code')
        ) {
          const existingHistory =
            item.versions && item.versions.length > 0
              ? item.versions
              : [
                {
                  version: item.version ?? 1,
                  name: item.name,
                  size: item.size,
                  type: item.type,
                  previewUrl: item.previewUrl,
                  textContent: item.textContent,
                  language: item.language,
                  uploadedAt:
                    existingSubmission?.uploadedAt ??
                    existingSubmission?.updatedAt ??
                    now,
                },
              ];
          const nextVersion = existingHistory[existingHistory.length - 1].version + 1;
          const nextHistory = [
            ...existingHistory,
            {
              version: nextVersion,
              name: doc.name,
              size: doc.size,
              type: doc.type,
              previewUrl: doc.previewUrl,
              textContent: doc.textContent,
              language: doc.language,
              uploadedAt: now,
            },
          ].slice(-5);
          return {
            ...doc,
            id: replaceId,
            version: nextVersion,
            versions: nextHistory,
          };
        }
        return { ...doc, id: replaceId };
      });
    } else {
      nextDocs = [...baseDocs, ...incoming];
    }

    const summary =
      replaceId && incoming.length > 0
        ? `Replaced deliverable with ${incoming[0].name}.`
        : `Uploaded ${incoming.length} new deliverable${incoming.length === 1 ? '' : 's'} (${incoming[0]?.name ?? ''}).`;

    commitLiveDocuments(nextDocs, summary);
    setEditingDoc(null);
    setUploadModalOpen(false);
  };

  const handleInspectRevisionTask = (task: SubmissionRevisionTask) => {
    setPanelTab('uploads');
    setInspectRequest({ docId: task.documentId, taskId: task.id, nonce: Date.now() });
  };

  const handleHighlightRevision = (revisionId: string) => {
    setPanelTab('revisions');
    setRevisionHighlight({ revisionId, nonce: Date.now() });
  };

  const handleAskAboutRevision = (mention: CommentMention) => {
    setPanelTab('comments');
    setMentionRequest({ mention, nonce: Date.now() });
  };

  const handleCommentOnDoc = (doc: AttachedDocument) => {
    setPanelTab('comments');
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
      setPanelTab('uploads');
      setDocHighlight({ docId: mention.documentId ?? mention.targetId ?? '', nonce });
    }
  };

  const handleDetach = (docId: string) => {
    const baseDocs = isUploaded ? existingSubmission?.documents ?? [] : documents;
    const removed = baseDocs.find((d) => d.id === docId);
    const nextDocs = baseDocs.filter((doc) => doc.id !== docId);
    commitLiveDocuments(
      nextDocs,
      removed ? `Removed deliverable ${removed.name}.` : 'Removed a deliverable.'
    );
    if (editingDoc?.id === docId) {
      setEditingDoc(null);
      setUploadModalOpen(false);
    }
  };

  const handleConfirmUpload = () => {
    if (documents.length === 0) return;
    confirmStudentUpload({
      assignmentId: assignment.id,
      documents,
      studentRemarks: remarks,
    });
    setEditingDoc(null);
  };

  return (
    <div className="mx-auto flex w-full max-w-[1400px] flex-col gap-3 animate-fade-in lg:flex-1 lg:min-h-0">
      {/* Top Assignment Header */}
      <div className="ps-surface shrink-0 px-4 py-2.5 sm:px-5">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="ps-btn-secondary h-8 shrink-0 px-3 text-xs"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back
          </button>
          <h1
            title={assignment.title}
            className="min-w-0 flex-1 truncate text-base font-semibold sm:text-[18px]"
          >
            {assignment.title}
          </h1>
          {batch && (
            <span className="ps-badge ps-badge-neutral hidden sm:inline-flex shrink-0 items-center gap-1.5">
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: batch.accent }}
              />
              {batch.name}
            </span>
          )}
        </div>
      </div>

      {/* Split Workspace */}
      <div className="grid gap-3.5 lg:flex-1 lg:min-h-0 lg:grid-cols-12 lg:grid-rows-[minmax(0,1fr)]">
        {/* LEFT COLUMN: Common Assignment Instructions */}
        <div className="flex min-h-0 flex-col lg:col-span-5">
          <InstructionsAccordion
            assignment={assignment}
            activeDocs={activeDocs}
            focusTarget={instructionFocus}
            maxHeightClass="max-h-[55vh]"
          />
        </div>

        {/* RIGHT COLUMN: Submitted Documents (3-Segment PSDS View Toggle: Uploads | Revisions | Comments) */}
        <aside className="flex min-h-0 flex-col lg:col-span-7">
          <section className="ps-surface flex flex-1 min-h-0 flex-col gap-3 p-3.5 sm:p-4 lg:overflow-hidden">
            <div className="shrink-0">
              <div
                className="flex flex-col gap-2 pb-2.5 xl:flex-row xl:items-end xl:justify-between"
                style={{ borderBottom: '1px solid var(--ps-border-low)' }}
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-semibold">Submission</h2>
                    {reviewState === 'revision_requested' && publishedRevisions.length > 0 ? (
                      <span className="ps-badge ps-badge-orange">
                        <RotateCcw className="h-3 w-3" />
                        Revision
                      </span>
                    ) : reviewState === 'resubmitted' && isUploaded ? (
                      <span className="ps-badge ps-badge-blue">
                        <CheckCircle2 className="h-3 w-3" />
                        Resubmitted
                      </span>
                    ) : allApproved && isUploaded ? (
                      <span className="ps-badge ps-badge-green">
                        <CheckCircle2 className="h-3 w-3" />
                        Approved
                      </span>
                    ) : isUploaded ? (
                      <span className="ps-badge ps-badge-green">
                        <CheckCircle2 className="h-3 w-3" />
                        Uploaded
                      </span>
                    ) : (
                      <span className="ps-badge ps-badge-neutral">Not Submitted</span>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs" style={{ color: 'var(--ps-text-low)' }}>
                    {isUploaded
                      ? `Submitted ${formatDateTime(
                        existingSubmission?.uploadedAt ?? existingSubmission?.updatedAt ?? ''
                      )}`
                      : 'Attach files, GitHub repos, code, or links, then confirm & upload.'}
                  </p>
                </div>

                {/* 3-Segment PSDS View Toggle: Uploads | Revisions | Comments */}
                <div
                  role="tablist"
                  aria-label="Switch between uploads, revisions, and comments"
                  className="ps-view-toggle w-full sm:w-auto self-start shrink-0"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={panelTab === 'uploads'}
                    onClick={() => setPanelTab('uploads')}
                    className="ps-view-toggle-opt flex-1 sm:flex-initial px-3"
                  >
                    Uploads ({activeDocs.length})
                  </button>

                  <button
                    type="button"
                    role="tab"
                    aria-selected={panelTab === 'revisions'}
                    onClick={() => setPanelTab('revisions')}
                    className="ps-view-toggle-opt flex-1 sm:flex-initial px-3"
                  >
                    Revisions ({publishedRevisions.length})
                    {openRevisions > 0 && (
                      <span
                        className="h-1.5 w-1.5 rounded-full"
                        style={{ backgroundColor: 'var(--ps-orange-6)' }}
                      />
                    )}
                    {allApproved && (
                      <span
                        className="h-1.5 w-1.5 rounded-full"
                        style={{ backgroundColor: 'var(--ps-green-4)' }}
                      />
                    )}
                  </button>

                  <button
                    type="button"
                    role="tab"
                    aria-selected={panelTab === 'comments'}
                    onClick={() => setPanelTab('comments')}
                    className="ps-view-toggle-opt flex-1 sm:flex-initial px-3"
                  >
                    Comments (
                    {(existingSubmission?.studentRemarks?.trim() ? 1 : 0) +
                      (existingSubmission?.comments.length ?? 0)}
                    )
                  </button>
                </div>
              </div>
            </div>

            {panelTab === 'uploads' ? (
              <div className="space-y-3.5 lg:flex-1 lg:min-h-0 lg:overflow-y-auto lg:pr-1">
                <input
                  ref={reuploadInputRef}
                  type="file"
                  accept=".pdf,application/pdf,.jpg,.jpeg,.png,.webp,image/*,.mp4,.webm,video/*"
                  className="hidden"
                  onChange={(e) => {
                    handleDirectFileReupload(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />

                {/* Clean Action Row with Always-Available Upload Button */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs" style={{ color: 'var(--ps-text-muted)' }}>
                    {activeDocs.length > 0
                      ? `Attached Deliverables (${activeDocs.length}) · Click to inspect or ⋮ to replace / delete`
                      : 'No deliverables uploaded yet'}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingDoc(null);
                      setUploadModalOpen(true);
                    }}
                    className="ps-btn-primary h-8 px-3.5 text-xs shrink-0"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    Upload
                  </button>
                </div>

                {/* Attached Deliverables Grid (Re-upload / Replace & Delete always available) */}
                {activeDocs.length > 0 ? (
                  <DocumentTileGrid
                    documents={activeDocs}
                    viewerRole="student"
                    subjectName={assignment.subjectName}
                    revisionTasks={revisionTasks}
                    revisionRound={revisionRound}
                    externalInspect={inspectRequest}
                    highlightTarget={docHighlight}
                    onCommentOnDoc={handleCommentOnDoc}
                    onPostQuickComment={(text, mentions) =>
                      addStudentComment(assignment.id, text, mentions, [])
                    }
                    onToggleRevisionFixed={
                      existingSubmission
                        ? (taskId) => toggleRevisionFixed(existingSubmission.id, taskId)
                        : undefined
                    }
                    columns={2}
                    onDetach={handleDetach}
                    onReupload={handleRequestReupload}
                  />
                ) : (
                  <div
                    className="rounded-[3px] border border-dashed px-4 py-10 text-center space-y-3"
                    style={{ borderColor: 'var(--ps-border-high)' }}
                  >
                    <p className="text-xs" style={{ color: 'var(--ps-text-muted)' }}>
                      Upload PDFs, images, videos, GitHub repos, code snippets, or live links.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingDoc(null);
                        setUploadModalOpen(true);
                      }}
                      className="ps-btn-stroke h-8 px-4 text-xs"
                    >
                      <Upload className="h-3.5 w-3.5" />
                      Upload Deliverable
                    </button>
                  </div>
                )}
              </div>
            ) : panelTab === 'revisions' ? (
              <div className="lg:flex-1 lg:min-h-0 lg:overflow-y-auto lg:pr-1">
                <SubmissionRevisionsPanel
                  viewerRole="student"
                  mentorName={assignment.mentorName}
                  reviewState={reviewState}
                  revisionTasks={revisionTasks}
                  highlightTarget={revisionHighlight}
                  onInspectRevisionTask={handleInspectRevisionTask}
                  onAskAboutRevision={handleAskAboutRevision}
                  onToggleRevisionFixed={
                    existingSubmission
                      ? (taskId) => toggleRevisionFixed(existingSubmission.id, taskId)
                      : undefined
                  }
                  onResubmitFixes={
                    existingSubmission
                      ? (note) => submitStudentRevisions(existingSubmission.id, note)
                      : undefined
                  }
                />
              </div>
            ) : (
              /* Comments Tab: WhatsApp-style Revision Pills + Inline @Mention Discussion */
              <div className="flex flex-1 min-h-0 flex-col gap-2.5">
                {!isUploaded && (
                  <div
                    className="shrink-0 rounded-[3px] p-2.5"
                    style={{
                      backgroundColor: 'var(--ps-utility-10)',
                      border: '1px solid var(--ps-border-low)',
                    }}
                  >
                    <label
                      htmlFor="student-remarks-input"
                      className="mb-1 block text-[11px] font-semibold"
                    >
                      Submission Note (Optional)
                    </label>
                    <textarea
                      id="student-remarks-input"
                      rows={1}
                      value={remarks}
                      onChange={(e) => setRemarks(e.target.value)}
                      placeholder="Optional note attached when you submit your deliverables..."
                      className="ps-input p-2 text-xs leading-snug"
                    />
                  </div>
                )}

                <SubmissionCommentsPanel
                  key={`${assignment.id}-${existingSubmission?.id ?? 'new'}`}
                  assignment={assignment}
                  viewerRole="student"
                  studentName={user?.name ?? 'You'}
                  studentRemarks={isUploaded ? existingSubmission?.studentRemarks : undefined}
                  studentSubmittedAt={
                    existingSubmission?.uploadedAt ?? existingSubmission?.updatedAt
                  }
                  documents={activeDocs}
                  revisionTasks={revisionTasks}
                  comments={existingSubmission?.comments ?? []}
                  externalMentionRequest={mentionRequest}
                  onConsumeMentionRequest={() => setMentionRequest(null)}
                  onPostComment={(text, mentions, attachments) =>
                    addStudentComment(assignment.id, text, mentions, attachments)
                  }
                  onEditComment={
                    existingSubmission
                      ? (commentId, nextText) =>
                        editComment(existingSubmission.id, commentId, nextText)
                      : undefined
                  }
                  onDeleteComment={
                    existingSubmission
                      ? (commentId) => deleteMentorComment(existingSubmission.id, commentId)
                      : undefined
                  }
                  onClickMention={handleClickMention}
                  onHighlightRevision={handleHighlightRevision}
                />
              </div>
            )}

            {/* Direct Confirm & Upload Control (before first submission) */}
            {!isUploaded && (
              <div
                className="shrink-0 pt-3"
                style={{ borderTop: '1px solid var(--ps-border-low)' }}
              >
                <button
                  type="button"
                  disabled={documents.length === 0}
                  onClick={handleConfirmUpload}
                  className="ps-btn-primary h-9 w-full px-4 text-xs"
                >
                  <Send className="h-3.5 w-3.5" />
                  Confirm &amp; Upload
                </button>
              </div>
            )}
          </section>
        </aside>
      </div>

      {/* Radio-Based Upload / Replace Deliverable Modal */}
      {uploadModalOpen && (
        <AttachmentComposer
          key={editingDoc?.id ?? 'new-upload'}
          tasks={assignment.tasks}
          editingDoc={editingDoc}
          onAttach={handleAttach}
          onClose={() => {
            setUploadModalOpen(false);
            setEditingDoc(null);
          }}
        />
      )}
    </div>
  );
}

export function StudentDashboard() {
  const {
    user,
    batches,
    assignments,
    submissions,
    navigationRequest,
    clearNavigationRequest,
    joinClass,
  } = usePortal();
  const [selectedAssignmentId, setSelectedAssignmentId] = useState<string | null>(null);
  const [selectedBatchOverride, setSelectedBatchOverride] = useState<string | null>(null);
  const [navTabOverride, setNavTabOverride] = useState<{
    tab?: 'uploads' | 'revisions' | 'comments';
    revisionId?: string;
    nonce: number;
  } | null>(null);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [joinInput, setJoinInput] = useState('');
  const [joinError, setJoinError] = useState<string | null>(null);
  const [joinModalOpen, setJoinModalOpen] = useState(false);

  const studentEmail = user?.email ?? 'aarav.sharma@kalvium.community';

  const joinedBatches = useMemo(
    () =>
      batches.filter((b) =>
        (b.members ?? []).some((m) => m.email.toLowerCase() === studentEmail.toLowerCase())
      ),
    [batches, studentEmail]
  );

  const activeBatch: BatchClass | null = useMemo(() => {
    if (joinedBatches.length === 0) return null;
    if (selectedBatchOverride) {
      const match = joinedBatches.find((b) => b.id === selectedBatchOverride);
      if (match) return match;
    }
    if (user?.batchId) {
      const match = joinedBatches.find((b) => b.id === user.batchId);
      if (match) return match;
    }
    return joinedBatches[0] ?? null;
  }, [joinedBatches, selectedBatchOverride, user]);

  const batchAssignments = useMemo(
    () =>
      activeBatch
        ? assignments.filter((a) => a.batchIds.includes(activeBatch.id))
        : [],
    [assignments, activeBatch]
  );

  const mySubmissionMap = useMemo(() => {
    const map = new Map<string, StudentSubmission>();
    submissions.forEach((sub) => {
      if (sub.studentEmail === studentEmail) {
        map.set(sub.assignmentId, sub);
      }
    });
    return map;
  }, [submissions, studentEmail]);

  const calendarBadgeCount = useMemo(() => {
    const joinedIds = new Set(joinedBatches.map((b) => b.id));
    const joinedAssignments = assignments.filter((a) =>
      a.batchIds.some((id) => joinedIds.has(id))
    );
    const taskTotal = joinedAssignments.reduce((sum, a) => sum + a.tasks.length, 0);
    let activeRevs = 0;
    mySubmissionMap.forEach((sub) => {
      if (!joinedIds.has(sub.batchId)) return;
      activeRevs += (sub.revisionTasks ?? []).filter(
        (t) => t.status !== 'draft' && t.status !== 'resolved'
      ).length;
    });
    return joinedAssignments.length + taskTotal + activeRevs;
  }, [assignments, joinedBatches, mySubmissionMap]);

  useEffect(() => {
    if (!joinModalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setJoinModalOpen(false);
        setJoinError(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [joinModalOpen]);

  const handleJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const res = joinClass(joinInput);
    if (!res.ok) {
      setJoinError(res.error ?? 'Could not join class.');
      return;
    }
    setJoinError(null);
    setJoinInput('');
    setJoinModalOpen(false);
    if (res.batch) {
      setSelectedBatchOverride(res.batch.id);
    }
  };

  const applyNavigation = (target: PortalNavigationTarget) => {
    if (target.batchId && joinedBatches.some((b) => b.id === target.batchId)) {
      setSelectedBatchOverride(target.batchId);
    }
    if (!target.assignmentId) return;
    setSelectedAssignmentId(target.assignmentId);
    setNavTabOverride({
      tab: target.tab,
      revisionId: target.revisionId,
      nonce: Date.now(),
    });
  };

  useEffect(() => {
    if (!navigationRequest) return;
    const req = navigationRequest;
    const timer = window.setTimeout(() => {
      if (req.batchId && joinedBatches.some((b) => b.id === req.batchId)) {
        setSelectedBatchOverride(req.batchId);
      }
      if (req.assignmentId) {
        setSelectedAssignmentId(req.assignmentId);
        setNavTabOverride({
          tab: req.tab,
          revisionId: req.revisionId,
          nonce: req.nonce,
        });
      }
      clearNavigationRequest();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [navigationRequest, clearNavigationRequest, joinedBatches]);

  const selectedAssignment = batchAssignments.find((a) => a.id === selectedAssignmentId);

  if (selectedAssignment) {
    const existingSub = mySubmissionMap.get(selectedAssignment.id);
    return (
      <AssignmentDetailWorkspace
        key={`${selectedAssignment.id}-${existingSub?.status ?? 'none'}-${navTabOverride?.nonce ?? 0}`}
        assignment={selectedAssignment}
        batch={activeBatch ?? undefined}
        existingSubmission={existingSub}
        initialTab={navTabOverride?.tab}
        initialRevisionId={navTabOverride?.revisionId}
        onBack={() => {
          setSelectedAssignmentId(null);
          setNavTabOverride(null);
        }}
      />
    );
  }

  // Empty state: Student has not joined any class yet
  if (!activeBatch) {
    return (
      <div className="mx-auto flex w-full max-w-[1400px] flex-col animate-fade-in lg:flex-1 lg:min-h-0">
        <section className="ps-surface flex flex-col p-4 sm:p-6 lg:flex-1 lg:min-h-0 lg:overflow-hidden">
          <div
            className="flex items-center justify-between gap-2 pb-4 shrink-0"
            style={{ borderBottom: '1px solid var(--ps-border-low)' }}
          >
            <div className="flex items-center gap-2.5">
              <h1 className="text-[22px] font-semibold sm:text-[24px]">Class</h1>
              <span className="ps-badge ps-badge-neutral">Not joined</span>
            </div>
          </div>

          <div className="flex flex-1 items-center justify-center py-10">
            <div
              className="ps-card w-full max-w-md p-6 sm:p-7 space-y-5"
              style={{ borderColor: 'var(--ps-border-high)' }}
            >
              <div className="flex flex-col items-center text-center space-y-2">
                <span
                  className="flex h-12 w-12 items-center justify-center rounded-[4px]"
                  style={{
                    backgroundColor: 'var(--ps-utility-20)',
                    color: 'var(--ps-action-text)',
                  }}
                >
                  <FolderOpen className="h-6 w-6" />
                </span>
                <h2 className="text-base font-semibold sm:text-lg">
                  You haven&apos;t joined any class yet
                </h2>
                <p className="text-xs leading-relaxed" style={{ color: 'var(--ps-text-low)' }}>
                  Enter the class join code or invite link shared by your mentor to join your class
                  and view assignments.
                </p>
              </div>

              <form onSubmit={handleJoinSubmit} className="space-y-3">
                <div>
                  <label
                    htmlFor="student-join-code-empty"
                    className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold"
                    style={{ color: 'var(--ps-text-high)' }}
                  >
                    <KeyRound className="h-3.5 w-3.5" style={{ color: 'var(--ps-action-text)' }} />
                    Class Join Code or Invite Link
                  </label>
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <input
                      id="student-join-code-empty"
                      type="text"
                      value={joinInput}
                      onChange={(e) => {
                        setJoinInput(e.target.value);
                        if (joinError) setJoinError(null);
                      }}
                      placeholder="e.g. KLV-SQUA-4821"
                      className="ps-input h-9 flex-1 font-mono text-xs"
                      autoComplete="off"
                    />
                    <button
                      type="submit"
                      className="ps-btn-primary h-9 px-4 text-xs shrink-0"
                    >
                      Join Class
                    </button>
                  </div>
                  {joinError && (
                    <p
                      role="alert"
                      className="mt-2 text-xs font-medium"
                      style={{ color: 'var(--ps-red-5)' }}
                    >
                      {joinError}
                    </p>
                  )}
                </div>
              </form>
            </div>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-[1400px] flex-col gap-3.5 animate-fade-in lg:flex-1 lg:min-h-0">
      {/* Enrolled Class Banner */}
      <section className="ps-surface shrink-0 px-4 py-3.5 sm:px-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3 min-w-0">
            <span
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[3px] text-white"
              style={{ backgroundColor: activeBatch.accent }}
            >
              <FolderOpen className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs" style={{ color: 'var(--ps-text-low)' }}>
                  Part of
                </span>
                <span className="truncate text-sm font-semibold sm:text-base">
                  {activeBatch.name}
                </span>
                <span className="ps-badge ps-badge-green">Enrolled</span>
              </div>
              <div
                className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs"
                style={{ color: 'var(--ps-text-low)' }}
              >
                <span>{activeBatch.program}</span>
                <span>•</span>
                <span className="font-mono text-[11px]" style={{ color: 'var(--ps-text-muted)' }}>
                  Code: {activeBatch.joinCode}
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setJoinError(null);
                setJoinInput('');
                setJoinModalOpen(true);
              }}
              className="ps-btn-stroke h-8 px-3 text-xs"
            >
              <Plus className="h-3.5 w-3.5" />
              Join Class
            </button>
          </div>
        </div>

        {joinedBatches.length > 1 && (
          <div
            className="mt-3 flex flex-wrap items-center gap-1.5 pt-3"
            style={{ borderTop: '1px solid var(--ps-border-low)' }}
          >
            <span
              className="mr-1 text-[11px] font-semibold uppercase tracking-[0.06em]"
              style={{ color: 'var(--ps-text-muted)' }}
            >
              Your Classes ({joinedBatches.length})
            </span>
            {joinedBatches.map((b) => {
              const isSelected = b.id === activeBatch.id;
              return (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => setSelectedBatchOverride(b.id)}
                  className="inline-flex h-7 items-center gap-1.5 rounded-[3px] px-2.5 text-xs font-medium transition-colors"
                  style={{
                    backgroundColor: isSelected ? 'var(--ps-utility-25)' : 'var(--ps-utility-10)',
                    border: `1px solid ${isSelected ? 'var(--ps-action-border)' : 'var(--ps-border-low)'}`,
                    color: isSelected ? 'var(--ps-text-high)' : 'var(--ps-text-low)',
                  }}
                >
                  <span
                    className="h-2 w-2 rounded-full shrink-0"
                    style={{ backgroundColor: b.accent }}
                  />
                  {b.name}
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Class Assignments Section */}
      <section className="ps-surface flex flex-col p-4 sm:p-6 lg:flex-1 lg:min-h-0 lg:overflow-hidden">
        <div className="shrink-0">
          <div
            className="flex flex-col gap-2 pb-4 sm:flex-row sm:items-center sm:justify-between"
            style={{ borderBottom: '1px solid var(--ps-border-low)' }}
          >
            <div className="flex items-center gap-2.5">
              <h1 className="text-[22px] font-semibold sm:text-[24px]">Assignments</h1>
              <span className="ps-badge ps-badge-neutral">{batchAssignments.length}</span>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setCalendarOpen(true)}
                className="ps-btn-stroke h-8 px-3 text-xs"
              >
                <Calendar className="h-3.5 w-3.5" />
                Calendar
                {calendarBadgeCount > 0 && (
                  <span className="ps-badge ps-badge-blue h-4.5 px-1.5 text-[9.5px]">
                    {calendarBadgeCount}
                  </span>
                )}
              </button>
            </div>
          </div>
        </div>

        {batchAssignments.length === 0 ? (
          <div
            className="mt-5 flex flex-1 flex-col items-center justify-center rounded-[3px] border border-dashed px-6 py-14 text-center space-y-2"
            style={{ borderColor: 'var(--ps-border-high)' }}
          >
            <FileText className="h-8 w-8 opacity-45" style={{ color: 'var(--ps-action-text)' }} />
            <p className="text-sm font-semibold">No assignments in {activeBatch.name} yet</p>
            <p className="max-w-sm text-xs" style={{ color: 'var(--ps-text-low)' }}>
              Assignments published by your mentor for {activeBatch.name} will appear here.
            </p>
          </div>
        ) : (
          <div className="mt-5 grid content-start gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 lg:flex-1 lg:min-h-0 lg:overflow-y-auto lg:pr-1">
            {batchAssignments.map((asg) => {
              const sub = mySubmissionMap.get(asg.id);
              const status = sub?.status ?? 'not_started';
              const docCount = sub?.documents.length ?? 0;
              // Count ONLY mentor comments as feedback (never the student's own questions!)
              const mentorFeedbackCount = (sub?.comments ?? []).filter(
                (c) => c.authorRole !== 'student'
              ).length;
              const activeRevs = (sub?.revisionTasks ?? []).filter(
                (t) => t.status !== 'draft' && t.status !== 'resolved'
              );
              const mustFixCount = activeRevs.filter((t) => isBlockingPriority(t.priority)).length;
              const resolvedRevCount = (sub?.revisionTasks ?? []).filter(
                (t) => t.status === 'resolved'
              ).length;
              const allRevsApproved = activeRevs.length === 0 && resolvedRevCount > 0;
              const subReviewState = sub?.reviewState;

              return (
                <button
                  key={asg.id}
                  type="button"
                  onClick={() => {
                    setNavTabOverride(null);
                    setSelectedAssignmentId(asg.id);
                  }}
                  className="ps-card ps-card-interactive group flex flex-col justify-between p-5 text-left"
                >
                  <div className="min-w-0 w-full">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className="font-mono text-xs font-semibold"
                        style={{ color: 'var(--ps-text-muted)' }}
                      >
                        {asg.code}
                      </span>
                      {subReviewState === 'revision_requested' && activeRevs.length > 0 ? (
                        <span className="ps-badge ps-badge-orange">
                          <RotateCcw className="h-3 w-3" />
                          Revision
                        </span>
                      ) : subReviewState === 'resubmitted' && status === 'uploaded' ? (
                        <span className="ps-badge ps-badge-blue">
                          <CheckCircle2 className="h-3 w-3" />
                          Resubmitted
                        </span>
                      ) : allRevsApproved && status === 'uploaded' ? (
                        <span className="ps-badge ps-badge-green">
                          <CheckCircle2 className="h-3 w-3" />
                          Approved
                        </span>
                      ) : status === 'uploaded' ? (
                        <span className="ps-badge ps-badge-green">
                          <CheckCircle2 className="h-3 w-3" />
                          Uploaded
                        </span>
                      ) : (
                        <span className="ps-badge ps-badge-neutral">Not Started</span>
                      )}
                    </div>

                    <p
                      title={asg.subjectName}
                      className="mt-3 truncate text-[11px] font-semibold uppercase tracking-[0.08em]"
                      style={{ color: 'var(--ps-action-text)' }}
                    >
                      {asg.subjectName}
                    </p>
                    <h2
                      title={asg.title}
                      className="mt-1 line-clamp-2 text-base font-semibold leading-snug"
                    >
                      {asg.title}
                    </h2>
                  </div>

                  <div
                    className="mt-4 space-y-2.5 pt-3"
                    style={{ borderTop: '1px solid var(--ps-border-low)' }}
                  >
                    <div
                      className="flex items-center justify-between text-xs"
                      style={{ color: 'var(--ps-text-low)' }}
                    >
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="h-3.5 w-3.5" />
                        Due {formatShortDate(asg.dueDate)}
                      </span>
                      <span>
                        {asg.tasks.length} task{asg.tasks.length === 1 ? '' : 's'}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex flex-wrap items-center gap-2 text-[11px]">
                        {activeRevs.length > 0 && (
                          <span
                            className="inline-flex items-center gap-1 font-semibold"
                            style={{
                              color:
                                mustFixCount > 0
                                  ? 'var(--ps-badge-orange-text)'
                                  : 'var(--ps-text-low)',
                            }}
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            {mustFixCount > 0
                              ? `${mustFixCount} must-fix`
                              : `${activeRevs.length} optional`}
                          </span>
                        )}
                        {docCount > 0 && (
                          <span
                            className="inline-flex items-center gap-1 font-semibold"
                            style={{ color: 'var(--ps-text-high)' }}
                          >
                            <FileText className="h-3.5 w-3.5" style={{ color: 'var(--ps-action-text)' }} />
                            {docCount} item{docCount === 1 ? '' : 's'}
                          </span>
                        )}
                        {mentorFeedbackCount > 0 && (
                          <span
                            className="inline-flex items-center gap-1 font-semibold"
                            style={{ color: 'var(--ps-action-text)' }}
                          >
                            <MessageSquare className="h-3.5 w-3.5" />
                            {mentorFeedbackCount} feedback
                          </span>
                        )}
                        {docCount === 0 && (
                          <span style={{ color: 'var(--ps-text-muted)' }}>Open to submit</span>
                        )}
                      </div>

                      <span
                        className="inline-flex items-center gap-0.5 font-semibold"
                        style={{ color: 'var(--ps-action-text)' }}
                      >
                        Open
                        <ArrowUpRight className="h-3.5 w-3.5" />
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {calendarOpen && (
        <HomeCalendarModal
          role="student"
          onClose={() => setCalendarOpen(false)}
          onSelectEvent={applyNavigation}
        />
      )}

      {joinModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ backgroundColor: 'var(--ps-backdrop)' }}
          role="dialog"
          aria-modal="true"
          aria-label="Join Class"
          onClick={() => {
            setJoinModalOpen(false);
            setJoinError(null);
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="animate-fade-in w-full max-w-md rounded-[3px] p-5 space-y-4"
            style={{
              backgroundColor: 'var(--ps-bg-2)',
              border: '1px solid var(--ps-border-high)',
              boxShadow: 'var(--ps-shadow-dialog)',
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <KeyRound className="h-4 w-4" style={{ color: 'var(--ps-action-text)' }} />
                <h2 className="text-base font-semibold">Join Class</h2>
              </div>
              <button
                type="button"
                onClick={() => {
                  setJoinModalOpen(false);
                  setJoinError(null);
                }}
                className="ps-btn-flat h-7 w-7 p-0"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="text-xs leading-relaxed" style={{ color: 'var(--ps-text-low)' }}>
              Enter the class join code or invite link shared by your mentor.
            </p>

            <form onSubmit={handleJoinSubmit} className="space-y-3">
              <div>
                <label
                  htmlFor="student-join-code-modal"
                  className="mb-1.5 block text-xs font-semibold"
                >
                  Class Join Code or Invite Link
                </label>
                <input
                  id="student-join-code-modal"
                  type="text"
                  autoFocus
                  value={joinInput}
                  onChange={(e) => {
                    setJoinInput(e.target.value);
                    if (joinError) setJoinError(null);
                  }}
                  placeholder="e.g. KLV-SQUA-4821"
                  className="ps-input h-9 font-mono text-xs"
                  autoComplete="off"
                />
                {joinError && (
                  <p
                    role="alert"
                    className="mt-2 text-xs font-medium"
                    style={{ color: 'var(--ps-red-5)' }}
                  >
                    {joinError}
                  </p>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setJoinModalOpen(false);
                    setJoinError(null);
                  }}
                  className="ps-btn-secondary h-8 px-3.5 text-xs"
                >
                  Cancel
                </button>
                <button type="submit" className="ps-btn-primary h-8 px-4 text-xs">
                  Join Class
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
