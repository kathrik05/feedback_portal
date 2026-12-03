import { useEffect, useMemo, useState } from 'react';
import {
  Bell,
  CheckCheck,
  CheckCircle2,
  FilePlus2,
  HelpCircle,
  MessageSquare,
  RotateCcw,
  Send,
  Trash2,
  Upload,
  UserPlus,
  X,
} from 'lucide-react';
import { usePortal } from '../context/portalStore';
import { formatDateTime } from '../data/seedData';
import type { NotificationKind, PortalNotification } from '../types/portal';

function NotificationIcon({ kind }: { kind: NotificationKind }) {
  switch (kind) {
    case 'student_joined':
      return <UserPlus className="h-4 w-4" style={{ color: 'var(--ps-green-4)' }} />;
    case 'assignment_published':
      return <FilePlus2 className="h-4 w-4" style={{ color: 'var(--ps-blue-4)' }} />;
    case 'submission_uploaded':
    case 'deliverable_updated':
      return <Upload className="h-4 w-4" style={{ color: 'var(--ps-green-4)' }} />;
    case 'revision_sent':
    case 'revision_sent_back':
      return <RotateCcw className="h-4 w-4" style={{ color: 'var(--ps-orange-6)' }} />;
    case 'revision_marked_fixed':
    case 'revision_resubmitted':
      return <Send className="h-4 w-4" style={{ color: 'var(--ps-blue-4)' }} />;
    case 'revision_approved':
      return <CheckCircle2 className="h-4 w-4" style={{ color: 'var(--ps-green-4)' }} />;
    case 'question_asked':
      return <HelpCircle className="h-4 w-4" style={{ color: 'var(--ps-yellow-6)' }} />;
    default:
      return <MessageSquare className="h-4 w-4" style={{ color: 'var(--ps-action-text)' }} />;
  }
}

interface NotificationModalProps {
  onClose: () => void;
}

export function NotificationModal({ onClose }: NotificationModalProps) {
  const {
    user,
    batches,
    notifications,
    markNotificationRead,
    markAllNotificationsRead,
    clearNotifications,
    navigateTo,
  } = usePortal();

  const [tab, setTab] = useState<'all' | 'unread'>('all');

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

  const roleNotifications = useMemo(() => {
    if (!user) return [];
    const joinedBatchIds =
      user.role === 'student'
        ? new Set(
            batches
              .filter((b) =>
                (b.members ?? []).some(
                  (m) => m.email.toLowerCase() === user.email.toLowerCase()
                )
              )
              .map((b) => b.id)
          )
        : null;
    return notifications.filter((n) => {
      if (n.recipientRole !== user.role) return false;
      if (user.role === 'student') {
        if (n.recipientEmail && n.recipientEmail !== user.email) return false;
        if (
          n.kind === 'assignment_published' &&
          n.target?.batchId &&
          joinedBatchIds &&
          !joinedBatchIds.has(n.target.batchId)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [notifications, batches, user]);

  const unreadCount = useMemo(
    () => roleNotifications.filter((n) => !n.read).length,
    [roleNotifications]
  );

  const displayed = useMemo(
    () => (tab === 'unread' ? roleNotifications.filter((n) => !n.read) : roleNotifications),
    [roleNotifications, tab]
  );

  if (!user) return null;

  const handleOpenNotification = (notif: PortalNotification) => {
    markNotificationRead(notif.id);
    if (notif.target) {
      navigateTo(notif.target);
    }
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/75 p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Notifications"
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
        {/* Header */}
        <div
          className="flex items-center justify-between gap-3 px-4 py-3 sm:px-5 shrink-0"
          style={{ borderBottom: '1px solid var(--ps-border-low)' }}
        >
          <div className="flex items-center gap-2 min-w-0">
            <Bell className="h-4 w-4 shrink-0" style={{ color: 'var(--ps-action-text)' }} />
            <h2 className="text-base font-semibold">Notifications</h2>
            {unreadCount > 0 && (
              <span className="ps-badge ps-badge-orange h-5 px-1.5 text-[9.5px]">
                {unreadCount} unread
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={() => markAllNotificationsRead(user.role)}
                className="ps-btn-flat h-7 px-2 text-[11px]"
                style={{ color: 'var(--ps-action-text)' }}
              >
                <CheckCheck className="h-3.5 w-3.5" />
                Mark all read
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close notifications"
              className="ps-btn-flat h-7 w-7 p-0"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Filter Bar */}
        <div
          className="flex items-center justify-between gap-2 px-4 py-2.5 sm:px-5 shrink-0"
          style={{ borderBottom: '1px solid var(--ps-border-low)' }}
        >
          <div className="ps-view-toggle" role="tablist" aria-label="Filter notifications">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'all'}
              onClick={() => setTab('all')}
              className="ps-view-toggle-opt px-3 text-[11px]"
            >
              All ({roleNotifications.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'unread'}
              onClick={() => setTab('unread')}
              className="ps-view-toggle-opt px-3 text-[11px]"
            >
              Unread ({unreadCount})
            </button>
          </div>

          <span className="text-[11px]" style={{ color: 'var(--ps-text-muted)' }}>
            {user.role === 'mentor' ? 'Student activity feed' : 'Mentor updates feed'}
          </span>
        </div>

        {/* Notification List */}
        <div className="flex-1 overflow-y-auto px-4 py-3 sm:px-5 space-y-2">
          {displayed.length === 0 ? (
            <div
              className="rounded-[3px] border border-dashed px-5 py-10 text-center space-y-2"
              style={{ borderColor: 'var(--ps-border-high)' }}
            >
              <Bell className="mx-auto h-7 w-7 opacity-45" style={{ color: 'var(--ps-action-text)' }} />
              <p className="text-sm font-semibold">
                {tab === 'unread' ? 'No unread notifications' : "You're all caught up"}
              </p>
              <p className="text-xs" style={{ color: 'var(--ps-text-low)' }}>
                {user.role === 'mentor'
                  ? 'Uploads, revision fixes, resubmissions, and student questions will show up here.'
                  : 'New assignments, mentor revisions, approvals, and replies will show up here.'}
              </p>
            </div>
          ) : (
            displayed.map((notif) => (
              <button
                key={notif.id}
                type="button"
                onClick={() => handleOpenNotification(notif)}
                className="ps-card ps-card-interactive relative flex w-full items-start gap-3 p-3.5 text-left"
                style={{
                  borderColor: !notif.read ? 'var(--ps-blue-5)' : 'var(--ps-border-low)',
                  backgroundColor: !notif.read ? 'var(--ps-badge-blue-bg)' : 'var(--ps-bg-3)',
                }}
              >
                <div
                  className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-[3px]"
                  style={{
                    backgroundColor: 'var(--ps-bg-2)',
                    border: '1px solid var(--ps-border-low)',
                  }}
                >
                  <NotificationIcon kind={notif.kind} />
                </div>

                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-xs font-semibold leading-snug" style={{ color: 'var(--ps-text-high)' }}>
                      {notif.title}
                    </p>
                    {!notif.read && (
                      <span
                        className="mt-1 h-2 w-2 shrink-0 rounded-full"
                        style={{ backgroundColor: 'var(--ps-orange-6)' }}
                        aria-label="Unread"
                      />
                    )}
                  </div>
                  <p className="line-clamp-2 text-xs leading-relaxed" style={{ color: 'var(--ps-text-low)' }}>
                    {notif.message}
                  </p>
                  <div className="flex flex-wrap items-center gap-2 pt-0.5 text-[10.5px]" style={{ color: 'var(--ps-text-muted)' }}>
                    <span className="font-semibold" style={{ color: 'var(--ps-text-low)' }}>
                      {notif.actorName}
                    </span>
                    <span>·</span>
                    <span>{formatDateTime(notif.createdAt)}</span>
                    {notif.target && (
                      <>
                        <span>·</span>
                        <span className="font-semibold" style={{ color: 'var(--ps-action-text)' }}>
                          Open →
                        </span>
                      </>
                    )}
                  </div>
                </div>
              </button>
            ))
          )}
        </div>

        {/* Footer */}
        <div
          className="flex items-center justify-between gap-2 px-4 py-2.5 sm:px-5 shrink-0"
          style={{
            borderTop: '1px solid var(--ps-border-low)',
            backgroundColor: 'var(--ps-utility-10)',
          }}
        >
          {roleNotifications.length > 0 ? (
            <button
              type="button"
              onClick={() => clearNotifications(user.role)}
              className="ps-btn-flat h-8 px-2.5 text-xs"
              style={{ color: 'var(--ps-text-muted)' }}
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear all
            </button>
          ) : (
            <span />
          )}
          <button type="button" onClick={onClose} className="ps-btn-secondary h-8 px-4 text-xs">
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
