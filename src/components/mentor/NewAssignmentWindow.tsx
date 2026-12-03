import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ClipboardCheck,
  Code2,
  FileText,
  GitBranch,
  Layers,
  Link2,
  Paperclip,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import { usePortal } from '../../context/portalStore';
import { formatShortDate } from '../../data/seedData';
import {
  TASK_FORMAT_META,
  type AssignmentBrief,
  type AssignmentTask,
  type AttachedDocument,
  type EvaluationCriterion,
  type TaskFormatType,
} from '../../types/portal';
import { AttachmentComposer } from '../AttachmentComposer';

const STEPS = [
  { id: 1, label: 'Course Details' },
  { id: 2, label: 'Heading & Brief' },
  { id: 3, label: 'Tasks' },
  { id: 4, label: 'Evaluation Criteria' },
  { id: 5, label: 'Summary' },
] as const;

function FormatIcon({ format }: { format: TaskFormatType }) {
  if (format === 'github') return <GitBranch className="h-3 w-3" />;
  if (format === 'code') return <Code2 className="h-3 w-3" />;
  if (format === 'link') return <Link2 className="h-3 w-3" />;
  if (format === 'file') return <FileText className="h-3 w-3" />;
  return <Layers className="h-3 w-3" />;
}

export function NewAssignmentWindow({
  initialBatchId,
  editingAssignment,
  backLabel,
  mentorName,
  onClose,
}: {
  initialBatchId?: string;
  editingAssignment?: AssignmentBrief | null;
  backLabel?: string;
  mentorName?: string;
  onClose?: () => void;
}) {
  const { batches, assignments, createAssignment, updateAssignment } = usePortal();
  const isEditing = Boolean(editingAssignment);

  const [step, setStep] = useState<number>(1);
  const [savedTitle, setSavedTitle] = useState<string | null>(null);
  const [batchDropdownOpen, setBatchDropdownOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!batchDropdownOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setBatchDropdownOpen(false);
      }
    };
    window.addEventListener('mousedown', handleOutside);
    return () => window.removeEventListener('mousedown', handleOutside);
  }, [batchDropdownOpen]);

  // Step 1: Course Details + Multi-Class Selection
  const [selectedBatchIds, setSelectedBatchIds] = useState<string[]>(() => {
    if (editingAssignment) return editingAssignment.batchIds;
    if (initialBatchId && batches.some((b) => b.id === initialBatchId)) {
      return [initialBatchId];
    }
    return batches[0] ? [batches[0].id] : [];
  });
  const [courseName, setCourseName] = useState(
    () => editingAssignment?.courseName ?? 'B.Tech Computer Science'
  );
  const [subjectName, setSubjectName] = useState(
    () => editingAssignment?.subjectName ?? ''
  );
  const [code, setCode] = useState(
    () => editingAssignment?.code ?? `ASG-${101 + assignments.length}`
  );
  const [dueDate, setDueDate] = useState(
    () => editingAssignment?.dueDate ?? '2026-12-15'
  );

  // Step 2: Heading & Brief
  const [title, setTitle] = useState(() => editingAssignment?.title ?? '');
  const [instructions, setInstructions] = useState(
    () => editingAssignment?.instructions ?? ''
  );
  const [attachments, setAttachments] = useState<AttachedDocument[]>(
    () => editingAssignment?.attachments ?? []
  );
  const [attachmentModalOpen, setAttachmentModalOpen] = useState(false);

  // Step 3: Tasks
  const [tasks, setTasks] = useState<AssignmentTask[]>(() =>
    editingAssignment ? editingAssignment.tasks : []
  );
  const [draftTaskName, setDraftTaskName] = useState('');
  const [draftTaskDescription, setDraftTaskDescription] = useState('');
  const [draftTaskFormat, setDraftTaskFormat] = useState<TaskFormatType>('any');
  const [draftTaskDate, setDraftTaskDate] = useState(dueDate);

  // Step 4: Evaluation Criteria
  const [criteria, setCriteria] = useState<EvaluationCriterion[]>(() =>
    editingAssignment ? editingAssignment.evaluationCriteria : []
  );
  const [draftCritTitle, setDraftCritTitle] = useState('');
  const [draftCritDesc, setDraftCritDesc] = useState('');
  const [draftCritMarks, setDraftCritMarks] = useState(20);

  const selectedBatches = useMemo(
    () => batches.filter((b) => selectedBatchIds.includes(b.id)),
    [batches, selectedBatchIds]
  );

  const totalCriteriaMarks = useMemo(
    () => criteria.reduce((sum, c) => sum + c.maxMarks, 0),
    [criteria]
  );

  const toggleBatchSelection = (id: string) => {
    setSelectedBatchIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleSelectAllBatches = () => {
    if (selectedBatchIds.length === batches.length) {
      setSelectedBatchIds([]);
    } else {
      setSelectedBatchIds(batches.map((b) => b.id));
    }
  };

  const canProceed = useMemo(() => {
    if (step === 1) {
      return (
        selectedBatchIds.length > 0 &&
        courseName.trim().length > 0 &&
        subjectName.trim().length > 0
      );
    }
    if (step === 2) return title.trim().length > 0 && instructions.trim().length > 0;
    if (step === 3) return tasks.length > 0;
    if (step === 4) return criteria.length > 0;
    return true;
  }, [step, selectedBatchIds.length, courseName, subjectName, title, instructions, tasks.length, criteria.length]);

  const handleAddTask = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draftTaskName.trim()) return;
    setTasks((prev) => [
      ...prev,
      {
        id: `task-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        name: draftTaskName.trim(),
        description: draftTaskDescription.trim() || undefined,
        format: draftTaskFormat,
        dueDate: draftTaskDate || dueDate,
      },
    ]);
    setDraftTaskName('');
    setDraftTaskDescription('');
    setDraftTaskFormat('any');
  };

  const handleAddCriterion = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draftCritTitle.trim()) return;
    setCriteria((prev) => [
      ...prev,
      {
        id: `crit-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        title: draftCritTitle.trim(),
        description: draftCritDesc.trim() || 'Evaluated against Kalvium quality bar.',
        maxMarks: Math.max(1, Number(draftCritMarks) || 10),
      },
    ]);
    setDraftCritTitle('');
    setDraftCritDesc('');
    setDraftCritMarks(20);
  };

  const handleSubmitFinal = () => {
    const payload = {
      batchIds: selectedBatchIds,
      code,
      courseName,
      subjectName,
      title,
      mentorName,
      dueDate,
      instructions,
      attachments,
      tasks,
      evaluationCriteria: criteria,
    };
    if (editingAssignment) {
      updateAssignment(editingAssignment.id, payload);
      if (onClose) onClose();
      return;
    }
    const created = createAssignment(payload);
    setSavedTitle(created.title);
  };

  const handleCloseScreen = () => {
    if (onClose) onClose();
  };

  const dropdownSummary =
    selectedBatches.length === 0
      ? 'Select one or more classes...'
      : selectedBatches.length === batches.length && batches.length > 1
      ? `All Classes (${batches.length})`
      : selectedBatches.map((b) => b.name).join(', ');

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-3 animate-fade-in lg:flex-1 lg:min-h-0">
      {/* Screen Header */}
      <div className="ps-surface shrink-0 px-4 py-3 sm:px-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={handleCloseScreen}
              className="ps-btn-secondary h-8 px-3 text-xs"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to {backLabel ?? 'Classes'}
            </button>
            <h1 className="text-lg font-semibold sm:text-[20px]">
              {isEditing ? `${editingAssignment?.code} — Edit` : 'New Assignment'}
            </h1>
          </div>
          <span className="ps-badge ps-badge-blue">
            {selectedBatches.length} {selectedBatches.length === 1 ? 'Class' : 'Classes'}
          </span>
        </div>
      </div>

      <div className="flex flex-col gap-3.5 lg:flex-1 lg:min-h-0">
        {savedTitle ? (
          <section className="ps-surface animate-fade-in my-auto p-8 text-center space-y-4">
            <div
              className="mx-auto flex h-12 w-12 items-center justify-center rounded-full"
              style={{
                backgroundColor: 'var(--ps-badge-green-bg)',
                color: 'var(--ps-badge-green-text)',
              }}
            >
              <CheckCircle2 className="h-7 w-7" />
            </div>
            <h1 className="text-[20px] font-semibold">Assignment Published</h1>
            <p className="mx-auto max-w-md text-sm" style={{ color: 'var(--ps-text-low)' }}>
              <strong style={{ color: 'var(--ps-text-high)' }}>{savedTitle}</strong> is now live in{' '}
              <strong style={{ color: 'var(--ps-text-high)' }}>
                {selectedBatches.map((b) => b.name).join(', ')}
              </strong>
              .
            </p>
            <div className="flex justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => {
                  setSavedTitle(null);
                  setStep(1);
                  setTitle('');
                  setInstructions('');
                  setAttachments([]);
                  setSubjectName('');
                  setCode(`ASG-${102 + assignments.length}`);
                }}
                className="ps-btn-secondary h-10 px-4 text-xs"
              >
                Create Another
              </button>
              <button
                type="button"
                onClick={handleCloseScreen}
                className="ps-btn-primary h-10 px-5 text-xs"
              >
                Back to {backLabel ?? 'Classes'}
              </button>
            </div>
          </section>
        ) : (
          <>
            {/* PSDS Steps Component */}
            <div className="ps-surface shrink-0 p-3.5 sm:p-4">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                {STEPS.map((item) => {
                  const active = step === item.id;
                  const completed = step > item.id;
                  const clickable = isEditing || item.id < step;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        if (clickable) setStep(item.id);
                      }}
                      className="flex flex-col items-start rounded-[3px] px-3 py-2 text-left transition-all"
                      style={{
                        backgroundColor: active
                          ? 'var(--ps-badge-blue-bg)'
                          : completed || isEditing
                          ? 'var(--ps-utility-10)'
                          : 'transparent',
                        border: `1px solid ${active ? 'var(--ps-blue-5)' : 'var(--ps-border-low)'}`,
                        opacity: !active && !completed && !isEditing ? 0.6 : 1,
                        cursor: clickable ? 'pointer' : 'default',
                      }}
                    >
                      <span
                        className="flex h-5 w-5 items-center justify-center rounded-full font-mono text-[10.5px] font-semibold"
                        style={{
                          backgroundColor: active
                            ? 'var(--ps-blue-6)'
                            : completed
                            ? 'var(--ps-green-6)'
                            : 'var(--ps-utility-25)',
                          color: active || completed ? '#ffffff' : 'var(--ps-text-low)',
                        }}
                      >
                        {completed ? <Check className="h-3 w-3" /> : item.id}
                      </span>
                      <span
                        className="mt-1.5 text-xs font-semibold leading-tight"
                        style={{
                          color: active ? 'var(--ps-text-high)' : 'var(--ps-text-low)',
                        }}
                      >
                        {item.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Scrollable Step Body */}
            <div className="lg:flex-1 lg:min-h-0 lg:overflow-y-auto lg:pr-1">
            {/* STEP 1: Course Details + Multi-Checkbox Class Dropdown */}
            {step === 1 && (
              <section className="ps-surface animate-fade-in min-h-[380px] p-5 sm:p-6 space-y-5">
                <div>
                  <h1 className="text-[20px] font-semibold">Course &amp; Subject Details</h1>
                  <p className="mt-1 text-xs" style={{ color: 'var(--ps-text-low)' }}>
                    Assign to one or multiple classes using the multi-select dropdown below.
                  </p>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  {/* PSDS Multi-Checkbox Dropdown for Classes / Batches */}
                  <div className="relative sm:col-span-2" ref={dropdownRef}>
                    <label className="mb-1.5 block text-xs font-semibold">
                      Classes / Batches (Multi-Select)
                    </label>
                    <button
                      type="button"
                      onClick={() => setBatchDropdownOpen((prev) => !prev)}
                      aria-expanded={batchDropdownOpen}
                      className="ps-input flex h-10 items-center justify-between px-3 text-left"
                    >
                      <span
                        className="truncate text-sm"
                        style={{
                          color:
                            selectedBatches.length > 0
                              ? 'var(--ps-text-high)'
                              : 'var(--ps-text-muted)',
                        }}
                      >
                        {dropdownSummary}
                      </span>
                      <ChevronDown
                        className={`h-4 w-4 shrink-0 transition-transform ${
                          batchDropdownOpen ? 'rotate-180' : ''
                        }`}
                        style={{ color: 'var(--ps-text-low)' }}
                      />
                    </button>

                    {batchDropdownOpen && (
                      <div className="ps-menu animate-fade-in absolute left-0 right-0 top-[68px] z-30 max-h-60 overflow-y-auto p-1">
                        <label
                          className="ps-menu-item cursor-pointer font-semibold"
                          style={{ borderBottom: '1px solid var(--ps-border-low)' }}
                        >
                          <input
                            type="checkbox"
                            checked={
                              batches.length > 0 && selectedBatchIds.length === batches.length
                            }
                            onChange={toggleSelectAllBatches}
                            className="h-4 w-4 rounded-[2px] accent-[#0074ab]"
                          />
                          <span>Select All Classes ({batches.length})</span>
                        </label>

                        {batches.map((b) => {
                          const checked = selectedBatchIds.includes(b.id);
                          return (
                            <label
                              key={b.id}
                              className="ps-menu-item cursor-pointer justify-between"
                            >
                              <span className="flex items-center gap-2.5">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => toggleBatchSelection(b.id)}
                                  className="h-4 w-4 rounded-[2px] accent-[#0074ab]"
                                />
                                <span
                                  className="h-2.5 w-2.5 rounded-full"
                                  style={{ backgroundColor: b.accent }}
                                />
                                <span className="font-semibold">{b.name}</span>
                              </span>
                              <span
                                className="text-[11px]"
                                style={{ color: 'var(--ps-text-muted)' }}
                              >
                                {b.studentCount} students
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    )}

                    {/* Selected Classes Badges */}
                    {selectedBatches.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {selectedBatches.map((b) => (
                          <span key={b.id} className="ps-badge ps-badge-blue">
                            {b.name}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-semibold">Course Name</label>
                    <input
                      type="text"
                      value={courseName}
                      onChange={(e) => setCourseName(e.target.value)}
                      placeholder="e.g., B.Tech Computer Science"
                      className="ps-input h-10 px-3"
                    />
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-semibold">Subject Name</label>
                    <input
                      type="text"
                      value={subjectName}
                      onChange={(e) => setSubjectName(e.target.value)}
                      placeholder="e.g., Full-Stack Web Engineering"
                      className="ps-input h-10 px-3"
                    />
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-semibold">Assignment Code</label>
                    <input
                      type="text"
                      value={code}
                      onChange={(e) => setCode(e.target.value)}
                      placeholder="e.g., BE-210"
                      className="ps-input h-10 px-3 font-mono"
                    />
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-semibold">Overall Due Date</label>
                    <input
                      type="date"
                      value={dueDate}
                      onChange={(e) => setDueDate(e.target.value)}
                      className="ps-input h-10 px-3"
                    />
                  </div>
                </div>
              </section>
            )}

            {/* STEP 2: Heading & Brief */}
            {step === 2 && (
              <section className="ps-surface animate-fade-in p-6 space-y-5">
                <div>
                  <h1 className="text-[20px] font-semibold">Heading &amp; Brief</h1>
                  <p className="mt-1 text-xs" style={{ color: 'var(--ps-text-low)' }}>
                    Write the assignment title and instructions students will read before uploading.
                  </p>
                </div>

                <div className="space-y-4">
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold">Assignment Heading</label>
                    <input
                      type="text"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="e.g., Build & Document a Caching Proxy Layer"
                      className="ps-input h-10 px-3"
                    />
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-semibold">
                      Assignment Brief / Mentor Instructions
                    </label>
                    <textarea
                      rows={6}
                      value={instructions}
                      onChange={(e) => setInstructions(e.target.value)}
                      placeholder="Explain objectives, context, and what students should submit..."
                      className="ps-input p-3 leading-relaxed"
                    />
                  </div>

                  {/* Optional Mentor Attachments (displayed inside Brief) */}
                  <div
                    className="space-y-2.5 pt-3"
                    style={{ borderTop: '1px solid var(--ps-border-low)' }}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
                          <Paperclip className="h-3.5 w-3.5" />
                          Brief Attachments ({attachments.length})
                        </span>
                        <p className="text-[11px]" style={{ color: 'var(--ps-text-muted)' }}>
                          Attach starter files, specs, GitHub repos, code, or links shown in the assignment brief.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setAttachmentModalOpen(true)}
                        className="ps-btn-stroke h-8 px-3 text-xs"
                      >
                        <Upload className="h-3.5 w-3.5" />
                        Upload
                      </button>
                    </div>

                    {attachments.length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        {attachments.map((doc) => (
                          <div
                            key={doc.id}
                            className="ps-card flex items-center gap-2 px-3 py-1.5 text-xs"
                          >
                            <FileText
                              className="h-3.5 w-3.5 shrink-0"
                              style={{ color: 'var(--ps-action-text)' }}
                            />
                            <span className="max-w-[200px] truncate font-medium">{doc.name}</span>
                            <button
                              type="button"
                              onClick={() =>
                                setAttachments((prev) => prev.filter((item) => item.id !== doc.id))
                              }
                              aria-label={`Remove ${doc.name}`}
                              className="ps-btn-flat h-5 w-5 p-0"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </section>
            )}

            {/* STEP 3: Tasks */}
            {step === 3 && (
              <section className="ps-surface animate-fade-in p-6 space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h1 className="text-[20px] font-semibold">Assignment Tasks</h1>
                    <p className="mt-1 text-xs" style={{ color: 'var(--ps-text-low)' }}>
                      Add deliverables across any format (Files, GitHub Repo, Code, or External Links) with description &amp; due date.
                    </p>
                  </div>
                  <span className="ps-badge ps-badge-blue">
                    {tasks.length} task{tasks.length === 1 ? '' : 's'}
                  </span>
                </div>

                <form
                  onSubmit={handleAddTask}
                  className="space-y-3 rounded-[3px] p-4"
                  style={{
                    backgroundColor: 'var(--ps-utility-10)',
                    border: '1px solid var(--ps-border-low)',
                  }}
                >
                  <div className="grid gap-3 sm:grid-cols-12 items-end">
                    <div className="sm:col-span-5">
                      <label className="mb-1 block text-xs font-semibold">Task Name</label>
                      <input
                        type="text"
                        value={draftTaskName}
                        onChange={(e) => setDraftTaskName(e.target.value)}
                        placeholder="e.g., Deployed Demo or Repo Link"
                        className="ps-input h-8 px-2.5 text-xs"
                      />
                    </div>

                    <div className="sm:col-span-3">
                      <label className="mb-1 block text-xs font-semibold">Format</label>
                      <select
                        value={draftTaskFormat}
                        onChange={(e) => setDraftTaskFormat(e.target.value as TaskFormatType)}
                        className="ps-input h-8 px-2 text-xs"
                      >
                        {(Object.keys(TASK_FORMAT_META) as TaskFormatType[]).map((fmt) => (
                          <option key={fmt} value={fmt}>
                            {TASK_FORMAT_META[fmt].label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="sm:col-span-2">
                      <label className="mb-1 block text-xs font-semibold">Due Date</label>
                      <input
                        type="date"
                        value={draftTaskDate}
                        onChange={(e) => setDraftTaskDate(e.target.value)}
                        className="ps-input h-8 px-2 text-xs"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <button
                        type="submit"
                        disabled={!draftTaskName.trim()}
                        className="ps-btn-primary h-8 w-full px-3 text-xs"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Add Task
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold">
                      Task Description <span style={{ color: 'var(--ps-text-muted)' }}>(Optional)</span>
                    </label>
                    <textarea
                      rows={2}
                      value={draftTaskDescription}
                      onChange={(e) => setDraftTaskDescription(e.target.value)}
                      placeholder="Describe requirements, expected output, or submission notes for this task..."
                      className="ps-input p-2.5 text-xs leading-relaxed"
                    />
                  </div>
                </form>

                <div className="space-y-2.5">
                  {tasks.length === 0 ? (
                    <div
                      className="rounded-[3px] border border-dashed py-8 text-center text-xs"
                      style={{ borderColor: 'var(--ps-border-high)', color: 'var(--ps-text-low)' }}
                    >
                      Add at least one task deliverable above.
                    </div>
                  ) : (
                    tasks.map((task, idx) => (
                      <div
                        key={task.id}
                        className="ps-card flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-start sm:justify-between"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className="font-mono text-[11px] font-semibold"
                              style={{ color: 'var(--ps-text-muted)' }}
                            >
                              TASK {idx + 1}
                            </span>
                            <span className="ps-badge ps-badge-blue">
                              <FormatIcon format={task.format} />
                              {TASK_FORMAT_META[task.format].short}
                            </span>
                          </div>
                          <p className="text-sm font-semibold">{task.name}</p>
                          {task.description && (
                            <p
                              className="whitespace-pre-line text-xs leading-relaxed"
                              style={{ color: 'var(--ps-text-low)' }}
                            >
                              {task.description}
                            </p>
                          )}
                        </div>

                        <div className="flex items-center justify-between gap-4 sm:justify-end shrink-0">
                          <span
                            className="inline-flex items-center gap-1.5 text-xs"
                            style={{ color: 'var(--ps-text-low)' }}
                          >
                            <Calendar className="h-3.5 w-3.5" />
                            {formatShortDate(task.dueDate)}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setTasks((prev) => prev.filter((t) => t.id !== task.id))
                            }
                            className="ps-btn-flat h-8 w-8 p-0"
                            aria-label={`Remove ${task.name}`}
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </section>
            )}

            {/* STEP 4: Evaluation Criteria */}
            {step === 4 && (
              <section className="ps-surface animate-fade-in p-6 space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h1 className="text-[20px] font-semibold">Evaluation Criteria</h1>
                    <p className="mt-1 text-xs" style={{ color: 'var(--ps-text-low)' }}>
                      Define how mentors will evaluate student task submissions.
                    </p>
                  </div>
                  <span className="ps-badge ps-badge-blue">Total: {totalCriteriaMarks} pts</span>
                </div>

                <form
                  onSubmit={handleAddCriterion}
                  className="grid gap-3 rounded-[3px] p-4 sm:grid-cols-12 items-end"
                  style={{
                    backgroundColor: 'var(--ps-utility-10)',
                    border: '1px solid var(--ps-border-low)',
                  }}
                >
                  <div className="sm:col-span-4">
                    <label className="mb-1 block text-xs font-semibold">Criterion Name</label>
                    <input
                      type="text"
                      value={draftCritTitle}
                      onChange={(e) => setDraftCritTitle(e.target.value)}
                      placeholder="e.g., Code Architecture"
                      className="ps-input h-8 px-2.5 text-xs"
                    />
                  </div>
                  <div className="sm:col-span-4">
                    <label className="mb-1 block text-xs font-semibold">Description</label>
                    <input
                      type="text"
                      value={draftCritDesc}
                      onChange={(e) => setDraftCritDesc(e.target.value)}
                      placeholder="What earns full marks..."
                      className="ps-input h-8 px-2.5 text-xs"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-semibold">Max Marks</label>
                    <input
                      type="number"
                      min={1}
                      max={100}
                      value={draftCritMarks}
                      onChange={(e) => setDraftCritMarks(Number(e.target.value))}
                      className="ps-input h-8 px-2.5 font-mono text-xs"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <button
                      type="submit"
                      disabled={!draftCritTitle.trim()}
                      className="ps-btn-primary h-8 w-full px-3 text-xs"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add
                    </button>
                  </div>
                </form>

                <div className="space-y-2.5">
                  {criteria.length === 0 ? (
                    <div
                      className="rounded-[3px] border border-dashed py-8 text-center text-xs"
                      style={{ borderColor: 'var(--ps-border-high)', color: 'var(--ps-text-low)' }}
                    >
                      Add at least one evaluation criterion above.
                    </div>
                  ) : (
                    criteria.map((c) => (
                      <div
                        key={c.id}
                        className="ps-card flex items-center justify-between gap-4 px-4 py-3.5"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-semibold">{c.title}</p>
                          <p className="mt-0.5 text-xs" style={{ color: 'var(--ps-text-low)' }}>
                            {c.description}
                          </p>
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          <span className="ps-badge ps-badge-blue">{c.maxMarks} pts</span>
                          <button
                            type="button"
                            onClick={() =>
                              setCriteria((prev) => prev.filter((item) => item.id !== c.id))
                            }
                            className="ps-btn-flat h-8 w-8 p-0"
                            aria-label={`Remove ${c.title}`}
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </section>
            )}

            {/* STEP 5: Total Assignment Summary */}
            {step === 5 && (
              <section className="ps-surface animate-fade-in p-6 space-y-6">
                <div
                  className="flex flex-wrap items-start justify-between gap-3 pb-4"
                  style={{ borderBottom: '1px solid var(--ps-border-low)' }}
                >
                  <div>
                    <h1 className="text-[20px] font-semibold">Assignment Summary</h1>
                    <p className="mt-1 text-xs" style={{ color: 'var(--ps-text-low)' }}>
                      Review all details before {isEditing ? 'saving changes' : 'publishing'}.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="ps-badge ps-badge-neutral">{code}</span>
                    {selectedBatches.map((b) => (
                      <span key={b.id} className="ps-badge ps-badge-blue">
                        {b.name}
                      </span>
                    ))}
                  </div>
                </div>

                <div
                  className="grid gap-3 rounded-[3px] p-4 sm:grid-cols-3 text-xs"
                  style={{
                    backgroundColor: 'var(--ps-utility-10)',
                    border: '1px solid var(--ps-border-low)',
                  }}
                >
                  <div>
                    <span
                      className="text-[10.5px] font-semibold uppercase tracking-[0.08em]"
                      style={{ color: 'var(--ps-text-muted)' }}
                    >
                      Course
                    </span>
                    <p className="mt-1 font-semibold">{courseName}</p>
                  </div>
                  <div>
                    <span
                      className="text-[10.5px] font-semibold uppercase tracking-[0.08em]"
                      style={{ color: 'var(--ps-text-muted)' }}
                    >
                      Subject
                    </span>
                    <p className="mt-1 font-semibold">{subjectName}</p>
                  </div>
                  <div>
                    <span
                      className="text-[10.5px] font-semibold uppercase tracking-[0.08em]"
                      style={{ color: 'var(--ps-text-muted)' }}
                    >
                      Overall Due Date
                    </span>
                    <p className="mt-1 font-semibold">{formatShortDate(dueDate)}</p>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <p
                    className="text-[11px] font-semibold uppercase tracking-[0.08em]"
                    style={{ color: 'var(--ps-text-muted)' }}
                  >
                    Heading &amp; Brief
                  </p>
                  <h2 className="text-base font-semibold">{title}</h2>
                  <p
                    className="text-sm leading-relaxed whitespace-pre-line"
                    style={{ color: 'var(--ps-text-low)' }}
                  >
                    {instructions}
                  </p>
                  {attachments.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-2">
                      {attachments.map((doc) => (
                        <span key={doc.id} className="ps-badge ps-badge-neutral">
                          <Paperclip className="h-3 w-3" />
                          {doc.name}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="space-y-2.5">
                  <p
                    className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.08em]"
                    style={{ color: 'var(--ps-text-muted)' }}
                  >
                    <Layers className="h-3.5 w-3.5" /> Tasks ({tasks.length})
                  </p>
                  <div className="space-y-2">
                    {tasks.map((task, idx) => (
                      <div
                        key={task.id}
                        className="ps-card flex flex-col gap-1.5 px-3.5 py-3 text-xs sm:flex-row sm:items-start sm:justify-between"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className="font-mono text-[10.5px] font-semibold"
                              style={{ color: 'var(--ps-text-muted)' }}
                            >
                              #{idx + 1}
                            </span>
                            <span className="font-semibold">{task.name}</span>
                            <span className="ps-badge ps-badge-blue">
                              <FormatIcon format={task.format} />
                              {TASK_FORMAT_META[task.format].short}
                            </span>
                          </div>
                          {task.description && (
                            <p
                              className="whitespace-pre-line text-xs leading-relaxed"
                              style={{ color: 'var(--ps-text-low)' }}
                            >
                              {task.description}
                            </p>
                          )}
                        </div>
                        <span className="shrink-0" style={{ color: 'var(--ps-text-low)' }}>
                          Due {formatShortDate(task.dueDate)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <p
                      className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.08em]"
                      style={{ color: 'var(--ps-text-muted)' }}
                    >
                      <ClipboardCheck className="h-3.5 w-3.5" /> Evaluation Criteria (
                      {criteria.length})
                    </p>
                    <span
                      className="font-mono text-xs font-semibold"
                      style={{ color: 'var(--ps-action-text)' }}
                    >
                      Total {totalCriteriaMarks} pts
                    </span>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {criteria.map((c) => (
                      <div
                        key={c.id}
                        className="ps-card flex items-center justify-between gap-2 px-3.5 py-2.5 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-semibold">{c.title}</p>
                          <p className="truncate text-[11px]" style={{ color: 'var(--ps-text-low)' }}>
                            {c.description}
                          </p>
                        </div>
                        <span className="ps-badge ps-badge-neutral shrink-0">{c.maxMarks}p</span>
                      </div>
                    ))}
                  </div>
                </div>
              </section>
            )}
            </div>

            {/* Wizard Navigation Footer */}
            <div className="ps-surface shrink-0 flex items-center justify-between px-5 py-3.5">
              <button
                type="button"
                disabled={step === 1}
                onClick={() => setStep((s) => Math.max(1, s - 1))}
                className="ps-btn-secondary h-9 px-4 text-xs"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Back
              </button>

              <span className="font-mono text-xs" style={{ color: 'var(--ps-text-muted)' }}>
                Step {step} of {STEPS.length}
              </span>

              {step < 5 ? (
                <button
                  type="button"
                  disabled={!canProceed}
                  onClick={() => setStep((s) => Math.min(5, s + 1))}
                  className="ps-btn-primary h-9 px-5 text-xs"
                >
                  Next
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleSubmitFinal}
                  className="ps-btn-primary h-9 px-5 text-xs"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  {isEditing ? 'Save Changes' : 'Publish Assignment'}
                </button>
              )}
            </div>
          </>
        )}
      </div>

      {attachmentModalOpen && (
        <AttachmentComposer
          tasks={[]}
          onAttach={(docs) => {
            setAttachments((prev) => [...prev, ...docs]);
            setAttachmentModalOpen(false);
          }}
          onClose={() => setAttachmentModalOpen(false)}
        />
      )}
    </div>
  );
}
