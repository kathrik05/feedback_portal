import { createContext, useContext } from 'react';
import type {
  AssignmentBrief,
  AssignmentTask,
  AttachedDocument,
  BatchClass,
  CommentAttachment,
  CommentMention,
  EvaluationCriterion,
  FeedbackAnchor,
  PortalNavigationTarget,
  PortalNotification,
  QuickSnippet,
  RevisionTaskStatus,
  SessionUser,
  StudentSubmission,
  SubmissionRevisionTask,
  TaskPriority,
  ToastMessage,
  UserRole,
} from '../types/portal';

export const PORTAL_STORAGE_KEY = 'kalvium_batch_portal_v15';

export type ThemeMode = 'dark' | 'light';

export interface PortalNavigationRequest extends PortalNavigationTarget {
  nonce: number;
}

export interface CreateRevisionTaskInput {
  documentId: string;
  documentName: string;
  comment: string;
  priority: TaskPriority;
  dueDate: string;
  anchor: FeedbackAnchor;
}

export interface UpdateRevisionTaskPatch {
  comment?: string;
  priority?: TaskPriority;
  dueDate?: string;
  status?: RevisionTaskStatus;
}

export interface AssignmentMutationInput {
  batchIds: string[];
  code: string;
  courseName: string;
  subjectName: string;
  title: string;
  mentorName?: string;
  dueDate: string;
  instructions: string;
  attachments?: AttachedDocument[];
  tasks: AssignmentTask[];
  evaluationCriteria: EvaluationCriterion[];
}

export interface CreateBatchInput {
  name: string;
  program: string;
  accent: string;
}

export interface JoinClassResult {
  ok: boolean;
  batch?: BatchClass;
  error?: string;
}

export interface CreateSnippetInput {
  title: string;
  text: string;
  priority: TaskPriority;
  subjectTag?: string;
}

export interface PortalContextValue {
  theme: ThemeMode;
  toggleTheme: () => void;
  user: SessionUser | null;
  login: (role: UserRole, email: string) => void;
  logout: () => void;
  batches: BatchClass[];
  assignments: AssignmentBrief[];
  submissions: StudentSubmission[];
  snippets: QuickSnippet[];
  notifications: PortalNotification[];
  navigationRequest: PortalNavigationRequest | null;
  navigateTo: (target: PortalNavigationTarget) => void;
  clearNavigationRequest: () => void;
  markNotificationRead: (notificationId: string) => void;
  markAllNotificationsRead: (role: UserRole) => void;
  clearNotifications: (role: UserRole) => void;
  addSnippet: (input: CreateSnippetInput) => QuickSnippet | null;
  deleteSnippet: (snippetId: string) => void;
  createBatch: (input: CreateBatchInput) => BatchClass;
  joinClass: (codeOrLink: string) => JoinClassResult;
  deleteBatch: (batchId: string) => void;
  createAssignment: (input: AssignmentMutationInput) => AssignmentBrief;
  updateAssignment: (assignmentId: string, input: AssignmentMutationInput) => AssignmentBrief | null;
  deleteAssignment: (assignmentId: string) => void;
  addAssignmentAttachments: (assignmentId: string, docs: AttachedDocument[]) => void;
  deleteAssignmentAttachment: (assignmentId: string, docId: string) => void;
  confirmStudentUpload: (input: {
    assignmentId: string;
    documents: AttachedDocument[];
    studentRemarks: string;
    actionSummary?: string;
  }) => void;
  addMentorComment: (
    submissionId: string,
    text: string,
    mentions?: CommentMention[],
    attachments?: CommentAttachment[]
  ) => void;
  addStudentComment: (
    assignmentId: string,
    text: string,
    mentions?: CommentMention[],
    attachments?: CommentAttachment[]
  ) => void;
  editComment: (submissionId: string, commentId: string, nextText: string) => void;
  deleteMentorComment: (submissionId: string, commentId: string) => void;
  addRevisionTask: (
    submissionId: string,
    input: CreateRevisionTaskInput
  ) => SubmissionRevisionTask | null;
  updateRevisionTask: (
    submissionId: string,
    taskId: string,
    patch: UpdateRevisionTaskPatch
  ) => void;
  deleteRevisionTask: (submissionId: string, taskId: string) => void;
  publishRevisionRound: (submissionId: string) => void;
  toggleRevisionFixed: (submissionId: string, taskId: string) => void;
  submitStudentRevisions: (submissionId: string, note?: string) => void;
  toggleRevisionResolved: (submissionId: string, taskId: string) => void;
  sendBackRevisionTask: (submissionId: string, taskId: string, note?: string) => void;
  toasts: ToastMessage[];
  dismissToast: (id: string) => void;
}

export const PortalContext = createContext<PortalContextValue | null>(null);

export function usePortal() {
  const ctx = useContext(PortalContext);
  if (!ctx) throw new Error('usePortal must be used within PortalProvider');
  return ctx;
}
