export type UserRole = 'student' | 'mentor';

export interface SessionUser {
  role: UserRole;
  name: string;
  email: string;
  batchId?: string;
}

export interface ClassMember {
  name: string;
  email: string;
  joinedAt: string;
}

export interface BatchClass {
  id: string;
  name: string;
  program: string;
  studentCount: number;
  accent: string;
  joinCode: string;
  joinLink: string;
  members?: ClassMember[];
}

export type SubmissionStatus = 'not_started' | 'uploaded';
export type ReviewCycleState =
  | 'pending_review'
  | 'revision_requested'
  | 'resubmitted';
export type RevisionTaskStatus = 'draft' | 'open' | 'student_fixed' | 'resolved';
export type TaskPriority = 'Must Fix' | 'Should Fix' | 'Optional';
export type DocumentSourceType = 'file' | 'github' | 'code' | 'link';
export type TaskFormatType = 'any' | DocumentSourceType;

export interface PdfSnipAnchor {
  kind: 'pdf_snip';
  documentVersion?: number; // PDF version this snip was drawn on (defaults to 1)
  page: number; // 1-indexed PDF page number
  x: number; // 0..100 (% of page width)
  y: number; // 0..100 (% of page height)
  width: number; // 0..100 (% of page width)
  height: number; // 0..100 (% of page height)
  snipDataUrl?: string; // Cropped visual preview from PDF canvas
}

export interface ImageSnipAnchor {
  kind: 'image_snip';
  documentVersion?: number; // Image version this snip was drawn on (defaults to 1)
  x: number; // 0..100 (% of image width)
  y: number; // 0..100 (% of image height)
  width: number; // 0..100 (% of image width)
  height: number; // 0..100 (% of image height)
  snipDataUrl?: string; // Cropped visual preview from image
}

export interface CodeLineAnchor {
  kind: 'code_line';
  documentVersion?: number; // Code version this review targets (defaults to 1)
  startLine: number; // 1-indexed inclusive
  endLine: number; // 1-indexed inclusive
  codeExcerpt?: string;
  suggestedCode?: string;
}

export type LiveLinkViewport = 'desktop' | 'tablet' | 'mobile';

export interface LinkSnipAnchor {
  kind: 'link_snip';
  viewport: LiveLinkViewport;
  mode: 'live' | 'screenshot';
  x: number; // 0..100
  y: number; // 0..100
  width: number; // 0..100
  height: number; // 0..100
  snipDataUrl?: string; // Cropped preview when drawn on pasted screenshot
  screenshotDataUrl?: string; // Full pasted screenshot for student/mentor re-inspection
  reviewedAt?: string;
}

export interface GithubActionAnchor {
  kind: 'github_action';
  targetPath?: string; // Optional file/folder path e.g. "src/auth.ts"
  startLine?: number; // Optional 1-indexed inclusive start line
  endLine?: number; // Optional 1-indexed inclusive end line
  codeExcerpt?: string;
  branch?: string;
  commitRef?: string;
  reviewedAt?: string;
}

export type FeedbackAnchor =
  | PdfSnipAnchor
  | ImageSnipAnchor
  | CodeLineAnchor
  | LinkSnipAnchor
  | GithubActionAnchor;

export interface SubmissionRevisionTask {
  id: string;
  badgeNumber: number;
  documentId: string;
  documentName: string;
  round: number;
  comment: string;
  priority: TaskPriority;
  status: RevisionTaskStatus;
  createdBy: string;
  createdAt: string;
  updatedAt?: string;
  dueDate: string;
  anchor: FeedbackAnchor;
  hasQuestion?: boolean;
  lastQuestionAt?: string;
  resolvedAt?: string;
  sentBackAt?: string;
}

export interface AssignmentTask {
  id: string;
  name: string;
  description?: string;
  format: TaskFormatType;
  dueDate: string;
}

export interface EvaluationCriterion {
  id: string;
  title: string;
  description: string;
  maxMarks: number;
}

export interface DocumentVersion {
  version: number;
  name: string;
  size: number;
  type: string;
  previewUrl?: string;
  textContent?: string;
  language?: string;
  uploadedAt: string;
}

export interface AttachedDocument {
  id: string;
  sourceType?: DocumentSourceType;
  taskId?: string;
  taskName?: string;
  name: string;
  size: number;
  type: string;
  url?: string;
  branch?: string;
  commitRef?: string;
  reviewedAt?: string;
  platform?: string;
  language?: string;
  previewUrl?: string;
  textContent?: string;
  pages?: number;
  version?: number;
  versions?: DocumentVersion[];
}

export type CommentMentionKind =
  | 'brief'
  | 'task'
  | 'criteria'
  | 'revision'
  | 'document';

export interface CommentMention {
  id: string;
  kind: CommentMentionKind;
  label: string;
  targetId?: string;
  documentId?: string;
}

export interface CommentAttachment {
  id: string;
  name: string;
  size: number;
  type: string;
  previewUrl?: string;
}

export interface MentorComment {
  id: string;
  authorRole?: UserRole;
  mentorName: string;
  text: string;
  mentions?: CommentMention[];
  attachments?: CommentAttachment[];
  createdAt: string;
  editedAt?: string;
}

export interface AssignmentBrief {
  id: string;
  batchIds: string[];
  code: string;
  courseName: string;
  subjectName: string;
  title: string;
  mentorName: string;
  dueDate: string;
  shortDescription: string;
  instructions: string;
  attachments?: AttachedDocument[];
  tasks: AssignmentTask[];
  evaluationCriteria: EvaluationCriterion[];
}

export interface StudentSubmission {
  id: string;
  batchId: string;
  assignmentId: string;
  studentName: string;
  studentEmail: string;
  documents: AttachedDocument[];
  studentRemarks: string;
  status: SubmissionStatus;
  updatedAt: string;
  uploadedAt?: string;
  resubmittedAt?: string;
  comments: MentorComment[];
  revisionRound?: number;
  reviewState?: ReviewCycleState;
  revisionTasks?: SubmissionRevisionTask[];
}

export interface QuickSnippet {
  id: string;
  title: string;
  text: string;
  priority: TaskPriority;
  subjectTag?: string;
  isCustom?: boolean;
}

export type NotificationKind =
  | 'student_joined'
  | 'assignment_published'
  | 'submission_uploaded'
  | 'deliverable_updated'
  | 'revision_sent'
  | 'revision_marked_fixed'
  | 'revision_resubmitted'
  | 'revision_approved'
  | 'revision_sent_back'
  | 'comment_posted'
  | 'question_asked';

export interface PortalNavigationTarget {
  batchId?: string;
  assignmentId?: string;
  submissionId?: string;
  studentName?: string;
  tab?: 'uploads' | 'revisions' | 'comments';
  revisionId?: string;
}

export interface PortalNotification {
  id: string;
  recipientRole: UserRole;
  recipientEmail?: string;
  actorName: string;
  actorRole: UserRole;
  kind: NotificationKind;
  title: string;
  message: string;
  createdAt: string;
  read: boolean;
  target?: PortalNavigationTarget;
}

export interface ToastMessage {
  id: string;
  title: string;
  description?: string;
  tone: 'success' | 'info' | 'warning';
}

export const TASK_PRIORITY_OPTIONS: TaskPriority[] = [
  'Must Fix',
  'Should Fix',
  'Optional',
];

export const TASK_PRIORITY_RANK: Record<TaskPriority, number> = {
  'Must Fix': 0,
  'Should Fix': 1,
  Optional: 2,
};

export function normalizePriority(value?: string): TaskPriority {
  if (value === 'Must Fix' || value === 'Very High' || value === 'High') return 'Must Fix';
  if (value === 'Should Fix' || value === 'Moderate') return 'Should Fix';
  if (value === 'Optional' || value === 'Low') return 'Optional';
  return 'Must Fix';
}

export function isBlockingPriority(priority: TaskPriority): boolean {
  return priority === 'Must Fix';
}

export const TASK_PRIORITY_STYLE: Record<
  TaskPriority,
  { badgeClass: string; barColor: string }
> = {
  'Must Fix': {
    badgeClass: 'ps-badge-red',
    barColor: 'var(--ps-red-5)',
  },
  'Should Fix': {
    badgeClass: 'ps-badge-orange',
    barColor: 'var(--ps-orange-6)',
  },
  Optional: {
    badgeClass: 'ps-badge-neutral',
    barColor: 'var(--ps-utility-40)',
  },
};

export const TASK_FORMAT_META: Record<TaskFormatType, { label: string; short: string }> = {
  any: { label: 'Any Format', short: 'Any Format' },
  file: { label: 'File (PDF / JPG / MP4)', short: 'File' },
  github: { label: 'GitHub Repo', short: 'GitHub' },
  code: { label: 'Code Viewer', short: 'Code' },
  link: { label: 'External Link (Figma / Live)', short: 'Link' },
};
