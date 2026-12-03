import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  Clock,
  Copy,
  Crosshair,
  Edit3,
  ExternalLink,
  Eye,
  FileCode2,
  FileImage,
  FileText,
  Folder,
  FolderOpen,
  GitBranch,
  GitCommit,
  Loader2,
  PanelLeft,
  Plus,
  RefreshCw,
  RotateCcw,
  Scissors,
  Search,
  Send,
  Terminal,
  Trash2,
  X,
} from 'lucide-react';
import { formatBytes, formatDateTime, formatShortDate } from '../data/seedData';
import {
  TASK_PRIORITY_OPTIONS,
  TASK_PRIORITY_STYLE,
  type AttachedDocument,
  type GithubActionAnchor,
  type SubmissionRevisionTask,
  type TaskPriority,
} from '../types/portal';
import {
  fetchGithubFileContent,
  fetchGithubRepoTree,
  getGithubBlobUrl,
  parseGithubUrl,
  type GithubFileContentResult,
  type GithubRepoTreeResult,
  type GithubTreeNode,
} from '../utils/githubApi';
import { getRevisionStatusMeta } from '../utils/revisionHelpers';
import { HighlightedCodeLine } from './CodeHighlight';
import { QuickSnippetsBar } from './QuickSnippetsBar';

type GithubRevisionTask = SubmissionRevisionTask & { anchor: GithubActionAnchor };

function isGithubRevisionTask(t: SubmissionRevisionTask): t is GithubRevisionTask {
  return t.anchor.kind === 'github_action';
}

function getDefaultRevisionDueDate(): string {
  const d = new Date();
  d.setDate(d.getDate() + 2);
  return d.toISOString().slice(0, 10);
}

function getReviewColor(task: Pick<SubmissionRevisionTask, 'status' | 'priority'>): string {
  if (task.status === 'student_fixed') return '#2ea0d6';
  if (task.priority === 'Must Fix') return '#e7558b';
  if (task.priority === 'Should Fix') return '#f59127';
  return '#8a99a8';
}

function formatLineRange(startLine: number, endLine?: number): string {
  const end = endLine ?? startLine;
  return startLine === end ? `L${startLine}` : `L${startLine}–L${end}`;
}

function FileIcon({ name }: { name: string }) {
  if (/\.(png|jpe?g|gif|webp|svg|ico|avif)$/i.test(name)) {
    return <FileImage className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--ps-green-4)' }} />;
  }
  if (/\.(md|txt|csv|log|license)$/i.test(name) || /^readme/i.test(name)) {
    return <FileText className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--ps-text-low)' }} />;
  }
  return <FileCode2 className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--ps-action-text)' }} />;
}

export interface GithubReviewViewerProps {
  doc: AttachedDocument;
  viewerRole: 'mentor' | 'student';
  readOnlyPreview?: boolean;
  subjectName?: string;
  revisionTasks: SubmissionRevisionTask[];
  initialFocusTaskId?: string | null;
  onAddGithubAction?: (input: {
    documentId: string;
    documentName: string;
    comment: string;
    priority: TaskPriority;
    dueDate: string;
    anchor: GithubActionAnchor;
  }) => SubmissionRevisionTask | null;
  onUpdateTask?: (
    taskId: string,
    patch: { comment?: string; priority?: TaskPriority; dueDate?: string }
  ) => void;
  onDeleteTask?: (taskId: string) => void;
  onPublishRevisionRound?: () => void;
  onToggleFixed?: (taskId: string) => void;
  onToggleResolved?: (taskId: string) => void;
  onSendBackTask?: (taskId: string) => void;
}

export function GithubReviewViewer({
  doc,
  viewerRole,
  readOnlyPreview = false,
  subjectName,
  revisionTasks,
  initialFocusTaskId = null,
  onAddGithubAction,
  onUpdateTask,
  onDeleteTask,
  onPublishRevisionRound,
  onToggleFixed,
  onToggleResolved,
  onSendBackTask,
}: GithubReviewViewerProps) {
  const canAnnotate = !readOnlyPreview && viewerRole === 'mentor' && Boolean(onAddGithubAction);

  const parsedRepo = useMemo(() => parseGithubUrl(doc.url), [doc.url]);
  const preferredBranch = useMemo(
    () => doc.branch?.trim() || parsedRepo?.urlBranch || 'main',
    [doc.branch, parsedRepo]
  );

  const docTasks: GithubRevisionTask[] = useMemo(() => {
    const filtered = revisionTasks.filter((t): t is GithubRevisionTask => {
      if (!isGithubRevisionTask(t)) return false;
      if (t.status === 'resolved') return false;
      if (viewerRole === 'student' && t.status === 'draft') return false;
      return t.documentId === doc.id;
    });
    return [...filtered].sort((a, b) => a.badgeNumber - b.badgeNumber);
  }, [revisionTasks, doc.id, viewerRole]);

  const initialFocusTask = useMemo(
    () =>
      initialFocusTaskId
        ? docTasks.find((t) => t.id === initialFocusTaskId) ?? null
        : null,
    [docTasks, initialFocusTaskId]
  );

  const draftTasks = useMemo(
    () => docTasks.filter((t) => t.status === 'draft'),
    [docTasks]
  );

  const allDraftCount = useMemo(
    () => revisionTasks.filter((t) => t.status === 'draft').length,
    [revisionTasks]
  );

  const nextBadgeNumber = useMemo(
    () => revisionTasks.reduce((max, t) => Math.max(max, t.badgeNumber), 0) + 1,
    [revisionTasks]
  );

  const latestReviewedAt = useMemo(() => {
    if (doc.reviewedAt) return doc.reviewedAt;
    const published = docTasks.filter((t) => t.status !== 'draft');
    if (published.length === 0) return undefined;
    return published[published.length - 1]?.createdAt;
  }, [doc.reviewedAt, docTasks]);

  // Repo tree fetching state (pure async state update, zero setState in effect body)
  const [refreshNonce, setRefreshNonce] = useState(0);
  const [treeState, setTreeState] = useState<{
    key: string;
    data: GithubRepoTreeResult | null;
    error: string | null;
  }>({ key: '', data: null, error: null });

  const treeKey = parsedRepo
    ? `${parsedRepo.owner}/${parsedRepo.repo}@${preferredBranch}#${refreshNonce}`
    : '';
  const isLoadingTree = Boolean(parsedRepo) && treeState.key !== treeKey;
  const activeTree = treeState.key === treeKey ? treeState.data : null;
  const treeError = treeState.key === treeKey ? treeState.error : null;

  useEffect(() => {
    if (!parsedRepo || !treeKey) return;
    const controller = new AbortController();
    fetchGithubRepoTree(
      parsedRepo.owner,
      parsedRepo.repo,
      preferredBranch,
      controller.signal,
      refreshNonce > 0
    )
      .then((data) => {
        if (!controller.signal.aborted) {
          setTreeState({ key: treeKey, data, error: null });
        }
      })
      .catch((err: unknown) => {
        if (!controller.signal.aborted) {
          const message =
            err instanceof Error ? err.message : 'Unable to load repository tree.';
          setTreeState({ key: treeKey, data: null, error: message });
        }
      });
    return () => controller.abort();
  }, [parsedRepo, preferredBranch, treeKey, refreshNonce]);

  // Explorer navigation state
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [fileFilter, setFileFilter] = useState('');
  const [toggledDirs, setToggledDirs] = useState<Record<string, boolean>>({});
  const [selectedFilePath, setSelectedFilePath] = useState<string | null>(
    () => initialFocusTask?.anchor.targetPath ?? parsedRepo?.initialPath ?? null
  );
  const [browsingDirPath, setBrowsingDirPath] = useState<string>('');
  const [pendingScrollLine, setPendingScrollLine] = useState<number | null>(
    () => initialFocusTask?.anchor.startLine ?? null
  );

  const fileEntries = useMemo(
    () => (activeTree ? activeTree.entries.filter((e) => e.type === 'blob') : []),
    [activeTree]
  );

  const filePathSet = useMemo(
    () => new Set(fileEntries.map((e) => e.path)),
    [fileEntries]
  );

  const fileSizeMap = useMemo(() => {
    const map = new Map<string, number>();
    fileEntries.forEach((e) => {
      if (typeof e.size === 'number') map.set(e.path, e.size);
    });
    return map;
  }, [fileEntries]);

  // Resolve currently viewed file: explicit pick, or auto-open root README.md on initial load
  const activeFilePath = useMemo(() => {
    if (!activeTree) return null;
    if (selectedFilePath !== null) {
      return filePathSet.has(selectedFilePath) ? selectedFilePath : null;
    }
    if (browsingDirPath) return null;
    const readme = fileEntries.find((e) => /^readme(\.[a-z0-9]+)?$/i.test(e.path));
    return readme?.path ?? null;
  }, [activeTree, selectedFilePath, browsingDirPath, filePathSet, fileEntries]);

  // File content fetching state
  const [fileReloadNonce, setFileReloadNonce] = useState(0);
  const [fileState, setFileState] = useState<{
    key: string;
    data: GithubFileContentResult | null;
    error: string | null;
  }>({ key: '', data: null, error: null });

  const fileKey =
    activeTree && activeFilePath
      ? `${activeTree.owner}/${activeTree.repo}@${activeTree.branch}:${activeFilePath}#${fileReloadNonce}`
      : '';
  const isLoadingFile = Boolean(fileKey) && fileState.key !== fileKey;
  const activeFile = fileState.key === fileKey ? fileState.data : null;
  const fileError = fileState.key === fileKey ? fileState.error : null;

  useEffect(() => {
    if (!activeTree || !activeFilePath || !fileKey) return;
    const controller = new AbortController();
    fetchGithubFileContent(
      activeTree.owner,
      activeTree.repo,
      activeTree.branch,
      activeFilePath,
      controller.signal
    )
      .then((data) => {
        if (!controller.signal.aborted) {
          setFileState({ key: fileKey, data, error: null });
        }
      })
      .catch((err: unknown) => {
        if (!controller.signal.aborted) {
          const message =
            err instanceof Error ? err.message : 'Unable to load file content.';
          setFileState({ key: fileKey, data: null, error: message });
        }
      });
    return () => controller.abort();
  }, [activeTree, activeFilePath, fileKey]);

  const codeLines = useMemo(() => {
    if (activeFile?.kind !== 'text') return [];
    return activeFile.content.split('\n');
  }, [activeFile]);

  // Snip-style line selection state (same pattern as CodeReviewViewer)
  const [selectMode, setSelectMode] = useState(false);
  const [dragAnchorLine, setDragAnchorLine] = useState<number | null>(null);
  const [selectedRange, setSelectedRange] = useState<{
    startLine: number;
    endLine: number;
  } | null>(null);
  const [lineComposerOpen, setLineComposerOpen] = useState(false);

  // Repo/file action modal state (for flagging general repo/folder feedback or private repos)
  const [repoFlagModalOpen, setRepoFlagModalOpen] = useState(false);
  const [flagTargetPath, setFlagTargetPath] = useState('');

  // Shared draft fields for review creation
  const [draftComment, setDraftComment] = useState('');
  const [draftPriority, setDraftPriority] = useState<TaskPriority>('Must Fix');
  const [draftDueDate, setDraftDueDate] = useState(getDefaultRevisionDueDate);

  // Review inspection, edit & tasks modal state
  const [activeTaskId, setActiveTaskId] = useState<string | null>(initialFocusTaskId);
  const [showTasksModal, setShowTasksModal] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [editComment, setEditComment] = useState('');
  const [editPriority, setEditPriority] = useState<TaskPriority>('Must Fix');
  const [editDueDate, setEditDueDate] = useState('');

  const lineRefs = useRef<Map<number, HTMLDivElement>>(new Map());

  // Scroll to target line once file text finishes loading
  useEffect(() => {
    if (pendingScrollLine === null || activeFile?.kind !== 'text') return;
    const targetLine = pendingScrollLine;
    const timer = window.setTimeout(() => {
      lineRefs.current.get(targetLine)?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
      setPendingScrollLine(null);
    }, 80);
    return () => window.clearTimeout(timer);
  }, [pendingScrollLine, activeFile]);

  // Global mouseup ends drag selection and pops the review modal
  useEffect(() => {
    if (dragAnchorLine === null) return;
    const handleUp = () => {
      setDragAnchorLine(null);
      setDraftComment('');
      setDraftPriority('Must Fix');
      setDraftDueDate(getDefaultRevisionDueDate());
      setLineComposerOpen(true);
    };
    window.addEventListener('mouseup', handleUp);
    return () => window.removeEventListener('mouseup', handleUp);
  }, [dragAnchorLine]);

  // Keyboard shortcuts: S toggles Select Lines (when viewing a text file), Esc closes overlays
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT';

      if (e.key === 'Escape') {
        if (lineComposerOpen) {
          e.preventDefault();
          setLineComposerOpen(false);
          setSelectedRange(null);
        } else if (repoFlagModalOpen) {
          e.preventDefault();
          setRepoFlagModalOpen(false);
        } else if (showTasksModal) {
          e.preventDefault();
          setShowTasksModal(false);
        } else if (selectMode) {
          e.preventDefault();
          setSelectMode(false);
          setDragAnchorLine(null);
          setSelectedRange(null);
        } else if (activeTaskId) {
          e.preventDefault();
          setActiveTaskId(null);
        }
        return;
      }

      if (
        !typing &&
        canAnnotate &&
        activeFile?.kind === 'text' &&
        !repoFlagModalOpen &&
        !showTasksModal &&
        (e.key === 's' || e.key === 'S')
      ) {
        e.preventDefault();
        setLineComposerOpen(false);
        setSelectedRange(null);
        setDragAnchorLine(null);
        setActiveTaskId(null);
        setSelectMode((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    canAnnotate,
    activeFile?.kind,
    lineComposerOpen,
    repoFlagModalOpen,
    showTasksModal,
    selectMode,
    activeTaskId,
  ]);

  // Map review counts per file and per ancestor folder so the tree highlights reviewed files
  const { fileReviewCounts, folderReviewCounts } = useMemo(() => {
    const fCounts = new Map<string, number>();
    const dCounts = new Map<string, number>();
    docTasks.forEach((task) => {
      const p = task.anchor.targetPath?.trim();
      if (!p) return;
      fCounts.set(p, (fCounts.get(p) ?? 0) + 1);
      const parts = p.split('/');
      for (let i = 1; i < parts.length; i += 1) {
        const dir = parts.slice(0, i).join('/');
        dCounts.set(dir, (dCounts.get(dir) ?? 0) + 1);
      }
    });
    return { fileReviewCounts: fCounts, folderReviewCounts: dCounts };
  }, [docTasks]);

  const activeFileTasks = useMemo(() => {
    if (!activeFilePath) return [];
    return docTasks.filter((t) => t.anchor.targetPath?.trim() === activeFilePath);
  }, [docTasks, activeFilePath]);

  const activeFileLineTasks = useMemo(
    () => activeFileTasks.filter((t) => typeof t.anchor.startLine === 'number'),
    [activeFileTasks]
  );

  const activeFileGeneralTasks = useMemo(
    () => activeFileTasks.filter((t) => typeof t.anchor.startLine !== 'number'),
    [activeFileTasks]
  );

  // Directory nodes for folder overview when no file is open
  const currentDirNodes = useMemo((): GithubTreeNode[] => {
    if (!activeTree) return [];
    if (!browsingDirPath) return activeTree.rootNodes;
    const segments = browsingDirPath.split('/').filter(Boolean);
    let nodes = activeTree.rootNodes;
    for (const seg of segments) {
      const found = nodes.find((n) => n.type === 'dir' && n.name === seg);
      if (!found) return activeTree.rootNodes;
      nodes = found.children;
    }
    return nodes;
  }, [activeTree, browsingDirPath]);

  const filteredSearchFiles = useMemo(() => {
    const q = fileFilter.trim().toLowerCase();
    if (!q) return [];
    return fileEntries.filter((e) => e.path.toLowerCase().includes(q)).slice(0, 80);
  }, [fileEntries, fileFilter]);

  const resolvedBranch = activeTree?.branch ?? preferredBranch;
  const resolvedCommit = doc.commitRef || activeTree?.commitSha;
  const cloneCmd = parsedRepo
    ? `git clone https://github.com/${parsedRepo.owner}/${parsedRepo.repo}.git`
    : doc.url
    ? `git clone ${doc.url.replace(/\.git$/i, '')}.git`
    : '';

  const copyValue = (value: string, key: string) => {
    void navigator.clipboard?.writeText(value);
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey(null), 1500);
  };

  const openFile = (path: string, focusLine?: number | null) => {
    setSelectedFilePath(path);
    setBrowsingDirPath('');
    setSelectMode(false);
    setLineComposerOpen(false);
    setSelectedRange(null);
    setDragAnchorLine(null);
    setPendingScrollLine(focusLine ?? null);
  };

  const openFolder = (dirPath: string) => {
    setSelectedFilePath('');
    setBrowsingDirPath(dirPath);
    setSelectMode(false);
    setLineComposerOpen(false);
    setSelectedRange(null);
    setDragAnchorLine(null);
    if (dirPath) {
      setToggledDirs((prev) => ({ ...prev, [dirPath]: true }));
    }
  };

  const isDirExpanded = (dirPath: string): boolean => {
    if (dirPath in toggledDirs) return toggledDirs[dirPath];
    if (activeFilePath && activeFilePath.startsWith(`${dirPath}/`)) return true;
    if (browsingDirPath && (browsingDirPath === dirPath || browsingDirPath.startsWith(`${dirPath}/`))) {
      return true;
    }
    return false;
  };

  const toggleDir = (dirPath: string) => {
    const currentlyOpen = isDirExpanded(dirPath);
    setToggledDirs((prev) => ({ ...prev, [dirPath]: !currentlyOpen }));
  };

  const handleLineMouseDown = (lineNum: number) => {
    if (!canAnnotate || !selectMode || lineComposerOpen) return;
    setActiveTaskId(null);
    setDragAnchorLine(lineNum);
    setSelectedRange({ startLine: lineNum, endLine: lineNum });
  };

  const handleLineMouseEnter = (lineNum: number) => {
    if (dragAnchorLine === null || !canAnnotate || !selectMode) return;
    setSelectedRange({
      startLine: Math.min(dragAnchorLine, lineNum),
      endLine: Math.max(dragAnchorLine, lineNum),
    });
  };

  const handleSubmitLineReview = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRange || !activeFilePath || !draftComment.trim() || !onAddGithubAction) return;
    const normStart = Math.max(1, Math.min(selectedRange.startLine, selectedRange.endLine));
    const normEnd = Math.min(
      codeLines.length,
      Math.max(selectedRange.startLine, selectedRange.endLine)
    );
    const excerpt = codeLines
      .slice(normStart - 1, normEnd)
      .join('\n')
      .slice(0, 420);

    const created = onAddGithubAction({
      documentId: doc.id,
      documentName: doc.name,
      comment: draftComment.trim(),
      priority: draftPriority,
      dueDate: draftDueDate || getDefaultRevisionDueDate(),
      anchor: {
        kind: 'github_action',
        targetPath: activeFilePath,
        startLine: normStart,
        endLine: normEnd,
        codeExcerpt: excerpt,
        branch: resolvedBranch,
        commitRef: resolvedCommit,
      },
    });
    setLineComposerOpen(false);
    setSelectedRange(null);
    setSelectMode(false);
    setDraftComment('');
    if (created) {
      setActiveTaskId(created.id);
    }
  };

  const handleSubmitRepoFlag = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draftComment.trim() || !onAddGithubAction) return;
    const created = onAddGithubAction({
      documentId: doc.id,
      documentName: doc.name,
      comment: draftComment.trim(),
      priority: draftPriority,
      dueDate: draftDueDate || getDefaultRevisionDueDate(),
      anchor: {
        kind: 'github_action',
        targetPath: flagTargetPath.trim() || undefined,
        branch: resolvedBranch,
        commitRef: resolvedCommit,
      },
    });
    setRepoFlagModalOpen(false);
    setDraftComment('');
    setFlagTargetPath('');
    if (created) {
      setActiveTaskId(created.id);
    }
  };

  const handleJumpToTask = (task: GithubRevisionTask) => {
    setShowTasksModal(false);
    setActiveTaskId(task.id);
    const targetPath = task.anchor.targetPath?.trim();
    if (targetPath && filePathSet.has(targetPath)) {
      openFile(targetPath, task.anchor.startLine ?? null);
    } else if (targetPath && activeTree) {
      // Check if it's a folder path
      const isDir = activeTree.entries.some((e) => e.type === 'tree' && e.path === targetPath);
      if (isDir) openFolder(targetPath);
    }
  };

  const startEditingTask = (task: GithubRevisionTask) => {
    setEditingTaskId(task.id);
    setEditComment(task.comment);
    setEditPriority(task.priority);
    setEditDueDate(task.dueDate);
  };

  const saveEditTask = (e: React.FormEvent, taskId: string) => {
    e.preventDefault();
    if (!editComment.trim() || !onUpdateTask) return;
    onUpdateTask(taskId, {
      comment: editComment.trim(),
      priority: editPriority,
      dueDate: editDueDate,
    });
    setEditingTaskId(null);
  };

  const renderTreeNodes = (nodes: GithubTreeNode[], depth = 0): React.ReactNode =>
    nodes.map((node) => {
      if (node.type === 'dir') {
        const expanded = isDirExpanded(node.path);
        const dirReviews = folderReviewCounts.get(node.path) ?? 0;
        const isBrowsing = !activeFilePath && browsingDirPath === node.path;

        return (
          <div key={node.path}>
            <button
              type="button"
              onClick={() => toggleDir(node.path)}
              onDoubleClick={() => openFolder(node.path)}
              className="flex w-full items-center gap-1.5 rounded-[2px] py-1 pr-2 text-left text-xs transition-colors hover:bg-[var(--ps-utility-20)]"
              style={{
                paddingLeft: `${8 + depth * 14}px`,
                backgroundColor: isBrowsing ? 'var(--ps-utility-20)' : undefined,
                color: 'var(--ps-text-high)',
              }}
            >
              {expanded ? (
                <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-70" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5 shrink-0 opacity-70" />
              )}
              {expanded ? (
                <FolderOpen
                  className="h-3.5 w-3.5 shrink-0"
                  style={{ color: 'var(--ps-blue-4)' }}
                />
              ) : (
                <Folder className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--ps-blue-4)' }} />
              )}
              <span className="min-w-0 flex-1 truncate">{node.name}</span>
              {dirReviews > 0 && (
                <span
                  className="inline-flex h-4 min-w-4 items-center justify-center rounded-full px-1 font-mono text-[9.5px] font-bold"
                  style={{
                    backgroundColor: 'var(--ps-badge-orange-bg)',
                    color: 'var(--ps-badge-orange-text)',
                  }}
                >
                  {dirReviews}
                </span>
              )}
            </button>
            {expanded && node.children.length > 0 && renderTreeNodes(node.children, depth + 1)}
          </div>
        );
      }

      const isSelected = activeFilePath === node.path;
      const fileReviews = fileReviewCounts.get(node.path) ?? 0;

      return (
        <button
          key={node.path}
          type="button"
          onClick={() => openFile(node.path)}
          className="flex w-full items-center gap-1.5 rounded-[2px] py-1 pr-2 text-left text-xs transition-colors hover:bg-[var(--ps-utility-20)]"
          style={{
            paddingLeft: `${24 + depth * 14}px`,
            backgroundColor: isSelected ? 'var(--ps-badge-blue-bg)' : undefined,
            color: isSelected ? 'var(--ps-badge-blue-text)' : 'var(--ps-text-low)',
            fontWeight: isSelected ? 600 : 400,
          }}
        >
          <FileIcon name={node.name} />
          <span className="min-w-0 flex-1 truncate">{node.name}</span>
          {fileReviews > 0 && (
            <span
              className="inline-flex h-4 min-w-4 items-center justify-center rounded-full px-1 font-mono text-[9.5px] font-bold"
              style={{
                backgroundColor: 'var(--ps-badge-orange-bg)',
                color: 'var(--ps-badge-orange-text)',
              }}
            >
              {fileReviews}
            </span>
          )}
        </button>
      );
    });

  const breadcrumbSegments = (activeFilePath || browsingDirPath).split('/').filter(Boolean);

  return (
    <div className="relative flex flex-1 h-full min-h-0 flex-col overflow-hidden">
      {/* Top Repository Toolbar */}
      <div
        className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 shrink-0"
        style={{
          backgroundColor: 'var(--ps-bg-2)',
          borderBottom: '1px solid var(--ps-border-low)',
        }}
      >
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => setSidebarOpen((prev) => !prev)}
            className="ps-btn-secondary h-7 w-7 p-0 shrink-0"
            title={sidebarOpen ? 'Hide file explorer' : 'Show file explorer'}
            aria-label={sidebarOpen ? 'Hide file explorer' : 'Show file explorer'}
          >
            <PanelLeft className="h-3.5 w-3.5" />
          </button>

          <span className="ps-badge ps-badge-blue">
            <GitBranch className="h-3 w-3" />
            {resolvedBranch}
          </span>

          {resolvedCommit && (
            <span className="ps-badge ps-badge-neutral hidden sm:inline-flex font-mono">
              <GitCommit className="h-3 w-3" />
              {resolvedCommit}
            </span>
          )}

          {latestReviewedAt && (
            <span className="ps-badge ps-badge-green hidden md:inline-flex">
              <Clock className="h-3 w-3" />
              Reviewed {formatDateTime(latestReviewedAt)}
            </span>
          )}

          {cloneCmd && (
            <button
              type="button"
              onClick={() => copyValue(cloneCmd, 'clone')}
              className="ps-btn-secondary h-7 px-2.5 text-[11px]"
              title={cloneCmd}
            >
              {copiedKey === 'clone' ? (
                <>
                  <Check className="h-3 w-3" /> Copied
                </>
              ) : (
                <>
                  <Terminal className="h-3 w-3" /> Clone
                </>
              )}
            </button>
          )}

          {doc.url && (
            <a
              href={doc.url}
              target="_blank"
              rel="noreferrer"
              className="ps-btn-secondary h-7 px-2.5 text-[11px]"
              title="Open repository on GitHub"
            >
              <ExternalLink className="h-3 w-3" />
              <span className="hidden md:inline">GitHub</span>
            </a>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canAnnotate && activeFile?.kind === 'text' && activeFilePath && (
            <button
              type="button"
              onClick={() => {
                setLineComposerOpen(false);
                setSelectedRange(null);
                setDragAnchorLine(null);
                setActiveTaskId(null);
                setSelectMode((prev) => !prev);
              }}
              className={
                selectMode
                  ? 'ps-btn-primary h-8 px-3 text-xs'
                  : 'ps-btn-stroke h-8 px-3 text-xs'
              }
              title="Toggle line selection mode to highlight one or multiple lines (Shortcut: S)"
            >
              <Scissors className="h-3.5 w-3.5" />
              {selectMode ? 'Selecting Lines (Esc)' : 'Select Lines'}
            </button>
          )}

          {canAnnotate && (
            <button
              type="button"
              onClick={() => {
                setFlagTargetPath(activeFilePath || browsingDirPath || '');
                setDraftComment('');
                setDraftPriority('Must Fix');
                setDraftDueDate(getDefaultRevisionDueDate());
                setRepoFlagModalOpen(true);
              }}
              className="ps-btn-secondary h-8 px-3 text-xs"
              title="Add a repository or file-level review task"
            >
              <Plus className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Flag Repo</span>
            </button>
          )}

          {canAnnotate && allDraftCount > 0 && onPublishRevisionRound && (
            <button
              type="button"
              onClick={onPublishRevisionRound}
              className="ps-btn-primary h-8 px-3 text-xs"
            >
              <Send className="h-3.5 w-3.5" />
              Send {allDraftCount} {allDraftCount === 1 ? 'Task' : 'Tasks'}
            </button>
          )}

          {!readOnlyPreview && (
            <button
              type="button"
              onClick={() => setShowTasksModal(true)}
              className="ps-btn-secondary h-8 px-3 text-xs"
            >
              <ClipboardList className="h-3.5 w-3.5" />
              Review Tasks ({docTasks.length})
              {canAnnotate && draftTasks.length > 0 && (
                <span
                  className="ml-0.5 rounded-full px-1.5 text-[10px] font-bold"
                  style={{
                    backgroundColor: 'var(--ps-badge-orange-bg)',
                    color: 'var(--ps-badge-orange-text)',
                  }}
                >
                  {draftTasks.length} draft
                </span>
              )}
            </button>
          )}
        </div>
      </div>

      {/* Main Split Workspace: Left Folder Tree + Right Code / File Viewer */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* LEFT SIDEBAR: Interactive Repository Tree */}
        {sidebarOpen && (
          <aside
            className="flex w-60 shrink-0 flex-col overflow-hidden sm:w-64 lg:w-72"
            style={{
              backgroundColor: 'var(--ps-bg-2)',
              borderRight: '1px solid var(--ps-border-low)',
            }}
          >
            <div
              className="flex items-center gap-1.5 p-2 shrink-0"
              style={{ borderBottom: '1px solid var(--ps-border-low)' }}
            >
              <div className="relative flex-1">
                <Search
                  className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2"
                  style={{ color: 'var(--ps-text-muted)' }}
                />
                <input
                  type="text"
                  value={fileFilter}
                  onChange={(e) => setFileFilter(e.target.value)}
                  placeholder="Filter files..."
                  className="ps-input h-7 pl-8 pr-2 text-xs"
                />
              </div>
              <button
                type="button"
                onClick={() => setRefreshNonce((n) => n + 1)}
                disabled={isLoadingTree || !parsedRepo}
                title="Refresh repository tree"
                aria-label="Refresh repository tree"
                className="ps-btn-flat h-7 w-7 p-0 shrink-0"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${isLoadingTree ? 'animate-spin' : ''}`} />
              </button>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto p-1.5">
              {!parsedRepo ? (
                <div className="p-3 text-xs space-y-2" style={{ color: 'var(--ps-text-low)' }}>
                  <p className="font-semibold" style={{ color: 'var(--ps-text-high)' }}>
                    Invalid GitHub URL
                  </p>
                  <p>
                    Expected a repository link like{' '}
                    <span className="font-mono">https://github.com/owner/repo</span>.
                  </p>
                </div>
              ) : isLoadingTree ? (
                <div
                  className="flex flex-col items-center justify-center gap-2 py-10 text-xs"
                  style={{ color: 'var(--ps-text-low)' }}
                >
                  <Loader2 className="h-5 w-5 animate-spin" style={{ color: 'var(--ps-action-text)' }} />
                  <span>Loading repository files...</span>
                </div>
              ) : treeError ? (
                <div className="p-3 space-y-2.5 text-xs">
                  <div className="flex items-start gap-2" style={{ color: 'var(--ps-orange-6)' }}>
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                    <p className="leading-relaxed">{treeError}</p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => setRefreshNonce((n) => n + 1)}
                      className="ps-btn-secondary h-7 px-2.5 text-[11px]"
                    >
                      <RefreshCw className="h-3 w-3" />
                      Retry
                    </button>
                    {doc.url && (
                      <a
                        href={doc.url}
                        target="_blank"
                        rel="noreferrer"
                        className="ps-btn-stroke h-7 px-2.5 text-[11px]"
                      >
                        Open on GitHub
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                </div>
              ) : activeTree ? (
                <>
                  {fileFilter.trim() ? (
                    filteredSearchFiles.length === 0 ? (
                      <p className="px-2 py-6 text-center text-xs" style={{ color: 'var(--ps-text-muted)' }}>
                        No files match &ldquo;{fileFilter.trim()}&rdquo;
                      </p>
                    ) : (
                      <div className="space-y-0.5">
                        {filteredSearchFiles.map((entry) => {
                          const isSelected = activeFilePath === entry.path;
                          const reviews = fileReviewCounts.get(entry.path) ?? 0;
                          return (
                            <button
                              key={entry.path}
                              type="button"
                              onClick={() => openFile(entry.path)}
                              className="flex w-full items-center gap-1.5 rounded-[2px] px-2 py-1.5 text-left text-xs transition-colors hover:bg-[var(--ps-utility-20)]"
                              style={{
                                backgroundColor: isSelected ? 'var(--ps-badge-blue-bg)' : undefined,
                                color: isSelected
                                  ? 'var(--ps-badge-blue-text)'
                                  : 'var(--ps-text-low)',
                              }}
                            >
                              <FileIcon name={entry.path} />
                              <span className="min-w-0 flex-1 truncate font-mono text-[11px]">
                                {entry.path}
                              </span>
                              {reviews > 0 && (
                                <span
                                  className="inline-flex h-4 min-w-4 items-center justify-center rounded-full px-1 font-mono text-[9.5px] font-bold"
                                  style={{
                                    backgroundColor: 'var(--ps-badge-orange-bg)',
                                    color: 'var(--ps-badge-orange-text)',
                                  }}
                                >
                                  {reviews}
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    )
                  ) : (
                    <div className="space-y-0.5">
                      <button
                        type="button"
                        onClick={() => openFolder('')}
                        className="flex w-full items-center gap-1.5 rounded-[2px] px-2 py-1 text-left text-xs font-semibold transition-colors hover:bg-[var(--ps-utility-20)]"
                        style={{
                          backgroundColor:
                            !activeFilePath && !browsingDirPath
                              ? 'var(--ps-utility-20)'
                              : undefined,
                        }}
                      >
                        <FolderOpen
                          className="h-3.5 w-3.5 shrink-0"
                          style={{ color: 'var(--ps-action-text)' }}
                        />
                        <span className="min-w-0 flex-1 truncate">
                          {activeTree.owner}/{activeTree.repo}
                        </span>
                        <span
                          className="font-mono text-[10px]"
                          style={{ color: 'var(--ps-text-muted)' }}
                        >
                          {fileEntries.length}
                        </span>
                      </button>
                      {renderTreeNodes(activeTree.rootNodes, 0)}
                    </div>
                  )}
                </>
              ) : null}
            </div>
          </aside>
        )}

        {/* RIGHT PANE: File Breadcrumb + Code / Image / Folder View */}
        <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
          {/* Breadcrumb Bar */}
          {activeTree && (
            <div
              className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 text-xs shrink-0"
              style={{
                backgroundColor: 'var(--ps-utility-10)',
                borderBottom: '1px solid var(--ps-border-low)',
              }}
            >
              <div className="flex min-w-0 flex-wrap items-center gap-1 font-mono text-[11px]">
                <button
                  type="button"
                  onClick={() => openFolder('')}
                  className="font-semibold hover:underline"
                  style={{ color: 'var(--ps-action-text)' }}
                >
                  {activeTree.repo}
                </button>
                {breadcrumbSegments.map((seg, idx) => {
                  const segPath = breadcrumbSegments.slice(0, idx + 1).join('/');
                  const isLast = idx === breadcrumbSegments.length - 1;
                  return (
                    <React.Fragment key={segPath}>
                      <span style={{ color: 'var(--ps-text-muted)' }}>/</span>
                      {isLast && activeFilePath ? (
                        <span className="font-semibold" style={{ color: 'var(--ps-text-high)' }}>
                          {seg}
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => openFolder(segPath)}
                          className="hover:underline"
                          style={{ color: 'var(--ps-action-text)' }}
                        >
                          {seg}
                        </button>
                      )}
                    </React.Fragment>
                  );
                })}
              </div>

              {activeFilePath && (
                <div className="flex items-center gap-2 shrink-0 text-[11px]">
                  {activeFile?.kind === 'text' && (
                    <span className="font-mono" style={{ color: 'var(--ps-text-muted)' }}>
                      {codeLines.length} lines
                    </span>
                  )}
                  {fileSizeMap.has(activeFilePath) && (
                    <span className="font-mono" style={{ color: 'var(--ps-text-muted)' }}>
                      {formatBytes(fileSizeMap.get(activeFilePath) ?? 0)}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => copyValue(activeFilePath, 'file-path')}
                    className="ps-btn-flat h-6 px-1.5 text-[11px]"
                    title="Copy file path"
                  >
                    {copiedKey === 'file-path' ? (
                      <>
                        <Check className="h-3 w-3" /> Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" /> Path
                      </>
                    )}
                  </button>
                  <a
                    href={getGithubBlobUrl(
                      activeTree.owner,
                      activeTree.repo,
                      activeTree.branch,
                      activeFilePath
                    )}
                    target="_blank"
                    rel="noreferrer"
                    className="ps-btn-flat h-6 px-1.5 text-[11px]"
                    title="Open this file on GitHub"
                  >
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              )}
            </div>
          )}

          {/* Active Line Selection Hint Banner */}
          {selectMode && canAnnotate && activeFile?.kind === 'text' && activeFilePath && (
            <div
              className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-xs shrink-0"
              style={{
                backgroundColor: 'var(--ps-badge-blue-bg)',
                borderBottom: '1px solid var(--ps-badge-blue-border)',
                color: 'var(--ps-badge-blue-text)',
              }}
            >
              <span className="inline-flex items-center gap-2 font-semibold">
                <Crosshair className="h-3.5 w-3.5 shrink-0" />
                {dragAnchorLine !== null && selectedRange
                  ? `Selecting ${formatLineRange(selectedRange.startLine, selectedRange.endLine)} (${
                      selectedRange.endLine - selectedRange.startLine + 1
                    } ${
                      selectedRange.endLine === selectedRange.startLine ? 'line' : 'lines'
                    }) on ${activeFilePath} — release to review #${nextBadgeNumber}.`
                  : `Drag across lines (or click a line) on ${activeFilePath} for review #${nextBadgeNumber}.`}
              </span>
              <button
                type="button"
                onClick={() => {
                  setSelectMode(false);
                  setDragAnchorLine(null);
                  setSelectedRange(null);
                  setLineComposerOpen(false);
                }}
                className="text-[11px] font-semibold underline shrink-0"
              >
                Exit Selection
              </button>
            </div>
          )}

          {/* File-level reviews banner (reviews pinned to this file without line numbers) */}
          {activeFilePath && activeFileGeneralTasks.length > 0 && (
            <div
              className="flex flex-wrap items-center gap-2 px-3 py-1.5 text-xs shrink-0"
              style={{
                backgroundColor: 'var(--ps-bg-2)',
                borderBottom: '1px solid var(--ps-border-low)',
              }}
            >
              <span
                className="text-[10.5px] font-semibold uppercase tracking-[0.06em]"
                style={{ color: 'var(--ps-text-muted)' }}
              >
                File Notes:
              </span>
              {activeFileGeneralTasks.map((task) => {
                const color = getReviewColor(task);
                return (
                  <button
                    key={task.id}
                    type="button"
                    onClick={() => setShowTasksModal(true)}
                    className="inline-flex items-center gap-1.5 rounded-[2px] px-2 py-0.5 text-[11px] font-medium"
                    style={{
                      backgroundColor: `${color}20`,
                      border: `1px solid ${color}`,
                      color: 'var(--ps-text-high)',
                    }}
                  >
                    <span
                      className="flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[9.5px] font-bold text-white"
                      style={{ backgroundColor: color }}
                    >
                      #{task.badgeNumber}
                    </span>
                    <span className="max-w-[260px] truncate">{task.comment}</span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Main Right Content Surface */}
          {!parsedRepo || treeError ? (
            <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
              <GitBranch className="h-9 w-9 opacity-45" style={{ color: 'var(--ps-action-text)' }} />
              <div className="max-w-md space-y-1">
                <p className="text-sm font-semibold">
                  {treeError ? 'Could not browse repository inline' : 'Repository link unavailable'}
                </p>
                <p className="text-xs leading-relaxed" style={{ color: 'var(--ps-text-low)' }}>
                  {treeError ??
                    'Attach a valid public GitHub repository URL to traverse folders and review files inline.'}
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2">
                {canAnnotate && (
                  <button
                    type="button"
                    onClick={() => {
                      setFlagTargetPath('');
                      setDraftComment('');
                      setDraftPriority('Must Fix');
                      setDraftDueDate(getDefaultRevisionDueDate());
                      setRepoFlagModalOpen(true);
                    }}
                    className="ps-btn-primary h-8 px-3.5 text-xs"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Repo Revision Task
                  </button>
                )}
                {doc.url && (
                  <a
                    href={doc.url}
                    target="_blank"
                    rel="noreferrer"
                    className="ps-btn-secondary h-8 px-3.5 text-xs"
                  >
                    Open on GitHub
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                )}
              </div>
            </div>
          ) : isLoadingTree ? (
            <div
              className="flex min-h-0 flex-1 flex-col items-center justify-center gap-2 text-xs"
              style={{ color: 'var(--ps-text-low)' }}
            >
              <Loader2 className="h-6 w-6 animate-spin" style={{ color: 'var(--ps-action-text)' }} />
              <span>
                Fetching {parsedRepo.owner}/{parsedRepo.repo}...
              </span>
            </div>
          ) : activeFilePath ? (
            isLoadingFile ? (
              <div
                className="flex min-h-0 flex-1 flex-col items-center justify-center gap-2 text-xs"
                style={{ color: 'var(--ps-text-low)' }}
              >
                <Loader2 className="h-5 w-5 animate-spin" style={{ color: 'var(--ps-action-text)' }} />
                <span className="font-mono">Loading {activeFilePath}...</span>
              </div>
            ) : fileError ? (
              <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 p-6 text-center text-xs">
                <AlertTriangle className="h-7 w-7" style={{ color: 'var(--ps-orange-6)' }} />
                <p className="max-w-md" style={{ color: 'var(--ps-text-low)' }}>
                  {fileError}
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setFileReloadNonce((n) => n + 1)}
                    className="ps-btn-secondary h-8 px-3 text-xs"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Retry
                  </button>
                  {activeTree && (
                    <a
                      href={getGithubBlobUrl(
                        activeTree.owner,
                        activeTree.repo,
                        activeTree.branch,
                        activeFilePath
                      )}
                      target="_blank"
                      rel="noreferrer"
                      className="ps-btn-stroke h-8 px-3 text-xs"
                    >
                      Open on GitHub
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  )}
                </div>
              </div>
            ) : activeFile?.kind === 'image' ? (
              <div className="flex min-h-0 flex-1 flex-col items-center justify-center overflow-auto p-6">
                <img
                  src={activeFile.rawUrl}
                  alt={activeFilePath}
                  className="max-h-full max-w-full rounded-[3px] border object-contain"
                  style={{ borderColor: 'var(--ps-border-low)' }}
                />
              </div>
            ) : activeFile?.kind === 'binary' ? (
              <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 p-6 text-center text-xs">
                <FileText className="h-9 w-9 opacity-45" style={{ color: 'var(--ps-action-text)' }} />
                <p className="font-mono text-sm font-semibold">{activeFilePath}</p>
                <p style={{ color: 'var(--ps-text-low)' }}>
                  Binary file preview is not available inline.
                </p>
                {activeTree && (
                  <a
                    href={getGithubBlobUrl(
                      activeTree.owner,
                      activeTree.repo,
                      activeTree.branch,
                      activeFilePath
                    )}
                    target="_blank"
                    rel="noreferrer"
                    className="ps-btn-primary h-8 px-3.5 text-xs"
                  >
                    View on GitHub
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                )}
              </div>
            ) : activeFile?.kind === 'text' ? (
              <div
                className={`min-h-0 flex-1 overflow-auto py-3 font-mono text-xs leading-6 ${
                  selectMode && canAnnotate ? 'select-none cursor-crosshair' : 'select-text'
                }`}
                style={{ backgroundColor: '#0d0f12', color: 'var(--ps-code-white)' }}
              >
                {activeFile.truncated && (
                  <div
                    className="mx-3 mb-2 rounded-[2px] px-3 py-1.5 font-sans text-[11px]"
                    style={{
                      backgroundColor: 'var(--ps-badge-yellow-bg)',
                      color: 'var(--ps-badge-yellow-text)',
                    }}
                  >
                    Large file truncated to the first 300 KB. Open on GitHub to view the complete
                    file.
                  </div>
                )}

                {codeLines.map((line, idx) => {
                  const lineNum = idx + 1;
                  const isSelected =
                    selectedRange !== null &&
                    lineNum >= selectedRange.startLine &&
                    lineNum <= selectedRange.endLine;

                  const coveringTasks = activeFileLineTasks.filter(
                    (t) =>
                      lineNum >= (t.anchor.startLine ?? 0) &&
                      lineNum <= (t.anchor.endLine ?? t.anchor.startLine ?? 0)
                  );
                  const startingTasks = activeFileLineTasks.filter(
                    (t) => t.anchor.startLine === lineNum
                  );
                  const endingActiveTasks = activeFileLineTasks.filter(
                    (t) =>
                      (t.anchor.endLine ?? t.anchor.startLine) === lineNum &&
                      activeTaskId === t.id
                  );
                  const primaryCover = coveringTasks[0];
                  const coverColor = primaryCover ? getReviewColor(primaryCover) : undefined;

                  return (
                    <React.Fragment key={lineNum}>
                      <div
                        ref={(el) => {
                          if (el) lineRefs.current.set(lineNum, el);
                          else lineRefs.current.delete(lineNum);
                        }}
                        onMouseDown={(e) => {
                          if (!selectMode || !canAnnotate || lineComposerOpen) return;
                          e.preventDefault();
                          handleLineMouseDown(lineNum);
                        }}
                        onMouseEnter={() => handleLineMouseEnter(lineNum)}
                        className={`group relative flex items-start px-3 transition-colors ${
                          selectMode && canAnnotate
                            ? 'hover:bg-[#2ea0d6]/15'
                            : 'hover:bg-white/[0.04]'
                        }`}
                        style={{
                          backgroundColor: isSelected
                            ? 'rgba(46, 160, 214, 0.24)'
                            : coverColor
                            ? `${coverColor}18`
                            : undefined,
                          borderLeft: isSelected
                            ? '3px solid #2ea0d6'
                            : coverColor
                            ? `3px solid ${coverColor}`
                            : '3px solid transparent',
                        }}
                      >
                        <span
                          className="mr-3 flex w-10 shrink-0 select-none items-center justify-end text-right text-[11px]"
                          style={{ color: isSelected ? '#2ea0d6' : 'var(--ps-code-gray)' }}
                        >
                          {lineNum}
                        </span>

                        <pre className="flex-1 whitespace-pre overflow-x-visible">
                          <HighlightedCodeLine line={line} />
                        </pre>

                        {dragAnchorLine !== null &&
                          selectedRange &&
                          selectedRange.startLine === lineNum && (
                            <span
                              className="ml-2 inline-flex shrink-0 items-center gap-1 rounded-[2px] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-white"
                              style={{ backgroundColor: '#0074ab' }}
                            >
                              <Scissors className="h-2.5 w-2.5" /> #{nextBadgeNumber} ·{' '}
                              {formatLineRange(selectedRange.startLine, selectedRange.endLine)} ·
                              Release
                            </span>
                          )}

                        {startingTasks.length > 0 && dragAnchorLine === null && (
                          <div className="ml-2 flex shrink-0 items-center gap-1 py-0.5">
                            {startingTasks.map((t) => {
                              const c = getReviewColor(t);
                              const isOpen = activeTaskId === t.id;
                              return (
                                <button
                                  key={t.id}
                                  type="button"
                                  onMouseDown={(e) => e.stopPropagation()}
                                  onClick={() => setActiveTaskId(isOpen ? null : t.id)}
                                  title={`Review #${t.badgeNumber}: ${t.comment}`}
                                  className="flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 font-sans text-[10px] font-bold text-white shadow transition-transform hover:scale-110"
                                  style={{
                                    backgroundColor: c,
                                    outline: isOpen ? '2px solid #ffffff' : 'none',
                                  }}
                                >
                                  #{t.badgeNumber}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>

                      {/* Expanded Active Review Card beneath endLine */}
                      {endingActiveTasks.map((task) => {
                        const color = getReviewColor(task);
                        const prio = TASK_PRIORITY_STYLE[task.priority];
                        const statusMeta = getRevisionStatusMeta(task.status, task.priority);

                        return (
                          <div
                            key={task.id}
                            className="mx-4 my-2.5 animate-fade-in rounded-[3px] p-4 font-sans space-y-2.5"
                            style={{
                              backgroundColor: 'var(--ps-bg-2)',
                              border: `1px solid ${color}`,
                              boxShadow: 'var(--ps-shadow-dialog)',
                              color: 'var(--ps-text-high)',
                            }}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span
                                  className="flex h-5 w-5 items-center justify-center rounded-full text-[10.5px] font-bold text-white"
                                  style={{ backgroundColor: color }}
                                >
                                  {task.badgeNumber}
                                </span>
                                {task.anchor.startLine && (
                                  <span className="ps-badge ps-badge-blue h-5 px-1.5 text-[9.5px]">
                                    {formatLineRange(task.anchor.startLine, task.anchor.endLine)}
                                  </span>
                                )}
                                <span className={`ps-badge ${prio.badgeClass} h-5 px-1.5 text-[9.5px]`}>
                                  {task.priority}
                                </span>
                                <span
                                  className={`ps-badge ${statusMeta.cls} h-5 px-1.5 text-[9.5px]`}
                                >
                                  {statusMeta.label}
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() => setActiveTaskId(null)}
                                className="ps-btn-flat h-6 w-6 p-0"
                                aria-label="Close review card"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            </div>

                            <p className="whitespace-pre-line text-xs leading-relaxed">
                              {task.comment}
                            </p>

                            <div
                              className="flex flex-wrap items-center justify-between gap-2 pt-2 text-[11px]"
                              style={{ borderTop: '1px solid var(--ps-border-low)' }}
                            >
                              <span
                                className="inline-flex items-center gap-1.5"
                                style={{ color: 'var(--ps-text-muted)' }}
                              >
                                <Calendar className="h-3 w-3" />
                                Due {formatShortDate(task.dueDate)} · {task.createdBy}
                              </span>

                              <div className="flex items-center gap-1.5">
                                {viewerRole === 'student' && onToggleFixed && (
                                  <button
                                    type="button"
                                    onClick={() => onToggleFixed(task.id)}
                                    className={
                                      task.status === 'student_fixed'
                                        ? 'ps-btn-secondary h-7 px-2.5 text-[11px]'
                                        : 'ps-btn-primary h-7 px-2.5 text-[11px]'
                                    }
                                  >
                                    <CheckCircle2 className="h-3 w-3" />
                                    {task.status === 'student_fixed' ? 'Marked Fixed' : 'Mark Fixed'}
                                  </button>
                                )}

                                {canAnnotate && task.status === 'student_fixed' && onSendBackTask && (
                                  <button
                                    type="button"
                                    onClick={() => onSendBackTask(task.id)}
                                    className="ps-btn-secondary h-7 px-2.5 text-[11px]"
                                  >
                                    <RotateCcw className="h-3 w-3" />
                                    Needs Work
                                  </button>
                                )}

                                {canAnnotate && task.status !== 'draft' && onToggleResolved && (
                                  <button
                                    type="button"
                                    onClick={() => onToggleResolved(task.id)}
                                    className="ps-btn-primary h-7 px-2.5 text-[11px]"
                                  >
                                    <CheckCircle2 className="h-3 w-3" />
                                    Approve
                                  </button>
                                )}

                                {canAnnotate && onDeleteTask && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      onDeleteTask(task.id);
                                      setActiveTaskId(null);
                                    }}
                                    className="ps-btn-flat h-7 w-7 p-0"
                                    aria-label={`Delete review #${task.badgeNumber}`}
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </React.Fragment>
                  );
                })}
              </div>
            ) : null
          ) : (
            /* Folder / Repo Overview Table */
            <div className="min-h-0 flex-1 overflow-y-auto p-4 space-y-4">
              <div
                className="overflow-hidden rounded-[3px]"
                style={{
                  backgroundColor: 'var(--ps-bg-2)',
                  border: '1px solid var(--ps-border-low)',
                }}
              >
                {browsingDirPath && (
                  <button
                    type="button"
                    onClick={() => {
                      const parent = browsingDirPath.split('/').slice(0, -1).join('/');
                      openFolder(parent);
                    }}
                    className="flex w-full items-center gap-2 px-3.5 py-2 text-left font-mono text-xs hover:bg-[var(--ps-utility-20)]"
                    style={{
                      borderBottom: '1px solid var(--ps-border-low)',
                      color: 'var(--ps-action-text)',
                    }}
                  >
                    <Folder className="h-3.5 w-3.5" />
                    ..
                  </button>
                )}

                {currentDirNodes.map((node) => {
                  const reviews =
                    node.type === 'dir'
                      ? folderReviewCounts.get(node.path) ?? 0
                      : fileReviewCounts.get(node.path) ?? 0;

                  return (
                    <button
                      key={node.path}
                      type="button"
                      onClick={() =>
                        node.type === 'dir' ? openFolder(node.path) : openFile(node.path)
                      }
                      className="flex w-full items-center justify-between gap-3 px-3.5 py-2 text-left text-xs transition-colors hover:bg-[var(--ps-utility-20)]"
                      style={{ borderBottom: '1px solid var(--ps-border-low)' }}
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        {node.type === 'dir' ? (
                          <Folder
                            className="h-4 w-4 shrink-0"
                            style={{ color: 'var(--ps-blue-4)' }}
                          />
                        ) : (
                          <FileIcon name={node.name} />
                        )}
                        <span className="truncate font-mono">{node.name}</span>
                      </span>
                      <span className="flex items-center gap-2 shrink-0">
                        {reviews > 0 && (
                          <span className="ps-badge ps-badge-orange h-5 px-1.5 text-[9.5px]">
                            {reviews} {reviews === 1 ? 'review' : 'reviews'}
                          </span>
                        )}
                        {node.type === 'file' && typeof node.size === 'number' && (
                          <span
                            className="font-mono text-[11px]"
                            style={{ color: 'var(--ps-text-muted)' }}
                          >
                            {formatBytes(node.size)}
                          </span>
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Centered Line Review Modal (pops after selecting lines in Select Lines mode) */}
      {canAnnotate && lineComposerOpen && selectedRange && activeFilePath && (() => {
        const normStart = Math.max(1, Math.min(selectedRange.startLine, selectedRange.endLine));
        const normEnd = Math.min(
          codeLines.length,
          Math.max(selectedRange.startLine, selectedRange.endLine)
        );
        const previewLines = codeLines.slice(normStart - 1, normEnd);

        return (
          <div
            onClick={() => {
              setLineComposerOpen(false);
              setSelectedRange(null);
            }}
            role="dialog"
            aria-modal="true"
            aria-label={`Repo Review #${nextBadgeNumber}`}
            className="absolute inset-0 z-40 flex items-center justify-center bg-black/60 p-3 sm:p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="animate-fade-in flex max-h-[88%] w-full max-w-lg flex-col overflow-hidden rounded-[3px]"
              style={{
                backgroundColor: 'var(--ps-bg-2)',
                border: '1px solid var(--ps-blue-5)',
                boxShadow: 'var(--ps-shadow-dialog)',
                color: 'var(--ps-text-high)',
              }}
            >
              <div
                className="flex items-center justify-between gap-2 px-4 py-3 shrink-0"
                style={{ borderBottom: '1px solid var(--ps-border-low)' }}
              >
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <span
                    className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10.5px] font-bold text-white"
                    style={{ backgroundColor: '#f59127' }}
                  >
                    {nextBadgeNumber}
                  </span>
                  <span className="truncate font-mono text-xs font-semibold">{activeFilePath}</span>
                  <span className="ps-badge ps-badge-blue h-5 px-1.5 text-[9.5px]">
                    {formatLineRange(normStart, normEnd)}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setLineComposerOpen(false);
                    setSelectedRange(null);
                  }}
                  className="ps-btn-flat h-6 w-6 shrink-0 p-0"
                  aria-label="Cancel review"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>

              <form
                onSubmit={handleSubmitLineReview}
                className="flex-1 overflow-y-auto p-4 space-y-3"
              >
                {/* Selected Code Preview + From/To Line Adjusters */}
                <div
                  className="overflow-hidden rounded-[2px]"
                  style={{
                    backgroundColor: '#0d0f12',
                    border: '1px solid var(--ps-border-low)',
                  }}
                >
                  <div
                    className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 text-[10.5px]"
                    style={{
                      backgroundColor: 'rgba(255,255,255,0.04)',
                      borderBottom: '1px solid var(--ps-border-low)',
                      color: 'var(--ps-code-gray)',
                    }}
                  >
                    <span className="font-mono font-semibold">
                      Selected ({previewLines.length}{' '}
                      {previewLines.length === 1 ? 'line' : 'lines'})
                    </span>
                    <div className="flex items-center gap-1.5">
                      <label className="inline-flex items-center gap-1">
                        <span>From</span>
                        <input
                          type="number"
                          min={1}
                          max={codeLines.length}
                          value={selectedRange.startLine}
                          onChange={(e) => {
                            const val = Math.min(
                              codeLines.length,
                              Math.max(1, Number(e.target.value) || 1)
                            );
                            setSelectedRange((prev) =>
                              prev ? { ...prev, startLine: val } : { startLine: val, endLine: val }
                            );
                          }}
                          className="ps-input h-6 w-14 px-1.5 font-mono text-[11px]"
                        />
                      </label>
                      <label className="inline-flex items-center gap-1">
                        <span>To</span>
                        <input
                          type="number"
                          min={1}
                          max={codeLines.length}
                          value={selectedRange.endLine}
                          onChange={(e) => {
                            const val = Math.min(
                              codeLines.length,
                              Math.max(1, Number(e.target.value) || 1)
                            );
                            setSelectedRange((prev) =>
                              prev ? { ...prev, endLine: val } : { startLine: val, endLine: val }
                            );
                          }}
                          className="ps-input h-6 w-14 px-1.5 font-mono text-[11px]"
                        />
                      </label>
                    </div>
                  </div>
                  <div className="max-h-28 overflow-auto py-1.5 font-mono text-[11px] leading-5">
                    {previewLines.map((line, idx) => (
                      <div key={normStart + idx} className="flex px-2.5">
                        <span
                          className="mr-2.5 w-7 shrink-0 select-none text-right"
                          style={{ color: 'var(--ps-code-gray)' }}
                        >
                          {normStart + idx}
                        </span>
                        <pre className="whitespace-pre">
                          <HighlightedCodeLine line={line} />
                        </pre>
                      </div>
                    ))}
                  </div>
                </div>

                <QuickSnippetsBar
                  compact
                  subjectName={subjectName}
                  currentText={draftComment}
                  currentPriority={draftPriority}
                  onApplySnippet={(text, prio) => {
                    setDraftComment(text);
                    setDraftPriority(prio);
                  }}
                />

                <textarea
                  autoFocus
                  required
                  rows={3}
                  value={draftComment}
                  onChange={(e) => setDraftComment(e.target.value)}
                  onKeyDown={(e) => {
                    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && draftComment.trim()) {
                      e.preventDefault();
                      handleSubmitLineReview(e);
                    }
                  }}
                  placeholder="Explain the issue on these lines and what the student should fix..."
                  className="ps-input p-2.5 text-xs leading-relaxed"
                />

                <div className="flex flex-wrap items-end justify-between gap-3 pt-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <div>
                      <label
                        className="mb-1 block text-[10px] font-semibold uppercase tracking-[0.06em]"
                        style={{ color: 'var(--ps-text-muted)' }}
                      >
                        Priority
                      </label>
                      <select
                        value={draftPriority}
                        onChange={(e) => setDraftPriority(e.target.value as TaskPriority)}
                        className="ps-input h-8 w-32 px-2 text-xs"
                      >
                        {TASK_PRIORITY_OPTIONS.map((p) => (
                          <option key={p} value={p}>
                            {p}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label
                        className="mb-1 block text-[10px] font-semibold uppercase tracking-[0.06em]"
                        style={{ color: 'var(--ps-text-muted)' }}
                      >
                        Redo Due Date
                      </label>
                      <input
                        type="date"
                        value={draftDueDate}
                        onChange={(e) => setDraftDueDate(e.target.value)}
                        className="ps-input h-8 w-36 px-2 text-xs"
                      />
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setLineComposerOpen(false);
                        setSelectedRange(null);
                      }}
                      className="ps-btn-secondary h-8 px-3 text-xs"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={!draftComment.trim()}
                      className="ps-btn-primary h-8 px-3.5 text-xs"
                    >
                      <Check className="h-3.5 w-3.5" />
                      Save Review #{nextBadgeNumber}
                    </button>
                  </div>
                </div>
              </form>
            </div>
          </div>
        );
      })()}

      {/* Flag Repo / General File Action Modal */}
      {canAnnotate && repoFlagModalOpen && (
        <div
          onClick={() => setRepoFlagModalOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Flag repository action"
          className="absolute inset-0 z-40 flex items-center justify-center bg-black/60 p-3 sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="animate-fade-in flex max-h-[88%] w-full max-w-lg flex-col overflow-hidden rounded-[3px]"
            style={{
              backgroundColor: 'var(--ps-bg-2)',
              border: '1px solid var(--ps-border-high)',
              boxShadow: 'var(--ps-shadow-dialog)',
            }}
          >
            <div
              className="flex items-center justify-between gap-2 px-4 py-3 shrink-0"
              style={{ borderBottom: '1px solid var(--ps-border-low)' }}
            >
              <span className="text-sm font-semibold">
                Repository Review #{nextBadgeNumber}
              </span>
              <button
                type="button"
                onClick={() => setRepoFlagModalOpen(false)}
                className="ps-btn-flat h-6 w-6 p-0"
                aria-label="Close"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            <form onSubmit={handleSubmitRepoFlag} className="flex-1 overflow-y-auto p-4 space-y-3">
              <div>
                <label
                  className="mb-1 block text-[10.5px] font-semibold uppercase tracking-[0.06em]"
                  style={{ color: 'var(--ps-text-muted)' }}
                >
                  Target File / Folder Path (Optional)
                </label>
                <input
                  type="text"
                  value={flagTargetPath}
                  onChange={(e) => setFlagTargetPath(e.target.value)}
                  placeholder="e.g., src/auth/jwt.ts or README.md"
                  className="ps-input h-8 px-2.5 font-mono text-xs"
                />
              </div>

              <QuickSnippetsBar
                compact
                subjectName={subjectName}
                currentText={draftComment}
                currentPriority={draftPriority}
                onApplySnippet={(text, prio) => {
                  setDraftComment(text);
                  setDraftPriority(prio);
                }}
              />

              <textarea
                autoFocus
                required
                rows={3}
                value={draftComment}
                onChange={(e) => setDraftComment(e.target.value)}
                placeholder="Describe the required repository change..."
                className="ps-input p-2.5 text-xs leading-relaxed"
              />

              <div className="flex flex-wrap items-end justify-between gap-3 pt-1">
                <div className="flex flex-wrap items-center gap-2">
                  <div>
                    <label
                      className="mb-1 block text-[10px] font-semibold uppercase tracking-[0.06em]"
                      style={{ color: 'var(--ps-text-muted)' }}
                    >
                      Priority
                    </label>
                    <select
                      value={draftPriority}
                      onChange={(e) => setDraftPriority(e.target.value as TaskPriority)}
                      className="ps-input h-8 w-32 px-2 text-xs"
                    >
                      {TASK_PRIORITY_OPTIONS.map((p) => (
                        <option key={p} value={p}>
                          {p}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label
                      className="mb-1 block text-[10px] font-semibold uppercase tracking-[0.06em]"
                      style={{ color: 'var(--ps-text-muted)' }}
                    >
                      Redo Due Date
                    </label>
                    <input
                      type="date"
                      value={draftDueDate}
                      onChange={(e) => setDraftDueDate(e.target.value)}
                      className="ps-input h-8 w-36 px-2 text-xs"
                    />
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setRepoFlagModalOpen(false)}
                    className="ps-btn-secondary h-8 px-3 text-xs"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={!draftComment.trim()}
                    className="ps-btn-primary h-8 px-3.5 text-xs"
                  >
                    <Check className="h-3.5 w-3.5" />
                    Save Review #{nextBadgeNumber}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Floating Bottom Action Bar when unsent drafts exist */}
      {canAnnotate &&
        draftTasks.length > 0 &&
        !lineComposerOpen &&
        !repoFlagModalOpen &&
        !showTasksModal && (
          <div
            className="animate-fade-in absolute bottom-4 right-5 z-30 flex items-center gap-2 rounded-[3px] px-3.5 py-2"
            style={{
              backgroundColor: 'var(--ps-bg-2)',
              border: '1px solid var(--ps-blue-5)',
              boxShadow: 'var(--ps-shadow-dialog)',
            }}
          >
            <span className="text-xs font-semibold">
              {draftTasks.length} repo {draftTasks.length === 1 ? 'review' : 'reviews'} ready
            </span>
            <button
              type="button"
              onClick={() => setShowTasksModal(true)}
              className="ps-btn-secondary h-8 px-2.5 text-xs"
            >
              <ClipboardList className="h-3.5 w-3.5" />
              Preview
            </button>
            {onPublishRevisionRound && (
              <button
                type="button"
                onClick={onPublishRevisionRound}
                className="ps-btn-primary h-8 px-3.5 text-xs"
              >
                <Send className="h-3.5 w-3.5" />
                Send {allDraftCount} {allDraftCount === 1 ? 'Task' : 'Tasks'}
              </button>
            )}
          </div>
        )}

      {/* Review Tasks Modal */}
      {showTasksModal && (
        <div
          className="absolute inset-0 z-50 flex items-center justify-center bg-black/70 p-3 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Repository review tasks"
          onClick={() => setShowTasksModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="animate-fade-in flex max-h-[86%] w-full max-w-xl flex-col overflow-hidden rounded-[3px]"
            style={{
              backgroundColor: 'var(--ps-bg-2)',
              border: '1px solid var(--ps-border-high)',
              boxShadow: 'var(--ps-shadow-dialog)',
            }}
          >
            <div
              className="flex items-center justify-between gap-3 px-4 py-3 sm:px-5 shrink-0"
              style={{ borderBottom: '1px solid var(--ps-border-low)' }}
            >
              <div>
                <h3 className="text-sm font-semibold sm:text-base">Repository Revision Tasks</h3>
                <p className="mt-0.5 text-xs" style={{ color: 'var(--ps-text-low)' }}>
                  {doc.name} · {docTasks.length} {docTasks.length === 1 ? 'item' : 'items'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowTasksModal(false)}
                className="ps-btn-flat h-7 w-7 p-0"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
              {docTasks.length === 0 ? (
                <div
                  className="rounded-[3px] border border-dashed py-10 text-center text-xs"
                  style={{ borderColor: 'var(--ps-border-high)', color: 'var(--ps-text-muted)' }}
                >
                  {canAnnotate
                    ? 'Open any file and click Select Lines (or Flag Repo) to pin feedback.'
                    : 'No open repository revision tasks.'}
                </div>
              ) : (
                docTasks.map((task) => {
                  const prio = TASK_PRIORITY_STYLE[task.priority];
                  const statusMeta = getRevisionStatusMeta(task.status, task.priority);
                  const isEditing = editingTaskId === task.id;
                  const canJump = Boolean(task.anchor.targetPath && activeTree);

                  return (
                    <div
                      key={task.id}
                      className="ps-card relative overflow-hidden p-3.5 pl-5 space-y-2.5"
                    >
                      <span
                        className="absolute inset-y-0 left-0 w-1"
                        style={{ backgroundColor: prio.barColor }}
                      />

                      {isEditing ? (
                        <form
                          onSubmit={(e) => saveEditTask(e, task.id)}
                          className="space-y-2"
                        >
                          <textarea
                            rows={2}
                            required
                            value={editComment}
                            onChange={(e) => setEditComment(e.target.value)}
                            className="ps-input p-2 text-xs"
                          />
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <select
                                value={editPriority}
                                onChange={(e) => setEditPriority(e.target.value as TaskPriority)}
                                className="ps-input h-7 w-28 px-2 text-xs"
                              >
                                {TASK_PRIORITY_OPTIONS.map((p) => (
                                  <option key={p} value={p}>
                                    {p}
                                  </option>
                                ))}
                              </select>
                              <input
                                type="date"
                                value={editDueDate}
                                onChange={(e) => setEditDueDate(e.target.value)}
                                className="ps-input h-7 w-32 px-2 text-xs"
                              />
                            </div>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setEditingTaskId(null)}
                                className="ps-btn-secondary h-7 px-2.5 text-xs"
                              >
                                Cancel
                              </button>
                              <button type="submit" className="ps-btn-primary h-7 px-3 text-xs">
                                Save
                              </button>
                            </div>
                          </div>
                        </form>
                      ) : (
                        <>
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0 space-y-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-mono text-xs font-bold">
                                  #{task.badgeNumber}
                                </span>
                                {task.anchor.targetPath && (
                                  <span className="ps-badge ps-badge-blue h-5 px-1.5 font-mono text-[9.5px] normal-case tracking-normal">
                                    {task.anchor.targetPath}
                                    {task.anchor.startLine
                                      ? ` · ${formatLineRange(
                                          task.anchor.startLine,
                                          task.anchor.endLine
                                        )}`
                                      : ''}
                                  </span>
                                )}
                                <span className={`ps-badge ${prio.badgeClass} h-5 px-1.5 text-[9.5px]`}>
                                  {task.priority}
                                </span>
                                <span className={`ps-badge ${statusMeta.cls} h-5 px-1.5 text-[9.5px]`}>
                                  {statusMeta.label}
                                </span>
                              </div>
                              <p className="whitespace-pre-line text-xs leading-relaxed">
                                {task.comment}
                              </p>
                            </div>

                            {canJump && (
                              <button
                                type="button"
                                onClick={() => handleJumpToTask(task)}
                                className="ps-btn-stroke h-7 shrink-0 px-2.5 text-[11px]"
                              >
                                <Eye className="h-3 w-3" />
                                Jump
                              </button>
                            )}
                          </div>

                          <div
                            className="flex flex-wrap items-center justify-between gap-2 pt-2 text-[11px]"
                            style={{ borderTop: '1px solid var(--ps-border-low)' }}
                          >
                            <span
                              className="inline-flex items-center gap-1.5"
                              style={{ color: 'var(--ps-text-muted)' }}
                            >
                              <Calendar className="h-3 w-3" />
                              Due {formatShortDate(task.dueDate)} · {task.createdBy}
                            </span>

                            <div className="flex items-center gap-1.5">
                              {viewerRole === 'student' && onToggleFixed && (
                                <button
                                  type="button"
                                  onClick={() => onToggleFixed(task.id)}
                                  className={
                                    task.status === 'student_fixed'
                                      ? 'ps-btn-secondary h-7 px-2.5 text-[11px]'
                                      : 'ps-btn-primary h-7 px-2.5 text-[11px]'
                                  }
                                >
                                  <CheckCircle2 className="h-3 w-3" />
                                  {task.status === 'student_fixed' ? 'Marked Fixed' : 'Mark Fixed'}
                                </button>
                              )}

                              {canAnnotate && task.status === 'student_fixed' && onSendBackTask && (
                                <button
                                  type="button"
                                  onClick={() => onSendBackTask(task.id)}
                                  className="ps-btn-secondary h-7 px-2.5 text-[11px]"
                                >
                                  <RotateCcw className="h-3 w-3" />
                                  Needs Work
                                </button>
                              )}

                              {canAnnotate && task.status !== 'draft' && onToggleResolved && (
                                <button
                                  type="button"
                                  onClick={() => onToggleResolved(task.id)}
                                  className="ps-btn-primary h-7 px-2.5 text-[11px]"
                                >
                                  <CheckCircle2 className="h-3 w-3" />
                                  Approve
                                </button>
                              )}

                              {canAnnotate && onUpdateTask && (
                                <button
                                  type="button"
                                  onClick={() => startEditingTask(task)}
                                  className="ps-btn-flat h-7 w-7 p-0"
                                  aria-label={`Edit review #${task.badgeNumber}`}
                                >
                                  <Edit3 className="h-3.5 w-3.5" />
                                </button>
                              )}

                              {canAnnotate && onDeleteTask && (
                                <button
                                  type="button"
                                  onClick={() => onDeleteTask(task.id)}
                                  className="ps-btn-flat h-7 w-7 p-0"
                                  aria-label={`Delete review #${task.badgeNumber}`}
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        </>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {canAnnotate && allDraftCount > 0 && onPublishRevisionRound && (
              <div
                className="flex items-center justify-end gap-2 px-4 py-3 shrink-0"
                style={{
                  borderTop: '1px solid var(--ps-border-low)',
                  backgroundColor: 'var(--ps-bg-3)',
                }}
              >
                <button
                  type="button"
                  onClick={() => {
                    onPublishRevisionRound();
                    setShowTasksModal(false);
                  }}
                  className="ps-btn-primary h-8 px-4 text-xs"
                >
                  <Send className="h-3.5 w-3.5" />
                  Send {allDraftCount} {allDraftCount === 1 ? 'Task' : 'Tasks'}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
