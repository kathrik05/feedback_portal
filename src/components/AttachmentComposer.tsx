import React, { useEffect, useRef, useState } from 'react';
import {
  Code2,
  FilePlus2,
  GitBranch,
  Link2,
  RefreshCw,
  Upload,
  UploadCloud,
  X,
} from 'lucide-react';
import { createSamplePdfDocument } from '../data/seedData';
import type {
  AssignmentTask,
  AttachedDocument,
  DocumentSourceType,
} from '../types/portal';
import { resolveSourceType } from './DocumentTileGrid';

interface AttachmentComposerProps {
  tasks: AssignmentTask[];
  editingDoc?: AttachedDocument | null;
  onAttach: (docs: AttachedDocument[], replaceId?: string) => void;
  onClose: () => void;
}

const UPLOAD_TYPE_OPTIONS: {
  id: DocumentSourceType;
  label: string;
  hint: string;
  icon: typeof UploadCloud;
}[] = [
  { id: 'file', label: 'File', hint: 'PDF, Image, Video', icon: UploadCloud },
  { id: 'github', label: 'GitHub Repo', hint: 'Repository or PR', icon: GitBranch },
  { id: 'code', label: 'Code', hint: 'Paste or load file', icon: Code2 },
  { id: 'link', label: 'Live Link', hint: 'Figma, Vercel, URL', icon: Link2 },
];

function detectPlatform(url: string): string {
  const lower = url.toLowerCase();
  if (lower.includes('figma.com')) return 'Figma';
  if (lower.includes('vercel.app')) return 'Vercel';
  if (lower.includes('netlify.app')) return 'Netlify';
  if (lower.includes('loom.com')) return 'Loom';
  if (lower.includes('docs.google.com')) return 'Google Docs';
  if (lower.includes('codepen.io') || lower.includes('codesandbox.io')) return 'Sandbox';
  return 'Live Link';
}

function parseGithubSlug(url: string): string {
  try {
    const u = new URL(url);
    const parts = u.pathname.split('/').filter(Boolean);
    if (parts.length >= 2) return `${parts[0]}/${parts[1].replace(/\.git$/, '')}`;
    return u.hostname;
  } catch {
    return url.slice(0, 40);
  }
}

function readUploadedFile(
  file: File,
  task?: AssignmentTask
): Promise<AttachedDocument> {
  return new Promise((resolve) => {
    const lower = file.name.toLowerCase();
    const isCode = /\.(ts|tsx|js|jsx|py|html|css|sql|json|md|java|cpp|go)$/.test(lower);
    const isVideo = file.type.startsWith('video/') || /\.(mp4|webm|mov)$/.test(lower);

    const base: AttachedDocument = {
      id: `doc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      sourceType: isCode ? 'code' : 'file',
      taskId: task?.id,
      taskName: task?.name,
      name: file.name,
      size: file.size,
      type: file.type || 'application/octet-stream',
      language: isCode ? lower.split('.').pop() : undefined,
    };

    if (isVideo) {
      resolve({ ...base, previewUrl: URL.createObjectURL(file) });
      return;
    }

    const reader = new FileReader();
    if (isCode) {
      reader.onload = () =>
        resolve({
          ...base,
          textContent: typeof reader.result === 'string' ? reader.result.slice(0, 25000) : '',
        });
      reader.onerror = () => resolve(base);
      reader.readAsText(file);
    } else {
      reader.onload = () =>
        resolve({
          ...base,
          previewUrl: typeof reader.result === 'string' ? reader.result : undefined,
        });
      reader.onerror = () => resolve(base);
      reader.readAsDataURL(file);
    }
  });
}

export function AttachmentComposer({
  tasks,
  editingDoc,
  onAttach,
  onClose,
}: AttachmentComposerProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const codeFileInputRef = useRef<HTMLInputElement>(null);

  const [sourceType, setSourceType] = useState<DocumentSourceType>(() =>
    editingDoc ? resolveSourceType(editingDoc) : 'file'
  );
  const [selectedTaskId, setSelectedTaskId] = useState<string>(
    () => editingDoc?.taskId ?? tasks[0]?.id ?? ''
  );
  const [isDragging, setIsDragging] = useState(false);

  // GitHub form state
  const [repoUrl, setRepoUrl] = useState(() =>
    editingDoc && resolveSourceType(editingDoc) === 'github' ? editingDoc.url ?? '' : ''
  );
  const [branch, setBranch] = useState(() => editingDoc?.branch ?? 'main');

  // Code form state
  const [codeFileName, setCodeFileName] = useState(() =>
    editingDoc && resolveSourceType(editingDoc) === 'code' ? editingDoc.name : 'solution.ts'
  );
  const [codeLang, setCodeLang] = useState(() => editingDoc?.language ?? 'typescript');
  const [codeBody, setCodeBody] = useState(() =>
    editingDoc && resolveSourceType(editingDoc) === 'code' ? editingDoc.textContent ?? '' : ''
  );

  // Link form state
  const [linkUrl, setLinkUrl] = useState(() =>
    editingDoc && resolveSourceType(editingDoc) === 'link' ? editingDoc.url ?? '' : ''
  );
  const [linkLabel, setLinkLabel] = useState(() =>
    editingDoc && resolveSourceType(editingDoc) === 'link' ? editingDoc.name : ''
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const selectedTask = tasks.find((t) => t.id === selectedTaskId);

  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    if (editingDoc) {
      const parsed = await readUploadedFile(fileList[0], selectedTask);
      onAttach([parsed], editingDoc.id);
      return;
    }
    const parsedAll = await Promise.all(
      Array.from(fileList).map((f) => readUploadedFile(f, selectedTask))
    );
    onAttach(parsedAll);
  };

  const handleSamplePdf = () => {
    const slug = (selectedTask?.name ?? 'assignment')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .slice(0, 24);
    const sample = createSamplePdfDocument(
      `${slug || 'deliverable'}.pdf`,
      selectedTask?.id,
      selectedTask?.name
    );
    onAttach([{ ...sample, sourceType: 'file' }], editingDoc?.id);
  };

  const handleAttachGithub = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = repoUrl.trim();
    if (!clean) return;
    const normalized = /^https?:\/\//i.test(clean) ? clean : `https://${clean}`;
    onAttach(
      [
        {
          id: `doc-${Date.now()}`,
          sourceType: 'github',
          taskId: selectedTask?.id,
          taskName: selectedTask?.name,
          name: parseGithubSlug(normalized),
          size: 0,
          type: 'text/url',
          url: normalized,
          branch: branch.trim() || 'main',
        },
      ],
      editingDoc?.id
    );
  };

  const handleAttachCode = (e: React.FormEvent) => {
    e.preventDefault();
    if (!codeFileName.trim() || !codeBody.trim()) return;
    onAttach(
      [
        {
          id: `doc-${Date.now()}`,
          sourceType: 'code',
          taskId: selectedTask?.id,
          taskName: selectedTask?.name,
          name: codeFileName.trim(),
          size: new Blob([codeBody]).size,
          type: 'text/plain',
          language: codeLang,
          textContent: codeBody,
        },
      ],
      editingDoc?.id
    );
  };

  const handleAttachLink = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = linkUrl.trim();
    if (!clean) return;
    const normalized = /^https?:\/\//i.test(clean) ? clean : `https://${clean}`;
    const platform = detectPlatform(normalized);
    onAttach(
      [
        {
          id: `doc-${Date.now()}`,
          sourceType: 'link',
          taskId: selectedTask?.id,
          taskName: selectedTask?.name,
          name: linkLabel.trim() || `${platform} Submission`,
          size: 0,
          type: 'text/url',
          url: normalized,
          platform,
        },
      ],
      editingDoc?.id
    );
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/75 p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={editingDoc ? `Replace ${editingDoc.name}` : 'Upload deliverable'}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-fade-in flex max-h-[calc(100dvh-24px)] w-full max-w-lg flex-col overflow-hidden rounded-[3px]"
        style={{
          backgroundColor: 'var(--ps-bg-2)',
          border: '1px solid var(--ps-border-high)',
          boxShadow: 'var(--ps-shadow-dialog)',
        }}
      >
        {/* Modal Header */}
        <div
          className="flex items-center justify-between gap-3 px-5 py-3.5 shrink-0"
          style={{ borderBottom: '1px solid var(--ps-border-low)' }}
        >
          <div className="flex items-center gap-2 min-w-0">
            {editingDoc ? (
              <RefreshCw className="h-4 w-4 shrink-0" style={{ color: 'var(--ps-action-text)' }} />
            ) : (
              <Upload className="h-4 w-4 shrink-0" style={{ color: 'var(--ps-action-text)' }} />
            )}
            <h3 className="truncate text-base font-semibold">
              {editingDoc ? `Replace ${editingDoc.name}` : 'Deliverable'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close upload modal"
            className="ps-btn-flat h-7 w-7 shrink-0 p-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* Radio Type Selector */}
          <fieldset className="space-y-2">
            <legend
              className="text-[11px] font-semibold uppercase tracking-[0.06em]"
              style={{ color: 'var(--ps-text-muted)' }}
            >
              Deliverable Type
            </legend>
            <div className="grid grid-cols-2 gap-2">
              {UPLOAD_TYPE_OPTIONS.map((opt) => {
                const Icon = opt.icon;
                const checked = sourceType === opt.id;
                return (
                  <label
                    key={opt.id}
                    className="flex cursor-pointer items-center gap-2.5 rounded-[3px] px-3 py-2.5 transition-colors"
                    style={{
                      backgroundColor: checked
                        ? 'var(--ps-badge-blue-bg)'
                        : 'var(--ps-bg-3)',
                      border: `1px solid ${
                        checked ? 'var(--ps-blue-5)' : 'var(--ps-border-low)'
                      }`,
                    }}
                  >
                    <input
                      type="radio"
                      name="upload-deliverable-type"
                      value={opt.id}
                      checked={checked}
                      onChange={() => setSourceType(opt.id)}
                      className="h-3.5 w-3.5 shrink-0 accent-[#0074ab]"
                    />
                    <Icon
                      className="h-4 w-4 shrink-0"
                      style={{
                        color: checked ? 'var(--ps-action-text)' : 'var(--ps-text-low)',
                      }}
                    />
                    <span className="min-w-0">
                      <span className="block truncate text-xs font-semibold leading-tight">
                        {opt.label}
                      </span>
                      <span
                        className="block truncate text-[10.5px]"
                        style={{ color: 'var(--ps-text-muted)' }}
                      >
                        {opt.hint}
                      </span>
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>

          {/* Task Target Selector */}
          {tasks.length > 0 && (
            <div className="space-y-1.5">
              <label
                htmlFor="composer-task-select"
                className="block text-[11px] font-semibold uppercase tracking-[0.06em]"
                style={{ color: 'var(--ps-text-muted)' }}
              >
                Attach to Task
              </label>
              <select
                id="composer-task-select"
                value={selectedTaskId}
                onChange={(e) => setSelectedTaskId(e.target.value)}
                className="ps-input h-9 px-2.5 text-xs"
              >
                {tasks.map((t, i) => (
                  <option key={t.id} value={t.id}>
                    Task {i + 1}: {t.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* OPTION 1: FILE UPLOAD (PDF, JPG/PNG, MP4) */}
          {sourceType === 'file' && (
            <div className="space-y-3">
              <input
                ref={fileInputRef}
                type="file"
                multiple={!editingDoc}
                accept=".pdf,application/pdf,.jpg,.jpeg,.png,.webp,image/*,.mp4,.webm,video/*"
                className="hidden"
                onChange={(e) => {
                  void handleFiles(e.target.files);
                  e.target.value = '';
                }}
              />

              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  void handleFiles(e.dataTransfer.files);
                }}
                onClick={() => fileInputRef.current?.click()}
                className="cursor-pointer rounded-[3px] border border-dashed px-5 py-7 text-center transition-colors"
                style={{
                  backgroundColor: isDragging ? 'var(--ps-badge-blue-bg)' : 'var(--ps-bg-3)',
                  borderColor: isDragging ? 'var(--ps-blue-5)' : 'var(--ps-border-high)',
                }}
              >
                <UploadCloud
                  className="mx-auto h-7 w-7"
                  style={{ color: 'var(--ps-action-text)' }}
                />
                <p className="mt-2.5 text-xs font-semibold">
                  Drop PDF, JPG, PNG, or MP4 here — or{' '}
                  <span className="underline" style={{ color: 'var(--ps-action-text)' }}>
                    browse files
                  </span>
                </p>
                <p className="mt-1 text-[11px]" style={{ color: 'var(--ps-text-muted)' }}>
                  {editingDoc
                    ? 'Select a replacement file (versions are tracked automatically)'
                    : 'You can select one or multiple files at once'}
                </p>
              </div>

              <div className="flex items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleSamplePdf}
                  className="ps-btn-stroke h-8 px-3 text-xs"
                >
                  <FilePlus2 className="h-3.5 w-3.5" />
                  Attach Sample PDF
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="ps-btn-secondary h-8 px-3.5 text-xs"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {/* OPTION 2: GITHUB REPOSITORY LINK */}
          {sourceType === 'github' && (
            <form onSubmit={handleAttachGithub} className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-semibold">
                  GitHub Repository / PR URL
                </label>
                <input
                  required
                  autoFocus
                  type="text"
                  value={repoUrl}
                  onChange={(e) => setRepoUrl(e.target.value)}
                  placeholder="https://github.com/username/project-repo"
                  className="ps-input h-9 px-3 font-mono text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Branch / Tag</label>
                <input
                  type="text"
                  value={branch}
                  onChange={(e) => setBranch(e.target.value)}
                  placeholder="main"
                  className="ps-input h-9 px-3 font-mono text-xs"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="ps-btn-secondary h-8 px-3.5 text-xs"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!repoUrl.trim()}
                  className="ps-btn-primary h-8 px-4 text-xs"
                >
                  <GitBranch className="h-3.5 w-3.5" />
                  {editingDoc ? 'Replace Repo' : 'Upload Repo'}
                </button>
              </div>
            </form>
          )}

          {/* OPTION 3: CODE SNIPPET / FILE */}
          {sourceType === 'code' && (
            <form onSubmit={handleAttachCode} className="space-y-3">
              <input
                ref={codeFileInputRef}
                type="file"
                accept=".ts,.tsx,.js,.jsx,.py,.html,.css,.sql,.json,.md,.txt"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  setCodeFileName(f.name);
                  const ext = f.name.split('.').pop()?.toLowerCase();
                  if (ext) setCodeLang(ext);
                  const reader = new FileReader();
                  reader.onload = () => {
                    if (typeof reader.result === 'string') {
                      setCodeBody(reader.result.slice(0, 20000));
                    }
                  };
                  reader.readAsText(f);
                  e.target.value = '';
                }}
              />

              <div className="grid grid-cols-12 gap-2">
                <div className="col-span-7">
                  <label className="mb-1 block text-xs font-semibold">File Name</label>
                  <input
                    required
                    autoFocus
                    type="text"
                    value={codeFileName}
                    onChange={(e) => setCodeFileName(e.target.value)}
                    placeholder="authMiddleware.ts"
                    className="ps-input h-8 px-2.5 font-mono text-xs"
                  />
                </div>
                <div className="col-span-5">
                  <label className="mb-1 block text-xs font-semibold">Language</label>
                  <select
                    value={codeLang}
                    onChange={(e) => setCodeLang(e.target.value)}
                    className="ps-input h-8 px-2 text-xs"
                  >
                    <option value="typescript">TypeScript</option>
                    <option value="tsx">TSX</option>
                    <option value="javascript">JavaScript</option>
                    <option value="python">Python</option>
                    <option value="html">HTML</option>
                    <option value="css">CSS</option>
                    <option value="sql">SQL</option>
                    <option value="json">JSON</option>
                  </select>
                </div>
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="text-xs font-semibold">Code Content</label>
                  <button
                    type="button"
                    onClick={() => codeFileInputRef.current?.click()}
                    className="text-[11px] font-semibold hover:underline"
                    style={{ color: 'var(--ps-action-text)' }}
                  >
                    Load local code file
                  </button>
                </div>
                <textarea
                  required
                  rows={6}
                  value={codeBody}
                  onChange={(e) => setCodeBody(e.target.value)}
                  placeholder="Paste code here for mentors to review line-by-line..."
                  className="ps-input p-2.5 font-mono text-xs leading-5"
                />
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={onClose}
                  className="ps-btn-secondary h-8 px-3.5 text-xs"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!codeFileName.trim() || !codeBody.trim()}
                  className="ps-btn-primary h-8 px-4 text-xs"
                >
                  <Code2 className="h-3.5 w-3.5" />
                  {editingDoc ? 'Replace Code' : 'Upload Code'}
                </button>
              </div>
            </form>
          )}

          {/* OPTION 4: EXTERNAL LIVE LINK */}
          {sourceType === 'link' && (
            <form onSubmit={handleAttachLink} className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-semibold">
                  External URL (Figma, Deployed App, Loom, Docs)
                </label>
                <input
                  required
                  autoFocus
                  type="text"
                  value={linkUrl}
                  onChange={(e) => setLinkUrl(e.target.value)}
                  placeholder="https://figma.com/file/... or https://your-app.vercel.app"
                  className="ps-input h-9 px-3 font-mono text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Label (Optional)</label>
                <input
                  type="text"
                  value={linkLabel}
                  onChange={(e) => setLinkLabel(e.target.value)}
                  placeholder={linkUrl.trim() ? detectPlatform(linkUrl) : 'e.g., Figma Prototype'}
                  className="ps-input h-9 px-3 text-xs"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="ps-btn-secondary h-8 px-3.5 text-xs"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!linkUrl.trim()}
                  className="ps-btn-primary h-8 px-4 text-xs"
                >
                  <Link2 className="h-3.5 w-3.5" />
                  {editingDoc ? 'Replace Link' : 'Upload Link'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
