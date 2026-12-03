import React, { useEffect, useState } from 'react';
import {
  isBlockingPriority,
  normalizePriority,
  type AssignmentBrief,
  type AttachedDocument,
  type BatchClass,
  type CommentAttachment,
  type CommentMention,
  type NotificationKind,
  type PortalNavigationTarget,
  type PortalNotification,
  type QuickSnippet,
  type SessionUser,
  type StudentSubmission,
  type SubmissionRevisionTask,
  type ToastMessage,
  type UserRole,
} from '../types/portal';
import {
  INITIAL_ASSIGNMENTS,
  INITIAL_BATCHES,
  INITIAL_NOTIFICATIONS,
  INITIAL_SNIPPETS,
  INITIAL_SUBMISSIONS,
} from '../data/seedData';
import {
  PORTAL_STORAGE_KEY,
  PortalContext,
  type AssignmentMutationInput,
  type CreateBatchInput,
  type CreateRevisionTaskInput,
  type CreateSnippetInput,
  type JoinClassResult,
  type PortalNavigationRequest,
  type ThemeMode,
  type UpdateRevisionTaskPatch,
} from './portalStore';

const THEME_STORAGE_KEY = 'kalvium_theme_v1';
const SUBMISSIONS_RESET_MARKER_KEY = 'kalvium_submissions_reset_v1';
const LEGACY_STORAGE_KEYS = [
  'kalvium_batch_portal_v12',
  'kalvium_batch_portal_v13',
  'kalvium_batch_portal_v14',
  'kalvium_psds_theme_v1',
];

interface PersistedPortalData {
  batches: BatchClass[];
  assignments: AssignmentBrief[];
  submissions: StudentSubmission[];
  snippets: QuickSnippet[];
  notifications: PortalNotification[];
}

function loadPersistedData(): PersistedPortalData {
  try {
    LEGACY_STORAGE_KEYS.forEach((k) => window.localStorage.removeItem(k));
    const raw = window.localStorage.getItem(PORTAL_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PersistedPortalData>;
      if (
        Array.isArray(parsed.batches) &&
        Array.isArray(parsed.assignments) &&
        Array.isArray(parsed.submissions)
      ) {
        const migratedSubmissions = parsed.submissions.map((sub) =>
          sub.revisionTasks
            ? {
                ...sub,
                revisionTasks: sub.revisionTasks.map((t) => ({
                  ...t,
                  priority: normalizePriority(t.priority),
                })),
              }
            : sub
        );
        const migratedSnippets = Array.isArray(parsed.snippets)
          ? parsed.snippets.map((s) => ({
              ...s,
              priority: normalizePriority(s.priority),
            }))
          : INITIAL_SNIPPETS;
        const rawNotifications = Array.isArray(parsed.notifications)
          ? parsed.notifications
          : INITIAL_NOTIFICATIONS;

        const shouldResetSubmissions =
          window.localStorage.getItem(SUBMISSIONS_RESET_MARKER_KEY) !== '1';

        const result: PersistedPortalData = {
          batches: parsed.batches,
          assignments: parsed.assignments,
          submissions: shouldResetSubmissions ? [] : migratedSubmissions,
          snippets: migratedSnippets,
          notifications: shouldResetSubmissions
            ? rawNotifications.filter(
                (n) => n.kind === 'student_joined' || n.kind === 'assignment_published'
              )
            : rawNotifications,
        };

        if (shouldResetSubmissions) {
          window.localStorage.setItem(SUBMISSIONS_RESET_MARKER_KEY, '1');
          window.localStorage.setItem(PORTAL_STORAGE_KEY, JSON.stringify(result));
        }

        return result;
      }
    }
  } catch {
    // Fallback to empty starting data
  }
  return {
    batches: INITIAL_BATCHES,
    assignments: INITIAL_ASSIGNMENTS,
    submissions: INITIAL_SUBMISSIONS,
    snippets: INITIAL_SNIPPETS,
    notifications: INITIAL_NOTIFICATIONS,
  };
}

function deriveDisplayName(email: string, role: UserRole): string {
  const trimmed = email.trim();
  if (!trimmed) {
    return role === 'student' ? 'Aarav Sharma' : 'Priya Nair';
  }
  const localPart = trimmed.split('@')[0] || trimmed;
  return localPart
    .split(/[._-]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function generateJoinCode(name: string): string {
  const slug =
    name
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 4) || 'CLS';
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `KLV-${slug}-${rand}`;
}

export function PortalProvider({ children }: { children: React.ReactNode }) {
  const initial = loadPersistedData();
  const [theme, setTheme] = useState<ThemeMode>(() => {
    try {
      const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
      if (saved === 'light' || saved === 'dark') return saved;
    } catch {
      // ignore
    }
    return 'dark';
  });
  const [user, setUser] = useState<SessionUser | null>(null);
  const [batches, setBatches] = useState<BatchClass[]>(initial.batches);
  const [assignments, setAssignments] = useState<AssignmentBrief[]>(initial.assignments);
  const [submissions, setSubmissions] = useState<StudentSubmission[]>(initial.submissions);
  const [snippets, setSnippets] = useState<QuickSnippet[]>(initial.snippets);
  const [notifications, setNotifications] = useState<PortalNotification[]>(initial.notifications);
  const [navigationRequest, setNavigationRequest] = useState<PortalNavigationRequest | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  useEffect(() => {
    document.documentElement.setAttribute('data-ps-theme', theme);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // ignore
    }
  }, [theme]);

  useEffect(() => {
    try {
      const payload: PersistedPortalData = {
        batches,
        assignments,
        submissions,
        snippets,
        notifications,
      };
      window.localStorage.setItem(PORTAL_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota issues
    }
  }, [batches, assignments, submissions, snippets, notifications]);

  const toggleTheme = () => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  const pushToast = (
    title: string,
    description?: string,
    tone: ToastMessage['tone'] = 'success'
  ) => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev, { id, title, description, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  };

  const dismissToast = (id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  const emitNotification = (input: {
    recipientRole: UserRole;
    recipientEmail?: string;
    actorName: string;
    actorRole: UserRole;
    kind: NotificationKind;
    title: string;
    message: string;
    target?: PortalNavigationTarget;
  }) => {
    const created: PortalNotification = {
      id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      ...input,
      createdAt: new Date().toISOString(),
      read: false,
    };
    setNotifications((prev) => [created, ...prev].slice(0, 80));
  };

  const markNotificationRead = (notificationId: string) => {
    setNotifications((prev) =>
      prev.map((n) => (n.id === notificationId ? { ...n, read: true } : n))
    );
  };

  const markAllNotificationsRead = (role: UserRole) => {
    setNotifications((prev) =>
      prev.map((n) => (n.recipientRole === role ? { ...n, read: true } : n))
    );
  };

  const clearNotifications = (role: UserRole) => {
    setNotifications((prev) => prev.filter((n) => n.recipientRole !== role));
  };

  const navigateTo = (target: PortalNavigationTarget) => {
    setNavigationRequest({ ...target, nonce: Date.now() });
  };

  const clearNavigationRequest = () => {
    setNavigationRequest(null);
  };

  const addSnippet = (input: CreateSnippetInput): QuickSnippet | null => {
    const cleanText = input.text.trim();
    if (!cleanText) return null;
    const title =
      input.title.trim() ||
      cleanText
        .replace(/\s+/g, ' ')
        .slice(0, 34)
        .trim();
    const created: QuickSnippet = {
      id: `snip-custom-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      title,
      text: cleanText,
      priority: input.priority,
      subjectTag: input.subjectTag || 'General',
      isCustom: true,
    };
    setSnippets((prev) => [created, ...prev]);
    pushToast('Saved to Quick Snippets', `"${title}" is now reusable across reviews.`, 'success');
    return created;
  };

  const deleteSnippet = (snippetId: string) => {
    setSnippets((prev) => prev.filter((s) => s.id !== snippetId));
    pushToast('Snippet removed', undefined, 'info');
  };

  const login = (role: UserRole, email: string) => {
    const cleanEmail =
      email.trim() ||
      (role === 'student' ? 'aarav.sharma@kalvium.community' : 'priya.nair@kalvium.com');
    const name = deriveDisplayName(email, role);
    const enrolledBatch =
      role === 'student'
        ? batches.find((b) =>
            (b.members ?? []).some((m) => m.email.toLowerCase() === cleanEmail.toLowerCase())
          )
        : undefined;
    setUser({
      role,
      name,
      email: cleanEmail,
      batchId: enrolledBatch?.id,
    });
    setNavigationRequest(null);
    pushToast(
      `Welcome, ${name}`,
      role === 'student'
        ? enrolledBatch
          ? `Signed in · ${enrolledBatch.name}`
          : 'Signed in as Student'
        : 'Signed in as Mentor',
      'info'
    );
  };

  const logout = () => {
    setUser(null);
    setNavigationRequest(null);
  };

  const createBatch = (input: CreateBatchInput): BatchClass => {
    const joinCode = generateJoinCode(input.name);
    const created: BatchClass = {
      id: `batch-${Date.now()}`,
      name: input.name.trim(),
      program: input.program.trim() || 'B.Tech CSE',
      studentCount: 0,
      accent: input.accent || '#0084bd',
      joinCode,
      joinLink: `https://kalvium.portal/join/${joinCode}`,
      members: [],
    };
    setBatches((prev) => [...prev, created]);
    pushToast('Class created', `Share code ${joinCode} with students to join.`, 'success');
    return created;
  };

  const joinClass = (codeOrLink: string): JoinClassResult => {
    const trimmed = codeOrLink.trim();
    if (!trimmed) {
      return { ok: false, error: 'Enter a class join code or invite link.' };
    }

    const normalized = trimmed.replace(/\/+$/, '').toLowerCase();
    const joinSegmentMatch = normalized.match(/\/join\/([^/?#]+)$/i);
    const candidateCode = (joinSegmentMatch ? joinSegmentMatch[1] : normalized).trim();

    const matched = batches.find(
      (b) =>
        b.joinCode.toLowerCase() === candidateCode ||
        b.joinLink.replace(/\/+$/, '').toLowerCase() === normalized
    );

    if (!matched) {
      return {
        ok: false,
        error:
          batches.length === 0
            ? 'No classes exist yet. Ask your mentor to create a class and share its join code.'
            : 'No class matched that join code or invite link. Double-check the code with your mentor.',
      };
    }

    const studentName = user?.name ?? 'Aarav Sharma';
    const studentEmail = user?.email ?? 'aarav.sharma@kalvium.community';
    const existingMembers = matched.members ?? [];
    const alreadyJoined = existingMembers.some(
      (m) => m.email.toLowerCase() === studentEmail.toLowerCase()
    );

    if (alreadyJoined) {
      setUser((prev) => (prev ? { ...prev, batchId: matched.id } : prev));
      pushToast(`Already in ${matched.name}`, 'Switched to this class.', 'info');
      return { ok: true, batch: matched };
    }

    const now = new Date().toISOString();
    const updatedMembers = [
      ...existingMembers,
      { name: studentName, email: studentEmail, joinedAt: now },
    ];
    const updatedBatch: BatchClass = {
      ...matched,
      members: updatedMembers,
      studentCount: updatedMembers.length,
    };

    setBatches((prev) => prev.map((b) => (b.id === matched.id ? updatedBatch : b)));
    setUser((prev) => (prev ? { ...prev, batchId: matched.id } : prev));

    emitNotification({
      recipientRole: 'mentor',
      actorName: studentName,
      actorRole: 'student',
      kind: 'student_joined',
      title: `${studentName} joined ${matched.name}`,
      message: `${studentEmail} enrolled using code ${matched.joinCode}.`,
      target: {
        batchId: matched.id,
      },
    });

    pushToast(
      `Joined ${matched.name}`,
      `You are now part of ${matched.name} (${matched.program}).`,
      'success'
    );
    return { ok: true, batch: updatedBatch };
  };

  const deleteBatch = (batchId: string) => {
    const target = batches.find((b) => b.id === batchId);
    setBatches((prev) => prev.filter((b) => b.id !== batchId));
    setAssignments((prev) =>
      prev
        .map((a) => ({ ...a, batchIds: a.batchIds.filter((id) => id !== batchId) }))
        .filter((a) => a.batchIds.length > 0)
    );
    setSubmissions((prev) => prev.filter((s) => s.batchId !== batchId));
    pushToast('Class deleted', target ? `${target.name} removed.` : undefined, 'info');
  };

  const createAssignment = (input: AssignmentMutationInput): AssignmentBrief => {
    const targetBatchIds =
      input.batchIds.length > 0 ? input.batchIds : batches[0] ? [batches[0].id] : [];
    const mentorName = input.mentorName || user?.name || 'Priya Nair';
    const created: AssignmentBrief = {
      id: `asg-${Date.now()}`,
      batchIds: targetBatchIds,
      code: input.code.trim().toUpperCase() || 'ASG-101',
      courseName: input.courseName.trim() || 'B.Tech Computer Science',
      subjectName: input.subjectName.trim() || 'Engineering Module',
      title: input.title.trim(),
      mentorName,
      dueDate: input.dueDate.trim() || '2026-12-18',
      shortDescription:
        input.instructions.trim().split('\n')[0].slice(0, 140) ||
        'Complete each task deliverable and upload your work.',
      instructions: input.instructions.trim(),
      attachments: input.attachments ?? [],
      tasks: input.tasks,
      evaluationCriteria: input.evaluationCriteria,
    };
    setAssignments((prev) => [created, ...prev]);
    const label =
      targetBatchIds.length === 1
        ? batches.find((b) => b.id === targetBatchIds[0])?.name ?? '1 class'
        : `${targetBatchIds.length} classes`;

    emitNotification({
      recipientRole: 'student',
      actorName: mentorName,
      actorRole: 'mentor',
      kind: 'assignment_published',
      title: `New assignment published: ${created.code}`,
      message: `"${created.title}" is due ${created.dueDate} (${created.tasks.length} tasks).`,
      target: {
        batchId: targetBatchIds[0],
        assignmentId: created.id,
        tab: 'uploads',
      },
    });

    pushToast('Assignment published', `"${created.title}" published to ${label}.`, 'success');
    return created;
  };

  const updateAssignment = (
    assignmentId: string,
    input: AssignmentMutationInput
  ): AssignmentBrief | null => {
    let updatedRef: AssignmentBrief | null = null;
    const targetBatchIds =
      input.batchIds.length > 0 ? input.batchIds : batches[0] ? [batches[0].id] : [];
    const mentorName = user?.name ?? 'Priya Nair';

    setAssignments((prev) =>
      prev.map((asg) => {
        if (asg.id !== assignmentId) return asg;
        updatedRef = {
          ...asg,
          batchIds: targetBatchIds,
          code: input.code.trim().toUpperCase() || asg.code,
          courseName: input.courseName.trim() || asg.courseName,
          subjectName: input.subjectName.trim() || asg.subjectName,
          title: input.title.trim() || asg.title,
          dueDate: input.dueDate.trim() || asg.dueDate,
          shortDescription:
            input.instructions.trim().split('\n')[0].slice(0, 140) || asg.shortDescription,
          instructions: input.instructions.trim(),
          attachments: input.attachments ?? asg.attachments ?? [],
          tasks: input.tasks,
          evaluationCriteria: input.evaluationCriteria,
        };
        return updatedRef;
      })
    );

    emitNotification({
      recipientRole: 'student',
      actorName: mentorName,
      actorRole: 'mentor',
      kind: 'assignment_published',
      title: `Assignment updated: ${input.code.trim().toUpperCase() || 'Assignment'}`,
      message: `${mentorName} updated instructions or deadlines for "${input.title.trim()}".`,
      target: {
        batchId: targetBatchIds[0],
        assignmentId,
        tab: 'uploads',
      },
    });

    pushToast('Assignment updated', `"${input.title.trim()}" changes saved.`, 'success');
    return updatedRef;
  };

  const deleteAssignment = (assignmentId: string) => {
    const target = assignments.find((a) => a.id === assignmentId);
    setAssignments((prev) => prev.filter((a) => a.id !== assignmentId));
    setSubmissions((prev) => prev.filter((s) => s.assignmentId !== assignmentId));
    pushToast('Assignment deleted', target ? `${target.code} — ${target.title}` : undefined, 'info');
  };

  const addAssignmentAttachments = (assignmentId: string, docs: AttachedDocument[]) => {
    if (docs.length === 0) return;
    setAssignments((prev) =>
      prev.map((asg) =>
        asg.id === assignmentId
          ? { ...asg, attachments: [...(asg.attachments ?? []), ...docs] }
          : asg
      )
    );
    pushToast(
      docs.length === 1 ? 'Attachment added to brief' : `${docs.length} attachments added to brief`,
      docs.length === 1 ? docs[0].name : undefined,
      'success'
    );
  };

  const deleteAssignmentAttachment = (assignmentId: string, docId: string) => {
    setAssignments((prev) =>
      prev.map((asg) =>
        asg.id === assignmentId
          ? { ...asg, attachments: (asg.attachments ?? []).filter((d) => d.id !== docId) }
          : asg
      )
    );
    pushToast('Attachment removed', undefined, 'info');
  };

  const upsertSubmission = (
    assignmentId: string,
    documents: AttachedDocument[],
    studentRemarks: string
  ): string => {
    const now = new Date().toISOString();
    const studentName = user?.name ?? 'Aarav Sharma';
    const studentEmail = user?.email ?? 'aarav.sharma@kalvium.community';
    const assignment = assignments.find((a) => a.id === assignmentId);
    const batchId =
      user?.batchId && assignment?.batchIds.includes(user.batchId)
        ? user.batchId
        : (assignment?.batchIds[0] ?? user?.batchId ?? batches[0]?.id ?? '');
    const existing = submissions.find(
      (s) => s.assignmentId === assignmentId && s.studentEmail === studentEmail
    );
    const targetId = existing?.id ?? `sub-${Date.now()}`;

    setSubmissions((prev) => {
      const match = prev.find(
        (s) => s.assignmentId === assignmentId && s.studentEmail === studentEmail
      );
      if (match) {
        return prev.map((s) =>
          s.id === match.id
            ? {
                ...s,
                documents,
                studentRemarks: studentRemarks.trim(),
                status: 'uploaded',
                updatedAt: now,
                uploadedAt: now,
              }
            : s
        );
      }
      const created: StudentSubmission = {
        id: targetId,
        batchId,
        assignmentId,
        studentName,
        studentEmail,
        documents,
        studentRemarks: studentRemarks.trim(),
        status: 'uploaded',
        updatedAt: now,
        uploadedAt: now,
        comments: [],
      };
      return [created, ...prev];
    });
    return targetId;
  };

  const confirmStudentUpload = ({
    assignmentId,
    documents,
    studentRemarks,
    actionSummary,
  }: {
    assignmentId: string;
    documents: AttachedDocument[];
    studentRemarks: string;
    actionSummary?: string;
  }) => {
    const studentName = user?.name ?? 'Aarav Sharma';
    const studentEmail = user?.email ?? 'aarav.sharma@kalvium.community';
    const assignment = assignments.find((a) => a.id === assignmentId);
    const existing = submissions.find(
      (s) => s.assignmentId === assignmentId && s.studentEmail === studentEmail
    );
    const wasAlreadyUploaded = existing?.status === 'uploaded';
    const submissionId = upsertSubmission(assignmentId, documents, studentRemarks);

    emitNotification({
      recipientRole: 'mentor',
      actorName: studentName,
      actorRole: 'student',
      kind: wasAlreadyUploaded ? 'deliverable_updated' : 'submission_uploaded',
      title: wasAlreadyUploaded
        ? `${studentName} updated deliverables on ${assignment?.code ?? 'assignment'}`
        : `${studentName} uploaded submission for ${assignment?.code ?? 'assignment'}`,
      message:
        actionSummary ??
        `${documents.length} deliverable${documents.length === 1 ? '' : 's'} attached on ${assignment?.title ?? 'assignment'}.`,
      target: {
        batchId: existing?.batchId ?? user?.batchId ?? assignment?.batchIds[0],
        assignmentId,
        submissionId,
        studentName,
        tab: 'uploads',
      },
    });

    pushToast(
      wasAlreadyUploaded ? 'Deliverables updated' : 'Assignment uploaded!',
      actionSummary ?? 'Confirmed and sent — mentors can now review your work.',
      'success'
    );
  };

  const addMentorComment = (
    submissionId: string,
    text: string,
    mentions?: CommentMention[],
    attachments?: CommentAttachment[]
  ) => {
    const trimmed = text.trim();
    const hasFiles = Boolean(attachments && attachments.length > 0);
    if (!trimmed && !hasFiles) return;
    const mentorName = user?.name ?? 'Priya Nair';
    const targetSub = submissions.find((s) => s.id === submissionId);
    const assignment = targetSub
      ? assignments.find((a) => a.id === targetSub.assignmentId)
      : undefined;

    const mentionedRevIds = new Set(
      (mentions ?? [])
        .filter((m) => m.kind === 'revision' && m.targetId)
        .map((m) => m.targetId as string)
    );

    setSubmissions((prev) =>
      prev.map((sub) => {
        if (sub.id !== submissionId) return sub;
        // Clear "Waiting for mentor" flag on any revision mentioned (or if mentor replies to an open question thread)
        const nextRevs = (sub.revisionTasks ?? []).map((rev) =>
          mentionedRevIds.has(rev.id) || (mentionedRevIds.size === 0 && rev.hasQuestion)
            ? { ...rev, hasQuestion: false }
            : rev
        );
        return {
          ...sub,
          revisionTasks: sub.revisionTasks ? nextRevs : undefined,
          comments: [
            ...sub.comments,
            {
              id: `c-${Date.now()}`,
              authorRole: 'mentor',
              mentorName,
              text: trimmed,
              mentions: mentions && mentions.length > 0 ? mentions : undefined,
              attachments: hasFiles ? attachments : undefined,
              createdAt: new Date().toISOString(),
            },
          ],
        };
      })
    );

    if (targetSub) {
      emitNotification({
        recipientRole: 'student',
        recipientEmail: targetSub.studentEmail,
        actorName: mentorName,
        actorRole: 'mentor',
        kind: 'comment_posted',
        title: `${mentorName} replied on ${assignment?.code ?? 'your submission'}`,
        message: trimmed.slice(0, 140) || 'Shared an attachment in Comments.',
        target: {
          batchId: targetSub.batchId,
          assignmentId: targetSub.assignmentId,
          submissionId: targetSub.id,
          tab: 'comments',
        },
      });
    }

    pushToast('Feedback posted', 'Your comment is now visible to the student.', 'success');
  };

  const addStudentComment = (
    assignmentId: string,
    text: string,
    mentions?: CommentMention[],
    attachments?: CommentAttachment[]
  ) => {
    const trimmed = text.trim();
    const hasFiles = Boolean(attachments && attachments.length > 0);
    if (!trimmed && !hasFiles) return;
    const now = new Date().toISOString();
    const studentName = user?.name ?? 'Aarav Sharma';
    const studentEmail = user?.email ?? 'aarav.sharma@kalvium.community';
    const assignment = assignments.find((a) => a.id === assignmentId);
    const batchId =
      user?.batchId && assignment?.batchIds.includes(user.batchId)
        ? user.batchId
        : (assignment?.batchIds[0] ?? user?.batchId ?? batches[0]?.id ?? '');
    const existing = submissions.find(
      (s) => s.assignmentId === assignmentId && s.studentEmail === studentEmail
    );
    const targetSubId = existing?.id ?? `sub-${Date.now()}`;

    const mentionedRevIds = new Set(
      (mentions ?? [])
        .filter((m) => m.kind === 'revision' && m.targetId)
        .map((m) => m.targetId as string)
    );
    const firstRevMention = (mentions ?? []).find((m) => m.kind === 'revision' && m.targetId);

    const newComment = {
      id: `c-${Date.now()}`,
      authorRole: 'student' as const,
      mentorName: studentName,
      text: trimmed,
      mentions: mentions && mentions.length > 0 ? mentions : undefined,
      attachments: hasFiles ? attachments : undefined,
      createdAt: now,
    };

    setSubmissions((prev) => {
      const match = prev.find(
        (s) => s.assignmentId === assignmentId && s.studentEmail === studentEmail
      );
      if (match) {
        const updatedRevs = (match.revisionTasks ?? []).map((rev) =>
          mentionedRevIds.has(rev.id)
            ? { ...rev, hasQuestion: true, lastQuestionAt: now }
            : rev
        );
        return prev.map((sub) =>
          sub.id === match.id
            ? {
                ...sub,
                updatedAt: now,
                revisionTasks: match.revisionTasks ? updatedRevs : undefined,
                comments: [...sub.comments, newComment],
              }
            : sub
        );
      }
      const created: StudentSubmission = {
        id: targetSubId,
        batchId,
        assignmentId,
        studentName,
        studentEmail,
        documents: [],
        studentRemarks: '',
        status: 'not_started',
        updatedAt: now,
        comments: [newComment],
      };
      return [created, ...prev];
    });

    emitNotification({
      recipientRole: 'mentor',
      actorName: studentName,
      actorRole: 'student',
      kind: 'question_asked',
      title: firstRevMention
        ? `${studentName} asked about ${firstRevMention.label.split(' · ')[0]} (${assignment?.code ?? ''})`
        : `${studentName} posted a question on ${assignment?.code ?? 'assignment'}`,
      message: trimmed.slice(0, 140) || 'Attached a file in Comments.',
      target: {
        batchId: existing?.batchId ?? batchId,
        assignmentId,
        submissionId: targetSubId,
        studentName,
        tab: 'comments',
        revisionId: firstRevMention?.targetId,
      },
    });

    pushToast(
      firstRevMention ? 'Question sent to mentor' : 'Question posted',
      firstRevMention
        ? 'Revision item marked as Waiting for Mentor.'
        : 'Your mentor has been notified and can reply in Comments.',
      'success'
    );
  };

  const editComment = (submissionId: string, commentId: string, nextText: string) => {
    const trimmed = nextText.trim();
    if (!trimmed) return;
    const now = new Date().toISOString();
    const targetSub = submissions.find((s) => s.id === submissionId);
    const assignment = targetSub
      ? assignments.find((a) => a.id === targetSub.assignmentId)
      : undefined;

    setSubmissions((prev) =>
      prev.map((sub) =>
        sub.id === submissionId
          ? {
              ...sub,
              comments: sub.comments.map((c) =>
                c.id === commentId ? { ...c, text: trimmed, editedAt: now } : c
              ),
            }
          : sub
      )
    );

    if (targetSub && user) {
      emitNotification({
        recipientRole: user.role === 'mentor' ? 'student' : 'mentor',
        recipientEmail: user.role === 'mentor' ? targetSub.studentEmail : undefined,
        actorName: user.name,
        actorRole: user.role,
        kind: 'comment_posted',
        title: `${user.name} edited a comment on ${assignment?.code ?? 'submission'}`,
        message: trimmed.slice(0, 140),
        target: {
          batchId: targetSub.batchId,
          assignmentId: targetSub.assignmentId,
          submissionId: targetSub.id,
          studentName: targetSub.studentName,
          tab: 'comments',
        },
      });
    }

    pushToast('Comment updated', undefined, 'success');
  };

  const deleteMentorComment = (submissionId: string, commentId: string) => {
    setSubmissions((prev) =>
      prev.map((sub) =>
        sub.id === submissionId
          ? {
              ...sub,
              comments: sub.comments.filter((c) => c.id !== commentId),
            }
          : sub
      )
    );
    pushToast('Comment deleted', undefined, 'info');
  };

  const addRevisionTask = (
    submissionId: string,
    input: CreateRevisionTaskInput
  ): SubmissionRevisionTask | null => {
    const trimmed = input.comment.trim();
    if (!trimmed) return null;
    const mentorName = user?.name ?? 'Priya Nair';
    const targetSub = submissions.find((s) => s.id === submissionId);
    const existingTasks = targetSub?.revisionTasks ?? [];
    const nextBadge =
      existingTasks.reduce((max, t) => Math.max(max, t.badgeNumber), 0) + 1;

    const workingRound =
      targetSub?.reviewState === 'resubmitted'
        ? (targetSub?.revisionRound ?? 0) + 1
        : Math.max(1, targetSub?.revisionRound ?? 1);

    const created: SubmissionRevisionTask = {
      id: `rev-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      badgeNumber: nextBadge,
      documentId: input.documentId,
      documentName: input.documentName,
      round: workingRound,
      comment: trimmed,
      priority: input.priority,
      status: 'draft',
      createdBy: mentorName,
      createdAt: new Date().toISOString(),
      dueDate: input.dueDate,
      anchor: input.anchor,
    };

    setSubmissions((prev) =>
      prev.map((sub) =>
        sub.id === submissionId
          ? {
              ...sub,
              revisionTasks: [...(sub.revisionTasks ?? []), created],
            }
          : sub
      )
    );
    return created;
  };

  const updateRevisionTask = (
    submissionId: string,
    taskId: string,
    patch: UpdateRevisionTaskPatch
  ) => {
    const now = new Date().toISOString();
    setSubmissions((prev) =>
      prev.map((sub) =>
        sub.id === submissionId
          ? {
              ...sub,
              revisionTasks: (sub.revisionTasks ?? []).map((t) =>
                t.id === taskId ? { ...t, ...patch, updatedAt: now } : t
              ),
            }
          : sub
      )
    );
    pushToast('Revision updated', undefined, 'success');
  };

  const deleteRevisionTask = (submissionId: string, taskId: string) => {
    setSubmissions((prev) =>
      prev.map((sub) => {
        if (sub.id !== submissionId) return sub;
        const nextTasks = (sub.revisionTasks ?? []).filter((t) => t.id !== taskId);
        const remainingBlocking = nextTasks.filter(
          (t) =>
            t.status !== 'draft' &&
            t.status !== 'resolved' &&
            isBlockingPriority(t.priority)
        );
        const nextReviewState =
          remainingBlocking.length === 0 &&
          (sub.reviewState === 'revision_requested' || sub.reviewState === 'resubmitted')
            ? ('pending_review' as const)
            : sub.reviewState;
        return {
          ...sub,
          revisionTasks: nextTasks,
          reviewState: nextReviewState,
        };
      })
    );
    pushToast('Revision task deleted', undefined, 'info');
  };

  const publishRevisionRound = (submissionId: string) => {
    const targetSub = submissions.find((s) => s.id === submissionId);
    if (!targetSub) return;
    const allTasks = targetSub.revisionTasks ?? [];
    const draftTasks = allTasks.filter((t) => t.status === 'draft');
    if (draftTasks.length === 0) return;

    const now = new Date().toISOString();
    const mentorName = user?.name ?? 'Priya Nair';
    const assignment = assignments.find((a) => a.id === targetSub.assignmentId);
    const targetRound = Math.max(
      targetSub.revisionRound ?? 0,
      ...draftTasks.map((t) => t.round),
      1
    );
    const reviewedDocIds = new Set(draftTasks.map((t) => t.documentId));

    const publishedList = allTasks.map((t) =>
      t.status === 'draft'
        ? {
            ...t,
            status: 'open' as const,
            round: targetRound,
            createdAt: now,
            anchor:
              t.anchor.kind === 'github_action' || t.anchor.kind === 'link_snip'
                ? { ...t.anchor, reviewedAt: now }
                : t.anchor,
          }
        : t
    );

    const hasBlockingActive = publishedList.some(
      (t) =>
        t.status !== 'resolved' &&
        t.status !== 'draft' &&
        isBlockingPriority(t.priority)
    );

    const mustFixDraftCount = draftTasks.filter((t) => t.priority === 'Must Fix').length;
    const shouldFixDraftCount = draftTasks.filter((t) => t.priority === 'Should Fix').length;
    const optionalDraftCount = draftTasks.filter((t) => t.priority === 'Optional').length;
    const prioritySummaryParts = [
      mustFixDraftCount > 0 ? `${mustFixDraftCount} Must Fix` : null,
      shouldFixDraftCount > 0 ? `${shouldFixDraftCount} Should Fix` : null,
      optionalDraftCount > 0 ? `${optionalDraftCount} Optional` : null,
    ].filter(Boolean);

    setSubmissions((prev) =>
      prev.map((sub) =>
        sub.id === submissionId
          ? {
              ...sub,
              revisionRound: targetRound,
              reviewState: hasBlockingActive
                ? 'revision_requested'
                : sub.reviewState === 'resubmitted'
                ? 'resubmitted'
                : 'pending_review',
              updatedAt: now,
              documents: sub.documents.map((d) =>
                reviewedDocIds.has(d.id) ? { ...d, reviewedAt: now } : d
              ),
              revisionTasks: publishedList,
            }
          : sub
      )
    );

    emitNotification({
      recipientRole: 'student',
      recipientEmail: targetSub.studentEmail,
      actorName: mentorName,
      actorRole: 'mentor',
      kind: 'revision_sent',
      title: `${mentorName} sent ${draftTasks.length} review ${draftTasks.length === 1 ? 'item' : 'items'} on ${assignment?.code ?? 'assignment'}`,
      message: `${prioritySummaryParts.join(', ')} shared for review.`,
      target: {
        batchId: targetSub.batchId,
        assignmentId: targetSub.assignmentId,
        submissionId: targetSub.id,
        tab: 'revisions',
        revisionId: draftTasks[0]?.id,
      },
    });

    pushToast(
      hasBlockingActive ? 'Revision tasks assigned' : 'Optional feedback shared',
      `${draftTasks.length} ${draftTasks.length === 1 ? 'item' : 'items'} sent to ${targetSub.studentName}.`,
      hasBlockingActive ? 'warning' : 'info'
    );
  };

  const toggleRevisionFixed = (submissionId: string, taskId: string) => {
    const targetSub = submissions.find((s) => s.id === submissionId);
    const targetTask = targetSub?.revisionTasks?.find((t) => t.id === taskId);
    if (!targetSub || !targetTask || targetTask.status === 'resolved' || targetTask.status === 'draft') {
      return;
    }
    const markingFixed = targetTask.status !== 'student_fixed';
    const assignment = assignments.find((a) => a.id === targetSub.assignmentId);

    setSubmissions((prev) =>
      prev.map((sub) =>
        sub.id === submissionId
          ? {
              ...sub,
              updatedAt: new Date().toISOString(),
              revisionTasks: (sub.revisionTasks ?? []).map((t) => {
                if (t.id !== taskId) return t;
                return {
                  ...t,
                  status: markingFixed ? 'student_fixed' : 'open',
                };
              }),
            }
          : sub
      )
    );

    if (markingFixed) {
      emitNotification({
        recipientRole: 'mentor',
        actorName: targetSub.studentName,
        actorRole: 'student',
        kind: 'revision_marked_fixed',
        title: `${targetSub.studentName} marked #${targetTask.badgeNumber} fixed`,
        message: `${assignment?.code ?? ''} · ${targetTask.documentName} — ready for verification.`,
        target: {
          batchId: targetSub.batchId,
          assignmentId: targetSub.assignmentId,
          submissionId: targetSub.id,
          studentName: targetSub.studentName,
          tab: 'revisions',
          revisionId: targetTask.id,
        },
      });
    }
  };

  const submitStudentRevisions = (submissionId: string, note?: string) => {
    const targetSub = submissions.find((s) => s.id === submissionId);
    if (!targetSub) return;
    const now = new Date().toISOString();
    const assignment = assignments.find((a) => a.id === targetSub.assignmentId);
    const activeTasks = (targetSub.revisionTasks ?? []).filter(
      (t) => t.status !== 'draft' && t.status !== 'resolved'
    );
    const fixedCount = activeTasks.filter((t) => t.status === 'student_fixed').length;
    const trimmedNote = note?.trim();

    setSubmissions((prev) =>
      prev.map((sub) => {
        if (sub.id !== submissionId) return sub;
        const nextComments = trimmedNote
          ? [
              ...sub.comments,
              {
                id: `c-resub-${Date.now()}`,
                authorRole: 'student' as const,
                mentorName: sub.studentName,
                text: `Resubmitted fixes (${fixedCount}/${activeTasks.length} fixed): ${trimmedNote}`,
                createdAt: now,
              },
            ]
          : sub.comments;
        return {
          ...sub,
          reviewState: 'resubmitted',
          updatedAt: now,
          uploadedAt: now,
          resubmittedAt: now,
          comments: nextComments,
        };
      })
    );

    emitNotification({
      recipientRole: 'mentor',
      actorName: targetSub.studentName,
      actorRole: 'student',
      kind: 'revision_resubmitted',
      title: `${targetSub.studentName} resubmitted fixes on ${assignment?.code ?? 'assignment'}`,
      message: trimmedNote
        ? `${fixedCount}/${activeTasks.length} marked fixed — "${trimmedNote.slice(0, 110)}"`
        : `${fixedCount} of ${activeTasks.length} revision items marked fixed and ready for re-review.`,
      target: {
        batchId: targetSub.batchId,
        assignmentId: targetSub.assignmentId,
        submissionId: targetSub.id,
        studentName: targetSub.studentName,
        tab: 'revisions',
      },
    });

    pushToast(
      'Fixes resubmitted to mentor!',
      `${assignment?.mentorName ?? 'Your mentor'} has been notified (${fixedCount}/${activeTasks.length} fixed).`,
      'success'
    );
  };

  const toggleRevisionResolved = (submissionId: string, taskId: string) => {
    const targetSub = submissions.find((s) => s.id === submissionId);
    const targetTask = targetSub?.revisionTasks?.find((t) => t.id === taskId);
    if (!targetSub || !targetTask || targetTask.status === 'draft') return;

    const now = new Date().toISOString();
    const mentorName = user?.name ?? 'Priya Nair';
    const assignment = assignments.find((a) => a.id === targetSub.assignmentId);
    const approving = targetTask.status !== 'resolved';

    setSubmissions((prev) =>
      prev.map((sub) => {
        if (sub.id !== submissionId) return sub;
        const nextTasks = (sub.revisionTasks ?? []).map((t) => {
          if (t.id !== taskId || t.status === 'draft') return t;
          return {
            ...t,
            status: approving ? ('resolved' as const) : ('open' as const),
            hasQuestion: approving ? false : t.hasQuestion,
            resolvedAt: approving ? now : undefined,
          };
        });
        const remainingBlocking = nextTasks.filter(
          (t) =>
            t.status !== 'resolved' &&
            t.status !== 'draft' &&
            isBlockingPriority(t.priority)
        );
        const nextReviewState =
          remainingBlocking.length === 0 &&
          (sub.reviewState === 'revision_requested' || sub.reviewState === 'resubmitted')
            ? ('pending_review' as const)
            : !approving && isBlockingPriority(targetTask.priority)
            ? ('revision_requested' as const)
            : sub.reviewState;

        return {
          ...sub,
          updatedAt: now,
          revisionTasks: nextTasks,
          reviewState: nextReviewState,
        };
      })
    );

    emitNotification({
      recipientRole: 'student',
      recipientEmail: targetSub.studentEmail,
      actorName: mentorName,
      actorRole: 'mentor',
      kind: approving ? 'revision_approved' : 'revision_sent_back',
      title: approving
        ? `${mentorName} approved #${targetTask.badgeNumber} on ${assignment?.code ?? 'assignment'}`
        : `${mentorName} reopened #${targetTask.badgeNumber} on ${assignment?.code ?? 'assignment'}`,
      message: approving
        ? `Fix verified on ${targetTask.documentName}.`
        : `Item #${targetTask.badgeNumber} needs another look.`,
      target: {
        batchId: targetSub.batchId,
        assignmentId: targetSub.assignmentId,
        submissionId: targetSub.id,
        tab: 'revisions',
        revisionId: targetTask.id,
      },
    });

    pushToast(
      approving ? 'Revision approved' : 'Revision reopened',
      approving
        ? `#${targetTask.badgeNumber} moved to Approved history.`
        : `#${targetTask.badgeNumber} moved back to Must Fix.`,
      approving ? 'success' : 'warning'
    );
  };

  const sendBackRevisionTask = (submissionId: string, taskId: string, note?: string) => {
    const targetSub = submissions.find((s) => s.id === submissionId);
    const targetTask = targetSub?.revisionTasks?.find((t) => t.id === taskId);
    if (!targetSub || !targetTask || targetTask.status === 'draft') return;

    const now = new Date().toISOString();
    const mentorName = user?.name ?? 'Priya Nair';
    const assignment = assignments.find((a) => a.id === targetSub.assignmentId);
    const trimmedNote = note?.trim();

    setSubmissions((prev) =>
      prev.map((sub) => {
        if (sub.id !== submissionId) return sub;
        const nextTasks = (sub.revisionTasks ?? []).map((t) =>
          t.id === taskId
            ? {
                ...t,
                status: 'open' as const,
                sentBackAt: now,
                resolvedAt: undefined,
                comment: trimmedNote ? `${t.comment}\n\n[Follow-up] ${trimmedNote}` : t.comment,
                updatedAt: now,
              }
            : t
        );
        return {
          ...sub,
          updatedAt: now,
          reviewState: isBlockingPriority(targetTask.priority)
            ? ('revision_requested' as const)
            : sub.reviewState,
          revisionTasks: nextTasks,
        };
      })
    );

    emitNotification({
      recipientRole: 'student',
      recipientEmail: targetSub.studentEmail,
      actorName: mentorName,
      actorRole: 'mentor',
      kind: 'revision_sent_back',
      title: `${mentorName} marked #${targetTask.badgeNumber} as Still Needs Work`,
      message:
        trimmedNote ??
        `Please revisit #${targetTask.badgeNumber} (${targetTask.documentName}) on ${assignment?.code ?? 'assignment'}.`,
      target: {
        batchId: targetSub.batchId,
        assignmentId: targetSub.assignmentId,
        submissionId: targetSub.id,
        tab: 'revisions',
        revisionId: targetTask.id,
      },
    });

    pushToast(
      'Sent back for revision',
      `#${targetTask.badgeNumber} returned to ${targetSub.studentName} as Still Needs Work.`,
      'warning'
    );
  };

  return (
    <PortalContext.Provider
      value={{
        theme,
        toggleTheme,
        user,
        login,
        logout,
        batches,
        assignments,
        submissions,
        snippets,
        notifications,
        navigationRequest,
        navigateTo,
        clearNavigationRequest,
        markNotificationRead,
        markAllNotificationsRead,
        clearNotifications,
        addSnippet,
        deleteSnippet,
        createBatch,
        joinClass,
        deleteBatch,
        createAssignment,
        updateAssignment,
        deleteAssignment,
        addAssignmentAttachments,
        deleteAssignmentAttachment,
        confirmStudentUpload,
        addMentorComment,
        addStudentComment,
        editComment,
        deleteMentorComment,
        addRevisionTask,
        updateRevisionTask,
        deleteRevisionTask,
        publishRevisionRound,
        toggleRevisionFixed,
        submitStudentRevisions,
        toggleRevisionResolved,
        sendBackRevisionTask,
        toasts,
        dismissToast,
      }}
    >
      {children}
    </PortalContext.Provider>
  );
}
