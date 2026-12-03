import {
  isBlockingPriority,
  type FeedbackAnchor,
  type LiveLinkViewport,
  type RevisionTaskStatus,
  type SubmissionRevisionTask,
  type TaskPriority,
} from '../types/portal';

const VIEWPORT_LABELS: Record<LiveLinkViewport, string> = {
  desktop: 'Desktop',
  tablet: 'Tablet',
  mobile: 'Mobile',
};

export function getViewportLabel(viewport: LiveLinkViewport): string {
  return VIEWPORT_LABELS[viewport];
}

export function getShortRepoName(documentName: string): string {
  const parts = documentName.split('/');
  return parts.length >= 2 ? parts[parts.length - 1] : documentName;
}

export function getShortFilePath(targetPath: string): string {
  const clean = targetPath.trim();
  const segments = clean.split('/').filter(Boolean);
  if (segments.length <= 2) return clean;
  return `…/${segments.slice(-2).join('/')}`;
}

export function formatRevisionLocation(task: SubmissionRevisionTask): string {
  const { anchor, documentName } = task;
  if (anchor.kind === 'pdf_snip') {
    return `${documentName} · p.${anchor.page}`;
  }
  if (anchor.kind === 'image_snip') {
    return `${documentName} · Snip`;
  }
  if (anchor.kind === 'code_line') {
    const lineTag =
      anchor.startLine === anchor.endLine
        ? `L${anchor.startLine}`
        : `L${anchor.startLine}–L${anchor.endLine}`;
    return `${documentName} · ${lineTag}`;
  }
  if (anchor.kind === 'link_snip') {
    const modeSuffix = anchor.mode === 'screenshot' ? ' · Snip' : '';
    return `${documentName} · ${VIEWPORT_LABELS[anchor.viewport]}${modeSuffix}`;
  }
  // Put filename/path FIRST for GitHub repo items so it never clips behind repo prefix!
  if (anchor.targetPath) {
    if (anchor.startLine) {
      const endLine = anchor.endLine ?? anchor.startLine;
      const lineTag =
        anchor.startLine === endLine
          ? `L${anchor.startLine}`
          : `L${anchor.startLine}–L${endLine}`;
      return `${getShortFilePath(anchor.targetPath)} · ${lineTag}`;
    }
    return `${getShortFilePath(anchor.targetPath)} · ${getShortRepoName(documentName)}`;
  }
  return documentName;
}

export function getRevisionOpenLabel(anchor: FeedbackAnchor): string {
  if (anchor.kind === 'pdf_snip') return 'PDF';
  if (anchor.kind === 'image_snip') return 'Image';
  if (anchor.kind === 'code_line') return 'Code';
  if (anchor.kind === 'link_snip') return 'Link';
  return 'Repo';
}

export function getRevisionSnipThumbnail(anchor: FeedbackAnchor): string | undefined {
  if (
    anchor.kind === 'pdf_snip' ||
    anchor.kind === 'image_snip' ||
    anchor.kind === 'link_snip'
  ) {
    return anchor.snipDataUrl;
  }
  return undefined;
}

export function getRevisionStatusMeta(
  status: RevisionTaskStatus,
  priority?: TaskPriority
): { label: string; cls: string } {
  if (status === 'draft') return { label: 'Draft · Unsent', cls: 'ps-badge-neutral' };
  if (status === 'resolved') return { label: 'Approved', cls: 'ps-badge-green' };
  if (status === 'student_fixed') return { label: 'Marked Fixed', cls: 'ps-badge-blue' };
  if (priority && isBlockingPriority(priority)) {
    return { label: 'Open', cls: 'ps-badge-yellow' };
  }
  return { label: 'Open', cls: 'ps-badge-neutral' };
}
