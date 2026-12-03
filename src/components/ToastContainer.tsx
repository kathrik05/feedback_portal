import { CheckCircle2, Info, AlertTriangle, X } from 'lucide-react';
import { usePortal } from '../context/portalStore';

export function ToastContainer() {
  const { toasts, dismissToast } = usePortal();

  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="fixed bottom-14 right-4 z-50 flex max-w-sm w-full flex-col gap-2 pointer-events-none"
    >
      {toasts.map((toast) => {
        const accentColor =
          toast.tone === 'success'
            ? 'var(--ps-green-6)'
            : toast.tone === 'warning'
            ? 'var(--ps-yellow-6)'
            : 'var(--ps-blue-6)';

        const icon =
          toast.tone === 'success' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" style={{ color: 'var(--ps-green-4)' }} />
          ) : toast.tone === 'warning' ? (
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" style={{ color: 'var(--ps-yellow-6)' }} />
          ) : (
            <Info className="h-4 w-4 shrink-0 mt-0.5" style={{ color: 'var(--ps-blue-5)' }} />
          );

        return (
          <div
            key={toast.id}
            className="pointer-events-auto animate-fade-in flex items-start gap-3 rounded-[3px] px-4 py-3"
            style={{
              backgroundColor: 'var(--ps-bg-3)',
              border: '1px solid var(--ps-border-high)',
              borderLeft: `3px solid ${accentColor}`,
              boxShadow: 'var(--ps-shadow-dialog)',
            }}
          >
            {icon}
            <div className="min-w-0 flex-1">
              <p className="text-[13px] font-semibold leading-snug" style={{ color: 'var(--ps-text-high)' }}>
                {toast.title}
              </p>
              {toast.description && (
                <p className="mt-0.5 text-xs leading-relaxed" style={{ color: 'var(--ps-text-low)' }}>
                  {toast.description}
                </p>
              )}
            </div>
            <button
              onClick={() => dismissToast(toast.id)}
              className="ps-btn-flat h-6 w-6 p-0"
              aria-label="Dismiss notification"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
