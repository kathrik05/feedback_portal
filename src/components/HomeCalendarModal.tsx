import { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Layers,
  RotateCcw,
  FileText,
  X,
} from 'lucide-react';
import { usePortal } from '../context/portalStore';
import { formatShortDate } from '../data/seedData';
import {
  TASK_PRIORITY_STYLE,
  type PortalNavigationTarget,
  type TaskPriority,
} from '../types/portal';
import { formatRevisionLocation, getRevisionStatusMeta } from '../utils/revisionHelpers';

type CalendarEventKind = 'assignment' | 'task' | 'revision';

interface CalendarEventItem {
  id: string;
  date: string; // YYYY-MM-DD
  kind: CalendarEventKind;
  title: string;
  subtitle: string;
  code: string;
  batchId?: string;
  batchName?: string;
  priority?: TaskPriority;
  statusLabel?: string;
  statusCls?: string;
  target: PortalNavigationTarget;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function normalizeDateKey(raw?: string): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) return trimmed.slice(0, 10);
  const d = new Date(trimmed);
  if (Number.isNaN(d.getTime())) return null;
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function toMonthKey(year: number, monthIndex: number): string {
  return `${year}-${String(monthIndex + 1).padStart(2, '0')}`;
}

function getKindMeta(kind: CalendarEventKind): { label: string; color: string; badgeCls: string } {
  if (kind === 'revision') {
    return { label: 'Revision', color: 'var(--ps-orange-6)', badgeCls: 'ps-badge-orange' };
  }
  if (kind === 'task') {
    return { label: 'Task', color: 'var(--ps-purple-6)', badgeCls: 'ps-badge-neutral' };
  }
  return { label: 'Assignment', color: 'var(--ps-blue-5)', badgeCls: 'ps-badge-blue' };
}

interface HomeCalendarModalProps {
  role: 'student' | 'mentor';
  onClose: () => void;
  onSelectEvent: (target: PortalNavigationTarget) => void;
}

export function HomeCalendarModal({
  role,
  onClose,
  onSelectEvent,
}: HomeCalendarModalProps) {
  const { user, batches, assignments, submissions } = usePortal();
  const [kindFilter, setKindFilter] = useState<'all' | CalendarEventKind>('all');
  const [batchFilter, setBatchFilter] = useState<string>('all');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const batchMap = useMemo(() => {
    const map = new Map<string, string>();
    batches.forEach((b) => map.set(b.id, b.name));
    return map;
  }, [batches]);

  const allEvents = useMemo<CalendarEventItem[]>(() => {
    const items: CalendarEventItem[] = [];
    const studentEmail = user?.email ?? 'aarav.sharma@kalvium.community';
    const joinedBatchIds = new Set(
      batches
        .filter((b) =>
          (b.members ?? []).some((m) => m.email.toLowerCase() === studentEmail.toLowerCase())
        )
        .map((b) => b.id)
    );

    const visibleAssignments =
      role === 'student'
        ? assignments.filter((a) => a.batchIds.some((id) => joinedBatchIds.has(id)))
        : assignments;

    visibleAssignments.forEach((asg) => {
      const firstBatchId =
        role === 'student'
          ? (asg.batchIds.find((id) => joinedBatchIds.has(id)) ?? asg.batchIds[0])
          : asg.batchIds[0];
      const batchLabel =
        asg.batchIds.length > 1
          ? `${asg.batchIds.length} classes`
          : batchMap.get(firstBatchId) ?? 'Class';

      const mySub =
        role === 'student'
          ? submissions.find(
              (s) => s.assignmentId === asg.id && s.studentEmail === studentEmail
            )
          : undefined;

      const asgDate = normalizeDateKey(asg.dueDate);
      if (asgDate) {
        const subCount =
          role === 'mentor'
            ? submissions.filter(
                (s) => s.assignmentId === asg.id && s.status === 'uploaded'
              ).length
            : 0;

        items.push({
          id: `asg-${asg.id}`,
          date: asgDate,
          kind: 'assignment',
          title: asg.title,
          subtitle:
            role === 'mentor'
              ? `${batchLabel} · ${subCount} submitted`
              : `${asg.subjectName} · ${asg.tasks.length} tasks`,
          code: asg.code,
          batchId: firstBatchId,
          batchName: batchLabel,
          statusLabel:
            role === 'student'
              ? mySub?.reviewState === 'revision_requested'
                ? 'Revision'
                : mySub?.reviewState === 'resubmitted'
                ? 'Resubmitted'
                : mySub?.status === 'uploaded'
                ? 'Uploaded'
                : 'Not Started'
              : `${asg.tasks.length} tasks`,
          statusCls:
            role === 'student'
              ? mySub?.reviewState === 'revision_requested'
                ? 'ps-badge-orange'
                : mySub?.reviewState === 'resubmitted'
                ? 'ps-badge-blue'
                : mySub?.status === 'uploaded'
                ? 'ps-badge-green'
                : 'ps-badge-neutral'
              : 'ps-badge-neutral',
          target: {
            batchId: firstBatchId,
            assignmentId: asg.id,
            tab: 'uploads',
          },
        });
      }

      // Individual Tasks within each Assignment
      asg.tasks.forEach((task, idx) => {
        const taskDate = normalizeDateKey(task.dueDate);
        if (!taskDate) return;
        const attached =
          role === 'student'
            ? Boolean(mySub?.documents.some((d) => d.taskId === task.id))
            : false;

        items.push({
          id: `task-${asg.id}-${task.id}`,
          date: taskDate,
          kind: 'task',
          title: `Task ${idx + 1}: ${task.name}`,
          subtitle:
            role === 'mentor'
              ? `${asg.code} · ${asg.title} (${batchLabel})`
              : `${asg.code} · ${asg.title}`,
          code: asg.code,
          batchId: firstBatchId,
          batchName: batchLabel,
          statusLabel: role === 'student' ? (attached ? 'Attached' : 'Pending') : undefined,
          statusCls: role === 'student' ? (attached ? 'ps-badge-green' : 'ps-badge-yellow') : undefined,
          target: {
            batchId: firstBatchId,
            assignmentId: asg.id,
            tab: 'uploads',
          },
        });
      });
    });

    // Active Revision Redo Deadlines
    const relevantSubs =
      role === 'student'
        ? submissions.filter((s) => s.studentEmail === studentEmail)
        : submissions.filter((s) => s.status === 'uploaded');

    relevantSubs.forEach((sub) => {
      const asg = assignments.find((a) => a.id === sub.assignmentId);
      if (!asg) return;
      (sub.revisionTasks ?? []).forEach((rev) => {
        if (rev.status === 'resolved' || rev.status === 'draft') return;
        const revDate = normalizeDateKey(rev.dueDate);
        if (!revDate) return;
        const statusMeta = getRevisionStatusMeta(rev.status, rev.priority);
        const loc = formatRevisionLocation(rev);
        items.push({
          id: `rev-${sub.id}-${rev.id}`,
          date: revDate,
          kind: 'revision',
          title:
            role === 'mentor'
              ? `${sub.studentName} · #${rev.badgeNumber} (${loc})`
              : `Fix #${rev.badgeNumber} · ${loc}`,
          subtitle: `${asg.code} · ${rev.comment.slice(0, 72)}`,
          code: asg.code,
          batchId: sub.batchId,
          batchName: batchMap.get(sub.batchId),
          priority: rev.priority,
          statusLabel: statusMeta.label,
          statusCls: statusMeta.cls,
          target: {
            batchId: sub.batchId,
            assignmentId: sub.assignmentId,
            submissionId: sub.id,
            studentName: sub.studentName,
            tab: 'revisions',
            revisionId: rev.id,
          },
        });
      });
    });

    return items.sort((a, b) => a.date.localeCompare(b.date));
  }, [assignments, submissions, user, role, batches, batchMap]);

  const filteredEvents = useMemo(() => {
    return allEvents.filter((ev) => {
      if (kindFilter !== 'all' && ev.kind !== kindFilter) return false;
      if (role === 'mentor' && batchFilter !== 'all' && ev.batchId !== batchFilter) {
        return false;
      }
      return true;
    });
  }, [allEvents, kindFilter, role, batchFilter]);

  // Default calendar view to the month of the first scheduled task (e.g. Dec 2026) so tasks are immediately visible
  const defaultAnchorDate = useMemo(() => {
    if (allEvents.length > 0) {
      const [y, m] = allEvents[0].date.split('-').map(Number);
      if (y && m) return { year: y, month: m - 1, dateKey: allEvents[0].date };
    }
    return {
      year: 2026,
      month: 11,
      dateKey: '2026-12-02',
    };
  }, [allEvents]);

  const [viewYear, setViewYear] = useState(defaultAnchorDate.year);
  const [viewMonth, setViewMonth] = useState(defaultAnchorDate.month);
  const [selectedDate, setSelectedDate] = useState<string>(defaultAnchorDate.dateKey);

  const eventsByDate = useMemo(() => {
    const map = new Map<string, CalendarEventItem[]>();
    filteredEvents.forEach((ev) => {
      const list = map.get(ev.date) ?? [];
      list.push(ev);
      map.set(ev.date, list);
    });
    return map;
  }, [filteredEvents]);

  const calendarDays = useMemo(() => {
    const firstDay = new Date(viewYear, viewMonth, 1);
    const startWeekday = firstDay.getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();

    const cells: { dateKey: string | null; dayNum: number | null }[] = [];
    for (let i = 0; i < startWeekday; i += 1) {
      cells.push({ dateKey: null, dayNum: null });
    }
    for (let d = 1; d <= daysInMonth; d += 1) {
      const key = `${toMonthKey(viewYear, viewMonth)}-${String(d).padStart(2, '0')}`;
      cells.push({ dateKey: key, dayNum: d });
    }
    while (cells.length % 7 !== 0) {
      cells.push({ dateKey: null, dayNum: null });
    }
    return cells;
  }, [viewYear, viewMonth]);

  const monthLabel = new Date(viewYear, viewMonth, 1).toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  });

  const selectedDayEvents = eventsByDate.get(selectedDate) ?? [];

  const monthPrefix = toMonthKey(viewYear, viewMonth);
  const monthEvents = useMemo(
    () => filteredEvents.filter((ev) => ev.date.startsWith(monthPrefix)),
    [filteredEvents, monthPrefix]
  );

  const stepMonth = (delta: -1 | 1) => {
    const d = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(d.getFullYear());
    setViewMonth(d.getMonth());
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/75 p-2.5 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Tasks Calendar"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-fade-in flex max-h-[calc(100dvh-20px)] w-full max-w-4xl flex-col overflow-hidden rounded-[3px]"
        style={{
          backgroundColor: 'var(--ps-bg-2)',
          border: '1px solid var(--ps-border-high)',
          boxShadow: 'var(--ps-shadow-dialog)',
        }}
      >
        {/* Modal Header */}
        <div
          className="flex flex-wrap items-center justify-between gap-2.5 px-4 py-3 sm:px-5 shrink-0"
          style={{ borderBottom: '1px solid var(--ps-border-low)' }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <CalendarIcon className="h-4.5 w-4.5 shrink-0" style={{ color: 'var(--ps-action-text)' }} />
            <h2 className="text-base font-semibold leading-tight">Calendar</h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close calendar"
            className="ps-btn-flat h-7 w-7 shrink-0 p-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Filters Row */}
        <div
          className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 sm:px-5 shrink-0"
          style={{ borderBottom: '1px solid var(--ps-border-low)' }}
        >
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'all', label: `All (${allEvents.length})` },
                {
                  id: 'assignment',
                  label: `Assignments (${allEvents.filter((e) => e.kind === 'assignment').length})`,
                },
                {
                  id: 'task',
                  label: `Tasks (${allEvents.filter((e) => e.kind === 'task').length})`,
                },
                {
                  id: 'revision',
                  label: `Revisions (${allEvents.filter((e) => e.kind === 'revision').length})`,
                },
              ] as const
            ).map((tab) => {
              const active = kindFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setKindFilter(tab.id)}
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

          {role === 'mentor' && batches.length > 0 && (
            <select
              aria-label="Filter calendar by class"
              value={batchFilter}
              onChange={(e) => setBatchFilter(e.target.value)}
              className="ps-input h-7 w-auto min-w-[130px] px-2 text-xs"
            >
              <option value="all">All Classes</option>
              {batches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          )}
        </div>

        {/* Body: Calendar Grid + Selected Date Tasks */}
        <div className="grid flex-1 min-h-0 grid-cols-1 overflow-y-auto lg:grid-cols-12 lg:overflow-hidden">
          {/* LEFT: Monthly Grid */}
          <div
            className="flex flex-col p-4 sm:p-5 lg:col-span-7 lg:overflow-y-auto"
            style={{ borderRight: '1px solid var(--ps-border-low)' }}
          >
            <div className="mb-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => stepMonth(-1)}
                  aria-label="Previous month"
                  className="ps-btn-secondary h-7 w-7 p-0"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <h3 className="min-w-[140px] text-center text-sm font-semibold">
                  {monthLabel}
                </h3>
                <button
                  type="button"
                  onClick={() => stepMonth(1)}
                  aria-label="Next month"
                  className="ps-btn-secondary h-7 w-7 p-0"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  setViewYear(defaultAnchorDate.year);
                  setViewMonth(defaultAnchorDate.month);
                  setSelectedDate(defaultAnchorDate.dateKey);
                }}
                className="ps-btn-flat h-7 px-2.5 text-[11px]"
                style={{ color: 'var(--ps-action-text)' }}
              >
                Next Deadline
              </button>
            </div>

            <div className="grid grid-cols-7 gap-1 text-center text-[10.5px] font-semibold uppercase tracking-[0.06em] mb-1.5">
              {WEEKDAYS.map((day) => (
                <div key={day} className="py-1" style={{ color: 'var(--ps-text-muted)' }}>
                  {day}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1">
              {calendarDays.map((cell, idx) => {
                if (!cell.dateKey || cell.dayNum === null) {
                  return <div key={`empty-${idx}`} className="h-14 rounded-[2px] opacity-25" />;
                }
                const dayEvents = eventsByDate.get(cell.dateKey) ?? [];
                const isSelected = selectedDate === cell.dateKey;
                const hasAsg = dayEvents.some((e) => e.kind === 'assignment');
                const hasTask = dayEvents.some((e) => e.kind === 'task');
                const hasRev = dayEvents.some((e) => e.kind === 'revision');

                return (
                  <button
                    key={cell.dateKey}
                    type="button"
                    onClick={() => setSelectedDate(cell.dateKey as string)}
                    aria-label={`${formatShortDate(cell.dateKey)}: ${dayEvents.length} items`}
                    className="flex h-14 flex-col items-start justify-between rounded-[3px] p-1.5 text-left transition-colors"
                    style={{
                      backgroundColor: isSelected
                        ? 'var(--ps-badge-blue-bg)'
                        : dayEvents.length > 0
                        ? 'var(--ps-bg-3)'
                        : 'transparent',
                      border: isSelected
                        ? '1px solid var(--ps-blue-5)'
                        : dayEvents.length > 0
                        ? '1px solid var(--ps-border-low)'
                        : '1px solid transparent',
                    }}
                  >
                    <div className="flex w-full items-center justify-between">
                      <span
                        className="font-mono text-xs font-semibold"
                        style={{
                          color: isSelected
                            ? 'var(--ps-badge-blue-text)'
                            : dayEvents.length > 0
                            ? 'var(--ps-text-high)'
                            : 'var(--ps-text-muted)',
                        }}
                      >
                        {cell.dayNum}
                      </span>
                      {dayEvents.length > 0 && (
                        <span
                          className="rounded-full px-1 font-mono text-[9.5px] font-bold"
                          style={{
                            backgroundColor: 'var(--ps-utility-20)',
                            color: 'var(--ps-text-high)',
                          }}
                        >
                          {dayEvents.length}
                        </span>
                      )}
                    </div>

                    {dayEvents.length > 0 && (
                      <div className="flex items-center gap-1">
                        {hasAsg && (
                          <span
                            className="h-2 w-2 rounded-full"
                            style={{ backgroundColor: 'var(--ps-blue-5)' }}
                            title="Assignment due"
                          />
                        )}
                        {hasTask && (
                          <span
                            className="h-2 w-2 rounded-full"
                            style={{ backgroundColor: 'var(--ps-purple-6)' }}
                            title="Task due"
                          />
                        )}
                        {hasRev && (
                          <span
                            className="h-2 w-2 rounded-full"
                            style={{ backgroundColor: 'var(--ps-orange-6)' }}
                            title="Revision redo due"
                          />
                        )}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Legend */}
            <div
              className="mt-3 flex flex-wrap items-center gap-4 pt-2.5 text-[11px]"
              style={{ borderTop: '1px solid var(--ps-border-low)', color: 'var(--ps-text-low)' }}
            >
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: 'var(--ps-blue-5)' }} />
                Assignment Due
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: 'var(--ps-purple-6)' }} />
                Task Due
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: 'var(--ps-orange-6)' }} />
                Revision Redo Due
              </span>
            </div>
          </div>

          {/* RIGHT: Selected Date Tasks + Monthly Upcoming */}
          <div className="flex flex-col p-4 sm:p-5 lg:col-span-5 lg:min-h-0 lg:overflow-y-auto space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold">{formatShortDate(selectedDate)}</h3>
              <span className="ps-badge ps-badge-neutral h-5 px-1.5 text-[9.5px]">
                {selectedDayEvents.length} {selectedDayEvents.length === 1 ? 'item' : 'items'}
              </span>
            </div>

            {selectedDayEvents.length === 0 ? (
              <div
                className="rounded-[3px] border border-dashed p-4 text-center space-y-1.5"
                style={{ borderColor: 'var(--ps-border-high)' }}
              >
                <p className="text-xs font-semibold">No tasks due on {formatShortDate(selectedDate)}</p>
                <p className="text-[11px]" style={{ color: 'var(--ps-text-muted)' }}>
                  Select a highlighted date on the calendar or pick an upcoming item below.
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {selectedDayEvents.map((ev) => {
                  const meta = getKindMeta(ev.kind);
                  const prio = ev.priority ? TASK_PRIORITY_STYLE[ev.priority] : null;
                  return (
                    <button
                      key={ev.id}
                      type="button"
                      onClick={() => {
                        onSelectEvent(ev.target);
                        onClose();
                      }}
                      className="ps-card ps-card-interactive relative flex w-full flex-col gap-1.5 overflow-hidden p-3 pl-4 text-left"
                    >
                      <span
                        className="absolute inset-y-0 left-0 w-1"
                        style={{ backgroundColor: prio?.barColor ?? meta.color }}
                      />
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <div className="flex flex-wrap items-center gap-1">
                          <span className={`ps-badge h-4.5 px-1.5 text-[9.5px] ${meta.badgeCls}`}>
                            {ev.kind === 'revision' ? (
                              <RotateCcw className="h-2.5 w-2.5" />
                            ) : ev.kind === 'task' ? (
                              <Layers className="h-2.5 w-2.5" />
                            ) : (
                              <FileText className="h-2.5 w-2.5" />
                            )}
                            {meta.label}
                          </span>
                          <span className="font-mono text-[10.5px] font-semibold" style={{ color: 'var(--ps-text-muted)' }}>
                            {ev.code}
                          </span>
                          {prio && ev.priority && (
                            <span className={`ps-badge h-4.5 px-1.5 text-[9px] ${prio.badgeClass}`}>
                              {ev.priority}
                            </span>
                          )}
                          {ev.statusLabel && ev.statusCls && (
                            <span className={`ps-badge h-4.5 px-1.5 text-[9px] ${ev.statusCls}`}>
                              {ev.statusLabel}
                            </span>
                          )}
                        </div>
                        <ArrowUpRight className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--ps-action-text)' }} />
                      </div>
                      <p className="text-xs font-semibold leading-snug">{ev.title}</p>
                      <p className="line-clamp-2 text-[11px]" style={{ color: 'var(--ps-text-low)' }}>
                        {ev.subtitle}
                      </p>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Quick Upcoming in This Month */}
            {monthEvents.length > 0 && (
              <div
                className="pt-3 space-y-2"
                style={{ borderTop: '1px solid var(--ps-border-low)' }}
              >
                <p
                  className="text-[10.5px] font-semibold uppercase tracking-[0.07em]"
                  style={{ color: 'var(--ps-text-muted)' }}
                >
                  All in {monthLabel} ({monthEvents.length})
                </p>
                <div className="space-y-1.5">
                  {monthEvents.slice(0, 8).map((ev) => {
                    const meta = getKindMeta(ev.kind);
                    return (
                      <button
                        key={`up-${ev.id}`}
                        type="button"
                        onClick={() => {
                          setSelectedDate(ev.date);
                          onSelectEvent(ev.target);
                          onClose();
                        }}
                        className="flex w-full items-center justify-between gap-2 rounded-[2px] px-2.5 py-1.5 text-left text-xs transition-colors hover:bg-[var(--ps-utility-20)]"
                        style={{
                          backgroundColor: 'var(--ps-utility-10)',
                          border: '1px solid var(--ps-border-low)',
                        }}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="h-2 w-2 shrink-0 rounded-full"
                            style={{ backgroundColor: meta.color }}
                          />
                          <span className="truncate font-medium">{ev.title}</span>
                        </div>
                        <span
                          className="shrink-0 font-mono text-[10.5px]"
                          style={{ color: 'var(--ps-text-muted)' }}
                        >
                          {formatShortDate(ev.date).replace(/ \d{4}$/, '')}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
