import type {
  AssignmentBrief,
  AttachedDocument,
  BatchClass,
  PortalNotification,
  QuickSnippet,
  StudentSubmission,
} from '../types/portal';

function buildRichSamplePdfDataUrl(): string {
  const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');

  const page1Stream = [
    '1 1 1 rg 0 0 612 792 re f',
    '0.05 0.06 0.07 rg 0 700 612 92 re f',
    '0.91 0.04 0.54 rg 0 696 612 4 re f',
    'BT /F2 18 Tf 1 1 1 rg 42 754 Td (' + esc('KALVIUM ASSIGNMENT DELIVERABLE') + ') Tj ET',
    'BT /F1 11 Tf 0.72 0.76 0.80 rg 42 732 Td (' + esc('Sample Deliverable Report  |  Layout & Review Document') + ') Tj ET',
    'BT /F1 9 Tf 0.55 0.60 0.66 rg 42 714 Td (' + esc('Page 1 of 1  -  Prepared for Visual Review') + ') Tj ET',
    'BT /F2 13 Tf 0.10 0.12 0.15 rg 42 654 Td (' + esc('1. Overview & Architecture Summary') + ') Tj ET',
    '0.94 0.96 0.98 rg 42 468 528 170 re f',
    '0.78 0.82 0.86 RG 1 w 42 468 528 170 re S',
    'BT /F1 10 Tf 0.15 0.18 0.22 rg 58 608 Td (' + esc('- Sample PDF attached from the upload composer.') + ') Tj ET',
    'BT /F1 10 Tf 0.15 0.18 0.22 rg 58 584 Td (' + esc('- Mentors can snip any region on this page to leave targeted feedback.') + ') Tj ET',
    'BT /F1 10 Tf 0.15 0.18 0.22 rg 58 560 Td (' + esc('- Re-uploading a newer PDF automatically tracks v1 / v2 versions.') + ') Tj ET',
  ].join('\n');

  const objects = [
    '1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj',
    '2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj',
    '3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> >> endobj',
    `4 0 obj << /Length ${page1Stream.length} >> stream\n${page1Stream}\nendstream endobj`,
    '5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj',
    '6 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >> endobj',
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(pdf.length);
    pdf += `${obj}\n`;
  }
  const xrefPos = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i < offsets.length; i += 1) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF`;

  return `data:application/pdf;base64,${btoa(pdf)}`;
}

export const SAMPLE_PDF_DATA_URL = buildRichSamplePdfDataUrl();

export function createSamplePdfDocument(
  baseName = 'task-deliverable.pdf',
  taskId?: string,
  taskName?: string
): AttachedDocument {
  return {
    id: `doc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    taskId,
    taskName,
    name: baseName,
    size: 245000,
    type: 'application/pdf',
    previewUrl: SAMPLE_PDF_DATA_URL,
    pages: 1,
  };
}

// Clean empty starting state
export const BATCH_PENDING_ROSTER: Record<string, string[]> = {};
export const BATCH_ROSTERS: Record<string, string[]> = {};
export const INITIAL_BATCHES: BatchClass[] = [];
export const INITIAL_ASSIGNMENTS: AssignmentBrief[] = [];
export const INITIAL_SUBMISSIONS: StudentSubmission[] = [];
export const INITIAL_SNIPPETS: QuickSnippet[] = [];
export const INITIAL_NOTIFICATIONS: PortalNotification[] = [];

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatDateTime(iso: string): string {
  if (!iso) return '';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  const datePart = parsed.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
  });
  const timePart = parsed
    .toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    })
    .toUpperCase();
  return `${datePart}, ${timePart}`;
}

export function formatShortDate(dateStr: string): string {
  if (!dateStr) return 'TBD';
  const parsed = dateStr.includes('T')
    ? new Date(dateStr)
    : new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return parsed.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}
