import { useEffect, useMemo, useRef, useState } from 'react';
import { Bell, ChevronDown, LogOut, Moon, Sun } from 'lucide-react';
import { usePortal } from '../context/portalStore';
import { KalviumLogo } from './KalviumLogo';
import { NotificationModal } from './NotificationModal';

export function TopBar() {
  const { user, logout, theme, toggleTheme, batches, notifications } = usePortal();
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const profileRef = useRef<HTMLDivElement>(null);

  const unreadCount = useMemo(() => {
    if (!user) return 0;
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
      if (n.read || n.recipientRole !== user.role) return false;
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
    }).length;
  }, [notifications, batches, user]);

  useEffect(() => {
    if (!profileOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) {
        setProfileOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setProfileOpen(false);
    };
    window.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, [profileOpen]);

  if (!user) return null;

  const isMentor = user.role === 'mentor';
  const initials = user.name
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <>
      <header
        className="sticky top-0 z-30 shrink-0"
        style={{
          backgroundColor: 'var(--ps-bg-2)',
          borderBottom: '1px solid var(--ps-border-low)',
        }}
      >
        <div className="h-[2px] w-full" style={{ background: 'var(--ps-gradient-skills)' }} />

        <div className="mx-auto flex h-12 max-w-[1400px] items-center justify-between px-3 sm:px-5">
          <div className="flex items-center">
            <KalviumLogo />
          </div>

          <div className="flex items-center gap-2">
            {/* Notifications Bell */}
            <button
              type="button"
              onClick={() => {
                setProfileOpen(false);
                setNotifOpen(true);
              }}
              title="Notifications"
              aria-label={`Notifications${unreadCount > 0 ? ` (${unreadCount} unread)` : ''}`}
              className="ps-btn-flat relative h-8 px-2.5 text-xs"
            >
              <Bell className="h-4 w-4" />
              {unreadCount > 0 && (
                <span
                  className="inline-flex h-4.5 min-w-4.5 items-center justify-center rounded-full px-1 font-mono text-[10px] font-bold text-white"
                  style={{ backgroundColor: 'var(--ps-orange-6)' }}
                >
                  {unreadCount > 99 ? '99+' : unreadCount}
                </span>
              )}
            </button>

            {/* Profile Dropdown Menu */}
            <div ref={profileRef} className="relative">
              <button
                type="button"
                onClick={() => setProfileOpen((prev) => !prev)}
                aria-expanded={profileOpen}
                aria-haspopup="menu"
                aria-label="Profile menu"
                className="flex h-8 items-center gap-2 rounded-[3px] px-2 transition-colors hover:bg-[var(--ps-utility-20)]"
                style={{
                  backgroundColor: profileOpen ? 'var(--ps-utility-20)' : 'var(--ps-utility-10)',
                  border: '1px solid var(--ps-border-low)',
                }}
              >
                <span
                  className="flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-semibold text-white"
                  style={{
                    backgroundColor: isMentor ? 'var(--ps-blue-6)' : 'var(--ps-purple-6)',
                  }}
                >
                  {initials}
                </span>
                <span
                  className="hidden sm:inline max-w-[130px] truncate text-xs font-semibold"
                  style={{ color: 'var(--ps-text-high)' }}
                >
                  {user.name}
                </span>
                <ChevronDown
                  className={`h-3.5 w-3.5 transition-transform ${profileOpen ? 'rotate-180' : ''}`}
                  style={{ color: 'var(--ps-text-low)' }}
                />
              </button>

              {profileOpen && (
                <div
                  role="menu"
                  className="ps-menu animate-fade-in absolute right-0 top-10 z-40 w-56"
                >
                  <div className="px-3 py-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <p
                        className="truncate text-xs font-semibold"
                        style={{ color: 'var(--ps-text-high)' }}
                      >
                        {user.name}
                      </p>
                      <span
                        className={`ps-badge h-4.5 px-1.5 text-[9.5px] ${
                          isMentor ? 'ps-badge-blue' : 'ps-badge-neutral'
                        }`}
                      >
                        {isMentor ? 'Mentor' : 'Student'}
                      </span>
                    </div>
                    <p
                      className="mt-0.5 truncate text-[11px]"
                      style={{ color: 'var(--ps-text-muted)' }}
                    >
                      {user.email}
                    </p>
                  </div>

                  <div className="my-1" style={{ borderTop: '1px solid var(--ps-border-low)' }} />

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      toggleTheme();
                      setProfileOpen(false);
                    }}
                    className="ps-menu-item"
                  >
                    {theme === 'dark' ? (
                      <>
                        <Sun className="h-3.5 w-3.5" />
                        Light mode
                      </>
                    ) : (
                      <>
                        <Moon className="h-3.5 w-3.5" />
                        Dark mode
                      </>
                    )}
                  </button>

                  <div className="my-1" style={{ borderTop: '1px solid var(--ps-border-low)' }} />

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setProfileOpen(false);
                      logout();
                    }}
                    className="ps-menu-item ps-menu-item-danger"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    Sign out
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      {notifOpen && <NotificationModal onClose={() => setNotifOpen(false)} />}
    </>
  );
}
